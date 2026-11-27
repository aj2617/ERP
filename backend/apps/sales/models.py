from django.db import models
from django.contrib.auth.models import User
from decimal import Decimal

class Customer(models.Model):
    """Customer accounts and billing/shipping information."""
    customer_code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=200)
    contact_person = models.CharField(max_length=100, blank=True, null=True)
    email = models.EmailField()
    phone = models.CharField(max_length=30)
    billing_address = models.TextField()
    shipping_address = models.TextField()
    credit_limit = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00')
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'sales_customer'
        verbose_name = 'Customer'
        verbose_name_plural = 'Customers'
        ordering = ['name']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(credit_limit__gte=0),
                name='chk_customer_credit_limit_non_negative'
            )
        ]

    def __str__(self):
        return f"{self.name} ({self.customer_code})"


class SalesOrder(models.Model):
    """Customer purchase agreement and demand order."""
    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('CONFIRMED', 'Confirmed'),
        ('PROCESSING', 'Processing'),
        ('DELIVERED', 'Delivered'),
        ('INVOICED', 'Invoiced'),
        ('CANCELLED', 'Cancelled'),
    ]

    so_number = models.CharField(max_length=50, unique=True)
    customer = models.ForeignKey(
        Customer,
        on_delete=models.RESTRICT,
        related_name='sales_orders'
    )
    order_date = models.DateField()
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='DRAFT')
    total_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00')
    )
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_sales_orders'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'sales_salesorder'
        verbose_name = 'Sales Order'
        verbose_name_plural = 'Sales Orders'
        ordering = ['-order_date', '-created_at']
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['customer']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(total_amount__gte=0),
                name='chk_so_total_amount_non_negative'
            )
        ]

    def __str__(self):
        return f"{self.so_number} - {self.customer.name} ({self.status})"


class SalesOrderItem(models.Model):
    """Ordered line items within a customer sales order."""
    sales_order = models.ForeignKey(
        SalesOrder,
        on_delete=models.CASCADE,
        related_name='items'
    )
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='so_items'
    )
    quantity_ordered = models.DecimalField(max_digits=12, decimal_places=4)
    quantity_delivered = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    discount_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00')
    )
    subtotal = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        db_table = 'sales_salesorderitem'
        verbose_name = 'Sales Order Item'
        verbose_name_plural = 'Sales Order Items'
        constraints = [
            models.UniqueConstraint(
                fields=['sales_order', 'product'],
                name='unique_so_product'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_ordered__gt=0),
                name='chk_so_item_qty_ordered_positive'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_delivered__gte=0),
                name='chk_so_item_qty_delivered_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(unit_price__gte=0),
                name='chk_so_item_unit_price_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(discount_percentage__gte=0) & models.Q(discount_percentage__lte=100),
                name='chk_so_item_discount_percentage_range'
            ),
            models.CheckConstraint(
                condition=models.Q(subtotal__gte=0),
                name='chk_so_item_subtotal_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_delivered__lte=models.F('quantity_ordered')),
                name='chk_so_item_qty_delivered_lte_ordered'
            ),
        ]

    def __str__(self):
        return f"{self.sales_order.so_number} - {self.product.sku}: {self.quantity_ordered} @ {self.unit_price}"


class Delivery(models.Model):
    """Shipping dispatch documentation fulfilling customer orders."""
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('DISPATCHED', 'Dispatched'),
        ('DELIVERED', 'Delivered'),
        ('RETURNED', 'Returned'),
    ]

    delivery_number = models.CharField(max_length=50, unique=True)
    sales_order = models.ForeignKey(
        SalesOrder,
        on_delete=models.RESTRICT,
        related_name='deliveries'
    )
    dispatch_warehouse = models.ForeignKey(
        'inventory.Warehouse',
        on_delete=models.RESTRICT,
        related_name='dispatched_deliveries'
    )
    delivery_date = models.DateField()
    tracking_number = models.CharField(max_length=100, blank=True, null=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='DISPATCHED')
    dispatched_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='dispatched_deliveries'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'sales_delivery'
        verbose_name = 'Delivery'
        verbose_name_plural = 'Deliveries'
        ordering = ['-delivery_date', '-created_at']

    def __str__(self):
        return f"{self.delivery_number} (SO: {self.sales_order.so_number})"


