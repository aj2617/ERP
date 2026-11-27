from django.contrib import admin
from .models import Customer, SalesOrder, SalesOrderItem, Delivery, DeliveryItem, Invoice, Payment

class SalesOrderItemInline(admin.TabularInline):
    model = SalesOrderItem
    extra = 1

@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ('customer_code', 'name', 'contact_person', 'email', 'phone', 'credit_limit', 'is_active')
    search_fields = ('customer_code', 'name', 'email')

@admin.register(SalesOrder)
class SalesOrderAdmin(admin.ModelAdmin):
    list_display = ('so_number', 'customer', 'order_date', 'status', 'total_amount', 'created_by')
    list_filter = ('status', 'order_date')
    search_fields = ('so_number', 'customer__name')
    inlines = [SalesOrderItemInline]

class DeliveryItemInline(admin.TabularInline):
    model = DeliveryItem
    extra = 1

@admin.register(Delivery)
class DeliveryAdmin(admin.ModelAdmin):
    list_display = ('delivery_number', 'sales_order', 'dispatch_warehouse', 'delivery_date', 'status', 'dispatched_by')
    list_filter = ('status', 'delivery_date', 'dispatch_warehouse')
    search_fields = ('delivery_number', 'sales_order__so_number')
    inlines = [DeliveryItemInline]

@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ('invoice_number', 'sales_order', 'customer', 'issue_date', 'due_date', 'total_amount', 'paid_amount', 'payment_status')
    list_filter = ('payment_status', 'issue_date')
    search_fields = ('invoice_number', 'customer__name', 'sales_order__so_number')

@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ('payment_reference', 'invoice', 'customer', 'payment_date', 'amount', 'payment_method')
    list_filter = ('payment_method', 'payment_date')
    search_fields = ('payment_reference', 'invoice__invoice_number', 'customer__name')

