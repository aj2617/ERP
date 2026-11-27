from rest_framework import permissions

class HasGroupPermission(permissions.BasePermission):
    """
    Base permission to check if user belongs to specific Django Group(s).
    Superusers bypass group checks.
    """
    required_groups = []

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.user.is_superuser:
            return True
        user_groups = request.user.groups.values_list('name', flat=True)
        return any(group in user_groups for group in self.required_groups)


class IsAdminRole(permissions.BasePermission):
    """Strictly Admin role or superuser."""
    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and 
            (request.user.is_superuser or request.user.groups.filter(name='Admin').exists())
        )


class IsManagerRole(permissions.BasePermission):
    """Admin or Manager roles."""
    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and 
            (request.user.is_superuser or request.user.groups.filter(name__in=['Admin', 'Manager']).exists())
        )


class IsInventoryStaffRole(permissions.BasePermission):
    """Admin, Manager, or Inventory Staff."""
    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and 
            (request.user.is_superuser or request.user.groups.filter(name__in=['Admin', 'Manager', 'Inventory Staff']).exists())
        )


class IsPurchaseStaffRole(permissions.BasePermission):
    """Admin, Manager, or Purchase Staff."""
    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and 
            (request.user.is_superuser or request.user.groups.filter(name__in=['Admin', 'Manager', 'Purchase Staff']).exists())
        )


class IsProductionStaffRole(permissions.BasePermission):
    """Admin, Manager, or Production Staff."""
    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and 
            (request.user.is_superuser or request.user.groups.filter(name__in=['Admin', 'Manager', 'Production Staff']).exists())
        )


class IsSalesStaffRole(permissions.BasePermission):
    """Admin, Manager, or Sales Staff."""
    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and 
            (request.user.is_superuser or request.user.groups.filter(name__in=['Admin', 'Manager', 'Sales Staff']).exists())
        )


class CanManageInventory(permissions.BasePermission):
    """
    Read access permitted for authenticated staff.
    Write/modify access permitted exclusively for Admin, Manager, and Inventory Staff.
    Explicitly blocks Sales Staff, Production Staff, and Purchase Staff from modifying stock directly.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(
            request.user.is_superuser or 
            request.user.groups.filter(name__in=['Admin', 'Manager', 'Inventory Staff']).exists()
        )


class CanManageFinancialTransactions(permissions.BasePermission):
    """
    Financial operations (expenses, approving supplier payments, invoice write-offs)
    strictly require Admin or Manager permissions.
    Production and Sales staff cannot perform financial operations.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            # Sales staff can read invoices for billing inquiries
            return bool(
                request.user.is_superuser or
                request.user.groups.filter(name__in=['Admin', 'Manager', 'Sales Staff']).exists()
            )
        return bool(
            request.user.is_superuser or 
            request.user.groups.filter(name__in=['Admin', 'Manager']).exists()
        )


class CanManageProcurement(permissions.BasePermission):
    """
    Purchase Order drafting and Supplier management:
    Read: Authenticated staff.
    Write: Purchase Staff, Manager, Admin.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(
            request.user.is_superuser or
            request.user.groups.filter(name__in=['Admin', 'Manager', 'Purchase Staff']).exists()
        )


class CanReceiveGoods(permissions.BasePermission):
    """
    Goods Receipt (GRN) verification and warehouse intake:
    Read: Authenticated staff.
    Intake creation & processing: Inventory Staff, Manager, Admin.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(
            request.user.is_superuser or
            request.user.groups.filter(name__in=['Admin', 'Manager', 'Inventory Staff']).exists()
        )


class CanManageProduction(permissions.BasePermission):
    """
    Production planning, BOM authoring, material issue, and QC operations:
    Read: Authenticated staff.
    Write/Execute: Production Staff, Manager, Admin.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(
            request.user.is_superuser or
            request.user.groups.filter(name__in=['Admin', 'Manager', 'Production Staff']).exists()
        )


class CanManageSales(permissions.BasePermission):
    """
    Customer management, Sales Orders, Deliveries, and Invoicing:
    Read: Authenticated staff.
    Write: Sales Staff, Manager, Admin.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(
            request.user.is_superuser or
            request.user.groups.filter(name__in=['Admin', 'Manager', 'Sales Staff']).exists()
        )


class IsOwnerOrAdminManager(permissions.BasePermission):
    """
    Object-level authorization:
    Grants access if the requesting user is the object owner/target, or an Admin/Manager.
    Protects against Insecure Direct Object References (IDOR).
    """
    def has_object_permission(self, request, view, obj):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.user.is_superuser or request.user.groups.filter(name__in=['Admin', 'Manager']).exists():
            return True
        
        # Check standard user reference patterns
        if hasattr(obj, 'user') and obj.user == request.user:
            return True
        if hasattr(obj, 'recipient') and obj.recipient == request.user:
            return True
        if hasattr(obj, 'employee') and obj.employee == request.user:
            return True
        if obj == request.user:
            return True
            
        return False
