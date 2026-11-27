from decimal import Decimal
from datetime import date
from django.test import TestCase
from django.contrib.auth.models import User, Group

from apps.inventory.models import Category, Product, Warehouse, Stock, StockTransaction
from apps.inventory.services import InventoryService
from apps.procurement.models import Supplier, PurchaseOrder, PurchaseOrderItem, GoodsReceipt
from apps.procurement.services import ProcurementService
from apps.production.models import BillOfMaterial, BOMItem, ProductionOrder, QualityCheck
from apps.production.services import ProductionService
from apps.sales.models import Customer, SalesOrder, SalesOrderItem, Delivery, Invoice, Payment
from apps.sales.services import SalesService
from apps.finance.models import Expense, Notification
from apps.finance.services import FinanceService


class CompleteIntegrationWorkflowsTestCase(TestCase):
    """
    End-to-end integration testing for all 5 core ERP workflows.
    Ensures ACID compliance, state transitions, ledger consistency, and notification triggers.
    """

    def setUp(self):
        # Create RBAC Groups & Users
        self.mgr_group, _ = Group.objects.get_or_create(name='Manager')
        self.pur_group, _ = Group.objects.get_or_create(name='Purchase Staff')
        self.prod_group, _ = Group.objects.get_or_create(name='Production Staff')
        self.sales_group, _ = Group.objects.get_or_create(name='Sales Staff')
        self.inv_group, _ = Group.objects.get_or_create(name='Inventory Staff')

        self.manager = User.objects.create_user(
            username='mgr_int', email='mgr@erp.local', password='Pass123!Password'
        )
        self.manager.groups.add(self.mgr_group)

        self.pur_user = User.objects.create_user(
            username='pur_int', email='pur@erp.local', password='Pass123!Password'
        )
        self.pur_user.groups.add(self.pur_group)

        self.prod_user = User.objects.create_user(
            username='prod_int', email='prod@erp.local', password='Pass123!Password'
        )
        self.prod_user.groups.add(self.prod_group)

        self.sales_user = User.objects.create_user(
            username='sales_int', email='sales@erp.local', password='Pass123!Password'
        )
        self.sales_user.groups.add(self.sales_group)

        # Warehouses
        self.raw_wh = Warehouse.objects.create(
            code='WH-RAW-INT', name='Raw Timber Warehouse', warehouse_type='RAW_MATERIALS'
        )
        self.fg_wh = Warehouse.objects.create(
            code='WH-FG-INT', name='Finished Goods Showroom', warehouse_type='FINISHED_GOODS'
        )

        # Category & Products
        self.cat = Category.objects.create(name='Furniture Components', code='COMP-INT')
        self.raw_oak = Product.objects.create(
            sku='RAW-OAK-INT',
            name='Oak Timber Planks',
            category=self.cat,
            type='RAW_MATERIAL',
            unit_of_measure='SQM',
            unit_cost=Decimal('40.00'),
            minimum_stock_level=Decimal('10.0000')
        )
        self.raw_screws = Product.objects.create(
            sku='RAW-SCR-INT',
            name='Steel Screws 50mm',
            category=self.cat,
            type='RAW_MATERIAL',
            unit_of_measure='PCS',
            unit_cost=Decimal('0.50'),
            minimum_stock_level=Decimal('50.0000')
        )
        self.dining_chair = Product.objects.create(
            sku='FG-CHR-INT',
            name='Solid Oak Dining Chair',
            category=self.cat,
            type='FINISHED_GOOD',
            unit_of_measure='PCS',
            unit_cost=Decimal('120.00'),
            minimum_stock_level=Decimal('5.0000')
        )

    def test_workflow_1_supplier_purchase_goods_receipt_inventory(self):
        """Workflow 1: Supplier -> Purchase Order -> Approval -> Goods Receipt -> Stock Increment."""
        supplier = Supplier.objects.create(
            code='SUP-TL-01',
            name='Timberland Lumber Corp',
            contact_person='Bob Woods',
            email='bob@timberland.local',
            phone='555-0101',
            address='123 Mill Rd, Timberville',
            payment_terms_days=30
        )

        # 1. Create Purchase Order
        po = ProcurementService.create_purchase_order(
            supplier=supplier,
            order_date=date.today(),
            items_data=[
                {'product': self.raw_oak, 'quantity_ordered': Decimal('50.0000'), 'unit_price': Decimal('40.00')},
                {'product': self.raw_screws, 'quantity_ordered': Decimal('200.0000'), 'unit_price': Decimal('0.50')},
            ],
            user=self.pur_user
        )
        self.assertEqual(po.status, 'DRAFT')
        self.assertEqual(po.total_amount, Decimal('2100.00'))  # (50*40) + (200*0.5)

        # 2. Manager Approves PO
        po = ProcurementService.approve_purchase_order(po=po, user=self.manager)
        self.assertEqual(po.status, 'APPROVED')
        self.assertIsNotNone(po.approved_by)

        # 3. Receive Goods into Raw Materials Warehouse with quantity_accepted
        grn = ProcurementService.process_goods_receipt(
            po=po,
            warehouse=self.raw_wh,
            receipt_date=date.today(),
            items_receipt_data=[
                {'po_item': po.items.get(product=self.raw_oak), 'quantity_accepted': Decimal('50.0000')},
                {'po_item': po.items.get(product=self.raw_screws), 'quantity_accepted': Decimal('200.0000')},
            ],
            user=self.pur_user
        )

        po.refresh_from_db()
        self.assertEqual(po.status, 'COMPLETED')
        self.assertIsNotNone(grn.grn_number)

        # 4. Verify Stock levels & Double-entry Ledger
        stock_oak = Stock.objects.get(product=self.raw_oak, warehouse=self.raw_wh)
        stock_screws = Stock.objects.get(product=self.raw_screws, warehouse=self.raw_wh)
        self.assertEqual(stock_oak.quantity_on_hand, Decimal('50.0000'))
        self.assertEqual(stock_screws.quantity_on_hand, Decimal('200.0000'))

        tx_oak = StockTransaction.objects.filter(product=self.raw_oak, reference_document_type='GOODS_RECEIPT').first()
        self.assertIsNotNone(tx_oak)
        self.assertEqual(tx_oak.direction, 'IN')
        self.assertEqual(tx_oak.quantity, Decimal('50.0000'))

    def test_workflow_2_bom_production_consumption_qc_finished_goods(self):
        """Workflow 2: BOM -> Production Order -> Material Consumption -> QC -> Finished Goods."""
        # Initial raw stock
        InventoryService.add_stock(
            product=self.raw_oak, warehouse=self.raw_wh, quantity=Decimal('20.0000'),
            transaction_type='ADJUSTMENT_IN', reference_doc_type='SETUP', reference_doc_id='INIT-1'
        )
        InventoryService.add_stock(
            product=self.raw_screws, warehouse=self.raw_wh, quantity=Decimal('100.0000'),
            transaction_type='ADJUSTMENT_IN', reference_doc_type='SETUP', reference_doc_id='INIT-2'
        )

        # 1. Define BOM
        bom = BillOfMaterial.objects.create(
            product=self.dining_chair,
            bom_code='BOM-CHR-01',
            version='1.0',
            is_active=True
        )
        BOMItem.objects.create(bom=bom, raw_material=self.raw_oak, quantity_required=Decimal('2.0000'), scrap_percentage=Decimal('0.00'))
        BOMItem.objects.create(bom=bom, raw_material=self.raw_screws, quantity_required=Decimal('10.0000'), scrap_percentage=Decimal('0.00'))

        # 2. Schedule Production Order for 5 Chairs
        order = ProductionService.create_production_order(
            product=self.dining_chair,
            bom=bom,
            target_quantity=Decimal('5.0000'),
            target_warehouse=self.fg_wh,
            user=self.prod_user
        )
        self.assertEqual(order.status, 'PLANNED')

        # 3. Start Production (checks raw material stock & automatically deducts materials)
        order = ProductionService.start_production(order=order, warehouse=self.raw_wh, user=self.prod_user)
        self.assertEqual(order.status, 'IN_PROGRESS')

        # Verify materials were consumed from warehouse
        oak_left = Stock.objects.get(product=self.raw_oak, warehouse=self.raw_wh).quantity_on_hand
        self.assertEqual(oak_left, Decimal('10.0000'))  # 20 - (5*2) = 10

        # 4. Complete Production (Batch output logged)
        order_output = ProductionService.complete_production(
            order=order,
            quantity_produced=Decimal('5.0000'),
            user=self.prod_user
        )
        self.assertIsNotNone(order_output.batch_number)
        order.refresh_from_db()
        self.assertEqual(order.status, 'QUALITY_CHECK')

        # 5. Quality Control Inspection (4 Accepted, 1 Rejected)
        qc = ProductionService.perform_quality_inspection(
            order=order,
            output_batch=order_output,
            quantity_inspected=Decimal('5.0000'),
            quantity_passed=Decimal('4.0000'),
            quantity_failed=Decimal('1.0000'),
            user=self.prod_user
        )
        self.assertEqual(qc.result, 'PARTIALLY_PASSED')
        order.refresh_from_db()
        self.assertEqual(order.status, 'COMPLETED')

        # 6. Verify finished goods stock increased only by the 4 accepted chairs
        fg_stock = Stock.objects.get(product=self.dining_chair, warehouse=self.fg_wh)
        self.assertEqual(fg_stock.quantity_on_hand, Decimal('4.0000'))

    def test_workflow_3_customer_sales_order_delivery_invoice_payment(self):
        """Workflow 3: Customer -> Sales Order -> Confirmation -> Delivery -> Invoice -> Payment."""
        # Initial finished goods stock
        InventoryService.add_stock(
            product=self.dining_chair, warehouse=self.fg_wh, quantity=Decimal('10.0000'),
            transaction_type='PRODUCTION_RECEIPT', reference_doc_type='PROD', reference_doc_id='BATCH-01'
        )

        customer = Customer.objects.create(
            customer_code='CUST-PF-01',
            name='Prestige Furnishings LLC',
            contact_person='Claire Vance',
            email='claire@prestige.local',
            phone='555-0102',
            billing_address='456 Market St',
            shipping_address='456 Market St',
            credit_limit=Decimal('15000.00')
        )

        # 1. Create Sales Order for 4 Chairs at $250 each
        so = SalesService.create_sales_order(
            customer=customer,
            order_date=date.today(),
            items_data=[
                {'product': self.dining_chair, 'quantity_ordered': Decimal('4.0000'), 'unit_price': Decimal('250.00')}
            ],
            user=self.sales_user
        )
        self.assertEqual(so.status, 'DRAFT')
        self.assertEqual(so.total_amount, Decimal('1000.00'))

        # 2. Confirm Sales Order
        so = SalesService.confirm_sales_order(order=so, user=self.sales_user)
        self.assertEqual(so.status, 'CONFIRMED')

        # 3. Dispatch Delivery (atomically deducts stock from warehouse)
        delivery = SalesService.process_delivery(
            order=so,
            dispatch_warehouse=self.fg_wh,
            delivery_date=date.today(),
            items_data=[{'so_item': so.items.first(), 'quantity_delivered': Decimal('4.0000')}],
            tracking_number='TRK-TEST-999',
            user=self.sales_user
        )
        self.assertEqual(delivery.status, 'DISPATCHED')
        stock = Stock.objects.get(product=self.dining_chair, warehouse=self.fg_wh)
        self.assertEqual(stock.quantity_on_hand, Decimal('6.0000'))

        # 4. Generate Invoice
        invoice = SalesService.generate_invoice(order=so, user=self.sales_user)
        self.assertEqual(invoice.payment_status, 'UNPAID')
        self.assertEqual(invoice.total_amount, Decimal('1000.00'))
        self.assertEqual(invoice.total_amount - invoice.paid_amount, Decimal('1000.00'))

        # 5. Capture Payment ($1,000 full settlement)
        payment = SalesService.record_customer_payment(
            invoice=invoice,
            amount=Decimal('1000.00'),
            payment_method='BANK_TRANSFER',
            transaction_reference='PAY-WIRE-001',
            user=self.sales_user
        )
        invoice.refresh_from_db()
        self.assertEqual(invoice.payment_status, 'PAID')
        self.assertEqual(invoice.total_amount - invoice.paid_amount, Decimal('0.00'))

    def test_workflow_4_expense_and_financial_dashboard(self):
        """Workflow 4: Expense vouchers -> Financial P&L telemetry calculations."""
        # Log Revenue via a confirmed and invoiced delivery
        InventoryService.add_stock(
            product=self.dining_chair, warehouse=self.fg_wh, quantity=Decimal('5.0000'),
            transaction_type='PRODUCTION_RECEIPT', reference_doc_type='PROD', reference_doc_id='BATCH-TEST'
        )
        cust = Customer.objects.create(
            customer_code='CUST-TEST',
            name='Test Corp',
            email='test@corp.local',
            phone='555-0103',
            billing_address='789 Ind St',
            shipping_address='789 Ind St',
            credit_limit=Decimal('5000')
        )
        so = SalesService.create_sales_order(
            customer=cust,
            order_date=date.today(),
            items_data=[{'product': self.dining_chair, 'quantity_ordered': Decimal('2.0000'), 'unit_price': Decimal('300.00')}],
            user=self.sales_user
        )
        SalesService.confirm_sales_order(so, self.sales_user)
        SalesService.process_delivery(
            order=so,
            dispatch_warehouse=self.fg_wh,
            delivery_date=date.today(),
            items_data=[{'so_item': so.items.first(), 'quantity_delivered': Decimal('2.0000')}],
            user=self.sales_user
        )
        # Generate Invoice to formalize recognized revenue in financial reports
        SalesService.generate_invoice(order=so, user=self.sales_user)

        # Log Operating Expenses
        Expense.objects.create(
            voucher_number='VOUCH-EXP-01', category='RENT', amount=Decimal('500.00'),
            expense_date='2026-11-13', description='Facility rent'
        )
        Expense.objects.create(
            voucher_number='VOUCH-EXP-02', category='UTILITY', amount=Decimal('150.00'),
            expense_date='2026-11-13', description='Power utility'
        )

        pnl = FinanceService.get_profit_and_loss_summary()
        self.assertEqual(pnl['total_revenue'], Decimal('600.00'))  # 2 * 300
        self.assertEqual(pnl['operating_expenses'], Decimal('650.00')) # 500 + 150
        self.assertEqual(pnl['net_profit'], Decimal('-50.00')) # 600 - 650
        self.assertIn('expense_categories', pnl)

    def test_workflow_5_low_stock_notification(self):
        """Workflow 5: Stock drops below minimum safety buffer -> Triggers Notification alert."""
        # Initial stock: 15 units (min level is 10)
        InventoryService.add_stock(
            product=self.raw_oak, warehouse=self.raw_wh, quantity=Decimal('15.0000'),
            transaction_type='ADJUSTMENT_IN', reference_doc_type='SETUP', reference_doc_id='SETUP-LOW'
        )

        # Deduct 8 units -> leaves 7 units (which is <= minimum_stock_level of 10)
        InventoryService.deduct_stock(
            product=self.raw_oak,
            warehouse=self.raw_wh,
            quantity=Decimal('8.0000'),
            transaction_type='PRODUCTION_ISSUE',
            reference_doc_type='ORDER',
            reference_doc_id='WO-99',
            user=self.prod_user
        )

        # Verify low stock notification was generated for the manager
        notif = Notification.objects.filter(
            recipient=self.manager,
            title__icontains=self.raw_oak.sku
        ).first()
        self.assertIsNotNone(notif)
        self.assertEqual(notif.level, 'WARNING')
        self.assertIn('minimum threshold', notif.message)

    def test_workflow_6_made_to_order_link_cancel_and_idempotency(self):
        """Workflow 6: SalesOrder <-> ProductionOrder link, assigned employee, cancel action, and Idempotency-Key."""
        from rest_framework.test import APIClient
        from rest_framework_simplejwt.tokens import RefreshToken
        from apps.accounts.models import Employee

        emp, _ = Employee.objects.get_or_create(user=self.prod_user, defaults={'department': 'Woodwork'})
        cust = Customer.objects.create(
            customer_code='CUST-MTO-01', name='Custom Interiors BD',
            email='mto@custom.bd', phone='01711000000',
            billing_address='Banani', shipping_address='Banani', credit_limit=Decimal('50000.00')
        )
        so = SalesService.create_sales_order(
            customer=cust, order_date=date.today(),
            items_data=[{'product': self.dining_chair, 'quantity_ordered': Decimal('2.0000'), 'unit_price': Decimal('300.00')}],
            user=self.sales_user
        )
        bom = BillOfMaterial.objects.create(product=self.dining_chair, bom_code='BOM-MTO-01', version='1.0', is_active=True)
        BOMItem.objects.create(bom=bom, raw_material=self.raw_oak, quantity_required=Decimal('2.0000'))

        client = APIClient()
        token = str(RefreshToken.for_user(self.manager).access_token)
        headers = {'HTTP_AUTHORIZATION': f'Bearer {token}', 'HTTP_IDEMPOTENCY_KEY': 'test-idem-key-001'}

        payload = {
            'product': self.dining_chair.id,
            'bom': bom.id,
            'target_quantity': '2.0000',
            'target_warehouse': self.fg_wh.id,
            'sales_order': so.id,
            'assigned_to': emp.id,
        }
        # First POST creates work order
        resp1 = client.post('/api/v1/production/production-orders/', payload, format='json', **headers)
        self.assertEqual(resp1.status_code, 201)
        self.assertEqual(resp1.data['sales_order_number'], so.so_number)
        self.assertEqual(resp1.data['assigned_to'], emp.id)

        # Replay with same Idempotency-Key must NOT create a second work order
        resp2 = client.post('/api/v1/production/production-orders/', payload, format='json', **headers)
        self.assertEqual(resp2.status_code, 201)
        self.assertEqual(resp2.get('X-Idempotent-Replay'), 'true')
        self.assertEqual(ProductionOrder.objects.filter(sales_order=so).count(), 1)

        # Cancel the PLANNED work order via /cancel/
        po_id = resp1.data['id']
        cancel_resp = client.post(f'/api/v1/production/production-orders/{po_id}/cancel/', {}, format='json', HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertEqual(cancel_resp.status_code, 200)
        self.assertEqual(ProductionOrder.objects.get(id=po_id).status, 'CANCELLED')
