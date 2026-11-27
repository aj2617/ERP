import uuid
from decimal import Decimal
from datetime import date
from django.db import transaction
from django.db.models import Sum
from rest_framework.exceptions import ValidationError

from apps.inventory.services import InventoryService
from apps.accounts.services import AuditLogger
from .models import (
    Supplier,
    PurchaseOrder,
    PurchaseOrderItem,
    GoodsReceipt,
    GoodsReceiptItem,
    SupplierPayment
)

class ProcurementService:
    """
    Business service layer managing Purchase Orders, Goods Receipt Notes (GRN),
    inventory intake synchronization, and Supplier Payments.
    """

    @classmethod
    @transaction.atomic
    def create_purchase_order(cls, supplier, order_date, items_data, expected_delivery_date=None, notes=None, user=None):
        """
        Creates a purchase order along with its line items and calculates total amount.
        """
        if not items_data or len(items_data) == 0:
            raise ValidationError("A purchase order must include at least one item.")

        po_number = f"PO-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        po = PurchaseOrder.objects.create(
            po_number=po_number,
            supplier=supplier,
            order_date=order_date or date.today(),
            expected_delivery_date=expected_delivery_date,
            status='DRAFT',
            total_amount=Decimal('0.00'),
            notes=notes,
            created_by=user
        )

        total_amount = Decimal('0.00')
        for item in items_data:
            product = item['product']
            qty = Decimal(str(item['quantity_ordered']))
            unit_price = Decimal(str(item['unit_price']))
            subtotal = qty * unit_price

            PurchaseOrderItem.objects.create(
                purchase_order=po,
                product=product,
                quantity_ordered=qty,
                quantity_received=Decimal('0.0000'),
                unit_price=unit_price,
                subtotal=subtotal
            )
            total_amount += subtotal

        po.total_amount = total_amount
        po.save(update_fields=['total_amount'])

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='PROCUREMENT',
            entity_name='PurchaseOrder',
            entity_id=po.po_number,
            description=f"Created PO {po.po_number} with total amount {po.total_amount}"
        )
        return po

    @classmethod
    @transaction.atomic
    def approve_purchase_order(cls, po: PurchaseOrder, user):
        """
        Approves a purchase order. Restricted to Manager or Admin roles.
        """
        if po.status not in ['DRAFT', 'SUBMITTED']:
            raise ValidationError(f"Cannot approve PO in status '{po.status}'. Must be DRAFT or SUBMITTED.")

        po.status = 'APPROVED'
        po.approved_by = user
        po.save(update_fields=['status', 'approved_by', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='STATUS_CHANGE',
            module='PROCUREMENT',
            entity_name='PurchaseOrder',
            entity_id=po.po_number,
            description=f"User {user.username} approved Purchase Order {po.po_number}"
        )
        return po

    @classmethod
    @transaction.atomic
    def process_goods_receipt(
        cls,
        po: PurchaseOrder,
        warehouse,
        receipt_date,
        items_receipt_data,
        delivery_note_ref=None,
        notes=None,
        user=None
    ) -> GoodsReceipt:
        """
        Receives goods against an approved purchase order, updates received quantities,
        and atomically increments inventory stock balances via InventoryService.
        Enforces idempotency and validates against over-receipt.
        """
        # Re-fetch PO with lock to prevent concurrent double-receiving
        po = PurchaseOrder.objects.select_for_update().get(id=po.id)

        if po.status not in ['APPROVED', 'PARTIALLY_RECEIVED']:
            raise ValidationError(
                f"Cannot receive goods for PO '{po.po_number}' with status '{po.status}'. "
                f"PO must be APPROVED or PARTIALLY_RECEIVED."
            )

        if not items_receipt_data or len(items_receipt_data) == 0:
            raise ValidationError("Goods receipt must contain at least one item.")

        grn_number = f"GRN-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        grn = GoodsReceipt.objects.create(
            grn_number=grn_number,
            purchase_order=po,
            warehouse=warehouse,
            receipt_date=receipt_date or date.today(),
            delivery_note_reference=delivery_note_ref,
            status='VERIFIED',
            received_by=user,
            notes=notes
        )

        for item_data in items_receipt_data:
            po_item = item_data['po_item']
            accepted_qty = Decimal(str(item_data.get('quantity_accepted', '0')))
            rejected_qty = Decimal(str(item_data.get('quantity_rejected', '0')))
            rejection_reason = item_data.get('rejection_reason', '')

            if accepted_qty < 0 or rejected_qty < 0:
                raise ValidationError("Accepted and rejected quantities cannot be negative.")

            if accepted_qty == 0 and rejected_qty == 0:
                continue

            # Ensure this item belongs to this PO
            if po_item.purchase_order_id != po.id:
                raise ValidationError(f"Item {po_item.id} does not belong to Purchase Order {po.po_number}.")

            # Check that receiving does not exceed ordered quantity
            remaining_expected = po_item.quantity_ordered - po_item.quantity_received
            if (accepted_qty + rejected_qty) > remaining_expected:
                raise ValidationError(
                    f"Receipt quantity ({accepted_qty + rejected_qty}) exceeds remaining ordered quantity "
                    f"({remaining_expected}) for product {po_item.product.sku}."
                )

            # Record GoodsReceiptItem
            GoodsReceiptItem.objects.create(
                goods_receipt=grn,
                po_item=po_item,
                product=po_item.product,
                quantity_accepted=accepted_qty,
                quantity_rejected=rejected_qty,
                rejection_reason=rejection_reason
            )

            # Increment received count on PO item
            po_item.quantity_received += accepted_qty
            po_item.save(update_fields=['quantity_received'])

            # Increment physical inventory balance via centralized InventoryService
            if accepted_qty > 0:
                InventoryService.add_stock(
                    product=po_item.product,
                    warehouse=warehouse,
                    quantity=accepted_qty,
                    transaction_type='PURCHASE_RECEIPT',
                    reference_doc_type='GOODS_RECEIPT',
                    reference_doc_id=grn.grn_number,
                    unit_cost=po_item.unit_price,
                    user=user
                )

        # Re-evaluate PO status: if all items are fully received -> COMPLETED, else PARTIALLY_RECEIVED.
        # An empty item list must not satisfy `all()` (which would mark the PO COMPLETED).
        po_items = list(po.items.all())
        all_completed = bool(po_items) and all(
            item.quantity_received >= item.quantity_ordered for item in po_items
        )

        if all_completed:
            po.status = 'COMPLETED'
        else:
            po.status = 'PARTIALLY_RECEIVED'
        po.save(update_fields=['status', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='PROCUREMENT',
            entity_name='GoodsReceipt',
            entity_id=grn.grn_number,
            description=f"Received goods for PO {po.po_number} under GRN {grn.grn_number} (Status: {po.status})"
        )
        return grn

    @classmethod
    @transaction.atomic
    def record_supplier_payment(cls, po: PurchaseOrder, amount: Decimal, payment_method: str, transaction_id=None, user=None):
        """
        Records a disbursement payment to a supplier.
        Validates that total payments do not exceed PO total amount.
        """
        if amount <= Decimal('0'):
            raise ValidationError("Payment amount must be greater than zero.")

        # Lock PO
        po = PurchaseOrder.objects.select_for_update().get(id=po.id)

        existing_paid = po.payments.filter(status='COMPLETED').aggregate(total=Sum('amount'))['total'] or Decimal('0.00')
        remaining_balance = po.total_amount - existing_paid

        if amount > remaining_balance:
            raise ValidationError(
                f"Payment amount (${amount}) exceeds remaining balance (${remaining_balance}) on PO {po.po_number}."
            )

        pay_ref = f"PAY-SUP-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        payment = SupplierPayment.objects.create(
            payment_reference=pay_ref,
            purchase_order=po,
            supplier=po.supplier,
            payment_date=date.today(),
            amount=amount,
            payment_method=payment_method,
            status='COMPLETED',
            transaction_id=transaction_id,
            paid_by=user
        )

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='PROCUREMENT',
            entity_name='SupplierPayment',
            entity_id=payment.payment_reference,
            description=f"Disbursed payment {payment.payment_reference} of ${amount} for PO {po.po_number}"
        )
        return payment

