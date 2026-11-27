import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { inventoryApi } from '../api/inventory';
import { productionApi } from '../api/production';
import { salesApi } from '../api/sales';
import { procurementApi } from '../api/procurement';
import { financeApi } from '../api/finance';
import { accountsApi } from '../api/accounts';
import { formatBDT } from '../utils/businessTools';
import StatCard from '../components/common/StatCard';
import StatusBadge from '../components/common/StatusBadge';
import LoadingSpinner from '../components/common/LoadingSpinner';
import {
  DollarSign,
  TrendingUp,
  Boxes,
  Factory,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Package,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

export const Dashboard = () => {
  const { user, isManager, isAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [lowStockAlerts, setLowStockAlerts] = useState([]);
  const [prodSummary, setProdSummary] = useState(null);
  const [salesSummary, setSalesSummary] = useState(null);
  const [pnlSummary, setPnlSummary] = useState(null);
  const [totalProducts, setTotalProducts] = useState(0);
  const [recentOrders, setRecentOrders] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [pendingPOsCount, setPendingPOsCount] = useState(0);
  const [unpaidInvoicesCount, setUnpaidInvoicesCount] = useState(0);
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
    const fetchDashboardData = async () => {
      setLoading(true);
      try {
        const [lowStockRes, prodRes, salesRes, prodCountRes, recentOrdersRes] = await Promise.allSettled([
          inventoryApi.getLowStockAlerts(),
          productionApi.getSummaryReport(),
          salesApi.getSummary(),
          inventoryApi.getProducts({ page_size: 1 }),
          salesApi.getOrders({ page_size: 5 }),
        ]);

        if (lowStockRes.status === 'fulfilled') {
          setLowStockAlerts(lowStockRes.value.data || []);
        }
        if (prodRes.status === 'fulfilled') {
          setProdSummary(prodRes.value.data);
        }
        if (salesRes.status === 'fulfilled') {
          setSalesSummary(salesRes.value.data);
        }
        if (prodCountRes.status === 'fulfilled') {
          const pData = prodCountRes.value.data;
          setTotalProducts(pData?.count ?? (Array.isArray(pData) ? pData.length : 0));
        }
        if (recentOrdersRes.status === 'fulfilled') {
          const oData = recentOrdersRes.value.data;
          setRecentOrders((oData?.results || oData || []).slice(0, 5));
        }

        if (isManager || isAdmin) {
          const [pnlRes, auditRes, draftPoRes, unpaidInvRes] = await Promise.all([
            financeApi.getProfitAndLoss(getDateParams()).catch(() => null),
            accountsApi.getAuditLogs({ page_size: 5 }).catch(() => null),
            procurementApi.getPurchaseOrders({ status: 'DRAFT', page_size: 1 }).catch(() => null),
            salesApi.getInvoices({ status: 'UNPAID', page_size: 1 }).catch(() => null),
          ]);
          if (pnlRes) setPnlSummary(pnlRes.data);
          if (auditRes) {
            const aData = auditRes.data;
            setRecentActivity((aData?.results || aData || []).slice(0, 5));
          }
          if (draftPoRes) {
            const dData = draftPoRes.data;
            setPendingPOsCount(dData?.count ?? (Array.isArray(dData) ? dData.length : 0));
          }
          if (unpaidInvRes) {
            const iData = unpaidInvRes.data;
            setUnpaidInvoicesCount(iData?.count ?? (Array.isArray(iData) ? iData.length : 0));
          }
        }
      } catch (err) {
        console.error('Failed loading dashboard telemetry:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, [isManager, isAdmin, datePreset, customRange.start_date, customRange.end_date]);

  if (loading) {
    return <LoadingSpinner size="lg" className="py-24" />;
  }

  const formatCurrency = formatBDT;

  // Real data for charts
  const financialData = [
    {
      name: 'Delivered Revenue',
      amount: Number(pnlSummary?.total_revenue || salesSummary?.total_revenue_invoiced || 0),
    },
    {
      name: 'Cost of Goods (COGS)',
      amount: Number(pnlSummary?.cost_of_goods_sold || 0),
    },
    {
      name: 'Operating Expenses',
      amount: Number(pnlSummary?.operating_expenses || 0),
    },
    {
      name: 'Net Profit',
      amount: Math.max(0, Number(pnlSummary?.net_profit || 0)),
    },
  ];

  const prodStatus = prodSummary?.status_breakdown || {};
  const productionPieData = [
    {
      name: 'Completed Orders',
      value: Number(prodSummary?.total_produced_quantity || 0),
      color: '#10b981',
    },
    { name: 'Planned Orders', value: Number(prodStatus.planned || 0), color: '#f59e0b' },
    { name: 'In Progress Orders', value: Number(prodStatus.in_progress || 0), color: '#3b82f6' },
  ].filter((item) => item.value > 0);

  // Fallback if zero production items recorded yet
  const displayPieData =
    productionPieData.length > 0
      ? productionPieData
      : [{ name: 'Planned Orders', value: 1, color: '#94a3b8' }];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Welcome back, {user?.first_name || user?.username}!
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Quick overview of your manufacturing business
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/purchase-orders"
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
          >
            + Buy Materials
          </Link>
          <Link
            to="/production-orders"
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 transition-colors"
          >
            + Manufacture
          </Link>
          <Link
            to="/sales-orders"
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors"
          >
            + New Sale
          </Link>
          {(isManager || isAdmin) && (
            <Link
              to="/expenses"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 transition-colors"
            >
              + Add Expense
            </Link>
          )}
        </div>
      </div>

      {/* Date Range Filter Bar (Manager / Admin) */}
      {(isManager || isAdmin) && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Financial Period:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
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
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  datePreset === p.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
            {datePreset === 'CUSTOM' && (
              <div className="flex items-center gap-1.5 ml-2">
                <input
                  type="date"
                  value={customRange.start_date}
                  onChange={(e) => setCustomRange((r) => ({ ...r, start_date: e.target.value }))}
                  className="px-2 py-1 text-xs border border-slate-300 rounded-lg"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={customRange.end_date}
                  onChange={(e) => setCustomRange((r) => ({ ...r, end_date: e.target.value }))}
                  className="px-2 py-1 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manager Action Required Queue */}
      {(isManager || isAdmin) && (pendingPOsCount > 0 || unpaidInvoicesCount > 0) && (
        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-blue-900">
            Manager Action Required:
            {pendingPOsCount > 0 && (
              <span className="ml-2 px-2 py-0.5 bg-white border border-blue-200 rounded-md text-blue-700">
                {pendingPOsCount} Draft PO{pendingPOsCount > 1 ? 's' : ''} awaiting approval
              </span>
            )}
            {unpaidInvoicesCount > 0 && (
              <span className="ml-2 px-2 py-0.5 bg-white border border-blue-200 rounded-md text-rose-700">
                {unpaidInvoicesCount} Unpaid Invoice{unpaidInvoicesCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {pendingPOsCount > 0 && (
              <Link
                to="/purchase-orders"
                className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
              >
                Approve POs &rarr;
              </Link>
            )}
            {unpaidInvoicesCount > 0 && (
              <Link
                to="/invoices"
                className="px-3 py-1 bg-white hover:bg-blue-100 text-blue-800 border border-blue-300 rounded-lg text-xs font-semibold"
              >
                Collect Invoices &rarr;
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Low Stock Warning Banner */}
      {lowStockAlerts.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 rounded-xl text-amber-700 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-900">
                Low Inventory Buffer Warning ({lowStockAlerts.length} items below safety threshold)
              </h4>
              <p className="text-xs text-amber-700 mt-0.5">
                {lowStockAlerts.map((i) => i.name).slice(0, 3).join(', ')}
                {lowStockAlerts.length > 3 && ` +${lowStockAlerts.length - 3} more`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={`/purchase-orders?reorder=${lowStockAlerts[0].id}`}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors shadow-2xs"
            >
              Quick Reorder ({lowStockAlerts[0].sku})
            </Link>
            <Link
              to="/inventory"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-white border border-amber-300 rounded-lg hover:bg-amber-100/50 transition-colors"
            >
              Review Stock <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          title="Total Products"
          value={totalProducts}
          subtitle="Active raw & finished SKUs"
          icon={Package}
          color="blue"
        />
        <StatCard
          title="Total Gross Sales"
          value={formatCurrency(pnlSummary?.total_revenue ?? salesSummary?.total_revenue_invoiced ?? 0)}
          subtitle={`${salesSummary?.total_sales_orders || 0} customer orders`}
          icon={DollarSign}
          color="blue"
        />
        <StatCard
          title="Net Operating Profit"
          value={formatCurrency(pnlSummary?.net_profit || 0)}
          subtitle={
            pnlSummary
              ? `Profit Margin: ${pnlSummary.net_profit_margin_percentage}%`
              : 'Manager/Admin Telemetry'
          }
          icon={TrendingUp}
          color="green"
        />
        <StatCard
          title="Active Production"
          value={`${prodStatus.in_progress || 0} Orders`}
          subtitle={`${prodStatus.completed || 0} orders successfully finished`}
          icon={Factory}
          color="purple"
        />
        <StatCard
          title="Low Stock Items"
          value={lowStockAlerts.length}
          subtitle="Products requiring replenishment"
          icon={Boxes}
          color={lowStockAlerts.length > 0 ? 'amber' : 'green'}
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Financial Flow Bar Chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                Operational Financial Breakdown (Real Telemetry)
              </h3>
              <Link to="/reports" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
                Detailed Report &rarr;
              </Link>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financialData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-5} textAnchor="end" />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(val) => `৳${val.toLocaleString()}`} />
                  <Tooltip
                    formatter={(val) => [formatCurrency(val), 'Amount']}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}
                  />
                  <Bar dataKey="amount" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Real-time calculation from delivered orders & material consumption</span>
            <span className="font-semibold text-slate-700">ACID Ensured</span>
          </div>
        </div>

        {/* Production Breakdown Pie Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Factory className="w-4 h-4 text-purple-600" />
                Plant Throughput Status
              </h3>
              <Link to="/production-orders" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
                Shop Floor &rarr;
              </Link>
            </div>
            <div className="h-64 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={displayPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {displayPieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => [val, 'Units/Orders']}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}
                  />
                  <Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Total Units Produced:</span>
            <span className="font-bold text-slate-800">
              {prodSummary?.total_produced_quantity || 0} Units
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Telemetry Grid: Recent Sales Orders & Recent Audit Activity */}
      <div className={`grid grid-cols-1 ${(isManager || isAdmin) ? 'lg:grid-cols-2' : ''} gap-6`}>
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
            <h3 className="font-bold text-slate-800 text-sm">Recent Sales Orders</h3>
            <Link to="/sales-orders" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
              View All Orders &rarr;
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No sales orders recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-400 uppercase border-b border-slate-100">
                    <th className="py-2 pr-4 font-semibold">Order #</th>
                    <th className="py-2 pr-4 font-semibold">Customer</th>
                    <th className="py-2 pr-4 font-semibold">Total</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4 font-mono font-bold text-blue-600">{o.so_number}</td>
                      <td className="py-2.5 pr-4 font-medium text-slate-800 truncate max-w-[160px]">{o.customer_name}</td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-slate-800">
                        {formatCurrency(o.total_amount)}
                      </td>
                      <td className="py-2.5">
                        <StatusBadge status={o.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {(isManager || isAdmin) && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <h3 className="font-bold text-slate-800 text-sm">Recent Admin Activity</h3>
              <Link to="/audit-logs" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
                Full Audit Log &rarr;
              </Link>
            </div>
            {recentActivity.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No recent activity logged.</p>
            ) : (
              <div className="space-y-2.5">
                {recentActivity.map((log) => (
                  <div key={log.id} className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 truncate">{log.description}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {log.employee_username || 'system'} • {log.module} • {log.action}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {(log.created_at || log.timestamp)
                        ? new Date(log.created_at || log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
