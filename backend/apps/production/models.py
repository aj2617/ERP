from django.db import models
from django.contrib.auth.models import User
from decimal import Decimal

class BillOfMaterial(models.Model):
    """BOM formula defining raw materials needed for manufactured items."""
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='boms'
    )
    bom_code = models.CharField(max_length=50, unique=True)
    version = models.CharField(max_length=20, default='v1.0')
    is_active = models.BooleanField(default=True)
    notes = models.TextField(blank=True, null=True)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_boms'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'production_billofmaterial'
        verbose_name = 'Bill of Material'
        verbose_name_plural = 'Bills of Materials'
        ordering = ['bom_code']
        constraints = [
            models.UniqueConstraint(
                fields=['product', 'version'],
                name='unique_product_bom_version'
            )
        ]

    def __str__(self):
        return f"{self.bom_code} - {self.product.name} ({self.version})"


class BOMItem(models.Model):
    """Component ingredient and quantity required to produce 1 unit of product."""
    bom = models.ForeignKey(
        BillOfMaterial,
        on_delete=models.CASCADE,
        related_name='items'
    )
    raw_material = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='used_in_boms'
    )
    quantity_required = models.DecimalField(max_digits=12, decimal_places=4)
    scrap_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00')
    )

    class Meta:
        db_table = 'production_bomitem'
        verbose_name = 'BOM Item'
        verbose_name_plural = 'BOM Items'
        constraints = [
            models.UniqueConstraint(
                fields=['bom', 'raw_material'],
                name='unique_bom_raw_material'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_required__gt=0),
                name='chk_bom_item_qty_required_positive'
            ),
            models.CheckConstraint(
                condition=models.Q(scrap_percentage__gte=0) & models.Q(scrap_percentage__lte=100),
                name='chk_bom_item_scrap_percentage_range'
            ),
        ]

    def __str__(self):
        return f"{self.bom.bom_code} -> {self.raw_material.sku}: {self.quantity_required}"


class ProductionOrder(models.Model):
    """Manufacturing work order moving through assembly, consumption, and QC."""
    STATUS_CHOICES = [
        ('PLANNED', 'Planned'),
        ('RELEASED', 'Released'),
        ('IN_PROGRESS', 'In Progress'),
        ('QUALITY_CHECK', 'Quality Check'),
        ('COMPLETED', 'Completed'),
        ('CANCELLED', 'Cancelled'),
    ]

    order_number = models.CharField(max_length=50, unique=True)
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='production_orders'
    )
    bom = models.ForeignKey(
        BillOfMaterial,
        on_delete=models.RESTRICT,
        related_name='production_orders'
    )
    target_quantity = models.DecimalField(max_digits=12, decimal_places=4)
    produced_quantity = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='PLANNED')
    start_date = models.DateField(blank=True, null=True)
    completion_date = models.DateField(blank=True, null=True)
    target_warehouse = models.ForeignKey(
        'inventory.Warehouse',
        on_delete=models.RESTRICT,
        related_name='production_orders'
    )
    sales_order = models.ForeignKey(
        'sales.SalesOrder',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='production_orders'
    )
    assigned_to = models.ForeignKey(
        'accounts.Employee',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assigned_production_orders'
    )
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_production_orders'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'production_productionorder'
        verbose_name = 'Production Order'
        verbose_name_plural = 'Production Orders'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['product']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(target_quantity__gt=0),
                name='chk_production_order_target_qty_positive'
            ),
            models.CheckConstraint(
                condition=models.Q(produced_quantity__gte=0),
                name='chk_production_order_produced_qty_non_negative'
            ),
        ]

    def __str__(self):
        return f"{self.order_number} - {self.product.name} ({self.status})"


class MaterialConsumption(models.Model):
    """Raw materials formally issued from warehouse stock into a production order."""
    production_order = models.ForeignKey(
        ProductionOrder,
        on_delete=models.RESTRICT,
        related_name='consumptions'
    )
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.RESTRICT,
        related_name='material_consumptions'
    )
    warehouse = models.ForeignKey(
        'inventory.Warehouse',
        on_delete=models.RESTRICT,
        related_name='material_consumptions'
    )
    quantity_consumed = models.DecimalField(max_digits=12, decimal_places=4)
    issued_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='issued_consumptions'
    )
    issued_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'production_materialconsumption'
        verbose_name = 'Material Consumption'
        verbose_name_plural = 'Material Consumptions'
        ordering = ['-issued_at']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity_consumed__gt=0),
                name='chk_consumption_qty_positive'
            )
        ]

    def __str__(self):
        return f"{self.production_order.order_number} consumed {self.quantity_consumed} {self.product.sku}"


class ProductionOutput(models.Model):
    """Physical manufactured output coming off the line awaiting/clearing quality check."""
    production_order = models.ForeignKey(
        ProductionOrder,
        on_delete=models.RESTRICT,
        related_name='outputs'
    )
    quantity_produced = models.DecimalField(max_digits=12, decimal_places=4)
    batch_number = models.CharField(max_length=50)
    production_date = models.DateField()
    logged_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='logged_outputs'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'production_productionoutput'
        verbose_name = 'Production Output'
        verbose_name_plural = 'Production Outputs'
        ordering = ['-created_at']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity_produced__gt=0),
                name='chk_output_qty_positive'
            )
        ]

    def __str__(self):
        return f"{self.production_order.order_number} output {self.quantity_produced} (Batch: {self.batch_number})"


class QualityCheck(models.Model):
    """Quality inspection verification before moving output into finished goods stock."""
    RESULT_CHOICES = [
        ('PASSED', 'Passed'),
        ('FAILED', 'Failed'),
        ('PARTIALLY_PASSED', 'Partially Passed'),
    ]

    production_order = models.ForeignKey(
        ProductionOrder,
        on_delete=models.RESTRICT,
        related_name='quality_checks'
    )
    output_batch = models.ForeignKey(
        ProductionOutput,
        on_delete=models.RESTRICT,
        related_name='quality_checks'
    )
    inspection_date = models.DateTimeField(auto_now_add=True)
    quantity_inspected = models.DecimalField(max_digits=12, decimal_places=4)
    quantity_passed = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    quantity_failed = models.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=Decimal('0.0000')
    )
    result = models.CharField(max_length=20, choices=RESULT_CHOICES)
    failure_reason = models.TextField(blank=True, null=True)
    inspector = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='inspected_checks'
    )

    class Meta:
        db_table = 'production_qualitycheck'
        verbose_name = 'Quality Check'
        verbose_name_plural = 'Quality Checks'
        ordering = ['-inspection_date']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity_inspected__gt=0),
                name='chk_qc_inspected_qty_positive'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_passed__gte=0),
                name='chk_qc_passed_qty_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_failed__gte=0),
                name='chk_qc_failed_qty_non_negative'
            ),
        ]

    def __str__(self):
        return f"QC for {self.production_order.order_number}: {self.result} (Pass: {self.quantity_passed}, Fail: {self.quantity_failed})"

