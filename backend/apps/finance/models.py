from django.db import models
from django.contrib.auth.models import User
from decimal import Decimal

class Expense(models.Model):
    """Operational expenses and cash outflows."""
    CATEGORY_CHOICES = [
        ('UTILITY', 'Utilities & Power'),
        ('RENT', 'Facility Rent'),
        ('MAINTENANCE', 'Equipment Maintenance'),
        ('SALARY', 'Wages & Salaries'),
        ('LOGISTICS', 'Freight & Logistics'),
        ('GENERAL', 'General & Administrative'),
    ]

    voucher_number = models.CharField(max_length=50, unique=True)
    category = models.CharField(max_length=50, choices=CATEGORY_CHOICES)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    expense_date = models.DateField()
    description = models.TextField()
    recorded_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='recorded_expenses'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'finance_expense'
        verbose_name = 'Expense Voucher'
        verbose_name_plural = 'Expense Vouchers'
        ordering = ['-expense_date']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0),
                name='chk_expense_amount_positive'
            )
        ]

    def __str__(self):
        return f"{self.voucher_number} - {self.category}: {self.amount}"


class StockAdjustment(models.Model):
    """Physical stock count discrepancies and write-offs requiring management approval."""
    REASON_CHOICES = [
        ('ANNUAL_AUDIT', 'Annual Physical Audit'),
        ('DAMAGE', 'Damaged in Warehouse'),
        ('THEFT', 'Discrepancy / Unexplained Loss'),
        ('DATA_CORRECTION', 'Data Correction'),
        ('EXPIRED_MATERIAL', 'Expired Chemical / Material'),
    ]

    STATUS_CHOICES = [
        ('PENDING', 'Pending Approval'),
        ('APPROVED', 'Approved & Reconciled'),
        ('REJECTED', 'Rejected'),
    ]

    adjustment_number = models.CharField(max_length=50, unique=True)
    warehouse = models.ForeignKey(
        'inventory.Warehouse',
        on_delete=models.RESTRICT,
        related_name='stock_adjustments'
    )
    reason = models.CharField(max_length=100, choices=REASON_CHOICES)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='PENDING')
    requested_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='requested_adjustments'
    )
    approved_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='approved_adjustments'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        db_table = 'finance_stockadjustment'
        verbose_name = 'Stock Adjustment'
        verbose_name_plural = 'Stock Adjustments'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.adjustment_number} @ {self.warehouse.code} ({self.status})"


class StockAdjustmentItem(models.Model):
    """Detailed item discrepancies with system vs counted physical quantities."""
    stock_adjustment = models.ForeignKey(
        StockAdjustment,
        on_delete=models.CASCADE,
        related_name='items'
    )
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='adjustment_items'
    )
    system_quantity = models.DecimalField(max_digits=12, decimal_places=4)
    physical_quantity = models.DecimalField(max_digits=12, decimal_places=4)
    difference_quantity = models.DecimalField(max_digits=12, decimal_places=4)

    class Meta:
        db_table = 'finance_stockadjustmentitem'
        verbose_name = 'Stock Adjustment Item'
        verbose_name_plural = 'Stock Adjustment Items'
        constraints = [
            models.UniqueConstraint(
                fields=['stock_adjustment', 'product'],
                name='unique_adjustment_product'
            ),
            models.CheckConstraint(
                condition=models.Q(system_quantity__gte=0),
                name='chk_adj_system_qty_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(physical_quantity__gte=0),
                name='chk_adj_physical_qty_non_negative'
            ),
        ]

    def __str__(self):
        return f"{self.stock_adjustment.adjustment_number} - {self.product.sku}: Diff {self.difference_quantity}"


class Notification(models.Model):
    """Operational alerts and system notifications for staff members."""
    LEVEL_CHOICES = [
        ('INFO', 'Information'),
        ('WARNING', 'Warning'),
        ('ALERT', 'Critical Alert'),
        ('SUCCESS', 'Success'),
    ]

    recipient = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='notifications'
    )
    title = models.CharField(max_length=200)
    message = models.TextField()
    level = models.CharField(max_length=20, choices=LEVEL_CHOICES, default='INFO')
    is_read = models.BooleanField(default=False)
    link = models.CharField(max_length=255, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'finance_notification'
        verbose_name = 'Notification'
        verbose_name_plural = 'Notifications'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['recipient', 'is_read']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"[{self.level}] To: {self.recipient.username} - {self.title}"

