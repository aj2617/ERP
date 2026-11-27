from django.test import TestCase
from django.contrib.auth.models import User
from django.db.utils import IntegrityError
from decimal import Decimal
from datetime import date
from apps.inventory.models import Category, Product, Warehouse
from apps.finance.models import Expense, StockAdjustment, StockAdjustmentItem, Notification

class FinanceModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='finuser', password='Password123!')
        self.warehouse = Warehouse.objects.create(
            code='WH-AUDIT',
            name='Audit Warehouse',
            location='Floor 2',
            warehouse_type='GENERAL'
        )
        self.category = Category.objects.create(name='Paints', code='PNT')
        self.product = Product.objects.create(
            sku='PNT-01',
            name='White Primer',
            category=self.category,
            type='RAW_MATERIAL',
            unit_of_measure='LITER',
            unit_cost=Decimal('12.00')
        )

    def test_expense_positive_amount(self):
        with self.assertRaises(IntegrityError):
            Expense.objects.create(
                voucher_number='EXP-0001',
                category='UTILITY',
                amount=Decimal('-100.00'),
                expense_date=date.today(),
                description='Invalid negative expense'
            )

    def test_stock_adjustment_item_unique_product(self):
        adj = StockAdjustment.objects.create(
            adjustment_number='ADJ-0001',
            warehouse=self.warehouse,
            reason='ANNUAL_AUDIT'
        )
        StockAdjustmentItem.objects.create(
            stock_adjustment=adj,
            product=self.product,
            system_quantity=Decimal('50.0000'),
            physical_quantity=Decimal('48.0000'),
            difference_quantity=Decimal('-2.0000')
        )
        with self.assertRaises(IntegrityError):
            StockAdjustmentItem.objects.create(
                stock_adjustment=adj,
                product=self.product,
                system_quantity=Decimal('50.0000'),
                physical_quantity=Decimal('45.0000'),
                difference_quantity=Decimal('-5.0000')
            )

    def test_notification_creation(self):
        notif = Notification.objects.create(
            recipient=self.user,
            title='Low Stock Warning',
            message='Oak timber is below minimum stock level.',
            level='WARNING'
        )
        self.assertFalse(notif.is_read)
        self.assertEqual(notif.recipient.username, 'finuser')

