import uuid
from decimal import Decimal
from datetime import date, timedelta
from django.db import transaction
from django.db.models import Sum, Count, F, Q, DecimalField
from django.db.models.functions import Coalesce
from rest_framework.exceptions import ValidationError

from apps.inventory.services import InventoryService
from apps.accounts.services import AuditLogger
from .models import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    Delivery,
    DeliveryItem,
    Invoice,
    Payment
)

class SalesService:
    """
    Sales and Order-to-Cash service layer.
    Manages customer orders, product availability, atomic dispatch deductions,
    invoicing, payment reconciliation, and sales analytics.
    """

    @classmethod
    @transaction.atomic
    def create_sales_order(cls, customer: Customer, order_date, items_data, user=None):
        """
        Creates a customer sales order with line items and validates credit limit.
        """
        if not customer.is_active:
            raise ValidationError(f"Customer '{customer.name}' is inactive.")

        if not items_data or len(items_data) == 0:
            raise ValidationError("Sales order must include at least one item.")

        # Compute preliminary total amount
        total_amount = Decimal('0.00')
        line_items_prepared = []

        for item in items_data:
            product = item['product']
            qty = Decimal(str(item['quantity_ordered']))
            unit_price = Decimal(str(item.get('unit_price', product.unit_price)))
            discount = Decimal(str(item.get('discount_percentage', '0.00')))

            if qty <= Decimal('0'):
                raise ValidationError("Ordered quantity must be greater than zero.")
            if unit_price < Decimal('0'):
                raise ValidationError("Unit price cannot be negative.")
            if discount < Decimal('0') or discount > Decimal('100'):
                raise ValidationError("Discount percentage must be between 0 and 100.")

            discount_factor = Decimal('1') - (discount / Decimal('100'))
            subtotal = (qty * unit_price * discount_factor).quantize(Decimal('0.01'))
            total_amount += subtotal

            line_items_prepared.append({
                'product': product,
                'quantity_ordered': qty,
                'unit_price': unit_price,
                'discount_percentage': discount,
                'subtotal': subtotal
            })

        # Credit limit check: outstanding unpaid invoices + this order
        if customer.credit_limit > Decimal('0'):
            outstanding = cls.get_customer_outstanding_balance(customer)
            if (outstanding + total_amount) > customer.credit_limit:
                raise ValidationError(
                    f"Order of ${total_amount} exceeds available credit limit. "
                    f"Credit Limit: ${customer.credit_limit}, Outstanding: ${outstanding}."
                )

        so_number = f"SO-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        order = SalesOrder.objects.create(
            so_number=so_number,
            customer=customer,
            order_date=order_date or date.today(),
            status='DRAFT',
            total_amount=total_amount,
            created_by=user
        )

        for l in line_items_prepared:
            SalesOrderItem.objects.create(
                sales_order=order,
                product=l['product'],
                quantity_ordered=l['quantity_ordered'],
                quantity_delivered=Decimal('0.0000'),
                unit_price=l['unit_price'],
                discount_percentage=l['discount_percentage'],
                subtotal=l['subtotal']
            )

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='SALES',
            entity_name='SalesOrder',
            entity_id=order.so_number,
            description=f"Created Sales Order {order.so_number} for customer {customer.name} with total ${total_amount}"
        )
        return order

    @classmethod
    def check_order_stock_availability(cls, order: SalesOrder):
        """
        Validates product availability for each ordered line item against current stock.
        """
        items_status = []
        is_all_available = True

        for item in order.items.select_related('product').all():
            needed = item.quantity_ordered - item.quantity_delivered
            stocks = item.product.stocks.all()
            total_on_hand = sum(s.quantity_on_hand for s in stocks) if stocks else Decimal('0.0000')
            total_reserved = sum(s.quantity_reserved for s in stocks) if stocks else Decimal('0.0000')
            available = total_on_hand - total_reserved

            has_enough = available >= needed
            if not has_enough:
                is_all_available = False

            items_status.append({
                'product_id': item.product.id,
                'product_sku': item.product.sku,
                'product_name': item.product.name,
                'quantity_ordered': item.quantity_ordered,
                'quantity_delivered': item.quantity_delivered,
                'remaining_needed': needed,
                'total_available': available,
                'is_sufficient': has_enough
            })

        return {
            'is_all_available': is_all_available,
            'items': items_status
        }

    @classmethod
    @transaction.atomic
    def confirm_sales_order(cls, order: SalesOrder, user=None):
        """
        Transitions order from DRAFT to CONFIRMED.
        """
        if order.status != 'DRAFT':
            raise ValidationError(f"Cannot confirm order in status '{order.status}'. Must be DRAFT.")

        order.status = 'CONFIRMED'
        order.save(update_fields=['status', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='STATUS_CHANGE',
            module='SALES',
            entity_name='SalesOrder',
            entity_id=order.so_number,
            description=f"Confirmed Sales Order {order.so_number}"
        )
        return order

    @classmethod
    @transaction.atomic
    def process_delivery(cls, order: SalesOrder, dispatch_warehouse, delivery_date, items_data, tracking_number=None, user=None) -> Delivery:
        """
        Processes physical dispatch:
        - Validates order state (CONFIRMED or PROCESSING)
        - Prevents over-delivery: delivered <= ordered - previously_delivered
        - Deducts finished goods stock atomically using InventoryService
        - Updates line items and order status (PROCESSING / DELIVERED)
        """
        order = SalesOrder.objects.select_for_update().get(id=order.id)

        if order.status not in ['CONFIRMED', 'PROCESSING']:
            raise ValidationError(
                f"Cannot dispatch delivery for order in status '{order.status}'. "
                f"Order must be CONFIRMED or PROCESSING."
            )

        if not items_data or len(items_data) == 0:
            raise ValidationError("Delivery must include at least one item.")

        deliv_number = f"DO-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        delivery = Delivery.objects.create(
            delivery_number=deliv_number,
            sales_order=order,
            dispatch_warehouse=dispatch_warehouse,
            delivery_date=delivery_date or date.today(),
            tracking_number=tracking_number,
            status='DISPATCHED',
            dispatched_by=user
        )

        for d in items_data:
            so_item = d['so_item']
            qty_deliver = Decimal(str(d['quantity_delivered']))

            if qty_deliver <= Decimal('0'):
                raise ValidationError("Quantity to deliver must be greater than zero.")

            if so_item.sales_order_id != order.id:
                raise ValidationError(f"Item {so_item.id} does not belong to Sales Order {order.so_number}.")

            remaining = so_item.quantity_ordered - so_item.quantity_delivered
            if qty_deliver > remaining:
                raise ValidationError(
                    f"Delivery quantity ({qty_deliver}) exceeds remaining ordered quantity "
                    f"({remaining}) for {so_item.product.sku}."
                )

            # Record DeliveryItem
            DeliveryItem.objects.create(
                delivery=delivery,
                so_item=so_item,
                quantity_delivered=qty_deliver
            )

            # Update delivered count on order line item
            so_item.quantity_delivered += qty_deliver
            so_item.save(update_fields=['quantity_delivered'])

            # Atomically deduct stock from warehouse via InventoryService
            InventoryService.deduct_stock(
                product=so_item.product,
                warehouse=dispatch_warehouse,
                quantity=qty_deliver,
                transaction_type='SALES_DISPATCH',
                reference_doc_type='DELIVERY',
                reference_doc_id=delivery.delivery_number,
                user=user
            )

        # Update order status: if all items are fully delivered -> DELIVERED, else PROCESSING
        all_delivered = all(item.quantity_delivered >= item.quantity_ordered for item in order.items.all())
        order.status = 'DELIVERED' if all_delivered else 'PROCESSING'
        order.save(update_fields=['status', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='SALES',
            entity_name='Delivery',
            entity_id=delivery.delivery_number,
            description=f"Dispatched delivery {delivery.delivery_number} for SO {order.so_number} (Order status: {order.status})"
        )
        return delivery

    @classmethod
    @transaction.atomic
    def generate_invoice(cls, order: SalesOrder, tax_rate: Decimal = Decimal('0.00'), due_days: int = 30, user=None) -> Invoice:
        """
        Generates a sales invoice for an order.
        """
        order = SalesOrder.objects.select_for_update().get(id=order.id)

        if order.status not in ['CONFIRMED', 'PROCESSING', 'DELIVERED']:
            raise ValidationError(f"Cannot invoice order in status '{order.status}'.")

        subtotal = order.total_amount
        tax_multiplier = tax_rate / Decimal('100')
        tax_amount = (subtotal * tax_multiplier).quantize(Decimal('0.01'))
        total_amount = subtotal + tax_amount

        inv_number = f"INV-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        issue_date = date.today()
        due_date = issue_date + timedelta(days=due_days)

        invoice = Invoice.objects.create(
            invoice_number=inv_number,
            sales_order=order,
            customer=order.customer,
            issue_date=issue_date,
            due_date=due_date,
            subtotal=subtotal,
            tax_amount=tax_amount,
            total_amount=total_amount,
            paid_amount=Decimal('0.00'),
            payment_status='UNPAID'
        )

        order.status = 'INVOICED'
        order.save(update_fields=['status', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='SALES',
            entity_name='Invoice',
            entity_id=invoice.invoice_number,
            description=f"Generated invoice {invoice.invoice_number} for ${total_amount} against SO {order.so_number}"
        )
        return invoice

    @classmethod
    @transaction.atomic
    def record_customer_payment(cls, invoice: Invoice, amount: Decimal, payment_method: str, transaction_reference=None, user=None) -> Payment:
        """
        Records a customer payment:
        - Prevents overpayment
        - Updates paid_amount and payment_status (PARTIALLY_PAID / PAID)
        - Preserves audit trail
        """
        invoice = Invoice.objects.select_for_update().get(id=invoice.id)

        if amount <= Decimal('0'):
            raise ValidationError("Payment amount must be greater than zero.")

        remaining = invoice.total_amount - invoice.paid_amount
        if amount > remaining:
            raise ValidationError(
                f"Payment amount (${amount}) exceeds remaining balance (${remaining}) "
                f"on invoice {invoice.invoice_number}."
            )

        pay_ref = f"PAY-CUST-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        payment = Payment.objects.create(
            payment_reference=pay_ref,
            invoice=invoice,
            customer=invoice.customer,
            payment_date=date.today(),
            amount=amount,
            payment_method=payment_method,
            received_by=user,
            transaction_reference=transaction_reference
        )

        invoice.paid_amount += amount
        if invoice.paid_amount >= invoice.total_amount:
            invoice.payment_status = 'PAID'
        else:
            invoice.payment_status = 'PARTIALLY_PAID'
        invoice.save(update_fields=['paid_amount', 'payment_status'])

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='SALES',
            entity_name='Payment',
            entity_id=payment.payment_reference,
            description=f"Recorded customer payment of ${amount} for invoice {invoice.invoice_number} (Status: {invoice.payment_status})"
        )
        return payment

    @classmethod
    def get_customer_outstanding_balance(cls, customer: Customer) -> Decimal:
        """
        Calculates cumulative unpaid balance across all customer invoices via single SQL aggregate.
        """
        result = customer.invoices.exclude(payment_status='PAID').aggregate(
            balance=Coalesce(
                Sum(F('total_amount') - F('paid_amount'), output_field=DecimalField(max_digits=14, decimal_places=2)),
                Decimal('0.00')
            )
        )
        return result['balance'] or Decimal('0.00')

    @classmethod
    def generate_sales_summary(cls):
        """
        Aggregates plant-wide sales metrics using conditional SQL aggregation (3 queries total instead of 9).
        """
        order_stats = SalesOrder.objects.aggregate(
            total_orders=Count('id'),
            draft=Count('id', filter=Q(status='DRAFT')),
            confirmed=Count('id', filter=Q(status='CONFIRMED')),
            processing=Count('id', filter=Q(status='PROCESSING')),
            delivered=Count('id', filter=Q(status='DELIVERED')),
            invoiced=Count('id', filter=Q(status='INVOICED')),
            cancelled=Count('id', filter=Q(status='CANCELLED')),
        )

        total_revenue_invoiced = Invoice.objects.aggregate(total=Sum('total_amount'))['total'] or Decimal('0.00')
        total_collected = Payment.objects.aggregate(total=Sum('amount'))['total'] or Decimal('0.00')
        total_outstanding = total_revenue_invoiced - total_collected

        status_counts = {
            'draft': order_stats['draft'],
            'confirmed': order_stats['confirmed'],
            'processing': order_stats['processing'],
            'delivered': order_stats['delivered'],
            'invoiced': order_stats['invoiced'],
            'cancelled': order_stats['cancelled'],
        }

        return {
            'total_sales_orders': order_stats['total_orders'],
            'status_breakdown': status_counts,
            'total_revenue_invoiced': total_revenue_invoiced,
            'total_cash_collected': total_collected,
            'total_outstanding_receivables': total_outstanding
        }

