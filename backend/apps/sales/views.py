from decimal import Decimal
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from core.permissions import CanManageSales, CanManageFinancialTransactions
from .models import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    Delivery,
    DeliveryItem,
    Invoice,
    Payment
)
from .services import SalesService
from .serializers import (
    CustomerSerializer,
    SalesOrderSerializer,
    SalesOrderCreateSerializer,
    DeliverySerializer,
    DeliveryCreateSerializer,
    InvoiceSerializer,
    PaymentSerializer
)

class CustomerViewSet(viewsets.ModelViewSet):
    """
    Customer client directory and accounts receivable balances.
    """
    queryset = Customer.objects.all().prefetch_related('sales_orders', 'invoices').order_by('name')
    serializer_class = CustomerSerializer
    permission_classes = [CanManageSales]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['customer_code', 'name', 'contact_person', 'email', 'phone']
    ordering_fields = ['name', 'customer_code', 'credit_limit', 'created_at']

    @action(detail=True, methods=['get'])
    def outstanding(self, request, pk=None):
        """Calculates outstanding unpaid invoice balance for this customer."""
        customer = self.get_object()
        balance = SalesService.get_customer_outstanding_balance(customer)
        return Response({
            'success': True,
            'customer_code': customer.customer_code,
            'customer_name': customer.name,
            'credit_limit': customer.credit_limit,
            'outstanding_balance': balance
        }, status=status.HTTP_200_OK)


class SalesOrderViewSet(viewsets.ModelViewSet):
    """
    Sales Order lifecycle management.
    DRAFT -> CONFIRMED -> PROCESSING -> DELIVERED -> INVOICED
    """
    queryset = SalesOrder.objects.all().select_related('customer', 'created_by').prefetch_related('items__product').order_by('-order_date', '-created_at')
    permission_classes = [CanManageSales]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['so_number', 'customer__name', 'customer__customer_code']
    ordering_fields = ['order_date', 'total_amount', 'created_at']

    def get_serializer_class(self):
        if self.action == 'create':
            return SalesOrderCreateSerializer
        return SalesOrderSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        so_status = self.request.query_params.get('status')
        customer_id = self.request.query_params.get('customer')
        if so_status:
            qs = qs.filter(status=so_status.upper())
        if customer_id:
            qs = qs.filter(customer_id=customer_id)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        order = SalesService.create_sales_order(
            customer=data['customer'],
            order_date=data.get('order_date'),
            items_data=data['items'],
            user=request.user
        )
        return Response(SalesOrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'])
    def availability(self, request, pk=None):
        """Validates finished goods stock availability for ordered items."""
        order = self.get_object()
        avail = SalesService.check_order_stock_availability(order)
        return Response({'success': True, 'data': avail}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def confirm(self, request, pk=None):
        """Confirms a sales order."""
        order = self.get_object()
        confirmed = SalesService.confirm_sales_order(order, user=request.user)
        return Response({
            'success': True,
            'message': f"Sales Order {confirmed.so_number} confirmed.",
            'data': SalesOrderSerializer(confirmed).data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        """Cancels a DRAFT or CONFIRMED sales order before delivery or invoicing."""
        order = self.get_object()
        if order.status not in ['DRAFT', 'CONFIRMED']:
            raise ValidationError(f"Cannot cancel order in status '{order.status}'. Only DRAFT or CONFIRMED orders can be cancelled.")
        order.status = 'CANCELLED'
        order.save(update_fields=['status', 'updated_at'])
        return Response({
            'success': True,
            'message': f"Sales Order {order.so_number} cancelled.",
            'data': SalesOrderSerializer(order).data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='dispatch')
    def dispatch_delivery(self, request, pk=None):
        """Dispatches delivery and atomically deducts finished goods from warehouse stock."""
        order = self.get_object()
        serializer = DeliveryCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        delivery = SalesService.process_delivery(
            order=order,
            dispatch_warehouse=data['dispatch_warehouse'],
            delivery_date=data.get('delivery_date'),
            items_data=data['items'],
            tracking_number=data.get('tracking_number'),
            user=request.user
        )
        return Response({
            'success': True,
            'message': f"Delivery {delivery.delivery_number} dispatched. Stock deducted.",
            'data': DeliverySerializer(delivery).data
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def invoice(self, request, pk=None):
        """Generates accounts receivable invoice for this sales order."""
        order = self.get_object()
        tax_rate = Decimal(str(request.data.get('tax_rate', '0.00')))
        due_days = int(request.data.get('due_days', 30))

        invoice = SalesService.generate_invoice(
            order=order,
            tax_rate=tax_rate,
            due_days=due_days,
            user=request.user
        )
        return Response({
            'success': True,
            'message': f"Invoice {invoice.invoice_number} generated for ৳{invoice.total_amount}.",
            'data': InvoiceSerializer(invoice).data
        }, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Plant-wide sales metrics report."""
        summary_data = SalesService.generate_sales_summary()
        return Response({'success': True, 'data': summary_data}, status=status.HTTP_200_OK)


class DeliveryViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Historical delivery dispatch records.
    """
    queryset = Delivery.objects.all().select_related('sales_order__customer', 'dispatch_warehouse', 'dispatched_by').prefetch_related('items__so_item__product').order_by('-delivery_date', '-created_at')
    serializer_class = DeliverySerializer
    permission_classes = [CanManageSales]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['delivery_number', 'sales_order__so_number', 'tracking_number']
    ordering_fields = ['delivery_date', 'created_at']


class InvoiceViewSet(viewsets.ModelViewSet):
    """
    Accounts receivable billing invoices.
    """
    queryset = Invoice.objects.all().select_related('sales_order', 'customer').prefetch_related('payments').order_by('-issue_date', '-created_at')
    serializer_class = InvoiceSerializer
    permission_classes = [CanManageSales]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['invoice_number', 'sales_order__so_number', 'customer__name']
    ordering_fields = ['issue_date', 'due_date', 'total_amount', 'paid_amount']

    def get_queryset(self):
        qs = super().get_queryset()
        pay_status = self.request.query_params.get('status')
        customer_id = self.request.query_params.get('customer')
        if pay_status:
            qs = qs.filter(payment_status=pay_status.upper())
        if customer_id:
            qs = qs.filter(customer_id=customer_id)
        return qs

    @action(detail=True, methods=['post'], permission_classes=[CanManageFinancialTransactions])
    def pay(self, request, pk=None):
        """Records a customer payment against this invoice."""
        invoice = self.get_object()
        amount = request.data.get('amount')
        method = request.data.get('payment_method')
        ref = request.data.get('transaction_reference')

        if not amount or not method:
            raise ValidationError("Must provide 'amount' and 'payment_method'.")

        payment = SalesService.record_customer_payment(
            invoice=invoice,
            amount=Decimal(str(amount)),
            payment_method=method,
            transaction_reference=ref,
            user=request.user
        )
        return Response({
            'success': True,
            'message': f"Payment of ৳{amount} recorded for invoice {invoice.invoice_number}.",
            'data': PaymentSerializer(payment).data
        }, status=status.HTTP_201_CREATED)


class PaymentViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Customer collection payment ledger.
    """
    queryset = Payment.objects.all().select_related('invoice', 'customer', 'received_by').order_by('-payment_date')
    serializer_class = PaymentSerializer
    permission_classes = [CanManageFinancialTransactions]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['payment_reference', 'invoice__invoice_number', 'customer__name']
    ordering_fields = ['payment_date', 'amount']
