from django.contrib import admin
from .models import Employee, ActivityLog

@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ('user', 'department', 'phone', 'is_active', 'created_at')
    list_filter = ('department', 'is_active')
    search_fields = ('user__username', 'user__first_name', 'user__last_name', 'user__email', 'department')

@admin.register(ActivityLog)
class ActivityLogAdmin(admin.ModelAdmin):
    list_display = ('created_at', 'employee', 'module', 'action', 'entity_name', 'entity_id')
    list_filter = ('module', 'action', 'created_at')
    search_fields = ('entity_name', 'entity_id', 'description', 'employee__username')
    readonly_fields = ('created_at',)

