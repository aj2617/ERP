from django.contrib import admin
from .models import BillOfMaterial, BOMItem, ProductionOrder, MaterialConsumption, ProductionOutput, QualityCheck

class BOMItemInline(admin.TabularInline):
    model = BOMItem
    extra = 1

@admin.register(BillOfMaterial)
class BillOfMaterialAdmin(admin.ModelAdmin):
    list_display = ('bom_code', 'product', 'version', 'is_active', 'created_at')
    list_filter = ('is_active', 'version')
    search_fields = ('bom_code', 'product__sku', 'product__name')
    inlines = [BOMItemInline]

class MaterialConsumptionInline(admin.TabularInline):
    model = MaterialConsumption
    extra = 0
    readonly_fields = ('issued_at',)

class ProductionOutputInline(admin.TabularInline):
    model = ProductionOutput
    extra = 0
    readonly_fields = ('created_at',)

@admin.register(ProductionOrder)
class ProductionOrderAdmin(admin.ModelAdmin):
    list_display = ('order_number', 'product', 'target_quantity', 'produced_quantity', 'status', 'start_date', 'target_warehouse')
    list_filter = ('status', 'target_warehouse')
    search_fields = ('order_number', 'product__name')
    inlines = [MaterialConsumptionInline, ProductionOutputInline]

@admin.register(QualityCheck)
class QualityCheckAdmin(admin.ModelAdmin):
    list_display = ('production_order', 'result', 'quantity_inspected', 'quantity_passed', 'quantity_failed', 'inspection_date')
    list_filter = ('result', 'inspection_date')
    search_fields = ('production_order__order_number',)

