from django.contrib import admin
from .models import Category, Product, Warehouse, Stock, StockTransaction

@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('name', 'code', 'created_at')
    search_fields = ('name', 'code')

@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('sku', 'name', 'category', 'type', 'unit_of_measure', 'unit_price', 'is_active')
    list_filter = ('type', 'category', 'is_active')
    search_fields = ('sku', 'name')

@admin.register(Warehouse)
class WarehouseAdmin(admin.ModelAdmin):
    list_display = ('code', 'name', 'warehouse_type', 'location', 'is_active')
    list_filter = ('warehouse_type', 'is_active')
    search_fields = ('code', 'name')

@admin.register(Stock)
class StockAdmin(admin.ModelAdmin):
    list_display = ('product', 'warehouse', 'quantity_on_hand', 'quantity_reserved', 'updated_at')
    list_filter = ('warehouse',)
    search_fields = ('product__sku', 'product__name', 'warehouse__name')

@admin.register(StockTransaction)
class StockTransactionAdmin(admin.ModelAdmin):
    list_display = ('transaction_reference', 'product', 'warehouse', 'transaction_type', 'direction', 'quantity', 'balance_after', 'created_at')
    list_filter = ('transaction_type', 'direction', 'warehouse')
    search_fields = ('transaction_reference', 'product__sku', 'reference_document_id')
    readonly_fields = ('created_at',)

