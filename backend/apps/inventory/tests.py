from django.test import TestCase
from django.db.utils import IntegrityError
from decimal import Decimal
from apps.inventory.models import Category, Product, Warehouse, Stock, StockTransaction

class InventoryModelTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Wood', code='WD', description='Timber materials')
        self.warehouse = Warehouse.objects.create(
            code='WH-MAIN',
            name='Central Depot',
            location='Plant 1',
            warehouse_type='RAW_MATERIALS'
        )
        self.product = Product.objects.create(
            sku='WD-OAK-01',
            name='Solid Oak Board',
            category=self.category,
            type='RAW_MATERIAL',
            unit_of_measure='SQFT',
            minimum_stock_level=Decimal('10.0000'),
            reorder_quantity=Decimal('50.0000'),
            unit_cost=Decimal('15.50'),
            unit_price=Decimal('0.00')
        )

    def test_category_product_relationship(self):
        self.assertEqual(self.product.category, self.category)
        self.assertIn(self.product, self.category.products.all())

    def test_category_on_delete_restrict(self):
        with self.assertRaises(IntegrityError):
            self.category.delete()

    def test_stock_unique_product_warehouse(self):
        Stock.objects.create(
            product=self.product,
            warehouse=self.warehouse,
            quantity_on_hand=Decimal('100.0000'),
            quantity_reserved=Decimal('10.0000')
        )
        with self.assertRaises(IntegrityError):
            Stock.objects.create(
                product=self.product,
                warehouse=self.warehouse,
                quantity_on_hand=Decimal('50.0000')
            )

    def test_stock_cannot_have_negative_quantity(self):
        with self.assertRaises(IntegrityError):
            Stock.objects.create(
                product=self.product,
                warehouse=self.warehouse,
                quantity_on_hand=Decimal('-5.0000')
            )

    def test_stock_quantity_on_hand_must_be_gte_reserved(self):
        with self.assertRaises(IntegrityError):
            Stock.objects.create(
                product=self.product,
                warehouse=self.warehouse,
                quantity_on_hand=Decimal('20.0000'),
                quantity_reserved=Decimal('30.0000')
            )

    def test_stock_transaction_positive_quantity_constraint(self):
        with self.assertRaises(IntegrityError):
            StockTransaction.objects.create(
                transaction_reference='TXN-TEST-001',
                product=self.product,
                warehouse=self.warehouse,
                transaction_type='PURCHASE_RECEIPT',
                quantity=Decimal('-10.0000'),
                direction='IN',
                balance_after=Decimal('100.0000'),
                reference_document_type='PO',
                reference_document_id='PO-001'
            )

