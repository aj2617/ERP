from django.db import models
from django.contrib.auth.models import User
from decimal import Decimal

class Category(models.Model):
    """Product classification (e.g. Raw Timber, Hardware, Finished Furniture)."""
    name = models.CharField(max_length=100, unique=True)
    code = models.CharField(max_length=30, unique=True)
    description = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'inventory_category'
        verbose_name = 'Category'
        verbose_name_plural = 'Categories'
        ordering = ['name']

    def __str__(self):
        return f"{self.name} ({self.code})"


class Product(models.Model):
    """Master item definition for raw materials, WIP, and finished goods."""
    TYPE_CHOICES = [
        ('RAW_MATERIAL', 'Raw Material'),
        ('WORK_IN_PROGRESS', 'Work In Progress'),
        ('FINISHED_GOOD', 'Finished Good'),
    ]

    sku = models.CharField(max_length=50, unique=True)
    name = models.CharField(max_length=200)
    category = models.ForeignKey(
        Category,
        on_delete=models.RESTRICT,
        related_name='products'
    )
    type = models.CharField(max_length=30, choices=TYPE_CHOICES)
    unit_of_measure = models.CharField(max_length=20, help_text="e.g. PCS, KG, METER, SQFT, LITER")
    minimum_stock_level = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    reorder_quantity = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    unit_cost = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00')
    )
    unit_price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00')
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'inventory_product'
        verbose_name = 'Product'
        verbose_name_plural = 'Products'
        ordering = ['sku']
        indexes = [
            models.Index(fields=['type']),
            models.Index(fields=['category']),
            models.Index(fields=['sku']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(minimum_stock_level__gte=0),
                name='chk_product_min_stock_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(reorder_quantity__gte=0),
                name='chk_product_reorder_qty_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(unit_cost__gte=0),
                name='chk_product_unit_cost_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(unit_price__gte=0),
                name='chk_product_unit_price_non_negative'
            ),
        ]

    def __str__(self):
        return f"[{self.sku}] {self.name}"


class Warehouse(models.Model):
    """Physical storage facilities and zones."""
    TYPE_CHOICES = [
        ('RAW_MATERIALS', 'Raw Materials Warehouse'),
        ('FINISHED_GOODS', 'Finished Goods Warehouse'),
        ('SCRAP', 'Scrap & Waste Warehouse'),
        ('GENERAL', 'General Storage'),
    ]

    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=150)
    location = models.CharField(max_length=255)
    warehouse_type = models.CharField(max_length=30, choices=TYPE_CHOICES)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'inventory_warehouse'
        verbose_name = 'Warehouse'
        verbose_name_plural = 'Warehouses'
        ordering = ['code']

    def __str__(self):
        return f"{self.name} ({self.code})"


class Stock(models.Model):
    """
    Current balance per product per warehouse.
    Managed strictly via centralized inventory services with atomic locking.
    """
    product = models.ForeignKey(
        Product,
        on_delete=models.RESTRICT,
        related_name='stocks'
    )
    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.RESTRICT,
        related_name='stocks'
    )
    quantity_on_hand = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    quantity_reserved = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'inventory_stock'
        verbose_name = 'Stock Level'
        verbose_name_plural = 'Stock Levels'
        constraints = [
            models.UniqueConstraint(
                fields=['product', 'warehouse'],
                name='unique_product_warehouse_stock'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_on_hand__gte=0),
                name='chk_stock_qty_on_hand_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_reserved__gte=0),
                name='chk_stock_qty_reserved_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_on_hand__gte=models.F('quantity_reserved')),
                name='chk_stock_qty_on_hand_gte_reserved'
            ),
        ]
        indexes = [
            models.Index(fields=['product']),
            models.Index(fields=['warehouse']),
        ]

    def __str__(self):
        return f"{self.product.sku} @ {self.warehouse.code}: {self.quantity_on_hand} {self.product.unit_of_measure}"


class StockTransaction(models.Model):
    """
    Immutable ledger of every single stock movement in the system.
    """
    TYPE_CHOICES = [
        ('PURCHASE_RECEIPT', 'Purchase Receipt'),
        ('PRODUCTION_ISSUE', 'Production Issue'),
        ('PRODUCTION_RECEIPT', 'Production Receipt'),
        ('SALES_DISPATCH', 'Sales Dispatch'),
        ('ADJUSTMENT_IN', 'Adjustment In'),
        ('ADJUSTMENT_OUT', 'Adjustment Out'),
        ('SCRAP', 'Scrap'),
    ]

    DIRECTION_CHOICES = [
        ('IN', 'Inbound'),
        ('OUT', 'Outbound'),
    ]

    transaction_reference = models.CharField(max_length=64, unique=True)
    product = models.ForeignKey(
        Product,
        on_delete=models.RESTRICT,
        related_name='stock_transactions'
    )
    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.RESTRICT,
        related_name='stock_transactions'
    )
    transaction_type = models.CharField(max_length=40, choices=TYPE_CHOICES)
    quantity = models.DecimalField(max_digits=12, decimal_places=4)
    direction = models.CharField(max_length=3, choices=DIRECTION_CHOICES)
    balance_after = models.DecimalField(max_digits=12, decimal_places=4)
    unit_cost = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'))
    reference_document_type = models.CharField(max_length=50)
    reference_document_id = models.CharField(max_length=64)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='stock_transactions'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'inventory_stocktransaction'
        verbose_name = 'Stock Transaction'
        verbose_name_plural = 'Stock Transactions'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['product', 'warehouse']),
            models.Index(fields=['reference_document_type', 'reference_document_id']),
            models.Index(fields=['created_at']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity__gt=0),
                name='chk_stock_transaction_qty_positive'
            ),
            models.CheckConstraint(
                condition=models.Q(balance_after__gte=0),
                name='chk_stock_transaction_balance_after_non_negative'
            ),
        ]

    def __str__(self):
        return f"{self.transaction_reference} - {self.direction} {self.quantity} {self.product.sku} ({self.transaction_type})"

