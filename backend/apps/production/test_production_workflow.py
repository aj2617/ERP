from django.test import TestCase
from django.contrib.auth.models import User, Group
from rest_framework.test import APIClient
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from decimal import Decimal
from datetime import date

from apps.accounts.models import Employee
from apps.inventory.models import Category, Product, Warehouse, Stock, StockTransaction
from apps.inventory.services import InventoryService
from apps.production.models import (
    BillOfMaterial,
    BOMItem,
    ProductionOrder,
    MaterialConsumption,
    ProductionOutput,
    QualityCheck
)
from apps.production.services import ProductionService

class ProductionWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Groups & Staff
        self.admin_group = Group.objects.create(name='Admin')
        self.mgr_group = Group.objects.create(name='Manager')
        self.prod_group = Group.objects.create(name='Production Staff')
        self.sales_group = Group.objects.create(name='Sales Staff')

        self.prod_user = User.objects.create_user(username='prod_worker', password='PassWord123!')
        self.prod_user.groups.add(self.prod_group)
        Employee.objects.create(user=self.prod_user, department='Assembly')

        self.sales_user = User.objects.create_user(username='sales_clerk', password='PassWord123!')
        self.sales_user.groups.add(self.sales_group)
        Employee.objects.create(user=self.sales_user, department='Sales')

        # Categories & Products
        self.cat_raw = Category.objects.create(name='Raw Timber', code='TIMBER')
        self.cat_hdw = Category.objects.create(name='Hardware', code='HDW')
        self.cat_fin = Category.objects.create(name='Finished Furniture', code='FURN')

        self.oak_plank = Product.objects.create(
            sku='WD-OAK-01',
            name='Solid Oak Timber',
            category=self.cat_raw,
            type='RAW_MATERIAL',
            unit_of_measure='SQFT',
            unit_cost=Decimal('10.00'),
            unit_price=Decimal('0.00')
        )
        self.screws = Product.objects.create(
            sku='HDW-SCR-01',
            name='Wood Screws',
            category=self.cat_hdw,
            type='RAW_MATERIAL',
            unit_of_measure='PCS',
            unit_cost=Decimal('0.20'),
            unit_price=Decimal('0.00')
        )
        self.oak_table = Product.objects.create(
            sku='FURN-DT-OAK',
            name='Oak Dining Table',
            category=self.cat_fin,
            type='FINISHED_GOOD',
            unit_of_measure='PCS',
            unit_cost=Decimal('350.00'),
            unit_price=Decimal('800.00')
        )

        # Warehouses
        self.wh_raw = Warehouse.objects.create(
            code='WH-RAW',
            name='Timber Storage Yard',
            location='Floor 1',
            warehouse_type='RAW_MATERIALS'
        )
        self.wh_fin = Warehouse.objects.create(
            code='WH-FIN',
            name='Finished Goods Depot',
            location='Floor 2',
            warehouse_type='FINISHED_GOODS'
        )

        # BOM Definition for Oak Dining Table
        # Formula: 1 Table requires 30 SQFT Oak (5% scrap) and 20 Screws (0% scrap)
        self.bom = BillOfMaterial.objects.create(
            product=self.oak_table,
            bom_code='BOM-DT-01',
            version='v1.0',
            is_active=True,
            created_by=self.prod_user
        )
        self.bom_oak = BOMItem.objects.create(
            bom=self.bom,
            raw_material=self.oak_plank,
            quantity_required=Decimal('30.0000'),
            scrap_percentage=Decimal('5.00')
        )
        self.bom_screws = BOMItem.objects.create(
            bom=self.bom,
            raw_material=self.screws,
            quantity_required=Decimal('20.0000'),
            scrap_percentage=Decimal('0.00')
        )

    def get_auth_header(self, user):
        refresh = RefreshToken.for_user(user)
        return {'HTTP_AUTHORIZATION': f'Bearer {str(refresh.access_token)}'}

    def test_bom_material_requirements_and_cost_calculation(self):
        """BOM explosion calculates required materials with scrap and estimated costs."""
        # For 10 tables:
        # Oak: 30 * 10 * 1.05 = 315.0000 SQFT @ $10 = $3,150.00
        # Screws: 20 * 10 * 1.00 = 200.0000 PCS @ $0.20 = $40.00
        # Total material cost = $3,190.00
        calc = ProductionService.calculate_material_requirements(self.bom, Decimal('10.0000'))
        self.assertEqual(calc['total_estimated_material_cost'], Decimal('3190.00'))
        self.assertEqual(len(calc['items']), 2)

        oak_req = next(item for item in calc['items'] if item['raw_material_sku'] == 'WD-OAK-01')
        self.assertEqual(oak_req['required_quantity'], Decimal('315.0000'))
        self.assertEqual(oak_req['estimated_cost'], Decimal('3150.00'))

    def test_production_blocked_on_insufficient_raw_materials(self):
        """Attempting to start production when raw materials are lacking must fail."""
        # Create order for 10 tables
        order = ProductionService.create_production_order(
            product=self.oak_table,
            bom=self.bom,
            target_quantity=Decimal('10.0000'),
            target_warehouse=self.wh_fin,
            user=self.prod_user
        )
        prod_header = self.get_auth_header(self.prod_user)

        # Stock is currently 0 in WH-RAW. Attempting start must fail with 400 Bad Request
        start_resp = self.client.post(
            f'/api/v1/production/production-orders/{order.id}/start/',
            {'warehouse': self.wh_raw.id},
            format='json',
            **prod_header
        )
        self.assertEqual(start_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("insufficient raw material stock", str(start_resp.data))
        order.refresh_from_db()
        self.assertEqual(order.status, 'PLANNED')

    def test_full_production_lifecycle_and_quality_inspection(self):
        """
        Tests end-to-end manufacturing:
        1. Stock raw materials into warehouse
        2. Start order -> consumes materials atomically
        3. Complete order -> logs output batch
        4. Quality inspection -> passes 8, fails 2
        5. Verifies ONLY passed output (8 tables) enters finished goods stock
        """
        # 1. Supply raw materials into WH-RAW
        InventoryService.add_stock(self.oak_plank, self.wh_raw, Decimal('500.0000'), 'PURCHASE_RECEIPT', 'PO', 'PO-1')
        InventoryService.add_stock(self.screws, self.wh_raw, Decimal('1000.0000'), 'PURCHASE_RECEIPT', 'PO', 'PO-1')

        # 2. Create production order for 10 tables
        order = ProductionService.create_production_order(
            product=self.oak_table,
            bom=self.bom,
            target_quantity=Decimal('10.0000'),
            target_warehouse=self.wh_fin,
            user=self.prod_user
        )
        prod_header = self.get_auth_header(self.prod_user)

        # Start production
        start_resp = self.client.post(
            f'/api/v1/production/production-orders/{order.id}/start/',
            {'warehouse': self.wh_raw.id},
            format='json',
            **prod_header
        )
        self.assertEqual(start_resp.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.status, 'IN_PROGRESS')

        # Verify raw material balances decreased:
        # Oak: 500 - 315 = 185
        # Screws: 1000 - 200 = 800
        stock_oak = Stock.objects.get(product=self.oak_plank, warehouse=self.wh_raw)
        self.assertEqual(stock_oak.quantity_on_hand, Decimal('185.0000'))

        stock_screws = Stock.objects.get(product=self.screws, warehouse=self.wh_raw)
        self.assertEqual(stock_screws.quantity_on_hand, Decimal('800.0000'))

        # Verify MaterialConsumption records created
        self.assertEqual(MaterialConsumption.objects.filter(production_order=order).count(), 2)

        # 3. Complete production (10 tables produced on assembly line)
        complete_resp = self.client.post(
            f'/api/v1/production/production-orders/{order.id}/complete/',
            {'quantity_produced': '10.0000', 'batch_number': 'BATCH-TAB-001'},
            format='json',
            **prod_header
        )
        self.assertEqual(complete_resp.status_code, status.HTTP_201_CREATED)
        order.refresh_from_db()
        self.assertEqual(order.status, 'QUALITY_CHECK')
        output_batch_id = complete_resp.data['data']['id']

        # Verify duplicate completion is rejected
        dup_complete_resp = self.client.post(
            f'/api/v1/production/production-orders/{order.id}/complete/',
            {'quantity_produced': '10.0000'},
            format='json',
            **prod_header
        )
        self.assertEqual(dup_complete_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. Perform Quality Inspection: 8 Passed, 2 Failed (scratched surface)
        qc_payload = {
            'output_batch': output_batch_id,
            'quantity_inspected': '10.0000',
            'quantity_passed': '8.0000',
            'quantity_failed': '2.0000',
            'failure_reason': 'Surface varnish blemishes on 2 units'
        }
        qc_resp = self.client.post(
            f'/api/v1/production/production-orders/{order.id}/inspect/',
            qc_payload,
            format='json',
            **prod_header
        )
        self.assertEqual(qc_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(qc_resp.data['data']['result'], 'PARTIALLY_PASSED')

        # 5. Verify finished goods stock: exactly 8 units added to WH-FIN
        fin_stock = Stock.objects.get(product=self.oak_table, warehouse=self.wh_fin)
        self.assertEqual(fin_stock.quantity_on_hand, Decimal('8.0000'))

        # Verify stock transaction recorded for finished good
        txn_fin = StockTransaction.objects.get(
            product=self.oak_table,
            warehouse=self.wh_fin,
            transaction_type='PRODUCTION_RECEIPT'
        )
        self.assertEqual(txn_fin.quantity, Decimal('8.0000'))
        self.assertEqual(txn_fin.direction, 'IN')

        order.refresh_from_db()
        self.assertEqual(order.status, 'COMPLETED')
        self.assertEqual(order.produced_quantity, Decimal('8.0000'))

    def test_production_cost_calculation(self):
        """Validates calculation of material cost consumed and unit cost."""
        InventoryService.add_stock(self.oak_plank, self.wh_raw, Decimal('100.0000'), 'INIT', 'INIT', '1')
        InventoryService.add_stock(self.screws, self.wh_raw, Decimal('100.0000'), 'INIT', 'INIT', '1')

        order = ProductionService.create_production_order(
            product=self.oak_table,
            bom=self.bom,
            target_quantity=Decimal('2.0000'),
            target_warehouse=self.wh_fin,
            user=self.prod_user
        )
        # Required for 2 tables:
        # Oak: 30 * 2 * 1.05 = 63.0000 @ $10 = $630.00
        # Screws: 20 * 2 * 1.00 = 40.0000 @ $0.20 = $8.00
        # Total cost = $638.00
        ProductionService.start_production(order, self.wh_raw, self.prod_user)
        output = ProductionService.complete_production(order, Decimal('2.0000'), 'BATCH-002', self.prod_user)
        ProductionService.perform_quality_inspection(order, output, Decimal('2.0000'), Decimal('2.0000'), Decimal('0.0000'), user=self.prod_user)

        cost_info = ProductionService.calculate_order_production_cost(order)
        self.assertEqual(cost_info['total_material_cost'], Decimal('638.00'))
        self.assertEqual(cost_info['unit_production_cost'], Decimal('319.00'))

    def test_sales_staff_forbidden_from_production_operations(self):
        """Sales staff cannot start, complete, or inspect production orders."""
        sales_header = self.get_auth_header(self.sales_user)
        order = ProductionService.create_production_order(
            product=self.oak_table,
            bom=self.bom,
            target_quantity=Decimal('5.0000'),
            target_warehouse=self.wh_fin,
            user=self.prod_user
        )

        resp = self.client.post(
            f'/api/v1/production/production-orders/{order.id}/start/',
            {'warehouse': self.wh_raw.id},
            format='json',
            **sales_header
        )
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

