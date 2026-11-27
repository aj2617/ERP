from rest_framework import serializers
from decimal import Decimal
from apps.inventory.models import Product, Warehouse
from .models import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    Delivery,
    DeliveryItem,
    Invoice,
    Payment
)

class CustomerSerializer(serializers.ModelSerializer):
    order_count = serializers.IntegerField(source='sales_orders.count', read_only=True)
    outstanding_balance = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = [
            'id', 'customer_code', 'name', 'contact_person', 'email',
            'phone', 'billing_address', 'shipping_address', 'credit_limit',
            'outstanding_balance', 'is_active', 'order_count', 'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']

    def get_outstanding_balance(self, obj):
        invoices = obj.invoices.exclude(payment_status='PAID')
        return sum(inv.total_amount - inv.paid_amount for inv in invoices) if invoices else Decimal('0.00')


class SalesOrderItemSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_uom = serializers.CharField(source='product.unit_of_measure', read_only=True)
    remaining_to_deliver = serializers.SerializerMethodField()

    class Meta:
        model = SalesOrderItem
        fields = [
            'id', 'product', 'product_sku', 'product_name', 'product_uom',
            'quantity_ordered', 'quantity_delivered', 'remaining_to_deliver',
            'unit_price', 'discount_percentage', 'subtotal'
        ]
        read_only_fields = ['quantity_delivered', 'subtotal']

    def get_remaining_to_deliver(self, obj):
        return obj.quantity_ordered - obj.quantity_delivered


class SalesOrderItemCreateSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.filter(is_active=True))
    quantity_ordered = serializers.DecimalField(max_digits=12, decimal_places=4, min_value=Decimal('0.0001'))
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, min_value=Decimal('0.00'))
    discount_percentage = serializers.DecimalField(max_digits=5, decimal_places=2, required=False, default=Decimal('0.00'), min_value=Decimal('0.00'), max_value=Decimal('100.00'))


class SalesOrderSerializer(serializers.ModelSerializer):
    items = SalesOrderItemSerializer(many=True, read_only=True)
    customer_code = serializers.CharField(source='customer.customer_code', read_only=True)
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = SalesOrder
        fields = [
            'id', 'so_number', 'customer', 'customer_code', 'customer_name',
            'order_date', 'status', 'total_amount', 'created_by', 'created_by_username',
            'items', 'created_at', 'updated_at'
        ]
        read_only_fields = ['so_number', 'status', 'total_amount', 'created_by', 'created_at', 'updated_at']


class SalesOrderCreateSerializer(serializers.Serializer):
    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.filter(is_active=True))
    order_date = serializers.DateField(required=False)
    items = SalesOrderItemCreateSerializer(many=True, min_length=1)


class DeliveryItemSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='so_item.product.sku', read_only=True)
    product_name = serializers.CharField(source='so_item.product.name', read_only=True)

    class Meta:
        model = DeliveryItem
        fields = ['id', 'so_item', 'product_sku', 'product_name', 'quantity_delivered']


class DeliverySerializer(serializers.ModelSerializer):
    items = DeliveryItemSerializer(many=True, read_only=True)
    so_number = serializers.CharField(source='sales_order.so_number', read_only=True)
    customer_name = serializers.CharField(source='sales_order.customer.name', read_only=True)
    warehouse_code = serializers.CharField(source='dispatch_warehouse.code', read_only=True)
    dispatched_by_username = serializers.CharField(source='dispatched_by.username', read_only=True)

    class Meta:
        model = Delivery
        fields = [
            'id', 'delivery_number', 'sales_order', 'so_number', 'customer_name',
            'dispatch_warehouse', 'warehouse_code', 'delivery_date', 'tracking_number',
            'status', 'dispatched_by_username', 'items', 'created_at'
        ]
        read_only_fields = fields


class DeliveryItemInputSerializer(serializers.Serializer):
    so_item = serializers.PrimaryKeyRelatedField(queryset=SalesOrderItem.objects.all())
    quantity_delivered = serializers.DecimalField(max_digits=12, decimal_places=4, min_value=Decimal('0.0001'))


class DeliveryCreateSerializer(serializers.Serializer):
    dispatch_warehouse = serializers.PrimaryKeyRelatedField(queryset=Warehouse.objects.filter(is_active=True))
    delivery_date = serializers.DateField(required=False)
    tracking_number = serializers.CharField(required=False, allow_blank=True)
    items = DeliveryItemInputSerializer(many=True, min_length=1)


class InvoiceSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    so_number = serializers.CharField(source='sales_order.so_number', read_only=True)
    remaining_balance = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            'id', 'invoice_number', 'sales_order', 'so_number', 'customer',
            'customer_name', 'issue_date', 'due_date', 'subtotal', 'tax_amount',
            'total_amount', 'paid_amount', 'remaining_balance', 'payment_status', 'created_at'
        ]
        read_only_fields = fields

    def get_remaining_balance(self, obj):
        return obj.total_amount - obj.paid_amount


class PaymentSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source='invoice.invoice_number', read_only=True)
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    received_by_username = serializers.CharField(source='received_by.username', read_only=True)

    class Meta:
        model = Payment
        fields = [
            'id', 'payment_reference', 'invoice', 'invoice_number', 'customer',
            'customer_name', 'payment_date', 'amount', 'payment_method',
            'transaction_reference', 'received_by_username', 'created_at'
        ]
        read_only_fields = fields

