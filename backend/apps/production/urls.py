from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    BillOfMaterialViewSet,
    ProductionOrderViewSet,
    MaterialConsumptionViewSet,
    ProductionOutputViewSet,
    QualityCheckViewSet
)

router = DefaultRouter()
router.register(r'boms', BillOfMaterialViewSet, basename='bom')
router.register(r'production-orders', ProductionOrderViewSet, basename='production-order')
router.register(r'consumptions', MaterialConsumptionViewSet, basename='consumption')
router.register(r'outputs', ProductionOutputViewSet, basename='output')
router.register(r'quality-checks', QualityCheckViewSet, basename='quality-check')

urlpatterns = [
    path('', include(router.urls)),
]

