from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    SupplierViewSet,
    PurchaseOrderViewSet,
    GoodsReceiptViewSet,
    SupplierPaymentViewSet
)

router = DefaultRouter()
router.register(r'suppliers', SupplierViewSet, basename='supplier')
router.register(r'purchase-orders', PurchaseOrderViewSet, basename='purchase-order')
router.register(r'goods-receipts', GoodsReceiptViewSet, basename='goods-receipt')
router.register(r'supplier-payments', SupplierPaymentViewSet, basename='supplier-payment')

urlpatterns = [
    path('', include(router.urls)),
]

