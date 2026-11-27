from django.test import TestCase
from django.db.utils import IntegrityError
from decimal import Decimal
from datetime import date
from apps.inventory.models import Category, Product, Warehouse
from apps.procurement.models import Supplier, PurchaseOrder, PurchaseOrderItem, SupplierPayment

class ProcurementModelTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Hardware', code='HDW')
        self.product = Product.objects.create(
            sku='HDW-SCR-01',
            name='Steel Screw',
            category=self.category,
            type='RAW_MATERIAL',
            unit_of_measure='PCS',
            unit_cost=Decimal('0.10'),
            unit_price=Decimal('0.00')
        )
        self.supplier = Supplier.objects.create(
            code='SUP-01',
            name='Apex Fasteners',
            email='sales@apex.com',
            phone='+1-555-1234',
            address='123 Industrial Way'
        )
        self.po = PurchaseOrder.objects.create(
            po_number='PO-2026-0001',
            supplier=self.supplier,
            order_date=date.today(),
            total_amount=Decimal('500.00')
        )

    def test_po_item_creation_and_cascade(self):
        item = PurchaseOrderItem.objects.create(
            purchase_order=self.po,
            product=self.product,
            quantity_ordered=Decimal('5000.0000'),
            unit_price=Decimal('0.10'),
            subtotal=Decimal('500.00')
        )
        self.assertEqual(self.po.items.count(), 1)
        self.po.delete()
        self.assertFalse(PurchaseOrderItem.objects.filter(id=item.id).exists())

    def test_unique_po_product_constraint(self):
        PurchaseOrderItem.objects.create(
            purchase_order=self.po,
            product=self.product,
            quantity_ordered=Decimal('100.0000'),
            unit_price=Decimal('0.10'),
            subtotal=Decimal('10.00')
        )
        with self.assertRaises(IntegrityError):
            PurchaseOrderItem.objects.create(
                purchase_order=self.po,
                product=self.product,
                quantity_ordered=Decimal('200.0000'),
                unit_price=Decimal('0.10'),
                subtotal=Decimal('20.00')
            )

    def test_po_item_received_cannot_exceed_ordered(self):
        with self.assertRaises(IntegrityError):
            PurchaseOrderItem.objects.create(
                purchase_order=self.po,
                product=self.product,
                quantity_ordered=Decimal('100.0000'),
                quantity_received=Decimal('150.0000'),
                unit_price=Decimal('0.10'),
                subtotal=Decimal('10.00')
            )

    def test_supplier_on_delete_restrict(self):
        with self.assertRaises(IntegrityError):
            self.supplier.delete()

