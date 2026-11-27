from django.test import TestCase
from django.contrib.auth.models import User, Group
from rest_framework.test import APIClient
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken, AccessToken
from decimal import Decimal
from datetime import timedelta, date
import time

from apps.accounts.models import Employee, ActivityLog
from apps.inventory.models import Category, Product, Warehouse, Stock
from apps.finance.models import Expense, Notification

class SecurityAndAuthenticationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Create Role Groups
        self.admin_group = Group.objects.create(name='Admin')
        self.mgr_group = Group.objects.create(name='Manager')
        self.inv_group = Group.objects.create(name='Inventory Staff')
        self.pur_group = Group.objects.create(name='Purchase Staff')
        self.prod_group = Group.objects.create(name='Production Staff')
        self.sales_group = Group.objects.create(name='Sales Staff')

        # Create Users
        self.admin_user = User.objects.create_user(
            username='admin_test', email='admin@test.com', password='StrongPass123!', is_staff=True, is_superuser=True
        )
        self.admin_user.groups.add(self.admin_group)
        Employee.objects.create(user=self.admin_user, department='Management')

        self.mgr_user = User.objects.create_user(
            username='mgr_test', email='mgr@test.com', password='StrongPass123!'
        )
        self.mgr_user.groups.add(self.mgr_group)
        Employee.objects.create(user=self.mgr_user, department='Operations')

        self.sales_user = User.objects.create_user(
            username='sales_test', email='sales@test.com', password='StrongPass123!'
        )
        self.sales_user.groups.add(self.sales_group)
        Employee.objects.create(user=self.sales_user, department='Sales')

        self.prod_user = User.objects.create_user(
            username='prod_test', email='prod@test.com', password='StrongPass123!'
        )
        self.prod_user.groups.add(self.prod_group)
        Employee.objects.create(user=self.prod_user, department='Assembly')

        self.inv_user = User.objects.create_user(
            username='inv_test', email='inv@test.com', password='StrongPass123!'
        )
        self.inv_user.groups.add(self.inv_group)
        Employee.objects.create(user=self.inv_user, department='Warehouse')

        # Inventory baseline
        self.category = Category.objects.create(name='Lumber', code='LBR')
        self.product = Product.objects.create(
            sku='OAK-01',
            name='Solid Oak Plank',
            category=self.category,
            type='RAW_MATERIAL',
            unit_of_measure='SQFT',
            unit_cost=Decimal('10.00'),
            unit_price=Decimal('0.00')
        )
        self.warehouse = Warehouse.objects.create(
            code='WH-01',
            name='Central Depot',
            location='Bay A',
            warehouse_type='RAW_MATERIALS'
        )

    def get_jwt_header(self, user):
        refresh = RefreshToken.for_user(user)
        return {'HTTP_AUTHORIZATION': f'Bearer {str(refresh.access_token)}'}

    # 1. Unauthorized Access Tests
    def test_unauthenticated_request_rejected(self):
        """Unauthenticated requests must be rejected with 401 Unauthorized."""
        response = self.client.get('/api/v1/auth/me/')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(response.data['success'])

        response2 = self.client.get('/api/v1/users/')
        self.assertEqual(response2.status_code, status.HTTP_401_UNAUTHORIZED)

        response3 = self.client.get('/api/v1/inventory/products/')
        self.assertEqual(response3.status_code, status.HTTP_401_UNAUTHORIZED)

    # 2. Login & Token Lifecycle Tests
    def test_login_success_and_jwt_generation(self):
        """Valid credentials return access and refresh tokens and user profile."""
        response = self.client.post('/api/v1/auth/login/', {
            'username': 'admin_test',
            'password': 'StrongPass123!'
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['success'])
        self.assertIn('access', response.data['data'])
        self.assertIn('refresh', response.data['data'])
        self.assertEqual(response.data['data']['user']['username'], 'admin_test')

        # Check that login audit log was recorded
        log_exists = ActivityLog.objects.filter(
            employee=self.admin_user,
            action='LOGIN'
        ).exists()
        self.assertTrue(log_exists)

    def test_login_invalid_credentials_safely_rejected(self):
        """Invalid passwords must be safely rejected without leaking information."""
        response = self.client.post('/api/v1/auth/login/', {
            'username': 'admin_test',
            'password': 'WrongPassword999!'
        })
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data['success'])

    def test_expired_token_rejected(self):
        """Expired JWT tokens must be rejected."""
        refresh = RefreshToken.for_user(self.admin_user)
        token = refresh.access_token
        # Set token lifetime into the past
        token.set_exp(lifetime=-timedelta(minutes=1))
        
        response = self.client.get('/api/v1/auth/me/', HTTP_AUTHORIZATION=f'Bearer {str(token)}')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_blacklists_refresh_token(self):
        """Logging out must blacklist the refresh token preventing reuse."""
        refresh = RefreshToken.for_user(self.admin_user)
        refresh_str = str(refresh)
        auth_header = {'HTTP_AUTHORIZATION': f'Bearer {str(refresh.access_token)}'}

        # Logout with refresh token
        logout_resp = self.client.post('/api/v1/auth/logout/', {'refresh': refresh_str}, **auth_header)
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)

        # Attempt to refresh token using the blacklisted token
        refresh_resp = self.client.post('/api/v1/auth/refresh/', {'refresh': refresh_str})
        self.assertEqual(refresh_resp.status_code, status.HTTP_401_UNAUTHORIZED)

    # 3. RBAC Domain Permissions: Sales Staff cannot modify inventory
    def test_sales_staff_cannot_modify_inventory(self):
        """Sales Staff can view products, but cannot create, update, or delete products."""
        auth_header = self.get_jwt_header(self.sales_user)

        # Safe read is permitted
        read_resp = self.client.get('/api/v1/inventory/products/', **auth_header)
        self.assertEqual(read_resp.status_code, status.HTTP_200_OK)

        # Unsafe create is forbidden
        create_resp = self.client.post('/api/v1/inventory/products/', {
            'sku': 'ILLEGAL-01',
            'name': 'Unauthorized Product',
            'category': self.category.id,
            'type': 'FINISHED_GOOD',
            'unit_of_measure': 'PCS',
            'unit_cost': '50.00',
            'unit_price': '100.00'
        }, **auth_header)
        self.assertEqual(create_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Inventory Staff CAN create product
        inv_header = self.get_jwt_header(self.inv_user)
        inv_create_resp = self.client.post('/api/v1/inventory/products/', {
            'sku': 'LEGAL-INV-01',
            'name': 'Authorized Product',
            'category': self.category.id,
            'type': 'RAW_MATERIAL',
            'unit_of_measure': 'PCS',
            'unit_cost': '20.00',
            'unit_price': '0.00'
        }, **inv_header)
        self.assertEqual(inv_create_resp.status_code, status.HTTP_201_CREATED)

    # 4. RBAC Domain Permissions: Production Staff cannot approve/create financial transactions
    def test_production_staff_cannot_create_financial_expenses(self):
        """Production Staff cannot create expenses or financial vouchers."""
        prod_header = self.get_jwt_header(self.prod_user)

        expense_payload = {
            'voucher_number': 'EXP-ILLEGAL-01',
            'category': 'UTILITY',
            'amount': '500.00',
            'expense_date': str(date.today()),
            'description': 'Production staff attempting financial record'
        }
        prod_resp = self.client.post('/api/v1/finance/expenses/', expense_payload, **prod_header)
        self.assertEqual(prod_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Manager CAN create financial expense
        mgr_header = self.get_jwt_header(self.mgr_user)
        mgr_resp = self.client.post('/api/v1/finance/expenses/', {
            'voucher_number': 'EXP-LEGAL-01',
            'category': 'RENT',
            'amount': '2500.00',
            'expense_date': str(date.today()),
            'description': 'Authorized plant rent expense'
        }, **mgr_header)
        self.assertEqual(mgr_resp.status_code, status.HTTP_201_CREATED)

    # 5. IDOR & Object-Level Authorization Protection
    def test_user_cannot_access_unauthorized_resources_by_id(self):
        """Users cannot access or modify another employee's profile by changing the ID in the URL."""
        sales_emp = self.sales_user.employee
        prod_emp = self.prod_user.employee

        sales_header = self.get_jwt_header(self.sales_user)

        # Sales staff viewing own profile -> 200 OK
        own_resp = self.client.get(f'/api/v1/employees/{sales_emp.id}/', **sales_header)
        self.assertEqual(own_resp.status_code, status.HTTP_200_OK)

        # Sales staff attempting to view Production staff's profile via direct ID -> 404/403
        idor_resp = self.client.get(f'/api/v1/employees/{prod_emp.id}/', **sales_header)
        self.assertIn(idor_resp.status_code, [status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND])

        # Admin CAN view any employee profile
        admin_header = self.get_jwt_header(self.admin_user)
        admin_resp = self.client.get(f'/api/v1/employees/{prod_emp.id}/', **admin_header)
        self.assertEqual(admin_resp.status_code, status.HTTP_200_OK)

    # 6. Admin User Management CRUD
    def test_non_admin_cannot_manage_users(self):
        """Only Admin can perform User CRUD."""
        mgr_header = self.get_jwt_header(self.mgr_user)

        # Manager attempting to create a user -> 403 Forbidden
        resp = self.client.post('/api/v1/users/', {
            'username': 'new_clerk',
            'email': 'clerk@test.com',
            'password': 'PassWord123!'
        }, **mgr_header)
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

        # Admin creates user -> 201 Created
        admin_header = self.get_jwt_header(self.admin_user)
        admin_resp = self.client.post('/api/v1/users/', {
            'username': 'new_clerk',
            'email': 'clerk@test.com',
            'password': 'PassWord123!',
            'roles': ['Inventory Staff'],
            'department': 'Shipping',
            'phone': '+1-555-4321'
        }, **admin_header)
        self.assertEqual(admin_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(User.objects.filter(username='new_clerk').exists())
        self.assertTrue(User.objects.get(username='new_clerk').groups.filter(name='Inventory Staff').exists())

