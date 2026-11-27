from django.test import TestCase
from django.contrib.auth.models import User, Group
from rest_framework.test import APIClient
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from decimal import Decimal
from datetime import date

from apps.accounts.models import Employee
from apps.inventory.models import Category, Product, Warehouse, Stock, StockTransaction
from apps.procurement.models import (
    Supplier,
    PurchaseOrder,
    PurchaseOrderItem,
    GoodsReceipt,
    GoodsReceiptItem,
    SupplierPayment
)
from apps.procurement.services import ProcurementService

class ProcurementWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Groups
        self.admin_group = Group.objects.create(name='Admin')
        self.mgr_group = Group.objects.create(name='Manager')
        self.pur_group = Group.objects.create(name='Purchase Staff')
        self.inv_group = Group.objects.create(name='Inventory Staff')

        # Staff Users
        self.mgr_user = User.objects.create_user(username='mgr_pro', password='PassWord123!')
        self.mgr_user.groups.add(self.mgr_group)
        Employee.objects.create(user=self.mgr_user, department='Management')

        self.pur_user = User.objects.create_user(username='pur_pro', password='PassWord123!')
        self.pur_user.groups.add(self.pur_group)
        Employee.objects.create(user=self.pur_user, department='Purchasing')

        self.inv_user = User.objects.create_user(username='inv_pro', password='PassWord123!')
        self.inv_user.groups.add(self.inv_group)
        Employee.objects.create(user=self.inv_user, department='Warehouse')

        # Master Data
        self.category = Category.objects.create(name='Lumber', code='LBR')
        self.raw_wood = Product.objects.create(
            sku='WD-OAK-01',
            name='Solid Oak Timber',
            category=self.category,
            type='RAW_MATERIAL',
            unit_of_measure='SQFT',
            unit_cost=Decimal('10.00'),
            unit_price=Decimal('0.00')
        )
        self.warehouse = Warehouse.objects.create(
            code='WH-RAW',
            name='Raw Warehouse',
            location='Floor 1',
            warehouse_type='RAW_MATERIALS'
        )
        self.supplier = Supplier.objects.create(
            code='SUP-01',
            name='Timber Suppliers Inc.',
            email='sales@timber.com',
            phone='+1-555-4567',
            address='88 Forest Rd'
        )

    def get_auth_header(self, user):
        refresh = RefreshToken.for_user(user)
        return {'HTTP_AUTHORIZATION': f'Bearer {str(refresh.access_token)}'}

    def test_purchase_order_creation_and_approval_workflow(self):
        """Purchase staff creates PO; Manager approves it."""
        pur_header = self.get_auth_header(self.pur_user)
        mgr_header = self.get_auth_header(self.mgr_user)

        # 1. Purchase staff creates PO via REST API
        po_payload = {
            'supplier': self.supplier.id,
            'order_date': str(date.today()),
            'notes': 'Test procurement order',
            'items': [
                {
                    'product': self.raw_wood.id,
                    'quantity_ordered': '100.0000',
                    'unit_price': '10.00'
                }
            ]
        }
        create_resp = self.client.post('/api/v1/procurement/purchase-orders/', po_payload, format='json', **pur_header)
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        po_id = create_resp.data['id']
        po = PurchaseOrder.objects.get(id=po_id)
        self.assertEqual(po.status, 'DRAFT')
        self.assertEqual(po.total_amount, Decimal('1000.00'))

        # 2. Purchase staff cannot approve the PO
        pur_approve_resp = self.client.post(f'/api/v1/procurement/purchase-orders/{po_id}/approve/', **pur_header)
        self.assertEqual(pur_approve_resp.status_code, status.HTTP_403_FORBIDDEN)

        # 3. Manager approves PO
        mgr_approve_resp = self.client.post(f'/api/v1/procurement/purchase-orders/{po_id}/approve/', **mgr_header)
        self.assertEqual(mgr_approve_resp.status_code, status.HTTP_200_OK)
        po.refresh_from_db()
        self.assertEqual(po.status, 'APPROVED')
        self.assertEqual(po.approved_by, self.mgr_user)

    def test_partial_goods_receipt_and_stock_increase(self):
        """
        Tests partial receiving against an approved PO:
        - 1st delivery receives 40 of 100 -> PARTIALLY_RECEIVED, stock increases by 40
        - 2nd delivery receives remaining 60 of 100 -> COMPLETED, stock increases to 100
        """
        # Create & approve PO for 100 units
        po = ProcurementService.create_purchase_order(
            supplier=self.supplier,
            order_date=date.today(),
            items_data=[{'product': self.raw_wood, 'quantity_ordered': Decimal('100.0000'), 'unit_price': Decimal('10.00')}],
            user=self.pur_user
        )
        ProcurementService.approve_purchase_order(po, self.mgr_user)
        po_item = po.items.first()

        inv_header = self.get_auth_header(self.inv_user)

        # First Delivery: 40 units accepted
        grn1_payload = {
            'warehouse': self.warehouse.id,
            'receipt_date': str(date.today()),
            'delivery_note_reference': 'DN-PART-01',
            'items': [
                {
                    'po_item': po_item.id,
                    'quantity_accepted': '40.0000',
                    'quantity_rejected': '0.0000'
                }
            ]
        }
        grn1_resp = self.client.post(f'/api/v1/procurement/purchase-orders/{po.id}/receive/', grn1_payload, format='json', **inv_header)
        self.assertEqual(grn1_resp.status_code, status.HTTP_201_CREATED)

        po.refresh_from_db()
        po_item.refresh_from_db()
        self.assertEqual(po.status, 'PARTIALLY_RECEIVED')
        self.assertEqual(po_item.quantity_received, Decimal('40.0000'))

        # Verify physical stock in warehouse
        stock = Stock.objects.get(product=self.raw_wood, warehouse=self.warehouse)
        self.assertEqual(stock.quantity_on_hand, Decimal('40.0000'))

        # Verify stock transaction ledger record
        txn1 = StockTransaction.objects.filter(reference_document_type='GOODS_RECEIPT').latest('created_at')
        self.assertEqual(txn1.quantity, Decimal('40.0000'))
        self.assertEqual(txn1.balance_after, Decimal('40.0000'))

        # Second Delivery: remaining 60 units accepted
        grn2_payload = {
            'warehouse': self.warehouse.id,
            'receipt_date': str(date.today()),
            'delivery_note_reference': 'DN-PART-02',
            'items': [
                {
                    'po_item': po_item.id,
                    'quantity_accepted': '60.0000',
                    'quantity_rejected': '0.0000'
                }
            ]
        }
        grn2_resp = self.client.post(f'/api/v1/procurement/purchase-orders/{po.id}/receive/', grn2_payload, format='json', **inv_header)
        self.assertEqual(grn2_resp.status_code, status.HTTP_201_CREATED)

        po.refresh_from_db()
        po_item.refresh_from_db()
        self.assertEqual(po.status, 'COMPLETED')
        self.assertEqual(po_item.quantity_received, Decimal('100.0000'))

        stock.refresh_from_db()
        self.assertEqual(stock.quantity_on_hand, Decimal('100.0000'))

    def test_over_receiving_rejected(self):
        """Receiving more than the ordered quantity must be rejected."""
        po = ProcurementService.create_purchase_order(
            supplier=self.supplier,
            order_date=date.today(),
            items_data=[{'product': self.raw_wood, 'quantity_ordered': Decimal('50.0000'), 'unit_price': Decimal('10.00')}],
            user=self.pur_user
        )
        ProcurementService.approve_purchase_order(po, self.mgr_user)
        po_item = po.items.first()

        inv_header = self.get_auth_header(self.inv_user)
        over_receipt_payload = {
            'warehouse': self.warehouse.id,
            'receipt_date': str(date.today()),
            'items': [
                {
                    'po_item': po_item.id,
                    'quantity_accepted': '60.0000',  # 60 > 50 ordered
                    'quantity_rejected': '0.0000'
                }
            ]
        }
        resp = self.client.post(f'/api/v1/procurement/purchase-orders/{po.id}/receive/', over_receipt_payload, format='json', **inv_header)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(resp.data['success'])

    def test_unapproved_po_cannot_be_received(self):
        """Goods cannot be received against a draft PO."""
        po = ProcurementService.create_purchase_order(
            supplier=self.supplier,
            order_date=date.today(),
            items_data=[{'product': self.raw_wood, 'quantity_ordered': Decimal('50.0000'), 'unit_price': Decimal('10.00')}],
            user=self.pur_user
        )
        # Not approved (status = DRAFT)
        po_item = po.items.first()

        inv_header = self.get_auth_header(self.inv_user)
        payload = {
            'warehouse': self.warehouse.id,
            'receipt_date': str(date.today()),
            'items': [{'po_item': po_item.id, 'quantity_accepted': '10.0000'}]
        }
        resp = self.client.post(f'/api/v1/procurement/purchase-orders/{po.id}/receive/', payload, format='json', **inv_header)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("must be APPROVED", str(resp.data))

    def test_supplier_payment_workflow(self):
        """Payment disbursements can only be recorded up to total PO amount by Manager."""
        po = ProcurementService.create_purchase_order(
            supplier=self.supplier,
            order_date=date.today(),
            items_data=[{'product': self.raw_wood, 'quantity_ordered': Decimal('50.0000'), 'unit_price': Decimal('10.00')}],
            user=self.pur_user
        )
        ProcurementService.approve_purchase_order(po, self.mgr_user)
        # Total is $500.00

        mgr_header = self.get_auth_header(self.mgr_user)

        # Payment 1: $300.00 (Valid)
        pay_resp = self.client.post('/api/v1/procurement/supplier-payments/', {
            'purchase_order': po.id,
            'amount': '300.00',
            'payment_method': 'BANK_TRANSFER',
            'transaction_id': 'TXN-WIRE-999'
        }, format='json', **mgr_header)
        self.assertEqual(pay_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(po.payments.count(), 1)

        # Payment 2: $300.00 (Invalid - only $200.00 balance remaining)
        pay_resp2 = self.client.post('/api/v1/procurement/supplier-payments/', {
            'purchase_order': po.id,
            'amount': '300.00',
            'payment_method': 'BANK_TRANSFER'
        }, format='json', **mgr_header)
        self.assertEqual(pay_resp2.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("exceeds remaining balance", str(pay_resp2.data))

