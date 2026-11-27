from django.test import TestCase
from django.contrib.auth.models import User, Group
from django.db.utils import IntegrityError
from apps.accounts.models import Employee, ActivityLog

class AccountsModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='johndoe',
            email='john@example.com',
            password='Password123!',
            first_name='John',
            last_name='Doe'
        )
        self.group = Group.objects.create(name='Inventory Staff')
        self.user.groups.add(self.group)

    def test_employee_creation_and_relationship(self):
        emp = Employee.objects.create(
            user=self.user,
            phone='+1234567890',
            department='Warehouse Operations',
            is_active=True
        )
        self.assertEqual(emp.user.username, 'johndoe')
        self.assertEqual(self.user.employee.department, 'Warehouse Operations')
        self.assertTrue(self.user.groups.filter(name='Inventory Staff').exists())

    def test_employee_cascade_on_user_delete(self):
        emp = Employee.objects.create(user=self.user, department='Production')
        self.user.delete()
        self.assertFalse(Employee.objects.filter(id=emp.id).exists())

    def test_activity_log_on_delete_set_null(self):
        log = ActivityLog.objects.create(
            employee=self.user,
            action='CREATE',
            module='INVENTORY',
            entity_name='Product',
            entity_id='1',
            description='Created oak wood product'
        )
        self.user.delete()
        log.refresh_from_db()
        self.assertIsNone(log.employee)
        self.assertEqual(log.action, 'CREATE')

