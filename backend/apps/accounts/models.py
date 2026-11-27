from django.db import models
from django.contrib.auth.models import User

class Employee(models.Model):
    """
    Employee profile linked to Django's built-in User.
    User model provides authentication, credentials, email, and Django Groups for RBAC.
    """
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='employee',
        help_text="Underlying Django auth user record"
    )
    phone = models.CharField(max_length=20, blank=True, null=True)
    department = models.CharField(max_length=100, blank=True, null=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'accounts_employee'
        verbose_name = 'Employee'
        verbose_name_plural = 'Employees'
        ordering = ['user__username']

    def __str__(self):
        return f"{self.user.get_full_name() or self.user.username} ({self.department or 'General'})"


class ActivityLog(models.Model):
    """
    Immutable audit trail recording significant business and data mutations.
    """
    ACTION_CHOICES = [
        ('CREATE', 'Create'),
        ('UPDATE', 'Update'),
        ('DELETE', 'Delete'),
        ('STATUS_CHANGE', 'Status Change'),
        ('STOCK_ADJUST', 'Stock Adjustment'),
        ('LOGIN', 'User Login'),
    ]

    MODULE_CHOICES = [
        ('ACCOUNTS', 'Accounts'),
        ('INVENTORY', 'Inventory'),
        ('PROCUREMENT', 'Procurement'),
        ('PRODUCTION', 'Production'),
        ('SALES', 'Sales'),
        ('FINANCE', 'Finance'),
    ]

    employee = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='activity_logs',
        help_text="User who initiated this action"
    )
    action = models.CharField(max_length=50, choices=ACTION_CHOICES)
    module = models.CharField(max_length=50, choices=MODULE_CHOICES)
    entity_name = models.CharField(max_length=100)
    entity_id = models.CharField(max_length=64)
    description = models.TextField()
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True, null=True)
    payload_snapshot = models.JSONField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'accounts_activitylog'
        verbose_name = 'Activity Log'
        verbose_name_plural = 'Activity Logs'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['module', 'action']),
            models.Index(fields=['entity_name', 'entity_id']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"[{self.created_at:%Y-%m-%d %H:%M}] {self.module} - {self.action} on {self.entity_name} #{self.entity_id}"

