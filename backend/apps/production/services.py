import uuid
from decimal import Decimal
from datetime import date
from django.db import transaction
from django.db.models import Sum, F, Q
from rest_framework.exceptions import ValidationError

from apps.inventory.models import Product, Warehouse, Stock
from apps.inventory.services import InventoryService
from apps.accounts.services import AuditLogger
from .models import (
    BillOfMaterial,
    BOMItem,
    ProductionOrder,
    MaterialConsumption,
    ProductionOutput,
    QualityCheck
)

class ProductionService:
    """
    Core business logic and transaction orchestration for Manufacturing,
    BOM explosion, material consumption, quality inspection, and finished stock intake.
    """

    @classmethod
    def calculate_material_requirements(cls, bom: BillOfMaterial, target_quantity: Decimal):
        """
        Calculates exact raw material quantities required to produce `target_quantity`
        incorporating formula scrap percentages and estimated unit costs.
        """
        if target_quantity <= Decimal('0'):
            raise ValidationError("Target quantity must be greater than zero.")

        items = bom.items.select_related('raw_material').all()
        requirements = []
        total_estimated_cost = Decimal('0.00')

        for item in items:
            raw_material = item.raw_material
            scrap_multiplier = Decimal('1') + (item.scrap_percentage / Decimal('100'))
            required_qty = (item.quantity_required * target_quantity * scrap_multiplier).quantize(Decimal('0.0001'))
            unit_cost = raw_material.unit_cost
            item_cost = (required_qty * unit_cost).quantize(Decimal('0.01'))
            total_estimated_cost += item_cost

            requirements.append({
                'raw_material_id': raw_material.id,
                'raw_material_sku': raw_material.sku,
                'raw_material_name': raw_material.name,
                'unit_of_measure': raw_material.unit_of_measure,
                'formula_qty_per_unit': item.quantity_required,
                'scrap_percentage': item.scrap_percentage,
                'required_quantity': required_qty,
                'unit_cost': unit_cost,
                'estimated_cost': item_cost
            })

        return {
            'target_quantity': target_quantity,
            'total_estimated_material_cost': total_estimated_cost,
            'items': requirements
        }

    @classmethod
    def check_material_availability(cls, bom: BillOfMaterial, target_quantity: Decimal, preferred_warehouse=None):
        """
        Checks whether adequate stock exists across warehouses to fulfill a production run.
        """
        calc = cls.calculate_material_requirements(bom, target_quantity)
        availability = []
        can_produce = True
        shortages = []

        for req in calc['items']:
            raw_id = req['raw_material_id']
            needed = req['required_quantity']

            # Query current available stock
            stock_qs = Stock.objects.filter(product_id=raw_id)
            if preferred_warehouse:
                stock_qs = stock_qs.filter(warehouse=preferred_warehouse)

            stock_agg = stock_qs.aggregate(
                total_on_hand=Sum('quantity_on_hand'),
                total_reserved=Sum('quantity_reserved')
            )
            on_hand = stock_agg['total_on_hand'] or Decimal('0.0000')
            reserved = stock_agg['total_reserved'] or Decimal('0.0000')
            available = on_hand - reserved

            is_sufficient = available >= needed
            shortage_qty = max(Decimal('0.0000'), needed - available)

            if not is_sufficient:
                can_produce = False
                shortages.append({
                    'sku': req['raw_material_sku'],
                    'name': req['raw_material_name'],
                    'required': needed,
                    'available': available,
                    'shortage': shortage_qty
                })

            availability.append({
                **req,
                'available_stock': available,
                'is_sufficient': is_sufficient,
                'shortage_quantity': shortage_qty
            })

        return {
            'can_produce': can_produce,
            'total_estimated_material_cost': calc['total_estimated_material_cost'],
            'shortages': shortages,
            'materials': availability
        }

    @classmethod
    @transaction.atomic
    def create_production_order(cls, product, bom, target_quantity, target_warehouse, start_date=None, sales_order=None, assigned_to=None, user=None):
        """
        Creates a planned manufacturing work order.
        """
        if bom.product_id != product.id:
            raise ValidationError(f"BOM '{bom.bom_code}' is for product '{bom.product.sku}', not '{product.sku}'.")

        if product.type not in ['FINISHED_GOOD', 'WORK_IN_PROGRESS']:
            raise ValidationError(f"Product '{product.sku}' is a {product.type}. Only FINISHED_GOOD or WORK_IN_PROGRESS can be produced.")

        if target_warehouse.warehouse_type not in ['FINISHED_GOODS', 'GENERAL']:
            raise ValidationError(f"Target warehouse '{target_warehouse.code}' must be FINISHED_GOODS or GENERAL storage.")

        if target_quantity <= Decimal('0'):
            raise ValidationError("Target quantity must be greater than zero.")

        order_number = f"PRD-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        order = ProductionOrder.objects.create(
            order_number=order_number,
            product=product,
            bom=bom,
            target_quantity=target_quantity,
            produced_quantity=Decimal('0.0000'),
            status='PLANNED',
            start_date=start_date or date.today(),
            target_warehouse=target_warehouse,
            sales_order=sales_order,
            assigned_to=assigned_to,
            created_by=user
        )

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='PRODUCTION',
            entity_name='ProductionOrder',
            entity_id=order.order_number,
            description=f"Created Production Order {order.order_number} for {target_quantity} {product.sku}"
        )
        return order

    @classmethod
    @transaction.atomic
    def start_production(cls, order: ProductionOrder, warehouse: Warehouse, user=None):
        """
        Starts the production process:
        - Validates order state (must be PLANNED or RELEASED)
        - Verifies raw material availability
        - Atomically deducts raw materials from inventory stock via InventoryService
        - Creates MaterialConsumption records
        - Transitions order status to IN_PROGRESS
        """
        order = ProductionOrder.objects.select_for_update().get(id=order.id)

        if order.status not in ['PLANNED', 'RELEASED']:
            raise ValidationError(f"Cannot start production for order in status '{order.status}'. Must be PLANNED or RELEASED.")

        # Check raw material stock availability
        availability = cls.check_material_availability(order.bom, order.target_quantity, preferred_warehouse=warehouse)
        if not availability['can_produce']:
            missing = ", ".join([f"{s['sku']} (Need {s['required']}, Short {s['shortage']})" for s in availability['shortages']])
            raise ValidationError(f"Cannot start production due to insufficient raw material stock: {missing}")

        # Atomically issue and deduct raw materials
        for req in availability['materials']:
            raw_prod = Product.objects.get(id=req['raw_material_id'])
            qty_to_consume = req['required_quantity']

            # Centralized inventory deduction with select_for_update and ledgering
            InventoryService.deduct_stock(
                product=raw_prod,
                warehouse=warehouse,
                quantity=qty_to_consume,
                transaction_type='PRODUCTION_ISSUE',
                reference_doc_type='PRODUCTION_ORDER',
                reference_doc_id=order.order_number,
                user=user
            )

            # Record formal MaterialConsumption
            MaterialConsumption.objects.create(
                production_order=order,
                product=raw_prod,
                warehouse=warehouse,
                quantity_consumed=qty_to_consume,
                issued_by=user
            )

        order.status = 'IN_PROGRESS'
        order.start_date = date.today()
        order.save(update_fields=['status', 'start_date', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='STATUS_CHANGE',
            module='PRODUCTION',
            entity_name='ProductionOrder',
            entity_id=order.order_number,
            description=f"Started production for order {order.order_number} and issued required raw materials"
        )
        return order

    @classmethod
    @transaction.atomic
    def complete_production(cls, order: ProductionOrder, quantity_produced: Decimal, batch_number=None, user=None) -> ProductionOutput:
        """
        Signals completion of assembly floor work:
        - Prevents duplicate completion
        - Validates order is IN_PROGRESS
        - Records ProductionOutput batch
        - Transitions order status to QUALITY_CHECK
        """
        order = ProductionOrder.objects.select_for_update().get(id=order.id)

        if order.status != 'IN_PROGRESS':
            raise ValidationError(
                f"Cannot complete production for order in status '{order.status}'. "
                f"Order must be IN_PROGRESS."
            )

        if quantity_produced <= Decimal('0'):
            raise ValidationError("Quantity produced must be greater than zero.")

        if not batch_number:
            batch_number = f"BATCH-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        output = ProductionOutput.objects.create(
            production_order=order,
            quantity_produced=quantity_produced,
            batch_number=batch_number,
            production_date=date.today(),
            logged_by=user
        )

        order.status = 'QUALITY_CHECK'
        order.save(update_fields=['status', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='STATUS_CHANGE',
            module='PRODUCTION',
            entity_name='ProductionOrder',
            entity_id=order.order_number,
            description=f"Recorded output of {quantity_produced} (Batch: {batch_number}) and queued for Quality Check"
        )
        return output

    @classmethod
    @transaction.atomic
    def perform_quality_inspection(
        cls,
        order: ProductionOrder,
        output_batch: ProductionOutput,
        quantity_inspected: Decimal,
        quantity_passed: Decimal,
        quantity_failed: Decimal,
        failure_reason=None,
        user=None
    ) -> QualityCheck:
        """
        Performs quality inspection on manufactured output:
        - Enforces quantities balance: inspected == passed + failed
        - Increases finished goods stock ONLY for accepted (passed) output
        - Updates order produced_quantity and sets status to COMPLETED
        """
        order = ProductionOrder.objects.select_for_update().get(id=order.id)

        if order.status != 'QUALITY_CHECK':
            raise ValidationError(
                f"Cannot inspect order in status '{order.status}'. Order must be in QUALITY_CHECK."
            )

        if output_batch.production_order_id != order.id:
            raise ValidationError(f"Output batch '{output_batch.batch_number}' does not belong to order {order.order_number}.")

        if (quantity_passed + quantity_failed) != quantity_inspected:
            raise ValidationError(
                f"Inspection mismatch: Passed ({quantity_passed}) + Failed ({quantity_failed}) "
                f"must equal Inspected ({quantity_inspected})."
            )

        if quantity_inspected > output_batch.quantity_produced:
            raise ValidationError(
                f"Inspected quantity ({quantity_inspected}) exceeds produced batch quantity ({output_batch.quantity_produced})."
            )

        if quantity_failed == Decimal('0'):
            result = 'PASSED'
        elif quantity_passed == Decimal('0'):
            result = 'FAILED'
        else:
            result = 'PARTIALLY_PASSED'

        qc = QualityCheck.objects.create(
            production_order=order,
            output_batch=output_batch,
            quantity_inspected=quantity_inspected,
            quantity_passed=quantity_passed,
            quantity_failed=quantity_failed,
            result=result,
            failure_reason=failure_reason,
            inspector=user
        )

        # Increment finished goods stock ONLY for passed quantity
        if quantity_passed > Decimal('0'):
            # Calculate estimated unit cost from BOM or product unit cost
            cost_info = cls.calculate_order_production_cost(order)
            unit_cost = cost_info['unit_production_cost'] if cost_info['unit_production_cost'] > 0 else order.product.unit_cost

            InventoryService.add_stock(
                product=order.product,
                warehouse=order.target_warehouse,
                quantity=quantity_passed,
                transaction_type='PRODUCTION_RECEIPT',
                reference_doc_type='QUALITY_CHECK',
                reference_doc_id=f"QC-{order.order_number}-{qc.id}",
                unit_cost=unit_cost,
                user=user
            )

        order.produced_quantity += quantity_passed
        order.status = 'COMPLETED'
        order.completion_date = date.today()
        order.save(update_fields=['produced_quantity', 'status', 'completion_date', 'updated_at'])

        AuditLogger.log_action(
            user=user,
            action='STATUS_CHANGE',
            module='PRODUCTION',
            entity_name='ProductionOrder',
            entity_id=order.order_number,
            description=f"Completed QC for order {order.order_number}: {result} (Passed: {quantity_passed}, Failed: {quantity_failed})"
        )
        return qc

    @classmethod
    def calculate_order_production_cost(cls, order: ProductionOrder):
        """
        Calculates total actual material cost consumed for a production order.
        """
        order.refresh_from_db()
        consumptions = order.consumptions.select_related('product').all()
        total_material_cost = Decimal('0.00')

        consumed_breakdown = []
        for c in consumptions:
            item_cost = (c.quantity_consumed * c.product.unit_cost).quantize(Decimal('0.01'))
            total_material_cost += item_cost
            consumed_breakdown.append({
                'product_sku': c.product.sku,
                'product_name': c.product.name,
                'quantity_consumed': c.quantity_consumed,
                'unit_cost': c.product.unit_cost,
                'total_cost': item_cost
            })

        produced_qty = order.produced_quantity
        effective_qty = produced_qty if produced_qty > 0 else order.target_quantity
        unit_cost = (total_material_cost / effective_qty).quantize(Decimal('0.01')) if effective_qty > 0 else Decimal('0.00')

        return {
            'order_number': order.order_number,
            'product_sku': order.product.sku,
            'target_quantity': order.target_quantity,
            'produced_quantity': produced_qty,
            'total_material_cost': total_material_cost,
            'unit_production_cost': unit_cost,
            'consumptions': consumed_breakdown
        }

    @classmethod
    def generate_production_summary(cls):
        """
        Aggregates plant-wide production statistics.
        """
        orders = ProductionOrder.objects.all()
        total_orders = orders.count()
        status_counts = {
            'planned': orders.filter(status='PLANNED').count(),
            'in_progress': orders.filter(status='IN_PROGRESS').count(),
            'quality_check': orders.filter(status='QUALITY_CHECK').count(),
            'completed': orders.filter(status='COMPLETED').count(),
            'cancelled': orders.filter(status='CANCELLED').count(),
        }

        aggregates = orders.aggregate(
            total_target=Sum('target_quantity'),
            total_produced=Sum('produced_quantity')
        )

        qc_inspections = QualityCheck.objects.aggregate(
            total_inspected=Sum('quantity_inspected'),
            total_passed=Sum('quantity_passed'),
            total_failed=Sum('quantity_failed')
        )

        return {
            'total_orders': total_orders,
            'status_breakdown': status_counts,
            'total_target_quantity': aggregates['total_target'] or Decimal('0.0000'),
            'total_produced_quantity': aggregates['total_produced'] or Decimal('0.0000'),
            'quality_metrics': {
                'total_inspected': qc_inspections['total_inspected'] or Decimal('0.0000'),
                'total_passed': qc_inspections['total_passed'] or Decimal('0.0000'),
                'total_failed': qc_inspections['total_failed'] or Decimal('0.0000'),
            }
        }
