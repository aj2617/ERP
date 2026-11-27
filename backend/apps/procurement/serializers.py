from rest_framework import serializers
from decimal import Decimal
from apps.inventory.models import Product, Warehouse
from .models import (
    Supplier,
    PurchaseOrder,
    PurchaseOrderItem,
    GoodsReceipt,
    GoodsReceiptItem,
    SupplierPayment
)

class SupplierSerializer(serializers.ModelSerializer):
    po_count = serializers.IntegerField(source='purchase_orders.count', read_only=True)

    class Meta:
        model = Supplier
        fields = [
            'id', 'code', 'name', 'contact_person', 'email', 'phone',
            'address', 'tax_id', 'payment_terms_days', 'is_active',
            'po_count', 'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']


class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_uom = serializers.CharField(source='product.unit_of_measure', read_only=True)
    remaining_to_receive = serializers.SerializerMethodField()

    class Meta:
        model = PurchaseOrderItem
        fields = [
            'id', 'product', 'product_sku', 'product_name', 'product_uom',
            'quantity_ordered', 'quantity_received', 'remaining_to_receive',
            'unit_price', 'subtotal'
        ]
        read_only_fields = ['quantity_received', 'subtotal']

    def get_remaining_to_receive(self, obj):
        return obj.quantity_ordered - obj.quantity_received


class PurchaseOrderItemCreateSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.filter(is_active=True))
    quantity_ordered = serializers.DecimalField(max_digits=12, decimal_places=4, min_value=Decimal('0.0001'))
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.00'))


class PurchaseOrderSerializer(serializers.ModelSerializer):
    items = PurchaseOrderItemSerializer(many=True, read_only=True)
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    supplier_code = serializers.CharField(source='supplier.code', read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_username = serializers.CharField(source='approved_by.username', read_only=True)
    total_paid = serializers.SerializerMethodField()
    balance_due = serializers.SerializerMethodField()

    class Meta:
        model = PurchaseOrder
        fields = [
            'id', 'po_number', 'supplier', 'supplier_code', 'supplier_name',
            'order_date', 'expected_delivery_date', 'status', 'total_amount',
            'total_paid', 'balance_due', 'notes', 'created_by', 'created_by_username',
            'approved_by', 'approved_by_username', 'items', 'created_at', 'updated_at'
        ]
        read_only_fields = ['po_number', 'status', 'total_amount', 'created_by', 'approved_by', 'created_at', 'updated_at']

    def get_total_paid(self, obj):
        payments = obj.payments.filter(status='COMPLETED')
        return sum(p.amount for p in payments) if payments else Decimal('0.00')

    def get_balance_due(self, obj):
        return obj.total_amount - self.get_total_paid(obj)


class PurchaseOrderCreateSerializer(serializers.Serializer):
    supplier = serializers.PrimaryKeyRelatedField(queryset=Supplier.objects.filter(is_active=True))
    order_date = serializers.DateField(required=False)
    expected_delivery_date = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True)
    items = PurchaseOrderItemCreateSerializer(many=True, min_length=1)


class GoodsReceiptItemSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)

    class Meta:
        model = GoodsReceiptItem
        fields = [
            'id', 'po_item', 'product', 'product_sku', 'product_name',
            'quantity_accepted', 'quantity_rejected', 'rejection_reason'
        ]


class GoodsReceiptSerializer(serializers.ModelSerializer):
    items = GoodsReceiptItemSerializer(many=True, read_only=True)
    po_number = serializers.CharField(source='purchase_order.po_number', read_only=True)
    warehouse_code = serializers.CharField(source='warehouse.code', read_only=True)
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    received_by_username = serializers.CharField(source='received_by.username', read_only=True)

    class Meta:
        model = GoodsReceipt
        fields = [
            'id', 'grn_number', 'purchase_order', 'po_number', 'warehouse',
            'warehouse_code', 'warehouse_name', 'receipt_date', 'delivery_note_reference',
            'status', 'received_by', 'received_by_username', 'notes', 'items', 'created_at'
        ]
        read_only_fields = fields


class GoodsReceiptItemInputSerializer(serializers.Serializer):
    po_item = serializers.PrimaryKeyRelatedField(queryset=PurchaseOrderItem.objects.all())
    quantity_accepted = serializers.DecimalField(max_digits=12, decimal_places=4, min_value=Decimal('0.0000'))
    quantity_rejected = serializers.DecimalField(max_digits=12, decimal_places=4, default=Decimal('0.0000'), min_value=Decimal('0.0000'))
    rejection_reason = serializers.CharField(required=False, allow_blank=True)


class GoodsReceiptCreateSerializer(serializers.Serializer):
    purchase_order = serializers.PrimaryKeyRelatedField(queryset=PurchaseOrder.objects.all())
    warehouse = serializers.PrimaryKeyRelatedField(queryset=Warehouse.objects.filter(is_active=True))
    receipt_date = serializers.DateField(required=False)
    delivery_note_reference = serializers.CharField(required=False, allow_blank=True)
    notes = serializers.CharField(required=False, allow_blank=True)
    items = GoodsReceiptItemInputSerializer(many=True, min_length=1)


class SupplierPaymentSerializer(serializers.ModelSerializer):
    po_number = serializers.CharField(source='purchase_order.po_number', read_only=True)
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    paid_by_username = serializers.CharField(source='paid_by.username', read_only=True)

    class Meta:
        model = SupplierPayment
        fields = [
            'id', 'payment_reference', 'purchase_order', 'po_number', 'supplier',
            'supplier_name', 'payment_date', 'amount', 'payment_method', 'status',
            'transaction_id', 'paid_by', 'paid_by_username', 'created_at'
        ]
        read_only_fields = ['payment_reference', 'payment_date', 'status', 'paid_by', 'created_at']

