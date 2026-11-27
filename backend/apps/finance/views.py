from decimal import Decimal
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from core.permissions import CanManageFinancialTransactions, IsOwnerOrAdminManager
from .models import Expense, StockAdjustment, Notification
from .services import FinanceService
from .serializers import (
    ExpenseSerializer,
    StockAdjustmentSerializer,
    NotificationSerializer
)

class ExpenseViewSet(viewsets.ModelViewSet):
    """
    Financial expense vouchers and cash outflow reporting.
    Strictly restricted to Admin and Manager roles.
    """
    queryset = Expense.objects.all().select_related('recorded_by').order_by('-expense_date')
    serializer_class = ExpenseSerializer
    permission_classes = [CanManageFinancialTransactions]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['voucher_number', 'description', 'category']
    ordering_fields = ['expense_date', 'amount', 'created_at']

    def get_queryset(self):
        qs = super().get_queryset()
        cat = self.request.query_params.get('category')
        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')

        if cat:
            qs = qs.filter(category=cat.upper())
        if start_date:
            qs = qs.filter(expense_date__gte=start_date)
        if end_date:
            qs = qs.filter(expense_date__lte=end_date)
        return qs

    def create(self, request, *args, **kwargs):
        cat = request.data.get('category')
        amount = request.data.get('amount')
        exp_date = request.data.get('expense_date')
        desc = request.data.get('description')

        if not cat or not amount or not desc:
            raise ValidationError("Must provide 'category', 'amount', and 'description'.")

        expense = FinanceService.record_expense(
            category=cat.upper(),
            amount=Decimal(str(amount)),
            expense_date=exp_date,
            description=desc,
            user=request.user
        )
        return Response(ExpenseSerializer(expense).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Aggregates operational expenses by category."""
        start = request.query_params.get('start_date')
        end = request.query_params.get('end_date')
        summary_data = FinanceService.get_expense_summary(start_date=start, end_date=end)
        return Response({'success': True, 'data': summary_data}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='profit-and-loss')
    def profit_and_loss(self, request):
        """Computes basic real-time Profit and Loss statement."""
        start = request.query_params.get('start_date')
        end = request.query_params.get('end_date')
        pnl = FinanceService.get_profit_and_loss_summary(start_date=start, end_date=end)
        return Response({'success': True, 'data': pnl}, status=status.HTTP_200_OK)


class StockAdjustmentViewSet(viewsets.ModelViewSet):
    queryset = StockAdjustment.objects.all().prefetch_related('items__product').order_by('-created_at')
    serializer_class = StockAdjustmentSerializer
    permission_classes = [CanManageFinancialTransactions]


class NotificationViewSet(viewsets.ModelViewSet):
    """
    User alerts with IDOR protection: users only see their own notifications.
    """
    serializer_class = NotificationSerializer
    permission_classes = [IsOwnerOrAdminManager]

    def get_queryset(self):
        return Notification.objects.filter(recipient=self.request.user).order_by('-created_at')

    @action(detail=True, methods=['post'], url_path='mark-as-read')
    def mark_as_read(self, request, pk=None):
        notification = self.get_object()
        notification.is_read = True
        notification.save(update_fields=['is_read'])
        return Response({'success': True, 'message': 'Notification marked as read.'})

    @action(detail=False, methods=['post'], url_path='mark-all-read')
    def mark_all_read(self, request):
        self.get_queryset().filter(is_read=False).update(is_read=True)
        return Response({'success': True, 'message': 'All notifications marked as read.'})

