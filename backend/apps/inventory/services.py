import uuid
from decimal import Decimal
from django.db import transaction
from django.db.utils import IntegrityError
from django.db.models import Sum, F, Q
from rest_framework.exceptions import ValidationError

from .models import Product, Warehouse, Stock, StockTransaction

class InventoryService:
    """
    Centralized, ACID-compliant Inventory Service.
    Guarantees concurrency safety via select_for_update(), enforces zero negative stock,
    verifies warehouse-product compatibility, and generates immutable ledger transactions.
    """

    @staticmethod
    def validate_warehouse_compatibility(product: Product, warehouse: Warehouse):
        """
        Validates whether the product type is allowed in the designated warehouse.
        """
        wh_type = warehouse.warehouse_type
        prod_type = product.type

        if wh_type == 'GENERAL':
            return True

        # Scrap warehouses are checked first so that a Raw Material cannot bypass
        # the exclusive-scrap rule via the RAW_MATERIALS branch below.
        if wh_type == 'SCRAP' and prod_type != 'RAW_MATERIAL':
            raise ValidationError(
                f"Scrap warehouse '{warehouse.code}' can only accept scrap/waste materials."
            )

        if prod_type == 'RAW_MATERIAL' and wh_type not in ['RAW_MATERIALS', 'GENERAL']:
            raise ValidationError(
                f"Warehouse '{warehouse.code}' ({warehouse.get_warehouse_type_display()}) "
                f"cannot store Raw Material '{product.sku}'."
            )

        if prod_type == 'FINISHED_GOOD' and wh_type not in ['FINISHED_GOODS', 'GENERAL']:
            raise ValidationError(
                f"Warehouse '{warehouse.code}' ({warehouse.get_warehouse_type_display()}) "
                f"cannot store Finished Good '{product.sku}'."
            )

        return True

    @classmethod
    @transaction.atomic
    def add_stock(
        cls,
        product: Product,
        warehouse: Warehouse,
        quantity: Decimal,
        transaction_type: str,
        reference_doc_type: str,
        reference_doc_id: str,
        unit_cost: Decimal = None,
        user=None
    ) -> tuple[Stock, StockTransaction]:
        """
        Atomically increments inventory stock balance and writes an inbound ledger record.
        """
        if quantity <= Decimal('0'):
            raise ValidationError("Quantity to add must be greater than zero.")

        cls.validate_warehouse_compatibility(product, warehouse)

        if unit_cost is None:
            unit_cost = product.unit_cost

        # Lock or create the stock record.
        # `select_for_update()` is not applied to the INSERT branch of get_or_create(),
        # so two concurrent first-time receipts for the same product+warehouse can race
        # into the unique constraint. Retry once on IntegrityError: the row now exists
        # and can be locked normally.
        try:
            stock, created = Stock.objects.select_for_update().get_or_create(
                product=product,
                warehouse=warehouse,
                defaults={
                    'quantity_on_hand': Decimal('0.0000'),
                    'quantity_reserved': Decimal('0.0000')
                }
            )
        except IntegrityError:
            stock = Stock.objects.select_for_update().get(
                product=product,
                warehouse=warehouse
            )

        stock.quantity_on_hand += quantity
        stock.save(update_fields=['quantity_on_hand', 'updated_at'])

        # Generate unique transaction reference
        txn_ref = f"TXN-{transaction_type[:4]}-{uuid.uuid4().hex[:10].upper()}"

        txn = StockTransaction.objects.create(
            transaction_reference=txn_ref,
            product=product,
            warehouse=warehouse,
            transaction_type=transaction_type,
            quantity=quantity,
            direction='IN',
            balance_after=stock.quantity_on_hand,
            unit_cost=unit_cost,
            reference_document_type=reference_doc_type,
            reference_document_id=str(reference_doc_id),
            created_by=user
        )

        return stock, txn

    @classmethod
    @transaction.atomic
    def deduct_stock(
        cls,
        product: Product,
        warehouse: Warehouse,
        quantity: Decimal,
        transaction_type: str,
        reference_doc_type: str,
        reference_doc_id: str,
        user=None
    ) -> tuple[Stock, StockTransaction]:
        """
        Atomically decrements inventory stock balance with negative-stock prevention.
        """
        if quantity <= Decimal('0'):
            raise ValidationError("Quantity to deduct must be greater than zero.")

        try:
            stock = Stock.objects.select_for_update().get(product=product, warehouse=warehouse)
        except Stock.DoesNotExist:
            raise ValidationError(
                f"No stock record exists for {product.sku} at warehouse {warehouse.code}."
            )

        available_stock = stock.quantity_on_hand - stock.quantity_reserved
        if available_stock < quantity:
            raise ValidationError(
                f"Insufficient available stock for {product.sku} in {warehouse.code}. "
                f"On Hand: {stock.quantity_on_hand}, Reserved: {stock.quantity_reserved}, "
                f"Available: {available_stock}, Requested: {quantity}."
            )

        stock.quantity_on_hand -= quantity
        stock.save(update_fields=['quantity_on_hand', 'updated_at'])

        # Check for low-stock threshold trigger and generate notification
        total_on_hand = Stock.objects.filter(product=product).aggregate(total=Sum('quantity_on_hand'))['total'] or Decimal('0')
        if total_on_hand <= product.minimum_stock_level:
            try:
                from apps.finance.models import Notification
                from django.contrib.auth.models import User
                recipients = User.objects.filter(
                    Q(groups__name__in=['Manager', 'Inventory Staff', 'Admin']) | Q(is_superuser=True)
                ).distinct()
                for rec in recipients:
                    Notification.objects.create(
                        recipient=rec,
                        title=f"Low Stock Alert: {product.sku}",
                        message=f"Product '{product.name}' ({product.sku}) total stock is now {total_on_hand}, at or below minimum threshold {product.minimum_stock_level}.",
                        level='WARNING',
                        link=f"/inventory?sku={product.sku}"
                    )
            except Exception:
                pass  # Non-blocking notification

        txn_ref = f"TXN-{transaction_type[:4]}-{uuid.uuid4().hex[:10].upper()}"

        txn = StockTransaction.objects.create(
            transaction_reference=txn_ref,
            product=product,
            warehouse=warehouse,
            transaction_type=transaction_type,
            quantity=quantity,
            direction='OUT',
            balance_after=stock.quantity_on_hand,
            unit_cost=product.unit_cost,
            reference_document_type=reference_doc_type,
            reference_document_id=str(reference_doc_id),
            created_by=user
        )

        return stock, txn

    @classmethod
    @transaction.atomic
    def reserve_stock(cls, product: Product, warehouse: Warehouse, quantity: Decimal) -> Stock:
        """
        Reserves stock for an in-progress production or confirmed sales order.
        """
        if quantity <= Decimal('0'):
            raise ValidationError("Quantity to reserve must be greater than zero.")

        stock = Stock.objects.select_for_update().get(product=product, warehouse=warehouse)
        available = stock.quantity_on_hand - stock.quantity_reserved
        if available < quantity:
            raise ValidationError(
                f"Cannot reserve {quantity} of {product.sku}. Only {available} available."
            )

        stock.quantity_reserved += quantity
        stock.save(update_fields=['quantity_reserved', 'updated_at'])
        return stock

    @classmethod
    @transaction.atomic
    def release_stock(cls, product: Product, warehouse: Warehouse, quantity: Decimal) -> Stock:
        """
        Releases reserved stock back to available status.
        """
        if quantity <= Decimal('0'):
            raise ValidationError("Quantity to release must be greater than zero.")

        stock = Stock.objects.select_for_update().get(product=product, warehouse=warehouse)
        if stock.quantity_reserved < quantity:
            raise ValidationError(
                f"Cannot release {quantity} of {product.sku}. Only {stock.quantity_reserved} reserved."
            )

        stock.quantity_reserved -= quantity
        stock.save(update_fields=['quantity_reserved', 'updated_at'])
        return stock

    @staticmethod
    def get_low_stock_products():
        """
        Queries all active products whose aggregate stock across warehouses is at or below minimum stock level.
        """
        return Product.objects.filter(is_active=True).annotate(
            total_on_hand=Sum('stocks__quantity_on_hand')
        ).filter(
            Q(total_on_hand__lte=F('minimum_stock_level')) | Q(total_on_hand__isnull=True)
        ).order_by('sku')

