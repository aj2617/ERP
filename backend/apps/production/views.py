from decimal import Decimal
from django.db import transaction
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from core.permissions import CanManageProduction
from apps.inventory.models import Warehouse
from .models import (
    BillOfMaterial,
    BOMItem,
    ProductionOrder,
    MaterialConsumption,
    ProductionOutput,
    QualityCheck
)
from .services import ProductionService
from .serializers import (
    BillOfMaterialSerializer,
    BillOfMaterialCreateSerializer,
    ProductionOrderSerializer,
    ProductionOrderCreateSerializer,
    MaterialConsumptionSerializer,
    ProductionOutputSerializer,
    QualityCheckSerializer
)

class BillOfMaterialViewSet(viewsets.ModelViewSet):
    """
    Bill of Materials (BOM) authoring and formulation.
    """
    queryset = BillOfMaterial.objects.all().select_related('product', 'created_by').prefetch_related('items__raw_material').order_by('bom_code')
    permission_classes = [CanManageProduction]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['bom_code', 'product__sku', 'product__name', 'version']
    ordering_fields = ['bom_code', 'created_at']

    def get_serializer_class(self):
        if self.action == 'create':
            return BillOfMaterialCreateSerializer
        return BillOfMaterialSerializer

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        bom = BillOfMaterial.objects.create(
            product=data['product'],
            bom_code=data['bom_code'],
            version=data.get('version', 'v1.0'),
            notes=data.get('notes'),
            created_by=request.user
        )

        for item_data in data['items']:
            BOMItem.objects.create(
                bom=bom,
                raw_material=item_data['raw_material'],
                quantity_required=item_data['quantity_required'],
                scrap_percentage=item_data.get('scrap_percentage', Decimal('0.00'))
            )

        return Response(BillOfMaterialSerializer(bom).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'])
    def calculate(self, request, pk=None):
        """Calculates material requirements and estimated costs for a given target quantity."""
        bom = self.get_object()
        qty_str = request.query_params.get('quantity', '1')
        try:
            qty = Decimal(str(qty_str))
        except Exception:
            raise ValidationError("Invalid 'quantity' parameter.")

        calc = ProductionService.calculate_material_requirements(bom, qty)
        return Response({'success': True, 'data': calc}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['get'], url_path='check-availability')
    def check_availability(self, request, pk=None):
        """Checks raw material stock availability across warehouses for a production run."""
        bom = self.get_object()
        qty_str = request.query_params.get('quantity', '1')
        wh_id = request.query_params.get('warehouse')
        try:
            qty = Decimal(str(qty_str))
        except Exception:
            raise ValidationError("Invalid 'quantity' parameter.")

        wh = Warehouse.objects.filter(id=wh_id).first() if wh_id else None
        avail = ProductionService.check_material_availability(bom, qty, preferred_warehouse=wh)
        return Response({'success': True, 'data': avail}, status=status.HTTP_200_OK)


class ProductionOrderViewSet(viewsets.ModelViewSet):
    """
    Work order lifecycle management.
    PLANNED -> IN_PROGRESS -> QUALITY_CHECK -> COMPLETED
    """
    queryset = ProductionOrder.objects.all().select_related('product', 'bom', 'target_warehouse', 'sales_order', 'assigned_to__user').prefetch_related('consumptions__product', 'outputs', 'quality_checks').order_by('-created_at')
    permission_classes = [CanManageProduction]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['order_number', 'product__sku', 'product__name']
    ordering_fields = ['created_at', 'target_quantity', 'produced_quantity']

    def get_serializer_class(self):
        if self.action == 'create':
            return ProductionOrderCreateSerializer
        return ProductionOrderSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        order_status = self.request.query_params.get('status')
        product_id = self.request.query_params.get('product')
        warehouse_id = self.request.query_params.get('warehouse')

        if order_status:
            qs = qs.filter(status=order_status.upper())
        if product_id:
            qs = qs.filter(product_id=product_id)
        if warehouse_id:
            qs = qs.filter(target_warehouse_id=warehouse_id)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        order = ProductionService.create_production_order(
            product=data['product'],
            bom=data['bom'],
            target_quantity=data['target_quantity'],
            target_warehouse=data['target_warehouse'],
            start_date=data.get('start_date'),
            sales_order=data.get('sales_order'),
            assigned_to=data.get('assigned_to'),
            user=request.user
        )
        return Response(ProductionOrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def start(self, request, pk=None):
        """
        Starts production: checks raw materials and atomically deducts inventory stock.
        """
        order = self.get_object()
        wh_id = request.data.get('warehouse')
        if not wh_id:
            raise ValidationError("Must provide source 'warehouse' ID to draw raw materials from.")

        try:
            warehouse = Warehouse.objects.get(id=wh_id)
        except Warehouse.DoesNotExist:
            raise ValidationError(f"Warehouse ID '{wh_id}' does not exist.")

        updated_order = ProductionService.start_production(order, warehouse, user=request.user)
        return Response({
            'success': True,
            'message': f"Production order {order.order_number} started. Materials deducted.",
            'data': ProductionOrderSerializer(updated_order).data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        """Cancels a PLANNED work order before raw materials are consumed."""
        order = self.get_object()
        if order.status != 'PLANNED':
            raise ValidationError(f"Cannot cancel work order in status '{order.status}'. Only PLANNED orders can be cancelled.")
        order.status = 'CANCELLED'
        order.save(update_fields=['status', 'updated_at'])
        return Response({
            'success': True,
            'message': f"Production order {order.order_number} cancelled.",
            'data': ProductionOrderSerializer(order).data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def complete(self, request, pk=None):
        """
        Logs finished output batch from the factory floor and queues for QC.
        """
        order = self.get_object()
        qty = request.data.get('quantity_produced')
        batch_no = request.data.get('batch_number')

        if not qty:
            raise ValidationError("Must provide 'quantity_produced'.")

        output = ProductionService.complete_production(
            order=order,
            quantity_produced=Decimal(str(qty)),
            batch_number=batch_no,
            user=request.user
        )
        return Response({
            'success': True,
            'message': f"Batch {output.batch_number} recorded. Queued for Quality Inspection.",
            'data': ProductionOutputSerializer(output).data
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def inspect(self, request, pk=None):
        """
        Performs quality inspection: deposits passed units into finished goods warehouse stock.
        """
        order = self.get_object()
        output_batch_id = request.data.get('output_batch')
        qty_inspected = request.data.get('quantity_inspected')
        qty_passed = request.data.get('quantity_passed')
        qty_failed = request.data.get('quantity_failed', '0.0000')
        reason = request.data.get('failure_reason')

        if not output_batch_id or qty_inspected is None or qty_passed is None:
            raise ValidationError("Must provide output_batch, quantity_inspected, and quantity_passed.")

        try:
            output_batch = ProductionOutput.objects.get(id=output_batch_id)
        except ProductionOutput.DoesNotExist:
            raise ValidationError(f"Output batch '{output_batch_id}' not found.")

        qc = ProductionService.perform_quality_inspection(
            order=order,
            output_batch=output_batch,
            quantity_inspected=Decimal(str(qty_inspected)),
            quantity_passed=Decimal(str(qty_passed)),
            quantity_failed=Decimal(str(qty_failed)),
            failure_reason=reason,
            user=request.user
        )
        return Response({
            'success': True,
            'message': f"Inspection completed ({qc.result}). Stock balance updated.",
            'data': QualityCheckSerializer(qc).data
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'])
    def cost(self, request, pk=None):
        """Calculates actual material cost consumed for this production order."""
        order = self.get_object()
        cost_breakdown = ProductionService.calculate_order_production_cost(order)
        return Response({'success': True, 'data': cost_breakdown}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Plant-wide aggregate production and quality control report."""
        summary_data = ProductionService.generate_production_summary()
        return Response({'success': True, 'data': summary_data}, status=status.HTTP_200_OK)


class MaterialConsumptionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = MaterialConsumption.objects.all().select_related('production_order', 'product', 'warehouse').order_by('-issued_at')
    serializer_class = MaterialConsumptionSerializer
    permission_classes = [CanManageProduction]


class ProductionOutputViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ProductionOutput.objects.all().select_related('production_order', 'logged_by').order_by('-created_at')
    serializer_class = ProductionOutputSerializer
    permission_classes = [CanManageProduction]


class QualityCheckViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = QualityCheck.objects.all().select_related('production_order', 'output_batch', 'inspector').order_by('-inspection_date')
    serializer_class = QualityCheckSerializer
    permission_classes = [CanManageProduction]

