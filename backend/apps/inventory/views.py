from decimal import Decimal, InvalidOperation
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError
from core.permissions import CanManageInventory
from .models import Category, Product, Warehouse, Stock, StockTransaction
from .services import InventoryService
from .serializers import (
    CategorySerializer,
    ProductSerializer,
    WarehouseSerializer,
    StockSerializer,
    StockTransactionSerializer
)

class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all().prefetch_related('products').order_by('name')
    serializer_class = CategorySerializer
    permission_classes = [CanManageInventory]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'code', 'description']
    ordering_fields = ['name', 'code', 'created_at']


class ProductViewSet(viewsets.ModelViewSet):
    """
    Master product catalog.
    Supports filtering by type ('RAW_MATERIAL', 'FINISHED_GOOD', 'WORK_IN_PROGRESS'),
    category, and active status.
    Provides low-stock alert endpoint.
    """
    queryset = Product.objects.all().select_related('category').prefetch_related('stocks').order_by('sku')
    serializer_class = ProductSerializer
    permission_classes = [CanManageInventory]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['sku', 'name', 'category__name', 'category__code']
    ordering_fields = ['sku', 'name', 'unit_cost', 'unit_price', 'created_at']

    def get_queryset(self):
        qs = super().get_queryset()
        prod_type = self.request.query_params.get('type')
        category_id = self.request.query_params.get('category')
        is_active = self.request.query_params.get('is_active')

        if prod_type:
            qs = qs.filter(type=prod_type.upper())
        if category_id:
            qs = qs.filter(category_id=category_id)
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() in ['true', '1'])
        return qs

    @action(detail=False, methods=['get'], url_path='low-stock')
    def low_stock_alerts(self, request):
        """Returns all products whose stock level is at or below minimum reorder threshold."""
        low_stock_products = InventoryService.get_low_stock_products()
        page = self.paginate_queryset(low_stock_products)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        serializer = self.get_serializer(low_stock_products, many=True)
        return Response({'success': True, 'data': serializer.data})


class WarehouseViewSet(viewsets.ModelViewSet):
    queryset = Warehouse.objects.all().prefetch_related('stocks').order_by('code')
    serializer_class = WarehouseSerializer
    permission_classes = [CanManageInventory]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['code', 'name', 'location']
    ordering_fields = ['code', 'name', 'warehouse_type']

    def get_queryset(self):
        qs = super().get_queryset()
        wh_type = self.request.query_params.get('type')
        is_active = self.request.query_params.get('is_active')
        if wh_type:
            qs = qs.filter(warehouse_type=wh_type.upper())
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() in ['true', '1'])
        return qs


class StockViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Live stock balances across all warehouses.
    Changes must be executed via domain transactions (GRN, Issue, Adjustment), not direct edits.
    """
    queryset = Stock.objects.all().select_related('product', 'warehouse').order_by('product__sku')
    serializer_class = StockSerializer
    permission_classes = [CanManageInventory]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['product__sku', 'product__name', 'warehouse__code', 'warehouse__name']
    ordering_fields = ['product__sku', 'quantity_on_hand', 'quantity_reserved', 'updated_at']

    def get_queryset(self):
        qs = super().get_queryset()
        product_id = self.request.query_params.get('product')
        warehouse_id = self.request.query_params.get('warehouse')
        if product_id:
            qs = qs.filter(product_id=product_id)
        if warehouse_id:
            qs = qs.filter(warehouse_id=warehouse_id)
        return qs

    @action(detail=False, methods=['post'])
    def adjust(self, request):
        """
        Records a manual stock-in or stock-out adjustment via centralized InventoryService.
        Strictly enforces warehouse compatibility, non-negative stock, and ledger auditability.
        """
        product_id = request.data.get('product')
        warehouse_id = request.data.get('warehouse')
        direction = (request.data.get('direction') or '').upper()
        qty_raw = request.data.get('quantity')
        reason = (request.data.get('reason') or 'Manual Stock Adjustment').strip()

        if not product_id or not warehouse_id or direction not in ('IN', 'OUT'):
            raise ValidationError("Must provide 'product', 'warehouse', and 'direction' ('IN' or 'OUT').")

        try:
            qty = Decimal(str(qty_raw))
        except (InvalidOperation, TypeError, ValueError):
            raise ValidationError("Invalid 'quantity' value.")

        if qty <= Decimal('0'):
            raise ValidationError("Adjustment quantity must be greater than zero.")

        try:
            product = Product.objects.get(id=product_id, is_active=True)
            warehouse = Warehouse.objects.get(id=warehouse_id, is_active=True)
        except (Product.DoesNotExist, Warehouse.DoesNotExist):
            raise ValidationError("Selected product or warehouse does not exist or is inactive.")

        if direction == 'IN':
            stock, txn = InventoryService.add_stock(
                product=product,
                warehouse=warehouse,
                quantity=qty,
                transaction_type='ADJUSTMENT_IN',
                reference_doc_type='ADJUSTMENT',
                reference_doc_id=reason[:50],
                unit_cost=product.unit_cost,
                user=request.user,
                notes=reason,
            )
        else:
            stock, txn = InventoryService.deduct_stock(
                product=product,
                warehouse=warehouse,
                quantity=qty,
                transaction_type='ADJUSTMENT_OUT',
                reference_doc_type='ADJUSTMENT',
                reference_doc_id=reason[:50],
                user=request.user,
                notes=reason,
            )

        return Response({
            'success': True,
            'message': f"Stock adjusted ({direction} {qty} {product.unit_of_measure}) for {product.sku}.",
            'data': StockSerializer(stock).data,
            'transaction_reference': txn.transaction_reference,
        }, status=status.HTTP_200_OK)


class StockTransactionViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Immutable stock ledger.
    """
    queryset = StockTransaction.objects.all().select_related('product', 'warehouse', 'created_by').order_by('-created_at')
    serializer_class = StockTransactionSerializer
    permission_classes = [CanManageInventory]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['transaction_reference', 'product__sku', 'reference_document_id']
    ordering_fields = ['created_at', 'quantity', 'balance_after']

    def get_queryset(self):
        qs = super().get_queryset()
        product_id = self.request.query_params.get('product')
        warehouse_id = self.request.query_params.get('warehouse')
        txn_type = self.request.query_params.get('type')
        if product_id:
            qs = qs.filter(product_id=product_id)
        if warehouse_id:
            qs = qs.filter(warehouse_id=warehouse_id)
        if txn_type:
            qs = qs.filter(transaction_type=txn_type.upper())
        return qs
