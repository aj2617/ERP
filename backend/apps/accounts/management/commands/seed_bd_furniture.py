"""
Management command to seed realistic Bangladeshi Furniture Factory demo data
across all ERP modules (Inventory, Procurement, Production, Sales, Finance, Notifications).
"""
from decimal import Decimal
from datetime import date, timedelta
from django.core.management.base import BaseCommand
from django.contrib.auth.models import User, Group
from django.db import transaction

from apps.accounts.models import Employee, ActivityLog
from apps.inventory.models import Category, Product, Warehouse, Stock, StockTransaction
from apps.inventory.services import InventoryService
from apps.procurement.models import Supplier, PurchaseOrder, PurchaseOrderItem, GoodsReceipt, GoodsReceiptItem, SupplierPayment
from apps.procurement.services import ProcurementService
from apps.production.models import BillOfMaterial, BOMItem, ProductionOrder, MaterialConsumption, ProductionOutput, QualityCheck
from apps.production.services import ProductionService
from apps.sales.models import Customer, SalesOrder, SalesOrderItem, Delivery, DeliveryItem, Invoice, Payment
from apps.sales.services import SalesService
from apps.finance.models import Expense, Notification, StockAdjustment, StockAdjustmentItem
from apps.finance.services import FinanceService


class Command(BaseCommand):
    help = 'Seeds realistic Bangladeshi Furniture Manufacturing Factory demo data'

    @transaction.atomic
    def handle(self, *args, **options):
        self.stdout.write(self.style.NOTICE('Clearing old operational data...'))

        # Clear transactional & master data in dependency order
        Notification.objects.all().delete()
        StockAdjustmentItem.objects.all().delete()
        StockAdjustment.objects.all().delete()
        Expense.objects.all().delete()

        Payment.objects.all().delete()
        Invoice.objects.all().delete()
        DeliveryItem.objects.all().delete()
        Delivery.objects.all().delete()
        SalesOrderItem.objects.all().delete()
        SalesOrder.objects.all().delete()
        Customer.objects.all().delete()

        QualityCheck.objects.all().delete()
        ProductionOutput.objects.all().delete()
        MaterialConsumption.objects.all().delete()
        ProductionOrder.objects.all().delete()
        BOMItem.objects.all().delete()
        BillOfMaterial.objects.all().delete()

        SupplierPayment.objects.all().delete()
        GoodsReceiptItem.objects.all().delete()
        GoodsReceipt.objects.all().delete()
        PurchaseOrderItem.objects.all().delete()
        PurchaseOrder.objects.all().delete()
        Supplier.objects.all().delete()

        StockTransaction.objects.all().delete()
        Stock.objects.all().delete()
        Product.objects.all().delete()
        Warehouse.objects.all().delete()
        Category.objects.all().delete()
        ActivityLog.objects.all().delete()

        # 1. Ensure 6 Role Groups & Demo Users exist with Bangladeshi Factory Profiles
        role_configs = [
            ('admin', 'Tariq', 'Rahman', 'admin@bengalfurniture.com.bd', 'Admin', 'Executive Management (Dhaka HQ)', '+880-1711-000101', True),
            ('manager_john', 'Nusrat', 'Jahan', 'nusrat.mgr@bengalfurniture.com.bd', 'Manager', 'Factory Operations (Savar)', '+880-1711-000102', False),
            ('inv_sarah', 'Kamrul', 'Hasan', 'kamrul.inv@bengalfurniture.com.bd', 'Inventory Staff', 'Savar Timber Depot', '+880-1711-000103', False),
            ('pur_mike', 'Rafiqul', 'Islam', 'rafiq.pur@bengalfurniture.com.bd', 'Purchase Staff', 'Raw Material Procurement', '+880-1711-000104', False),
            ('prod_david', 'Mahmudul', 'Haque', 'mahmud.prod@bengalfurniture.com.bd', 'Production Staff', 'Woodwork & Lacquer Floor', '+880-1711-000105', False),
            ('sales_emily', 'Farhana', 'Akter', 'farhana.sales@bengalfurniture.com.bd', 'Sales Staff', 'Gulshan & Banani B2B Sales', '+880-1711-000106', False),
        ]

        users = {}
        for uname, fname, lname, email, role_name, dept, phone, is_super in role_configs:
            group, _ = Group.objects.get_or_create(name=role_name)
            user, _ = User.objects.get_or_create(username=uname, defaults={'email': email})
            user.first_name = fname
            user.last_name = lname
            user.email = email
            user.is_staff = True
            user.is_superuser = is_super
            user.set_password('AdminPass123!')
            user.save()
            user.groups.set([group])

            emp, _ = Employee.objects.get_or_create(user=user)
            emp.department = dept
            emp.phone = phone
            emp.is_active = True
            emp.save()
            users[uname] = user

        admin_u = users['admin']
        mgr_u = users['manager_john']
        pur_u = users['pur_mike']
        prod_u = users['prod_david']
        sales_u = users['sales_emily']

        # 2. Warehouses (Bangladesh Locations)
        wh_savar = Warehouse.objects.create(
            code='WH-SAVAR-RM',
            name='Savar Timber & Raw Material Depot',
            location='Hemayetpur Industrial Area, Savar, Dhaka',
            warehouse_type='RAW_MATERIALS',
        )
        wh_gazipur = Warehouse.objects.create(
            code='WH-GAZI-FG',
            name='Gazipur Finished Furniture Hub',
            location='Tongi BSCIC Industrial Estate, Gazipur',
            warehouse_type='FINISHED_GOODS',
        )
        wh_ctg = Warehouse.objects.create(
            code='WH-CTG-GEN',
            name='Chattogram Port Transit Warehouse',
            location='Agrabad Commercial Area, Chattogram',
            warehouse_type='GENERAL',
        )

        # 3. Categories
        cat_timber = Category.objects.create(name='Segun & Mehogoni Timber', code='TIMBER', description='Seasoned Bangladeshi hardwood planks & boards')
        cat_hardware = Category.objects.create(name='Hardware & Lacquer', code='HARDW', description='Hinges, locks, handles, and wood finishing polish')
        cat_bedroom = Category.objects.create(name='Bedroom & Wardrobe', code='BEDRM', description='King beds, wardrobes, and dressing tables')
        cat_living = Category.objects.create(name='Living & Dining Furniture', code='LIVDN', description='Sofa sets, dining tables, and teak armchairs')

        # 4. Products (Raw Materials & Finished Furniture)
        rm_segun = Product.objects.create(
            sku='RM-SEGUN-01', name='Chittagong Segun (Teak) Plank', category=cat_timber,
            type='RAW_MATERIAL', unit_of_measure='SQFT',
            minimum_stock_level=Decimal('100.0000'), reorder_quantity=Decimal('250.0000'),
            unit_cost=Decimal('450.00'), unit_price=Decimal('0.00'),
        )
        rm_meho = Product.objects.create(
            sku='RM-MEHO-02', name='Jashore Mehogoni Board', category=cat_timber,
            type='RAW_MATERIAL', unit_of_measure='SQFT',
            minimum_stock_level=Decimal('120.0000'), reorder_quantity=Decimal('300.0000'),
            unit_cost=Decimal('220.00'), unit_price=Decimal('0.00'),
        )
        rm_ply = Product.objects.create(
            sku='RM-PLY-03', name='18mm Partex Marine Plywood', category=cat_timber,
            type='RAW_MATERIAL', unit_of_measure='SHEET',
            minimum_stock_level=Decimal('30.0000'), reorder_quantity=Decimal('80.0000'),
            unit_cost=Decimal('1850.00'), unit_price=Decimal('0.00'),
        )
        rm_lacq = Product.objects.create(
            sku='RM-LACQ-04', name='Berger Wood Lacquer Varnish', category=cat_hardware,
            type='RAW_MATERIAL', unit_of_measure='LITER',
            minimum_stock_level=Decimal('40.0000'), reorder_quantity=Decimal('100.0000'),
            unit_cost=Decimal('680.00'), unit_price=Decimal('0.00'),
        )
        rm_hinge = Product.objects.create(
            sku='RM-HINGE-05', name='SS Soft-Close Cabinet Hinges', category=cat_hardware,
            type='RAW_MATERIAL', unit_of_measure='PCS',
            minimum_stock_level=Decimal('150.0000'), reorder_quantity=Decimal('400.0000'),
            unit_cost=Decimal('140.00'), unit_price=Decimal('0.00'),
        )

        fg_bed = Product.objects.create(
            sku='FG-BED-01', name='Royal Segun King Size Bed', category=cat_bedroom,
            type='FINISHED_GOOD', unit_of_measure='PCS',
            minimum_stock_level=Decimal('4.0000'), reorder_quantity=Decimal('10.0000'),
            unit_cost=Decimal('28500.00'), unit_price=Decimal('48500.00'),
        )
        fg_dining = Product.objects.create(
            sku='FG-DIN-02', name='Dhaka 6-Seater Dining Table Set', category=cat_living,
            type='FINISHED_GOOD', unit_of_measure='SET',
            minimum_stock_level=Decimal('3.0000'), reorder_quantity=Decimal('8.0000'),
            unit_cost=Decimal('34000.00'), unit_price=Decimal('56000.00'),
        )
        fg_sofa = Product.objects.create(
            sku='FG-SOFA-03', name='Gulshan 5-Seater L-Shape Sofa', category=cat_living,
            type='FINISHED_GOOD', unit_of_measure='SET',
            minimum_stock_level=Decimal('3.0000'), reorder_quantity=Decimal('6.0000'),
            unit_cost=Decimal('38000.00'), unit_price=Decimal('64000.00'),
        )
        fg_wardrobe = Product.objects.create(
            sku='FG-WARD-04', name='Mehogoni 3-Door Wardrobe', category=cat_bedroom,
            type='FINISHED_GOOD', unit_of_measure='PCS',
            minimum_stock_level=Decimal('4.0000'), reorder_quantity=Decimal('10.0000'),
            unit_cost=Decimal('24000.00'), unit_price=Decimal('41000.00'),
        )
        fg_chair = Product.objects.create(
            sku='FG-CHAIR-05', name='Classic Cane & Teak Armchair', category=cat_living,
            type='FINISHED_GOOD', unit_of_measure='PCS',
            minimum_stock_level=Decimal('10.0000'), reorder_quantity=Decimal('25.0000'),
            unit_cost=Decimal('5800.00'), unit_price=Decimal('9500.00'),
        )

        # 5. Initial Stock Balances via InventoryService
        InventoryService.add_stock(rm_segun, wh_savar, Decimal('420.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-BD-01', rm_segun.unit_cost, admin_u)
        InventoryService.add_stock(rm_meho, wh_savar, Decimal('550.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-BD-02', rm_meho.unit_cost, admin_u)
        InventoryService.add_stock(rm_ply, wh_savar, Decimal('110.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-BD-03', rm_ply.unit_cost, admin_u)
        InventoryService.add_stock(rm_lacq, wh_savar, Decimal('45.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-BD-04', rm_lacq.unit_cost, admin_u)
        InventoryService.add_stock(rm_hinge, wh_savar, Decimal('320.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-BD-05', rm_hinge.unit_cost, admin_u)

        InventoryService.add_stock(fg_bed, wh_gazipur, Decimal('12.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-FG-01', fg_bed.unit_cost, admin_u)
        InventoryService.add_stock(fg_dining, wh_gazipur, Decimal('9.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-FG-02', fg_dining.unit_cost, admin_u)
        InventoryService.add_stock(fg_sofa, wh_gazipur, Decimal('7.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-FG-03', fg_sofa.unit_cost, admin_u)
        InventoryService.add_stock(fg_wardrobe, wh_gazipur, Decimal('10.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-FG-04', fg_wardrobe.unit_cost, admin_u)
        InventoryService.add_stock(fg_chair, wh_gazipur, Decimal('24.0000'), 'INITIAL_STOCK', 'INIT', 'INIT-FG-05', fg_chair.unit_cost, admin_u)

        # 6. Bangladeshi Suppliers & Procurement Workflow
        sup_sylhet = Supplier.objects.create(
            code='SUP-SYL-01', name='Sylhet Timber & Sawmills Ltd.',
            contact_person='Abdul Karim', email='karim@sylhettimber.com.bd',
            phone='+880-1819-223344', address='Khadimnagar Sawmill Zone, Sylhet',
            tax_id='BIN-001849201-0102', payment_terms_days=30,
        )
        sup_partex = Supplier.objects.create(
            code='SUP-NAR-02', name='Partex Board & Veneer Industries',
            contact_person='Shohel Rana', email='orders@partexbd.com',
            phone='+880-1713-556677', address='Kanchpur Industrial Belt, Narayanganj',
            tax_id='BIN-002918204-0301', payment_terms_days=15,
        )
        sup_nawab = Supplier.objects.create(
            code='SUP-DHK-03', name='Nawabpur Hardware & Fittings House',
            contact_person='Haji Mokbul Hossain', email='sales@nawabpurhardware.com.bd',
            phone='+880-1911-889900', address='142 Nawabpur Road, Old Dhaka',
            tax_id='BIN-004512009-0105', payment_terms_days=7,
        )

        # PO 1: Completed & Paid
        po1 = ProcurementService.create_purchase_order(
            supplier=sup_sylhet,
            order_date=date.today() - timedelta(days=10),
            items_data=[
                {'product': rm_segun, 'quantity_ordered': Decimal('100.0000'), 'unit_price': Decimal('450.00')},
                {'product': rm_meho, 'quantity_ordered': Decimal('150.0000'), 'unit_price': Decimal('220.00')},
            ],
            user=pur_u,
        )
        po1 = ProcurementService.approve_purchase_order(po1, user=mgr_u)
        ProcurementService.process_goods_receipt(
            po=po1,
            warehouse=wh_savar,
            receipt_date=date.today() - timedelta(days=8),
            items_receipt_data=[
                {'po_item': po1.items.get(product=rm_segun), 'quantity_accepted': Decimal('100.0000')},
                {'po_item': po1.items.get(product=rm_meho), 'quantity_accepted': Decimal('150.0000')},
            ],
            user=pur_u,
        )
        ProcurementService.record_supplier_payment(
            po=po1,
            amount=Decimal('78000.00'),
            payment_method='BANK_TRANSFER',
            transaction_id='DBBL-TXN-88412',
            user=mgr_u,
        )

        # PO 2: Approved & Waiting for Delivery
        po2 = ProcurementService.create_purchase_order(
            supplier=sup_partex,
            order_date=date.today() - timedelta(days=2),
            items_data=[
                {'product': rm_ply, 'quantity_ordered': Decimal('50.0000'), 'unit_price': Decimal('1850.00')},
                {'product': rm_lacq, 'quantity_ordered': Decimal('60.0000'), 'unit_price': Decimal('680.00')},
            ],
            user=pur_u,
        )
        ProcurementService.approve_purchase_order(po2, user=mgr_u)

        # 7. Bills of Materials (BOM) & Production Orders
        bom_bed = BillOfMaterial.objects.create(product=fg_bed, bom_code='BOM-BED-01', version='1.0', is_active=True)
        BOMItem.objects.create(bom=bom_bed, raw_material=rm_segun, quantity_required=Decimal('35.0000'), scrap_percentage=Decimal('5.00'))
        BOMItem.objects.create(bom=bom_bed, raw_material=rm_ply, quantity_required=Decimal('2.0000'), scrap_percentage=Decimal('0.00'))
        BOMItem.objects.create(bom=bom_bed, raw_material=rm_lacq, quantity_required=Decimal('3.0000'), scrap_percentage=Decimal('0.00'))

        bom_dining = BillOfMaterial.objects.create(product=fg_dining, bom_code='BOM-DIN-02', version='1.0', is_active=True)
        BOMItem.objects.create(bom=bom_dining, raw_material=rm_segun, quantity_required=Decimal('45.0000'), scrap_percentage=Decimal('5.00'))
        BOMItem.objects.create(bom=bom_dining, raw_material=rm_lacq, quantity_required=Decimal('4.0000'), scrap_percentage=Decimal('0.00'))

        bom_wardrobe = BillOfMaterial.objects.create(product=fg_wardrobe, bom_code='BOM-WARD-04', version='1.0', is_active=True)
        BOMItem.objects.create(bom=bom_wardrobe, raw_material=rm_meho, quantity_required=Decimal('40.0000'), scrap_percentage=Decimal('5.00'))
        BOMItem.objects.create(bom=bom_wardrobe, raw_material=rm_ply, quantity_required=Decimal('3.0000'), scrap_percentage=Decimal('0.00'))
        BOMItem.objects.create(bom=bom_wardrobe, raw_material=rm_hinge, quantity_required=Decimal('12.0000'), scrap_percentage=Decimal('0.00'))

        # Production Order 1: Completed & QC Passed (consumes lacquer down below min threshold to trigger low-stock alert!)
        prd1 = ProductionService.create_production_order(
            product=fg_bed, bom=bom_bed, target_quantity=Decimal('4.0000'),
            target_warehouse=wh_gazipur, user=prod_u,
        )
        prd1 = ProductionService.start_production(prd1, warehouse=wh_savar, user=prod_u)
        out1 = ProductionService.complete_production(prd1, quantity_produced=Decimal('4.0000'), user=prod_u)
        ProductionService.perform_quality_inspection(
            order=prd1, output_batch=out1,
            quantity_inspected=Decimal('4.0000'), quantity_passed=Decimal('4.0000'), quantity_failed=Decimal('0.0000'),
            user=prod_u,
        )

        # Production Order 2: Planned for tomorrow
        ProductionService.create_production_order(
            product=fg_wardrobe, bom=bom_wardrobe, target_quantity=Decimal('5.0000'),
            target_warehouse=wh_gazipur, user=prod_u,
        )

        # 8. Bangladeshi Customers & Sales Workflow
        cust_banani = Customer.objects.create(
            customer_code='CUST-DHK-01', name='Banani Prestige Living Showroom',
            contact_person='Tanvir Ahmed', email='tanvir@bananiliving.com.bd',
            phone='+880-1715-112233', billing_address='Road 11, Banani, Dhaka 1213',
            shipping_address='Road 11, Banani, Dhaka 1213', credit_limit=Decimal('1000000.00'),
        )
        cust_uttara = Customer.objects.create(
            customer_code='CUST-UTT-02', name='Uttara Corporate Furnishers',
            contact_person='Sabina Yasmin', email='procurement@uttarafurnish.com.bd',
            phone='+880-1812-334455', billing_address='Sector 7, Uttara, Dhaka 1230',
            shipping_address='Sector 7, Uttara, Dhaka 1230', credit_limit=Decimal('800000.00'),
        )
        cust_sylhet = Customer.objects.create(
            customer_code='CUST-SYL-03', name='Sylhet Grand Resort & Suites',
            contact_person='Faisal Chowdhury', email='gm@sylhetgrand.com.bd',
            phone='+880-1711-667788', billing_address='Zindabazar, Sylhet 3100',
            shipping_address='Airport Road, Sylhet 3100', credit_limit=Decimal('1500000.00'),
        )

        # Sale 1: Delivered, Invoiced, Fully Paid
        so1 = SalesService.create_sales_order(
            customer=cust_banani,
            order_date=date.today() - timedelta(days=5),
            items_data=[
                {'product': fg_bed, 'quantity_ordered': Decimal('3.0000'), 'unit_price': Decimal('48500.00')},
                {'product': fg_chair, 'quantity_ordered': Decimal('6.0000'), 'unit_price': Decimal('9500.00')},
            ],
            user=sales_u,
        )
        so1 = SalesService.confirm_sales_order(so1, user=sales_u)
        SalesService.process_delivery(
            order=so1, dispatch_warehouse=wh_gazipur, delivery_date=date.today() - timedelta(days=4),
            items_data=[
                {'so_item': so1.items.get(product=fg_bed), 'quantity_delivered': Decimal('3.0000')},
                {'so_item': so1.items.get(product=fg_chair), 'quantity_delivered': Decimal('6.0000')},
            ],
            tracking_number='SA-PARIBAHAN-9012', user=sales_u,
        )
        inv1 = SalesService.generate_invoice(so1, tax_rate=Decimal('0.00'), user=sales_u)
        SalesService.record_customer_payment(
            invoice=inv1, amount=inv1.total_amount, payment_method='BANK_TRANSFER',
            transaction_reference='BRAC-EFT-77210', user=sales_u,
        )

        # Sale 2: Delivered, Invoiced, Partially Paid
        so2 = SalesService.create_sales_order(
            customer=cust_sylhet,
            order_date=date.today() - timedelta(days=2),
            items_data=[
                {'product': fg_dining, 'quantity_ordered': Decimal('2.0000'), 'unit_price': Decimal('56000.00')},
                {'product': fg_sofa, 'quantity_ordered': Decimal('2.0000'), 'unit_price': Decimal('64000.00')},
            ],
            user=sales_u,
        )
        so2 = SalesService.confirm_sales_order(so2, user=sales_u)
        SalesService.process_delivery(
            order=so2, dispatch_warehouse=wh_gazipur, delivery_date=date.today() - timedelta(days=1),
            items_data=[
                {'so_item': so2.items.get(product=fg_dining), 'quantity_delivered': Decimal('2.0000')},
                {'so_item': so2.items.get(product=fg_sofa), 'quantity_delivered': Decimal('2.0000')},
            ],
            tracking_number='SUNDARBAN-COURIER-4421', user=sales_u,
        )
        inv2 = SalesService.generate_invoice(so2, tax_rate=Decimal('0.00'), user=sales_u)
        SalesService.record_customer_payment(
            invoice=inv2, amount=Decimal('120000.00'), payment_method='CHEQUE',
            transaction_reference='CITY-CHQ-003912', user=sales_u,
        )

        # Sale 3: Confirmed & Waiting for Dispatch
        so3 = SalesService.create_sales_order(
            customer=cust_uttara,
            order_date=date.today(),
            items_data=[
                {'product': fg_wardrobe, 'quantity_ordered': Decimal('3.0000'), 'unit_price': Decimal('41000.00')},
            ],
            user=sales_u,
        )
        SalesService.confirm_sales_order(so3, user=sales_u)

        # 9. Factory Operational Expenses (BDT / Local Factory Costs)
        FinanceService.record_expense('RENT', Decimal('65000.00'), date.today() - timedelta(days=6), 'Savar Factory & Tongi Warehouse Monthly Rent', user=mgr_u)
        FinanceService.record_expense('UTILITY', Decimal('18500.00'), date.today() - timedelta(days=3), 'DESCO Industrial Electricity Bill - Savar Plant', user=mgr_u)
        FinanceService.record_expense('SALARY', Decimal('45000.00'), date.today() - timedelta(days=2), 'Master Carpenter & Lacquer Technician Weekly Payroll', user=mgr_u)
        FinanceService.record_expense('LOGISTICS', Decimal('12000.00'), date.today() - timedelta(days=1), 'Covered Van Freight (Savar to Banani & Sylhet)', user=mgr_u)

        self.stdout.write(self.style.SUCCESS('Successfully seeded Bangladeshi Furniture Factory demo dataset!'))