class DeliveryItem(models.Model):
    """Line items physically deducted from inventory and shipped in a delivery."""
    delivery = models.ForeignKey(
        Delivery,
        on_delete=models.CASCADE,
        related_name='items'
    )
    so_item = models.ForeignKey(
        SalesOrderItem,
        on_delete=models.RESTRICT,
        related_name='delivery_items'
    )
    quantity_delivered = models.DecimalField(max_digits=12, decimal_places=4)

    class Meta:
        db_table = 'sales_deliveryitem'
        verbose_name = 'Delivery Item'
        verbose_name_plural = 'Delivery Items'
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity_delivered__gt=0),
                name='chk_delivery_item_qty_positive'
            )
        ]

    def __str__(self):
        return f"{self.delivery.delivery_number} - {self.so_item.product.sku}: {self.quantity_delivered}"


class Invoice(models.Model):
    """Customer accounts receivable billing document."""
    PAYMENT_STATUS_CHOICES = [
        ('UNPAID', 'Unpaid'),
        ('PARTIALLY_PAID', 'Partially Paid'),
        ('PAID', 'Paid'),
        ('OVERDUE', 'Overdue'),
    ]

    invoice_number = models.CharField(max_length=50, unique=True)
    sales_order = models.ForeignKey(
        SalesOrder,
        on_delete=models.RESTRICT,
        related_name='invoices'
    )
    customer = models.ForeignKey(
        Customer,
        on_delete=models.RESTRICT,
        related_name='invoices'
    )
    issue_date = models.DateField()
    due_date = models.DateField()
    subtotal = models.DecimalField(max_digits=14, decimal_places=2)
    tax_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00')
    )
    total_amount = models.DecimalField(max_digits=14, decimal_places=2)
    paid_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00')
    )
    payment_status = models.CharField(max_length=30, choices=PAYMENT_STATUS_CHOICES, default='UNPAID')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'sales_invoice'
        verbose_name = 'Invoice'
        verbose_name_plural = 'Invoices'
        ordering = ['-issue_date', '-created_at']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(subtotal__gte=0),
                name='chk_invoice_subtotal_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(tax_amount__gte=0),
                name='chk_invoice_tax_amount_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(total_amount__gte=0),
                name='chk_invoice_total_amount_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(paid_amount__gte=0),
                name='chk_invoice_paid_amount_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(paid_amount__lte=models.F('total_amount')),
                name='chk_invoice_paid_lte_total'
            ),
        ]

    def __str__(self):
        return f"{self.invoice_number} - {self.customer.name}: {self.total_amount} ({self.payment_status})"


class Payment(models.Model):
    """Customer payment collection settling an open invoice."""
    METHOD_CHOICES = [
        ('BANK_TRANSFER', 'Bank Transfer / EFT'),
        ('BKASH', 'bKash'),
        ('NAGAD', 'Nagad'),
        ('CASH', 'Cash'),
        ('CHEQUE', 'Cheque'),
        ('CARD', 'Card'),
    ]

    payment_reference = models.CharField(max_length=50, unique=True)
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.RESTRICT,
        related_name='payments'
    )
    customer = models.ForeignKey(
        Customer,
        on_delete=models.RESTRICT,
        related_name='payments'
    )
    payment_date = models.DateField()
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    payment_method = models.CharField(max_length=40, choices=METHOD_CHOICES)
    received_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='received_sales_payments'
    )
    transaction_reference = models.CharField(max_length=100, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'sales_payment'
        verbose_name = 'Customer Payment'
        verbose_name_plural = 'Customer Payments'
        ordering = ['-payment_date']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0),
                name='chk_sales_payment_amount_positive'
            )
        ]

    def __str__(self):
        return f"{self.payment_reference} - {self.customer.name}: {self.amount}"

