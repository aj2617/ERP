from django.test import TestCase
from django.db.utils import IntegrityError
from decimal import Decimal
from apps.inventory.models import Category, Product, Warehouse
from apps.production.models import BillOfMaterial, BOMItem, ProductionOrder, ProductionOutput, QualityCheck

class ProductionModelTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Furniture', code='FURN')
        self.raw_wood = Product.objects.create(
            sku='WD-RAW-01',
            name='Oak Plank',
            category=self.category,
            type='RAW_MATERIAL',
            unit_of_measure='SQFT',
            unit_cost=Decimal('10.00'),
            unit_price=Decimal('0.00')
        )
        self.fin_chair = Product.objects.create(
            sku='CH-OAK-01',
            name='Oak Chair',
            category=self.category,
            type='FINISHED_GOOD',
            unit_of_measure='PCS',
            unit_cost=Decimal('50.00'),
            unit_price=Decimal('120.00')
        )
        self.warehouse = Warehouse.objects.create(
            code='WH-FIN',
            name='Finished Depot',
            location='Floor 1',
            warehouse_type='FINISHED_GOODS'
        )
        self.bom = BillOfMaterial.objects.create(
            product=self.fin_chair,
            bom_code='BOM-CH-01',
            version='v1.0'
        )

    def test_bom_version_unique_per_product(self):
        with self.assertRaises(IntegrityError):
            BillOfMaterial.objects.create(
                product=self.fin_chair,
                bom_code='BOM-CH-02',
                version='v1.0'
            )

    def test_bom_item_scrap_percentage_constraint(self):
        with self.assertRaises(IntegrityError):
            BOMItem.objects.create(
                bom=self.bom,
                raw_material=self.raw_wood,
                quantity_required=Decimal('5.0000'),
                scrap_percentage=Decimal('105.00')  # Invalid > 100%
            )

    def test_production_order_and_output_relationship(self):
        po = ProductionOrder.objects.create(
            order_number='PRD-0001',
            product=self.fin_chair,
            bom=self.bom,
            target_quantity=Decimal('10.0000'),
            target_warehouse=self.warehouse
        )
        output = ProductionOutput.objects.create(
            production_order=po,
            quantity_produced=Decimal('10.0000'),
            batch_number='BATCH-2026-A',
            production_date='2026-11-13'
        )
        self.assertEqual(po.outputs.count(), 1)
        self.assertEqual(output.production_order, po)

