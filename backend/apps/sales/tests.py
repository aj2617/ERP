from django.test import TestCase
from django.db.utils import IntegrityError
from decimal import Decimal
from datetime import date
from apps.inventory.models import Category, Product, Warehouse
from apps.sales.models import Customer, SalesOrder, SalesOrderItem, Invoice

class SalesModelTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Furniture', code='FURN')
        self.product = Product.objects.create(
            sku='DESK-01',
            name='Office Desk',
            category=self.category,
            type='FINISHED_GOOD',
            unit_of_measure='PCS',
            unit_cost=Decimal('100.00'),
            unit_price=Decimal('250.00')
        )
        self.customer = Customer.objects.create(
            customer_code='CUST-001',
            name='Acme Corp',
            email='orders@acme.com',
            phone='+1-555-9876',
            billing_address='100 Acme Way',
            shipping_address='100 Acme Way',
            credit_limit=Decimal('10000.00')
        )
        self.so = SalesOrder.objects.create(
            so_number='SO-2026-0001',
            customer=self.customer,
            order_date=date.today(),
            total_amount=Decimal('500.00')
        )

    def test_sales_order_item_delivered_lte_ordered(self):
        with self.assertRaises(IntegrityError):
            SalesOrderItem.objects.create(
                sales_order=self.so,
                product=self.product,
                quantity_ordered=Decimal('2.0000'),
                quantity_delivered=Decimal('3.0000'),
                unit_price=Decimal('250.00'),
                subtotal=Decimal('500.00')
            )

    def test_invoice_paid_amount_lte_total_amount(self):
        with self.assertRaises(IntegrityError):
            Invoice.objects.create(
                invoice_number='INV-2026-0001',
                sales_order=self.so,
                customer=self.customer,
                issue_date=date.today(),
                due_date=date.today(),
                subtotal=Decimal('500.00'),
                tax_amount=Decimal('50.00'),
                total_amount=Decimal('550.00'),
                paid_amount=Decimal('600.00')  # Invalid > total_amount
            )

