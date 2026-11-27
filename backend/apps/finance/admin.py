from django.contrib import admin
from .models import Expense, StockAdjustment, StockAdjustmentItem, Notification

@admin.register(Expense)
class ExpenseAdmin(admin.ModelAdmin):
    list_display = ('voucher_number', 'category', 'amount', 'expense_date', 'recorded_by')
    list_filter = ('category', 'expense_date')
    search_fields = ('voucher_number', 'description')

class StockAdjustmentItemInline(admin.TabularInline):
    model = StockAdjustmentItem
    extra = 1

@admin.register(StockAdjustment)
class StockAdjustmentAdmin(admin.ModelAdmin):
    list_display = ('adjustment_number', 'warehouse', 'reason', 'status', 'requested_by', 'approved_by', 'created_at')
    list_filter = ('status', 'reason', 'warehouse')
    search_fields = ('adjustment_number', 'warehouse__name')
    inlines = [StockAdjustmentItemInline]

@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('recipient', 'title', 'level', 'is_read', 'created_at')
    list_filter = ('level', 'is_read', 'created_at')
    search_fields = ('recipient__username', 'title', 'message')

