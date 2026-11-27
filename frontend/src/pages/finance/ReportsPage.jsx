import React, { useEffect, useState } from 'react';
import { financeApi } from '../../api/finance';
import { productionApi } from '../../api/production';
import { salesApi } from '../../api/sales';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Alert from '../../components/common/Alert';
import { formatBDT, exportToCSV } from '../../utils/businessTools';
import {
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  BarChart3,
  TrendingUp,
  Factory,
  ShoppingCart,
  Download,
} from 'lucide-react';

export const ReportsPage = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pnl, setPnl] = useState(null);
  const [prodSummary, setProdSummary] = useState(null);
  const [salesSummary, setSalesSummary] = useState(null);
  const [datePreset, setDatePreset] = useState('ALL');
  const [customRange, setCustomRange] = useState({ start_date: '', end_date: '' });

  const getDateParams = () => {
    const today = new Date();
    const toISO = (d) => d.toISOString().slice(0, 10);
    if (datePreset === 'TODAY') return { start_date: toISO(today), end_date: toISO(today) };
    if (datePreset === 'WEEK') {
      const weekAgo = new Date(today);
      weekAgo.setDate(today.getDate() - 7);
      return { start_date: toISO(weekAgo), end_date: toISO(today) };
    }
    if (datePreset === 'MONTH') {
      const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
      return { start_date: toISO(monthStart), end_date: toISO(today) };
    }
    if (datePreset === 'CUSTOM' && (customRange.start_date || customRange.end_date)) {
      return {
        ...(customRange.start_date ? { start_date: customRange.start_date } : {}),
        ...(customRange.end_date ? { end_date: customRange.end_date } : {}),
      };
    }
    return {};
  };

  useEffect(() => {
    const fetchReports = async () => {
      setLoading(true);
      try {
        const [pnlRes, prodRes, salesRes] = await Promise.all([
          financeApi.getProfitAndLoss(getDateParams()).catch(() => ({ data: { data: null } })),
          productionApi.getSummaryReport().catch(() => ({ data: null })),
          salesApi.getSummary().catch(() => ({ data: null })),
        ]);
        setPnl(pnlRes.data);
        setProdSummary(prodRes.data);
        setSalesSummary(salesRes.data);
      } catch (err) {
        setError('Failed to aggregate analytical reports.');
      } finally {
        setLoading(false);
      }
    };
    fetchReports();
  }, [datePreset, customRange.start_date, customRange.end_date]);

  if (loading) {
    return <LoadingSpinner size="lg" className="py-24" />;
  }

  const formatCurrency = formatBDT;

  // The production summary exposes per-status counts under `status_breakdown`.
  const prodStatus = prodSummary?.status_breakdown || {};

  // The P&L payload carries a real per-category expense breakdown keyed by
  // category code (UTILITY, RENT, MAINTENANCE, SALARY, LOGISTICS, GENERAL).
  const EXPENSE_CATEGORY_LABELS = {
    UTILITY: 'Utilities',
    RENT: 'Rent',
    MAINTENANCE: 'Maintenance',
    SALARY: 'Salaries',
    LOGISTICS: 'Logistics',
    GENERAL: 'General',
  };

  const EXPENSE_CATEGORY_COLORS = {
    Utilities: '#3b82f6',
    Rent: '#8b5cf6',
    Maintenance: '#f59e0b',
    Salaries: '#10b981',
    Logistics: '#06b6d4',
    General: '#64748b',
  };

  const expenseCategoryData = Object.entries(pnl?.expense_categories || {})
    .map(([key, value]) => ({
      name: EXPENSE_CATEGORY_LABELS[key] || key,
      amount: Number(value || 0),
    }))
    .filter((item) => item.amount > 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Reports & Analytics Engine</h2>
          <p className="text-xs text-slate-500">
            Holistic plant operations, real-time Profit & Loss statement, and commercial fulfillment analytics
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: 'All Time' },
            { id: 'TODAY', label: 'Today' },
            { id: 'WEEK', label: 'This Week' },
            { id: 'MONTH', label: 'This Month' },
            { id: 'CUSTOM', label: 'Custom' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setDatePreset(p.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                datePreset === p.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
          {datePreset === 'CUSTOM' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customRange.start_date}
                onChange={(e) => setCustomRange((r) => ({ ...r, start_date: e.target.value }))}
                className="px-2 py-1 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="date"
                value={customRange.end_date}
                onChange={(e) => setCustomRange((r) => ({ ...r, end_date: e.target.value }))}
                className="px-2 py-1 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}
          {pnl && (
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  'profit_and_loss_report',
                  ['Metric', 'Amount (BDT)'],
                  [
                    ['Total Revenue', pnl.total_revenue],
                    ['Cost of Goods Sold (COGS)', pnl.cost_of_goods_sold],
                    ['Gross Profit', pnl.gross_profit],
                    ['Operating Expenses', pnl.operating_expenses],
                    ['Net Profit', pnl.net_profit],
                    ['Net Margin (%)', pnl.net_profit_margin_percentage],
                  ]
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" /> Export P&L CSV
            </button>
          )}
        </div>
      </div>

      {error && <Alert type="error" message={error} />}

      {/* 1. Real-Time P&L Statement */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            Executive Profit and Loss Statement (Real-Time ACID Telemetry)
          </h3>
          <span className="text-xs font-mono font-semibold text-slate-500 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200">
            FY 2026 Active
          </span>
        </div>

        {pnl ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-xs font-semibold text-slate-500 uppercase">Delivered Revenue</span>
              <p className="text-2xl font-bold text-slate-900 mt-1">{formatCurrency(pnl.total_revenue)}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Realized from confirmed deliveries</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-xs font-semibold text-slate-500 uppercase">Cost of Goods Sold (COGS)</span>
              <p className="text-2xl font-bold text-amber-700 mt-1">
                {formatCurrency(pnl.cost_of_goods_sold)}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Direct material consumption</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-xs font-semibold text-slate-500 uppercase">Operating Expenses</span>
              <p className="text-2xl font-bold text-rose-600 mt-1">
                {formatCurrency(pnl.operating_expenses)}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Overhead & facility expenses</p>
            </div>
            <div
              className={`p-4 rounded-xl border ${
                Number(pnl.net_profit) >= 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <span className="text-xs font-semibold uppercase opacity-80">Net Operating Profit</span>
              <p className="text-2xl font-bold mt-1">{formatCurrency(pnl.net_profit)}</p>
              <p className="text-xs mt-0.5 font-bold">
                Margin: {pnl.net_profit_margin_percentage}%
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">No financial data available.</p>
        )}
      </section>

      {/* 2. Operating Expense Category Breakdown */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-amber-600" />
            Operating Expense Breakdown by Category
          </h3>
        </div>

        {expenseCategoryData.length > 0 ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={expenseCategoryData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="amount"
                >
                  {expenseCategoryData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={EXPENSE_CATEGORY_COLORS[entry.name] || '#94a3b8'} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val) => [formatCurrency(val), 'Spend']}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}
                />
                <Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">No operating expenses recorded in this period.</p>
        )}
      </section>

      {/* 3. Production & Assembly Throughput Metrics */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <Factory className="w-4 h-4 text-purple-600" />
            Shop Floor & Manufacturing Yield Report
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase">Total Finished Goods Produced</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">
              {prodSummary?.total_produced_quantity || 0} Units
            </p>
            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">QC passed & inventory stocked</p>
          </div>
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase">Active Work Orders In Assembly</p>
            <p className="text-2xl font-bold text-blue-600 mt-1">
              {prodStatus.in_progress || 0} Orders
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Materials issued on shop floor</p>
          </div>
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase">Planned Work Orders</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">
              {prodStatus.planned || 0} Orders
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Scheduled awaiting start</p>
          </div>
        </div>
      </section>

      {/* 4. Commercial & Customer Order Performance */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-blue-600" />
            Commercial Fulfillment & Cash Liquidity Report
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase">Total Gross Sales Booked</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">
              {formatCurrency(salesSummary?.total_revenue_invoiced || 0)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {salesSummary?.total_sales_orders || 0} total sales orders
            </p>
          </div>
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase">Total Cash Inflow Collected</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {formatCurrency(salesSummary?.total_cash_collected || 0)}
            </p>
            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">Reconciled customer payments</p>
          </div>
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase">Accounts Receivable (Outstanding)</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">
              {formatCurrency(salesSummary?.total_outstanding_receivables || 0)}
            </p>
            <p className="text-[11px] text-amber-700 font-medium mt-0.5">Subject to customer credit limits</p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ReportsPage;

