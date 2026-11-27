from django.test import TestCase
from decimal import Decimal
from rest_framework.exceptions import ValidationError
from django.contrib.auth.models import User

from apps.inventory.models import Category, Product, Warehouse, Stock, StockTransaction
from apps.inventory.services import InventoryService

class InventoryServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='test_inv', password='PassWord123!')
        self.cat_raw = Category.objects.create(name='Raw Materials', code='RAW')
        self.cat_fin = Category.objects.create(name='Finished Furniture', code='FIN')

        self.raw_wood = Product.objects.create(
            sku='WD-OAK-01',
            name='Solid Oak Plank',
            category=self.cat_raw,
            type='RAW_MATERIAL',
            unit_of_measure='SQFT',
            minimum_stock_level=Decimal('100.0000'),
            unit_cost=Decimal('12.00'),
            unit_price=Decimal('0.00')
        )

        self.fin_table = Product.objects.create(
            sku='FURN-TAB-01',
            name='Oak Dining Table',
            category=self.cat_fin,
            type='FINISHED_GOOD',
            unit_of_measure='PCS',
            minimum_stock_level=Decimal('5.0000'),
            unit_cost=Decimal('250.00'),
            unit_price=Decimal('600.00')
        )

        self.wh_raw = Warehouse.objects.create(
            code='WH-RAW',
            name='Raw Yard',
            location='Floor 1',
            warehouse_type='RAW_MATERIALS'
        )

        self.wh_fin = Warehouse.objects.create(
            code='WH-FIN',
            name='Finished Depot',
            location='Floor 2',
            warehouse_type='FINISHED_GOODS'
        )

        self.wh_gen = Warehouse.objects.create(
            code='WH-GEN',
            name='General Storage',
            location='Floor 3',
            warehouse_type='GENERAL'
        )

    def test_warehouse_compatibility_validation(self):
        """Raw materials cannot be placed in finished goods warehouse."""
        with self.assertRaises(ValidationError) as ctx:
            InventoryService.add_stock(
                product=self.raw_wood,
                warehouse=self.wh_fin,
                quantity=Decimal('50.0000'),
                transaction_type='PURCHASE_RECEIPT',
                reference_doc_type='GRN',
                reference_doc_id='GRN-001'
            )
        self.assertIn("cannot store Raw Material", str(ctx.exception))

        # But can be placed in RAW_MATERIALS or GENERAL warehouse
        stock, txn = InventoryService.add_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('50.0000'),
            transaction_type='PURCHASE_RECEIPT',
            reference_doc_type='GRN',
            reference_doc_id='GRN-001'
        )
        self.assertEqual(stock.quantity_on_hand, Decimal('50.0000'))
        self.assertEqual(txn.direction, 'IN')
        self.assertEqual(txn.balance_after, Decimal('50.0000'))

    def test_atomic_stock_addition_and_ledger_generation(self):
        """Adding stock increments balance and logs StockTransaction."""
        stock, txn = InventoryService.add_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('100.0000'),
            transaction_type='PURCHASE_RECEIPT',
            reference_doc_type='GRN',
            reference_doc_id='GRN-101',
            unit_cost=Decimal('12.00'),
            user=self.user
        )
        self.assertEqual(stock.quantity_on_hand, Decimal('100.0000'))
        self.assertEqual(StockTransaction.objects.filter(reference_document_id='GRN-101').count(), 1)

        # Add more stock
        stock, txn2 = InventoryService.add_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('50.0000'),
            transaction_type='PURCHASE_RECEIPT',
            reference_doc_type='GRN',
            reference_doc_id='GRN-102',
            unit_cost=Decimal('12.00')
        )
        self.assertEqual(stock.quantity_on_hand, Decimal('150.0000'))
        self.assertEqual(txn2.balance_after, Decimal('150.0000'))

    def test_stock_deduction_and_negative_stock_prevention(self):
        """Deducting more stock than available must be rejected."""
        InventoryService.add_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('40.0000'),
            transaction_type='PURCHASE_RECEIPT',
            reference_doc_type='INIT',
            reference_doc_id='INIT-1'
        )

        # Deduct valid quantity
        stock, txn = InventoryService.deduct_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('15.0000'),
            transaction_type='PRODUCTION_ISSUE',
            reference_doc_type='WORK_ORDER',
            reference_doc_id='WO-001'
        )
        self.assertEqual(stock.quantity_on_hand, Decimal('25.0000'))
        self.assertEqual(txn.direction, 'OUT')
        self.assertEqual(txn.balance_after, Decimal('25.0000'))

        # Attempt to deduct more than available (25 available, request 30) -> ValidationError
        with self.assertRaises(ValidationError) as ctx:
            InventoryService.deduct_stock(
                product=self.raw_wood,
                warehouse=self.wh_raw,
                quantity=Decimal('30.0000'),
                transaction_type='PRODUCTION_ISSUE',
                reference_doc_type='WORK_ORDER',
                reference_doc_id='WO-002'
            )
        self.assertIn("Insufficient available stock", str(ctx.exception))
        stock.refresh_from_db()
        self.assertEqual(stock.quantity_on_hand, Decimal('25.0000'))

    def test_stock_reservation_and_release(self):
        """Reserved stock cannot be consumed by other operations."""
        InventoryService.add_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('100.0000'),
            transaction_type='PURCHASE_RECEIPT',
            reference_doc_type='INIT',
            reference_doc_id='INIT-1'
        )

        # Reserve 40
        stock = InventoryService.reserve_stock(self.raw_wood, self.wh_raw, Decimal('40.0000'))
        self.assertEqual(stock.quantity_reserved, Decimal('40.0000'))

        # Available is 60. Attempting to deduct 70 must fail
        with self.assertRaises(ValidationError):
            InventoryService.deduct_stock(
                product=self.raw_wood,
                warehouse=self.wh_raw,
                quantity=Decimal('70.0000'),
                transaction_type='PRODUCTION_ISSUE',
                reference_doc_type='WO',
                reference_doc_id='WO-003'
            )

        # Releasing 20 makes available 80
        stock = InventoryService.release_stock(self.raw_wood, self.wh_raw, Decimal('20.0000'))
        self.assertEqual(stock.quantity_reserved, Decimal('20.0000'))

        # Now deducting 70 succeeds
        stock, _ = InventoryService.deduct_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('70.0000'),
            transaction_type='PRODUCTION_ISSUE',
            reference_doc_type='WO',
            reference_doc_id='WO-004'
        )
        self.assertEqual(stock.quantity_on_hand, Decimal('30.0000'))

    def test_low_stock_alerts_query(self):
        """Products at or below minimum_stock_level are surfaced."""
        # raw_wood min stock is 100. Current is 0 -> should be in low stock
        low_stock = list(InventoryService.get_low_stock_products())
        self.assertIn(self.raw_wood, low_stock)

        # Add 150 stock (exceeds min 100)
        InventoryService.add_stock(
            product=self.raw_wood,
            warehouse=self.wh_raw,
            quantity=Decimal('150.0000'),
            transaction_type='PURCHASE_RECEIPT',
            reference_doc_type='PO',
            reference_doc_id='PO-1'
        )
        low_stock_after = list(InventoryService.get_low_stock_products())
        self.assertNotIn(self.raw_wood, low_stock_after)

