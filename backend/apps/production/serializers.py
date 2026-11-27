from rest_framework import serializers
from decimal import Decimal
from apps.inventory.models import Product, Warehouse
from apps.sales.models import SalesOrder
from apps.accounts.models import Employee
from .models import (
    BillOfMaterial,
    BOMItem,
    ProductionOrder,
    MaterialConsumption,
    ProductionOutput,
    QualityCheck
)

class BOMItemSerializer(serializers.ModelSerializer):
    raw_material_sku = serializers.CharField(source='raw_material.sku', read_only=True)
    raw_material_name = serializers.CharField(source='raw_material.name', read_only=True)
    raw_material_uom = serializers.CharField(source='raw_material.unit_of_measure', read_only=True)
    unit_cost = serializers.DecimalField(source='raw_material.unit_cost', max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = BOMItem
        fields = [
            'id', 'raw_material', 'raw_material_sku', 'raw_material_name',
            'raw_material_uom', 'quantity_required', 'scrap_percentage', 'unit_cost'
        ]


class BOMItemCreateSerializer(serializers.Serializer):
    raw_material = serializers.PrimaryKeyRelatedField(queryset=Product.objects.filter(is_active=True, type='RAW_MATERIAL'))
    quantity_required = serializers.DecimalField(max_digits=12, decimal_places=4, min_value=Decimal('0.0001'))
    scrap_percentage = serializers.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'), min_value=Decimal('0.00'), max_value=Decimal('100.00'))


class BillOfMaterialSerializer(serializers.ModelSerializer):
    items = BOMItemSerializer(many=True, read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    estimated_unit_cost = serializers.SerializerMethodField()

    class Meta:
        model = BillOfMaterial
        fields = [
            'id', 'bom_code', 'product', 'product_sku', 'product_name',
            'version', 'is_active', 'notes', 'estimated_unit_cost',
            'items', 'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']

    def get_estimated_unit_cost(self, obj):
        total = Decimal('0.00')
        for item in obj.items.all():
            scrap = Decimal('1') + (item.scrap_percentage / Decimal('100'))
            total += (item.quantity_required * item.raw_material.unit_cost * scrap)
        return total.quantize(Decimal('0.01'))


class BillOfMaterialCreateSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.filter(is_active=True, type__in=['FINISHED_GOOD', 'WORK_IN_PROGRESS']))
    bom_code = serializers.CharField(max_length=50)
    version = serializers.CharField(max_length=20, default='v1.0')
    notes = serializers.CharField(required=False, allow_blank=True)
    items = BOMItemCreateSerializer(many=True, min_length=1)


class MaterialConsumptionSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    warehouse_code = serializers.CharField(source='warehouse.code', read_only=True)
    issued_by_username = serializers.CharField(source='issued_by.username', read_only=True)

    class Meta:
        model = MaterialConsumption
        fields = [
            'id', 'production_order', 'product', 'product_sku', 'product_name',
            'warehouse', 'warehouse_code', 'quantity_consumed', 'issued_by_username', 'issued_at'
        ]
        read_only_fields = fields


class ProductionOutputSerializer(serializers.ModelSerializer):
    logged_by_username = serializers.CharField(source='logged_by.username', read_only=True)

    class Meta:
        model = ProductionOutput
        fields = [
            'id', 'production_order', 'quantity_produced', 'batch_number',
            'production_date', 'logged_by_username', 'created_at'
        ]
        read_only_fields = fields


class QualityCheckSerializer(serializers.ModelSerializer):
    inspector_username = serializers.CharField(source='inspector.username', read_only=True)
    batch_number = serializers.CharField(source='output_batch.batch_number', read_only=True)

    class Meta:
        model = QualityCheck
        fields = [
            'id', 'production_order', 'output_batch', 'batch_number',
            'inspection_date', 'quantity_inspected', 'quantity_passed',
            'quantity_failed', 'result', 'failure_reason', 'inspector_username'
        ]
        read_only_fields = fields


class ProductionOrderSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    bom_code = serializers.CharField(source='bom.bom_code', read_only=True)
    target_warehouse_code = serializers.CharField(source='target_warehouse.code', read_only=True)
    sales_order_number = serializers.CharField(source='sales_order.so_number', read_only=True)
    assigned_to_name = serializers.SerializerMethodField()
    consumptions = MaterialConsumptionSerializer(many=True, read_only=True)
    outputs = ProductionOutputSerializer(many=True, read_only=True)
    quality_checks = QualityCheckSerializer(many=True, read_only=True)

    class Meta:
        model = ProductionOrder
        fields = [
            'id', 'order_number', 'product', 'product_sku', 'product_name',
            'bom', 'bom_code', 'target_quantity', 'produced_quantity',
            'status', 'start_date', 'completion_date', 'target_warehouse',
            'target_warehouse_code', 'sales_order', 'sales_order_number',
            'assigned_to', 'assigned_to_name',
            'consumptions', 'outputs', 'quality_checks',
            'created_at', 'updated_at'
        ]
        read_only_fields = fields

    def get_assigned_to_name(self, obj):
        if not obj.assigned_to or not obj.assigned_to.user:
            return None
        full = obj.assigned_to.user.get_full_name().strip()
        return full or obj.assigned_to.user.username


class ProductionOrderCreateSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.filter(is_active=True, type__in=['FINISHED_GOOD', 'WORK_IN_PROGRESS']))
    bom = serializers.PrimaryKeyRelatedField(queryset=BillOfMaterial.objects.filter(is_active=True))
    target_quantity = serializers.DecimalField(max_digits=12, decimal_places=4, min_value=Decimal('0.0001'))
    target_warehouse = serializers.PrimaryKeyRelatedField(queryset=Warehouse.objects.filter(is_active=True, warehouse_type__in=['FINISHED_GOODS', 'GENERAL']))
    start_date = serializers.DateField(required=False)
    sales_order = serializers.PrimaryKeyRelatedField(queryset=SalesOrder.objects.all(), required=False, allow_null=True)
    assigned_to = serializers.PrimaryKeyRelatedField(queryset=Employee.objects.filter(is_active=True), required=False, allow_null=True)

