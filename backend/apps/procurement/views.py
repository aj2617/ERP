from decimal import Decimal
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from core.permissions import (
    IsAdminRole,
    IsManagerRole,
    CanManageProcurement,
    CanReceiveGoods,
    CanManageFinancialTransactions
)
from .models import (
    Supplier,
    PurchaseOrder,
    PurchaseOrderItem,
    GoodsReceipt,
    GoodsReceiptItem,
    SupplierPayment
)
from .services import ProcurementService
from .serializers import (
    SupplierSerializer,
    PurchaseOrderSerializer,
    PurchaseOrderCreateSerializer,
    GoodsReceiptSerializer,
    GoodsReceiptCreateSerializer,
    SupplierPaymentSerializer
)

class SupplierViewSet(viewsets.ModelViewSet):
    """
    Supplier directory management.
    Read: Authenticated staff.
    Create/Update/Delete: Purchase Staff, Manager, Admin.
    """
    queryset = Supplier.objects.all().prefetch_related('purchase_orders').order_by('name')
    serializer_class = SupplierSerializer
    permission_classes = [CanManageProcurement]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['code', 'name', 'contact_person', 'email', 'phone']
    ordering_fields = ['name', 'code', 'payment_terms_days', 'created_at']

    def get_queryset(self):
        qs = super().get_queryset()
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() in ['true', '1'])
        return qs


class PurchaseOrderViewSet(viewsets.ModelViewSet):
    """
    Purchase Order management and approval workflow.
    Create/Edit: Purchase Staff, Manager, Admin.
    Approve: Manager, Admin only.
    Receive: Inventory Staff, Manager, Admin.
    """
    queryset = PurchaseOrder.objects.all().select_related('supplier', 'created_by', 'approved_by').prefetch_related('items__product', 'payments').order_by('-order_date', '-created_at')
    permission_classes = [CanManageProcurement]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['po_number', 'supplier__name', 'supplier__code']
    ordering_fields = ['order_date', 'total_amount', 'created_at']

    def get_serializer_class(self):
        if self.action == 'create':
            return PurchaseOrderCreateSerializer
        return PurchaseOrderSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        po_status = self.request.query_params.get('status')
        supplier_id = self.request.query_params.get('supplier')
        order_date = self.request.query_params.get('order_date')

        if po_status:
            qs = qs.filter(status=po_status.upper())
        if supplier_id:
            qs = qs.filter(supplier_id=supplier_id)
        if order_date:
            qs = qs.filter(order_date=order_date)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        po = ProcurementService.create_purchase_order(
            supplier=data['supplier'],
            order_date=data.get('order_date'),
            items_data=data['items'],
            expected_delivery_date=data.get('expected_delivery_date'),
            notes=data.get('notes'),
            user=request.user
        )
        return Response(PurchaseOrderSerializer(po).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], permission_classes=[IsManagerRole])
    def approve(self, request, pk=None):
        """Approve a Purchase Order. Strictly requires Manager or Admin roles."""
        po = self.get_object()
        approved_po = ProcurementService.approve_purchase_order(po, request.user)
        return Response({
            'success': True,
            'message': f"Purchase Order {approved_po.po_number} successfully approved.",
            'data': PurchaseOrderSerializer(approved_po).data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], permission_classes=[CanManageProcurement])
    def cancel(self, request, pk=None):
        """Cancels a DRAFT or APPROVED Purchase Order before any goods are received."""
        po = self.get_object()
        if po.status not in ['DRAFT', 'APPROVED']:
            raise ValidationError(f"Cannot cancel Purchase Order in status '{po.status}'. Only DRAFT or APPROVED orders can be cancelled.")
        po.status = 'CANCELLED'
        po.save(update_fields=['status', 'updated_at'])
        return Response({
            'success': True,
            'message': f"Purchase Order {po.po_number} cancelled.",
            'data': PurchaseOrderSerializer(po).data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], permission_classes=[CanReceiveGoods])
    def receive(self, request, pk=None):
        """Receive materials against this specific purchase order."""
        po = self.get_object()
        data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
        data['purchase_order'] = po.id
        serializer = GoodsReceiptCreateSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        validated_data = serializer.validated_data

        grn = ProcurementService.process_goods_receipt(
            po=po,
            warehouse=validated_data['warehouse'],
            receipt_date=validated_data.get('receipt_date'),
            items_receipt_data=validated_data['items'],
            delivery_note_ref=validated_data.get('delivery_note_reference'),
            notes=validated_data.get('notes'),
            user=request.user
        )
        return Response({
            'success': True,
            'message': f"Goods successfully received under GRN {grn.grn_number}.",
            'data': GoodsReceiptSerializer(grn).data
        }, status=status.HTTP_201_CREATED)


class GoodsReceiptViewSet(viewsets.ModelViewSet):
    """
    Goods Receipt Notes (GRN).
    Creating GRN automatically updates inventory stock balance via InventoryService.
    """
    queryset = GoodsReceipt.objects.all().select_related('purchase_order', 'warehouse', 'received_by').prefetch_related('items__product').order_by('-receipt_date', '-created_at')
    permission_classes = [CanReceiveGoods]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['grn_number', 'purchase_order__po_number', 'delivery_note_reference']
    ordering_fields = ['receipt_date', 'created_at']

    def get_serializer_class(self):
        if self.action == 'create':
            return GoodsReceiptCreateSerializer
        return GoodsReceiptSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        grn_status = self.request.query_params.get('status')
        warehouse_id = self.request.query_params.get('warehouse')
        po_id = self.request.query_params.get('po')

        if grn_status:
            qs = qs.filter(status=grn_status.upper())
        if warehouse_id:
            qs = qs.filter(warehouse_id=warehouse_id)
        if po_id:
            qs = qs.filter(purchase_order_id=po_id)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        grn = ProcurementService.process_goods_receipt(
            po=data['purchase_order'],
            warehouse=data['warehouse'],
            receipt_date=data.get('receipt_date'),
            items_receipt_data=data['items'],
            delivery_note_ref=data.get('delivery_note_reference'),
            notes=data.get('notes'),
            user=request.user
        )
        return Response(GoodsReceiptSerializer(grn).data, status=status.HTTP_201_CREATED)


class SupplierPaymentViewSet(viewsets.ModelViewSet):
    """
    Supplier payment disbursements.
    Strictly restricted to Admin and Manager roles.
    """
    queryset = SupplierPayment.objects.all().select_related('purchase_order', 'supplier', 'paid_by').order_by('-payment_date')
    serializer_class = SupplierPaymentSerializer
    permission_classes = [CanManageFinancialTransactions]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['payment_reference', 'purchase_order__po_number', 'supplier__name']
    ordering_fields = ['payment_date', 'amount']

    def create(self, request, *args, **kwargs):
        po_id = request.data.get('purchase_order')
        amount = request.data.get('amount')
        payment_method = request.data.get('payment_method')
        transaction_id = request.data.get('transaction_id')

        if not po_id or not amount or not payment_method:
            raise ValidationError("Must include purchase_order, amount, and payment_method.")

        try:
            po = PurchaseOrder.objects.get(id=po_id)
        except PurchaseOrder.DoesNotExist:
            raise ValidationError(f"Purchase Order with ID '{po_id}' does not exist.")

        payment = ProcurementService.record_supplier_payment(
            po=po,
            amount=Decimal(str(amount)),
            payment_method=payment_method,
            transaction_id=transaction_id,
            user=request.user
        )
        return Response(SupplierPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)
