import uuid
from decimal import Decimal
from datetime import date
from django.db import transaction
from django.db.models import Sum, F, DecimalField
from django.db.models.functions import Coalesce
from rest_framework.exceptions import ValidationError

from apps.accounts.services import AuditLogger
from apps.sales.models import Invoice, Payment
from apps.production.models import MaterialConsumption
from .models import Expense, StockAdjustment, StockAdjustmentItem

class FinanceService:
    """
    Financial analytics and operational cash outflow management.
    Computes real-time P&L, expense breakdowns, and COGS calculations.
    """

    @classmethod
    @transaction.atomic
    def record_expense(cls, category, amount: Decimal, expense_date, description, user=None):
        """
        Records an operational expenditure voucher.
        """
        if amount <= Decimal('0'):
            raise ValidationError("Expense amount must be greater than zero.")

        voucher_no = f"EXP-{date.today():%Y%m}-{uuid.uuid4().hex[:6].upper()}"

        expense = Expense.objects.create(
            voucher_number=voucher_no,
            category=category,
            amount=amount,
            expense_date=expense_date or date.today(),
            description=description,
            recorded_by=user
        )

        AuditLogger.log_action(
            user=user,
            action='CREATE',
            module='FINANCE',
            entity_name='Expense',
            entity_id=expense.voucher_number,
            description=f"Recorded expense of ${amount} for {category}: {description}"
        )
        return expense

    @classmethod
    def get_expense_summary(cls, start_date=None, end_date=None):
        """
        Aggregates operational expenses by category in a single SQL GROUP BY query.
        """
        qs = Expense.objects.all()
        if start_date:
            qs = qs.filter(expense_date__gte=start_date)
        if end_date:
            qs = qs.filter(expense_date__lte=end_date)

        categories = [
            'UTILITY', 'RENT', 'MAINTENANCE', 'SALARY', 'LOGISTICS', 'GENERAL'
        ]
        category_breakdown = {cat: Decimal('0.00') for cat in categories}
        total_expenses = Decimal('0.00')

        grouped = qs.values('category').annotate(total=Sum('amount'))
        for row in grouped:
            amount = row['total'] or Decimal('0.00')
            category_breakdown[row['category']] = amount
            total_expenses += amount

        return {
            'total_expenses': total_expenses,
            'category_breakdown': category_breakdown
        }

    @classmethod
    def get_profit_and_loss_summary(cls, start_date=None, end_date=None):
        """
        Calculates a clean Profit and Loss summary:
        - Total Revenue: Invoices issued
        - Cost of Goods Sold (COGS): Raw materials consumed
        - Gross Profit: Revenue - COGS
        - Operating Expenses: Operational expenses
        - Net Profit: Gross Profit - Operating Expenses
        - Net Margin %: (Net Profit / Revenue) * 100
        """
        # 1. Total Revenue (Invoiced Sales)
        inv_qs = Invoice.objects.all()
        if start_date:
            inv_qs = inv_qs.filter(issue_date__gte=start_date)
        if end_date:
            inv_qs = inv_qs.filter(issue_date__lte=end_date)
        total_revenue = inv_qs.aggregate(total=Sum('total_amount'))['total'] or Decimal('0.00')

        # 2. Cost of Goods Sold (COGS) from Material Consumptions (computed in SQL)
        cons_qs = MaterialConsumption.objects.all()
        if start_date:
            cons_qs = cons_qs.filter(issued_at__date__gte=start_date)
        if end_date:
            cons_qs = cons_qs.filter(issued_at__date__lte=end_date)

        cogs_raw = cons_qs.aggregate(
            total=Coalesce(
                Sum(F('quantity_consumed') * F('product__unit_cost'), output_field=DecimalField(max_digits=18, decimal_places=4)),
                Decimal('0.00')
            )
        )['total']
        cogs = Decimal(str(cogs_raw)).quantize(Decimal('0.01'))

        # 3. Gross Profit
        gross_profit = total_revenue - cogs

        # 4. Operating Expenses
        exp_summary = cls.get_expense_summary(start_date, end_date)
        operating_expenses = exp_summary['total_expenses']

        # 5. Net Profit & Margin
        net_profit = gross_profit - operating_expenses
        net_margin_pct = ((net_profit / total_revenue) * Decimal('100')).quantize(Decimal('0.01')) if total_revenue > Decimal('0') else Decimal('0.00')

        return {
            'total_revenue': total_revenue,
            'cost_of_goods_sold': cogs,
            'gross_profit': gross_profit,
            'operating_expenses': operating_expenses,
            'net_profit': net_profit,
            'net_profit_margin_percentage': net_margin_pct,
            'expense_categories': exp_summary['category_breakdown']
        }

