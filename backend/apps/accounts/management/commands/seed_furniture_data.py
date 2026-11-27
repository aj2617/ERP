from django.core.management.base import BaseCommand
from django.contrib.auth.models import User, Group, Permission
from django.db import transaction
from decimal import Decimal
from datetime import date

from apps.accounts.models import Employee, ActivityLog
from apps.inventory.models import Category, Product, Warehouse, Stock, StockTransaction
from apps.procurement.models import Supplier, PurchaseOrder, PurchaseOrderItem
from apps.production.models import BillOfMaterial, BOMItem
from apps.sales.models import Customer
from apps.finance.models import Expense

class Command(BaseCommand):
    help = 'Seeds initial sample data for Furniture Manufacturing ERP'

    @transaction.atomic
    def handle(self, *args, **options):
        self.stdout.write("Initializing Role Groups...")
        roles = [
            'Admin',
            'Manager',
            'Inventory Staff',
            'Purchase Staff',
            'Production Staff',
            'Sales Staff'
        ]
        group_objs = {}
        for role_name in roles:
            grp, _ = Group.objects.get_or_create(name=role_name)
            group_objs[role_name] = grp

        self.stdout.write("Creating Users & Employees...")
        staff_data = [
            ('admin', 'admin@furnimfg.com', 'Admin', 'User', 'Admin', 'Executive Office', '+1-555-0100'),
            ('manager_john', 'john.mgr@furnimfg.com', 'John', 'Carter', 'Manager', 'Plant Operations', '+1-555-0101'),
            ('inv_sarah', 'sarah.inv@furnimfg.com', 'Sarah', 'Connor', 'Inventory Staff', 'Warehouse & Logistics', '+1-555-0102'),
            ('pur_mike', 'mike.pur@furnimfg.com', 'Mike', 'Ross', 'Purchase Staff', 'Procurement & Supply Chain', '+1-555-0103'),
            ('prod_david', 'david.prod@furnimfg.com', 'David', 'Miller', 'Production Staff', 'Assembly Floor', '+1-555-0104'),
            ('sales_emily', 'emily.sales@furnimfg.com', 'Emily', 'Stone', 'Sales Staff', 'Corporate Sales', '+1-555-0105'),
        ]

        users = {}
        for uname, email, fname, lname, role_name, dept, phone in staff_data:
            user, created = User.objects.get_or_create(
                username=uname,
                defaults={
                    'email': email,
                    'first_name': fname,
                    'last_name': lname,
                    'is_staff': True,
                    'is_superuser': (role_name == 'Admin')
                }
            )
            if created:
                user.set_password('AdminPass123!')
                user.save()
            user.groups.add(group_objs[role_name])
            users[uname] = user

            Employee.objects.get_or_create(
                user=user,
                defaults={
                    'department': dept,
                    'phone': phone,
                    'is_active': True
                }
            )

        self.stdout.write("Creating Warehouses...")
        wh_raw, _ = Warehouse.objects.get_or_create(
            code='WH-RAW-01',
            defaults={
                'name': 'North Timber & Raw Materials Yard',
                'location': 'Building A, Industrial Zone 4',
                'warehouse_type': 'RAW_MATERIALS'
            }
        )
        wh_fin, _ = Warehouse.objects.get_or_create(
            code='WH-FIN-01',
            defaults={
                'name': 'Central Finished Furniture Depot',
                'location': 'Building C, Industrial Zone 4',
                'warehouse_type': 'FINISHED_GOODS'
            }
        )

        self.stdout.write("Creating Inventory Categories...")
        cat_timber, _ = Category.objects.get_or_create(name='Timber & Lumber', code='TIMBER', defaults={'description': 'Solid hardwood and processed timber planks'})
        cat_hardware, _ = Category.objects.get_or_create(name='Hardware & Fasteners', code='HARDWARE', defaults={'description': 'Steel screws, brackets, hinges and metal components'})
        cat_finishing, _ = Category.objects.get_or_create(name='Paints & Varnishes', code='FINISHING', defaults={'description': 'Polyurethane coatings, stains, wood primers and adhesives'})
        cat_furniture, _ = Category.objects.get_or_create(name='Finished Furniture', code='FURNITURE', defaults={'description': 'Commercial and domestic finished furniture pieces'})

        self.stdout.write("Creating Master Products...")
        products_def = [
            # Raw Materials
            ('WD-OAK-001', 'Premium Solid Oak Timber (1x6 in)', cat_timber, 'RAW_MATERIAL', 'SQFT', 200, 500, 12.50, 0.00),
            ('WD-PIN-001', 'Treated Pine Wood Planks (2x4 in)', cat_timber, 'RAW_MATERIAL', 'SQFT', 300, 600, 6.20, 0.00),
            ('HDW-SCR-001', 'Heavy Duty Steel Wood Screws 2.5"', cat_hardware, 'RAW_MATERIAL', 'PCS', 1000, 5000, 0.15, 0.00),
            ('CHM-VAR-001', 'Clear Polyurethane Satin Varnish', cat_finishing, 'RAW_MATERIAL', 'LITER', 50, 100, 18.00, 0.00),
            ('CHM-GLU-001', 'Industrial Waterproof Wood Adhesive', cat_finishing, 'RAW_MATERIAL', 'LITER', 30, 80, 14.50, 0.00),
            # Finished Goods
            ('FURN-DT-OAK', 'Solid Oak 6-Seater Dining Table', cat_furniture, 'FINISHED_GOOD', 'PCS', 5, 10, 420.00, 850.00),
            ('FURN-CH-OAK', 'Ergonomic Oak Dining Chair', cat_furniture, 'FINISHED_GOOD', 'PCS', 20, 40, 75.00, 180.00),
            ('FURN-DK-PIN', 'Minimalist Scandinavian Pine Study Desk', cat_furniture, 'FINISHED_GOOD', 'PCS', 8, 15, 140.00, 320.00),
        ]

        products = {}
        for sku, name, cat, ptype, uom, min_stk, reorder, cost, price in products_def:
            p, _ = Product.objects.get_or_create(
                sku=sku,
                defaults={
                    'name': name,
                    'category': cat,
                    'type': ptype,
                    'unit_of_measure': uom,
                    'minimum_stock_level': Decimal(str(min_stk)),
                    'reorder_quantity': Decimal(str(reorder)),
                    'unit_cost': Decimal(str(cost)),
                    'unit_price': Decimal(str(price)),
                }
            )
            products[sku] = p

        self.stdout.write("Initializing Warehouse Stock Balances...")
        initial_stocks = [
            (products['WD-OAK-001'], wh_raw, Decimal('1200.0000')),
            (products['WD-PIN-001'], wh_raw, Decimal('2500.0000')),
            (products['HDW-SCR-001'], wh_raw, Decimal('15000.0000')),
            (products['CHM-VAR-001'], wh_raw, Decimal('350.0000')),
            (products['CHM-GLU-001'], wh_raw, Decimal('180.0000')),
            (products['FURN-DT-OAK'], wh_fin, Decimal('12.0000')),
            (products['FURN-CH-OAK'], wh_fin, Decimal('48.0000')),
            (products['FURN-DK-PIN'], wh_fin, Decimal('20.0000')),
        ]
        for prod, wh, qty in initial_stocks:
            stock, created = Stock.objects.get_or_create(
                product=prod,
                warehouse=wh,
                defaults={'quantity_on_hand': qty, 'quantity_reserved': Decimal('0.0000')}
            )
            if created:
                StockTransaction.objects.create(
                    transaction_reference=f"INIT-{prod.sku}-{wh.code}",
                    product=prod,
                    warehouse=wh,
                    transaction_type='ADJUSTMENT_IN',
                    quantity=qty,
                    direction='IN',
                    balance_after=qty,
                    unit_cost=prod.unit_cost,
                    reference_document_type='SYSTEM_INIT',
                    reference_document_id='INITIAL_LOAD',
                    created_by=users['admin']
                )

        self.stdout.write("Creating Bill of Materials (BOM)...")
        # BOM for Dining Table
        bom_table, _ = BillOfMaterial.objects.get_or_create(
            bom_code='BOM-OAK-DT-01',
            defaults={
                'product': products['FURN-DT-OAK'],
                'version': 'v1.0',
                'is_active': True,
                'notes': 'Standard 6-seater solid oak table with polyurethane finish',
                'created_by': users['manager_john']
            }
        )
        BOMItem.objects.get_or_create(bom=bom_table, raw_material=products['WD-OAK-001'], defaults={'quantity_required': Decimal('35.0000'), 'scrap_percentage': Decimal('5.00')})
        BOMItem.objects.get_or_create(bom=bom_table, raw_material=products['HDW-SCR-001'], defaults={'quantity_required': Decimal('24.0000'), 'scrap_percentage': Decimal('0.00')})
        BOMItem.objects.get_or_create(bom=bom_table, raw_material=products['CHM-VAR-001'], defaults={'quantity_required': Decimal('1.5000'), 'scrap_percentage': Decimal('2.00')})
        BOMItem.objects.get_or_create(bom=bom_table, raw_material=products['CHM-GLU-001'], defaults={'quantity_required': Decimal('0.5000'), 'scrap_percentage': Decimal('0.00')})

        # BOM for Dining Chair
        bom_chair, _ = BillOfMaterial.objects.get_or_create(
            bom_code='BOM-OAK-CH-01',
            defaults={
                'product': products['FURN-CH-OAK'],
                'version': 'v1.0',
                'is_active': True,
                'notes': 'Reinforced oak dining chair with curved backrest',
                'created_by': users['manager_john']
            }
        )
        BOMItem.objects.get_or_create(bom=bom_chair, raw_material=products['WD-OAK-001'], defaults={'quantity_required': Decimal('8.5000'), 'scrap_percentage': Decimal('4.00')})
        BOMItem.objects.get_or_create(bom=bom_chair, raw_material=products['HDW-SCR-001'], defaults={'quantity_required': Decimal('12.0000'), 'scrap_percentage': Decimal('0.00')})
        BOMItem.objects.get_or_create(bom=bom_chair, raw_material=products['CHM-VAR-001'], defaults={'quantity_required': Decimal('0.4000'), 'scrap_percentage': Decimal('2.00')})

        self.stdout.write("Creating Suppliers...")
        sup_timber, _ = Supplier.objects.get_or_create(
            code='SUP-TIMBER-01',
            defaults={
                'name': 'Northern Forestry & Hardwoods Ltd.',
                'contact_person': 'Robert Vance',
                'email': 'orders@northernforestry.com',
                'phone': '+1-555-0201',
                'address': '400 Timber Ridge Road, Oregon',
                'payment_terms_days': 30
            }
        )
        sup_hdw, _ = Supplier.objects.get_or_create(
            code='SUP-HDW-01',
            defaults={
                'name': 'Apex Precision Fasteners Corp.',
                'contact_person': 'Linda Martinez',
                'email': 'sales@apexfasteners.com',
                'phone': '+1-555-0202',
                'address': '720 Industrial Blvd, Ohio',
                'payment_terms_days': 45
            }
        )

        self.stdout.write("Creating Customers...")
        Customer.objects.get_or_create(
            customer_code='CUST-MOD-001',
            defaults={
                'name': 'Modern Living Interiors Retail Ltd.',
                'contact_person': 'Jennifer Hayes',
                'email': 'procurement@modernliving.com',
                'phone': '+1-555-0301',
                'billing_address': '850 Design Plaza, Suite 400, Chicago, IL',
                'shipping_address': 'Distribution Hub B, 1200 Logistics Pkwy, Chicago, IL',
                'credit_limit': Decimal('50000.00')
            }
        )

        self.stdout.write("Creating Sample Operational Expenses...")
        Expense.objects.get_or_create(
            voucher_number='EXP-202611-0001',
            defaults={
                'category': 'UTILITY',
                'amount': Decimal('1450.00'),
                'expense_date': date.today(),
                'description': 'Monthly manufacturing facility electricity bill for heavy machinery',
                'recorded_by': users['admin']
            }
        )

        self.stdout.write(self.style.SUCCESS('Successfully seeded furniture manufacturing sample dataset!'))

