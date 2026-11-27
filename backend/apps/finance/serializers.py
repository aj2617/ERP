from rest_framework import serializers
from decimal import Decimal
from .models import Expense, StockAdjustment, StockAdjustmentItem, Notification

class ExpenseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Expense
        fields = '__all__'

class StockAdjustmentItemSerializer(serializers.ModelSerializer):
    """
    `difference_quantity` is derived from the counted vs system quantities rather than
    accepted from the client, so it cannot drift out of sync with its inputs.
    """
    difference_quantity = serializers.DecimalField(
        max_digits=12, decimal_places=4, read_only=True
    )

    class Meta:
        model = StockAdjustmentItem
        fields = '__all__'

    def create(self, validated_data):
        validated_data['difference_quantity'] = (
            Decimal(str(validated_data['physical_quantity']))
            - Decimal(str(validated_data['system_quantity']))
        )
        return super().create(validated_data)

    def update(self, instance, validated_data):
        instance.system_quantity = validated_data.get('system_quantity', instance.system_quantity)
        instance.physical_quantity = validated_data.get('physical_quantity', instance.physical_quantity)
        instance.difference_quantity = (
            Decimal(str(instance.physical_quantity)) - Decimal(str(instance.system_quantity))
        )
        instance.save(update_fields=['system_quantity', 'physical_quantity', 'difference_quantity'])
        return instance

class StockAdjustmentSerializer(serializers.ModelSerializer):
    items = StockAdjustmentItemSerializer(many=True, read_only=True)

    class Meta:
        model = StockAdjustment
        fields = '__all__'

class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = '__all__'

