from rest_framework import serializers
from decimal import Decimal
from .models import Category, Product, Warehouse, Stock, StockTransaction

class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(source='products.count', read_only=True)

    class Meta:
        model = Category
        fields = ['id', 'name', 'code', 'description', 'product_count', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    category_code = serializers.CharField(source='category.code', read_only=True)
    total_stock = serializers.SerializerMethodField()
    is_low_stock = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id', 'sku', 'name', 'category', 'category_name', 'category_code',
            'type', 'unit_of_measure', 'minimum_stock_level', 'reorder_quantity',
            'unit_cost', 'unit_price', 'is_active', 'total_stock', 'is_low_stock',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']

    def get_total_stock(self, obj):
        stocks = obj.stocks.all()
        return sum(s.quantity_on_hand for s in stocks) if stocks else Decimal('0.0000')

    def get_is_low_stock(self, obj):
        total = self.get_total_stock(obj)
        return total <= obj.minimum_stock_level


class WarehouseSerializer(serializers.ModelSerializer):
    total_items = serializers.IntegerField(source='stocks.count', read_only=True)

    class Meta:
        model = Warehouse
        fields = ['id', 'code', 'name', 'location', 'warehouse_type', 'is_active', 'total_items', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']


class StockSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_uom = serializers.CharField(source='product.unit_of_measure', read_only=True)
    warehouse_code = serializers.CharField(source='warehouse.code', read_only=True)
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    quantity_available = serializers.SerializerMethodField()

    class Meta:
        model = Stock
        fields = [
            'id', 'product', 'product_sku', 'product_name', 'product_uom',
            'warehouse', 'warehouse_code', 'warehouse_name',
            'quantity_on_hand', 'quantity_reserved', 'quantity_available', 'updated_at'
        ]
        read_only_fields = ['updated_at']

    def get_quantity_available(self, obj):
        return obj.quantity_on_hand - obj.quantity_reserved


class StockTransactionSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    warehouse_code = serializers.CharField(source='warehouse.code', read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = StockTransaction
        fields = [
            'id', 'transaction_reference', 'product', 'product_sku',
            'warehouse', 'warehouse_code', 'transaction_type', 'quantity',
            'direction', 'balance_after', 'unit_cost', 'reference_document_type',
            'reference_document_id', 'created_by', 'created_by_username', 'created_at'
        ]
        read_only_fields = fields
