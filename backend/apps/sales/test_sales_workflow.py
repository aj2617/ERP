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
from apps.sales.models import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    Delivery,
    DeliveryItem,
    Invoice,
    Payment
)
from apps.sales.services import SalesService
from apps.finance.models import Expense
from apps.finance.services import FinanceService

class SalesAndFinanceWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Groups
        self.admin_group = Group.objects.create(name='Admin')
        self.mgr_group = Group.objects.create(name='Manager')
        self.sales_group = Group.objects.create(name='Sales Staff')

        # Users
        self.sales_user = User.objects.create_user(username='sales_rep', password='PassWord123!')
        self.sales_user.groups.add(self.sales_group)
        Employee.objects.create(user=self.sales_user, department='Sales')

        self.mgr_user = User.objects.create_user(username='mgr_fin', password='PassWord123!')
        self.mgr_user.groups.add(self.mgr_group)
        Employee.objects.create(user=self.mgr_user, department='Finance')

        # Catalog
        self.category = Category.objects.create(name='Furniture', code='FURN')
        self.table = Product.objects.create(
            sku='TAB-01',
            name='Dining Table',
            category=self.category,
            type='FINISHED_GOOD',
            unit_of_measure='PCS',
            unit_cost=Decimal('200.00'),
            unit_price=Decimal('500.00')
        )
        self.wh_fin = Warehouse.objects.create(
            code='WH-FIN',
            name='Central Finished Depot',
            location='Floor 1',
            warehouse_type='FINISHED_GOODS'
        )

        # Customer with $2,000 credit limit
        self.customer = Customer.objects.create(
            customer_code='CUST-ABC-01',
            name='ABC Home Living',
            email='procurement@abchome.com',
            phone='+1-555-7788',
            billing_address='100 Design St',
            shipping_address='200 Logistics Way',
            credit_limit=Decimal('2000.00'),
            is_active=True
        )

    def get_auth_header(self, user):
        refresh = RefreshToken.for_user(user)
        return {'HTTP_AUTHORIZATION': f'Bearer {str(refresh.access_token)}'}

    def test_credit_limit_validation_on_order_creation(self):
        """Orders exceeding customer credit limit must be rejected."""
        sales_header = self.get_auth_header(self.sales_user)

        # Attempt to order 5 tables @ $500 = $2,500 (> credit limit $2,000)
        invalid_payload = {
            'customer': self.customer.id,
            'items': [
                {
                    'product': self.table.id,
                    'quantity_ordered': '5.0000',
                    'unit_price': '500.00'
                }
            ]
        }
        resp = self.client.post('/api/v1/sales/sales-orders/', invalid_payload, format='json', **sales_header)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("exceeds available credit limit", str(resp.data))

        # Order 3 tables @ $500 = $1,500 (<= $2,000) -> Allowed
        valid_payload = {
            'customer': self.customer.id,
            'items': [
                {
                    'product': self.table.id,
                    'quantity_ordered': '3.0000',
                    'unit_price': '500.00'
                }
            ]
        }
        valid_resp = self.client.post('/api/v1/sales/sales-orders/', valid_payload, format='json', **sales_header)
        self.assertEqual(valid_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(valid_resp.data['total_amount'], '1500.00')

    def test_partial_delivery_and_automatic_stock_deduction(self):
        """
        Tests order confirmation, partial dispatch with automatic stock deduction,
        and completion of delivery.
        """
        # Stock 10 tables into WH-FIN
        InventoryService.add_stock(self.table, self.wh_fin, Decimal('10.0000'), 'PRODUCTION_RECEIPT', 'QC', 'QC-001')

        # Create order for 4 tables
        order = SalesService.create_sales_order(
            customer=self.customer,
            order_date=date.today(),
            items_data=[{'product': self.table, 'quantity_ordered': Decimal('4.0000'), 'unit_price': Decimal('500.00')}],
            user=self.sales_user
        )
        sales_header = self.get_auth_header(self.sales_user)

        # Confirm order
        conf_resp = self.client.post(f'/api/v1/sales/sales-orders/{order.id}/confirm/', **sales_header)
        self.assertEqual(conf_resp.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.status, 'CONFIRMED')

        so_item = order.items.first()

        # 1st Dispatch: Deliver 2 tables
        deliv1_payload = {
            'dispatch_warehouse': self.wh_fin.id,
            'items': [{'so_item': so_item.id, 'quantity_delivered': '2.0000'}]
        }
        deliv1_resp = self.client.post(f'/api/v1/sales/sales-orders/{order.id}/dispatch/', deliv1_payload, format='json', **sales_header)
        self.assertEqual(deliv1_resp.status_code, status.HTTP_201_CREATED)

        order.refresh_from_db()
        so_item.refresh_from_db()
        self.assertEqual(order.status, 'PROCESSING')
        self.assertEqual(so_item.quantity_delivered, Decimal('2.0000'))

        # Verify physical stock in warehouse: 10 - 2 = 8
        stock = Stock.objects.get(product=self.table, warehouse=self.wh_fin)
        self.assertEqual(stock.quantity_on_hand, Decimal('8.0000'))

        # Verify outbound stock transaction recorded
        txn = StockTransaction.objects.filter(reference_document_type='DELIVERY').latest('created_at')
        self.assertEqual(txn.direction, 'OUT')
        self.assertEqual(txn.quantity, Decimal('2.0000'))
        self.assertEqual(txn.balance_after, Decimal('8.0000'))

        # 2nd Dispatch: Deliver remaining 2 tables
        deliv2_payload = {
            'dispatch_warehouse': self.wh_fin.id,
            'items': [{'so_item': so_item.id, 'quantity_delivered': '2.0000'}]
        }
        deliv2_resp = self.client.post(f'/api/v1/sales/sales-orders/{order.id}/dispatch/', deliv2_payload, format='json', **sales_header)
        self.assertEqual(deliv2_resp.status_code, status.HTTP_201_CREATED)

        order.refresh_from_db()
        so_item.refresh_from_db()
        self.assertEqual(order.status, 'DELIVERED')
        self.assertEqual(so_item.quantity_delivered, Decimal('4.0000'))

        stock.refresh_from_db()
        self.assertEqual(stock.quantity_on_hand, Decimal('6.0000'))

    def test_over_delivery_prevention(self):
        """Attempting to deliver more than remaining ordered quantity must fail."""
        InventoryService.add_stock(self.table, self.wh_fin, Decimal('10.0000'), 'INIT', 'INIT', '1')

        order = SalesService.create_sales_order(
            customer=self.customer,
            order_date=date.today(),
            items_data=[{'product': self.table, 'quantity_ordered': Decimal('2.0000'), 'unit_price': Decimal('500.00')}],
            user=self.sales_user
        )
        SalesService.confirm_sales_order(order, self.sales_user)
        so_item = order.items.first()
        sales_header = self.get_auth_header(self.sales_user)

        # Attempt to deliver 3 (> 2 ordered)
        resp = self.client.post(f'/api/v1/sales/sales-orders/{order.id}/dispatch/', {
            'dispatch_warehouse': self.wh_fin.id,
            'items': [{'so_item': so_item.id, 'quantity_delivered': '3.0000'}]
        }, format='json', **sales_header)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("exceeds remaining ordered quantity", str(resp.data))

    def test_invoice_and_payment_reconciliation(self):
        """
        Tests invoicing, partial payments, overpayment prevention, and paid settlement.
        """
        order = SalesService.create_sales_order(
            customer=self.customer,
            order_date=date.today(),
            items_data=[{'product': self.table, 'quantity_ordered': Decimal('2.0000'), 'unit_price': Decimal('500.00')}],
            user=self.sales_user
        )
        SalesService.confirm_sales_order(order, self.sales_user)
        sales_header = self.get_auth_header(self.sales_user)
        mgr_header = self.get_auth_header(self.mgr_user)

        # 1. Generate Invoice (Subtotal: $1,000, 10% tax = $100 -> Total: $1,100)
        inv_resp = self.client.post(f'/api/v1/sales/sales-orders/{order.id}/invoice/', {'tax_rate': '10.00'}, format='json', **sales_header)
        self.assertEqual(inv_resp.status_code, status.HTTP_201_CREATED)
        inv_id = inv_resp.data['data']['id']
        invoice = Invoice.objects.get(id=inv_id)
        self.assertEqual(invoice.total_amount, Decimal('1100.00'))
        self.assertEqual(invoice.payment_status, 'UNPAID')

        # 2. Payment 1: Partial payment of $400.00
        pay1_resp = self.client.post(f'/api/v1/sales/invoices/{inv_id}/pay/', {
            'amount': '400.00',
            'payment_method': 'BANK_TRANSFER'
        }, format='json', **mgr_header)
        self.assertEqual(pay1_resp.status_code, status.HTTP_201_CREATED)

        invoice.refresh_from_db()
        self.assertEqual(invoice.paid_amount, Decimal('400.00'))
        self.assertEqual(invoice.payment_status, 'PARTIALLY_PAID')

        # 3. Overpayment Attempt: Remaining is $700.00. Attempting to pay $750.00 must fail
        pay_over_resp = self.client.post(f'/api/v1/sales/invoices/{inv_id}/pay/', {
            'amount': '750.00',
            'payment_method': 'BANK_TRANSFER'
        }, format='json', **mgr_header)
        self.assertEqual(pay_over_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("exceeds remaining balance", str(pay_over_resp.data))

        # 4. Payment 2: Settle remaining $700.00
        pay2_resp = self.client.post(f'/api/v1/sales/invoices/{inv_id}/pay/', {
            'amount': '700.00',
            'payment_method': 'BANK_TRANSFER'
        }, format='json', **mgr_header)
        self.assertEqual(pay2_resp.status_code, status.HTTP_201_CREATED)

        invoice.refresh_from_db()
        self.assertEqual(invoice.paid_amount, Decimal('1100.00'))
        self.assertEqual(invoice.payment_status, 'PAID')

    def test_expense_management_and_profit_and_loss_report(self):
        """
        Tests expense recording and real-time Profit and Loss statement generation.
        """
        mgr_header = self.get_auth_header(self.mgr_user)

        # 1. Record Expenses: Utility $200, Rent $500 (Total Expenses: $700)
        self.client.post('/api/v1/finance/expenses/', {
            'category': 'UTILITY',
            'amount': '200.00',
            'description': 'Power bill'
        }, format='json', **mgr_header)

        self.client.post('/api/v1/finance/expenses/', {
            'category': 'RENT',
            'amount': '500.00',
            'description': 'Showroom rent'
        }, format='json', **mgr_header)

        # 2. Check Expense Summary Endpoint
        exp_summary_resp = self.client.get('/api/v1/finance/expenses/summary/', **mgr_header)
        self.assertEqual(exp_summary_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(str(exp_summary_resp.data['data']['total_expenses'])), Decimal('700.00'))

        # 3. Create an invoice of $2,000 revenue
        order = SalesService.create_sales_order(
            customer=self.customer,
            order_date=date.today(),
            items_data=[{'product': self.table, 'quantity_ordered': Decimal('4.0000'), 'unit_price': Decimal('500.00')}],
            user=self.sales_user
        )
        SalesService.confirm_sales_order(order, self.sales_user)
        SalesService.generate_invoice(order, tax_rate=Decimal('0.00'), user=self.sales_user)

        # 4. Check Profit & Loss statement
        # Revenue: $2,000.00
        # Expenses: $700.00
        # Net Profit: $2,000 - $700 = $1,300.00 (with 0 COGS in this run)
        pnl_resp = self.client.get('/api/v1/finance/expenses/profit-and-loss/', **mgr_header)
        self.assertEqual(pnl_resp.status_code, status.HTTP_200_OK)
        pnl_data = pnl_resp.data['data']
        self.assertEqual(Decimal(str(pnl_data['total_revenue'])), Decimal('2000.00'))
        self.assertEqual(Decimal(str(pnl_data['operating_expenses'])), Decimal('700.00'))
        self.assertEqual(Decimal(str(pnl_data['net_profit'])), Decimal('1300.00'))

