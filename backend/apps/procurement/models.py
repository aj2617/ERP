from django.db import models
from django.contrib.auth.models import User
from decimal import Decimal

class Supplier(models.Model):
    """Vendor profiles providing raw materials and components."""
    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=200)
    contact_person = models.CharField(max_length=100, blank=True, null=True)
    email = models.EmailField()
    phone = models.CharField(max_length=30)
    address = models.TextField()
    tax_id = models.CharField(max_length=50, blank=True, null=True)
    payment_terms_days = models.IntegerField(default=30)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'procurement_supplier'
        verbose_name = 'Supplier'
        verbose_name_plural = 'Suppliers'
        ordering = ['name']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(payment_terms_days__gte=0),
                name='chk_supplier_payment_terms_non_negative'
            )
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"


class PurchaseOrder(models.Model):
    """Procurement order issued to a raw material supplier."""
    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('SUBMITTED', 'Submitted'),
        ('APPROVED', 'Approved'),
        ('PARTIALLY_RECEIVED', 'Partially Received'),
        ('COMPLETED', 'Completed'),
        ('CANCELLED', 'Cancelled'),
    ]

    po_number = models.CharField(max_length=50, unique=True)
    supplier = models.ForeignKey(
        Supplier,
        on_delete=models.RESTRICT,
        related_name='purchase_orders'
    )
    order_date = models.DateField()
    expected_delivery_date = models.DateField(blank=True, null=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='DRAFT')
    total_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00')
    )
    notes = models.TextField(blank=True, null=True)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_pos'
    )
    approved_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='approved_pos'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'procurement_purchaseorder'
        verbose_name = 'Purchase Order'
        verbose_name_plural = 'Purchase Orders'
        ordering = ['-order_date', '-created_at']
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['supplier']),
            models.Index(fields=['order_date']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(total_amount__gte=0),
                name='chk_po_total_amount_non_negative'
            )
        ]

    def __str__(self):
        return f"{self.po_number} - {self.supplier.name} ({self.status})"


class PurchaseOrderItem(models.Model):
    """Individual line items within a purchase order."""
    purchase_order = models.ForeignKey(
        PurchaseOrder,
        on_delete=models.CASCADE,
        related_name='items'
    )
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='po_items'
    )
    quantity_ordered = models.DecimalField(max_digits=12, decimal_places=4)
    quantity_received = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    subtotal = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        db_table = 'procurement_purchaseorderitem'
        verbose_name = 'Purchase Order Item'
        verbose_name_plural = 'Purchase Order Items'
        constraints = [
            models.UniqueConstraint(
                fields=['purchase_order', 'product'],
                name='unique_po_product'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_ordered__gt=0),
                name='chk_po_item_qty_ordered_positive'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_received__gte=0),
                name='chk_po_item_qty_received_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(unit_price__gte=0),
                name='chk_po_item_unit_price_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(subtotal__gte=0),
                name='chk_po_item_subtotal_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_received__lte=models.F('quantity_ordered')),
                name='chk_po_item_qty_received_lte_ordered'
            ),
        ]

    def __str__(self):
        return f"{self.purchase_order.po_number} - {self.product.sku}: {self.quantity_ordered} @ {self.unit_price}"


class GoodsReceipt(models.Model):
    """Goods Receipt Note (GRN) recording arrival of materials into a warehouse."""
    STATUS_CHOICES = [
        ('RECEIVED', 'Received'),
        ('VERIFIED', 'Verified'),
        ('CANCELLED', 'Cancelled'),
    ]

    grn_number = models.CharField(max_length=50, unique=True)
    purchase_order = models.ForeignKey(
        PurchaseOrder,
        on_delete=models.RESTRICT,
        related_name='goods_receipts'
    )
    warehouse = models.ForeignKey(
        'inventory.Warehouse',
        on_delete=models.RESTRICT,
        related_name='goods_receipts'
    )
    receipt_date = models.DateField()
    delivery_note_reference = models.CharField(max_length=100, blank=True, null=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='RECEIVED')
    received_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='received_grns'
    )
    notes = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'procurement_goodsreceipt'
        verbose_name = 'Goods Receipt Note'
        verbose_name_plural = 'Goods Receipt Notes'
        ordering = ['-receipt_date', '-created_at']

    def __str__(self):
        return f"{self.grn_number} (PO: {self.purchase_order.po_number})"


class GoodsReceiptItem(models.Model):
    """Line items physically received, accepted, and rejected against a PO item."""
    goods_receipt = models.ForeignKey(
        GoodsReceipt,
        on_delete=models.CASCADE,
        related_name='items'
    )
    po_item = models.ForeignKey(
        PurchaseOrderItem,
        on_delete=models.RESTRICT,
        related_name='grn_items'
    )
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='grn_items'
    )
    quantity_accepted = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    quantity_rejected = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    rejection_reason = models.CharField(max_length=255, blank=True, null=True)

    class Meta:
        db_table = 'procurement_goodsreceiptitem'
        verbose_name = 'Goods Receipt Item'
        verbose_name_plural = 'Goods Receipt Items'
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity_accepted__gte=0),
                name='chk_grn_item_accepted_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_rejected__gte=0),
                name='chk_grn_item_rejected_non_negative'
            ),
        ]

    def __str__(self):
        return f"{self.goods_receipt.grn_number} - {self.product.sku}: Acc {self.quantity_accepted}, Rej {self.quantity_rejected}"


class SupplierPayment(models.Model):
    """Payment disbursement made to a vendor for a completed purchase order."""
    METHOD_CHOICES = [
        ('BANK_TRANSFER', 'Bank Transfer / EFT'),
        ('BKASH', 'bKash'),
        ('NAGAD', 'Nagad'),
        ('CASH', 'Cash'),
        ('CHEQUE', 'Cheque'),
        ('CREDIT', 'Credit'),
    ]

    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
    ]

    payment_reference = models.CharField(max_length=50, unique=True)
    purchase_order = models.ForeignKey(
        PurchaseOrder,
        on_delete=models.RESTRICT,
        related_name='payments'
    )
    supplier = models.ForeignKey(
        Supplier,
        on_delete=models.RESTRICT,
        related_name='payments'
    )
    payment_date = models.DateField()
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    payment_method = models.CharField(max_length=40, choices=METHOD_CHOICES)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='COMPLETED')
    transaction_id = models.CharField(max_length=100, blank=True, null=True)
    paid_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='supplier_payments'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'procurement_supplierpayment'
        verbose_name = 'Supplier Payment'
        verbose_name_plural = 'Supplier Payments'
        ordering = ['-payment_date']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0),
                name='chk_supplier_payment_amount_positive'
            )
        ]

    def __str__(self):
        return f"{self.payment_reference} - {self.supplier.name}: {self.amount}"

