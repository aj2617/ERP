import React, { useEffect, useState } from 'react';
import { financeApi } from '../../api/finance';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { Plus, DollarSign, TrendingUp, TrendingDown, Receipt } from 'lucide-react';

export const FinancePage = () => {
  const { isManager, isAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState([]);
  const [pnl, setPnl] = useState(null);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    category: 'UTILITIES',
    amount: '',
    expense_date: new Date().toISOString().split('T')[0],
    description: '',
    reference_number: '',
  });

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [expRes, pnlRes] = await Promise.all([
        financeApi.getExpenses(),
        financeApi.getProfitAndLoss(),
      ]);

      setExpenses(expRes.data?.results || expRes.data || []);
      setPnl(pnlRes.data);
    } catch (err) {
      console.error('Failed to load financial records:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateExpense = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await financeApi.createExpense({
        ...expenseForm,
        amount: parseFloat(expenseForm.amount),
      });
      setSuccessMsg('Operational expense recorded.');
      setIsExpenseModalOpen(false);
      setExpenseForm({
        category: 'UTILITIES',
        amount: '',
        expense_date: new Date().toISOString().split('T')[0],
        description: '',
        reference_number: '',
      });
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Failed to record expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const expenseColumns = [
    {
      header: 'Date',
      render: (row) => new Date(row.expense_date).toLocaleDateString(),
    },
    {
      header: 'Category',
      render: (row) => <StatusBadge status={row.category} />,
    },
    {
      header: 'Amount',
      render: (row) => `$${Number(row.amount).toFixed(2)}`,
      className: 'font-mono font-bold text-rose-600',
    },
    { header: 'Description', accessor: 'description', className: 'text-sm' },
    { header: 'Ref #', accessor: 'reference_number', className: 'font-mono text-xs text-slate-500' },
  ];

  const formatCurrency = (val) =>
    `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Finance & Profitability</h2>
          <p className="text-sm text-slate-500">
            Real-time Profit & Loss statement and operational expense management
          </p>
        </div>
        {(isManager || isAdmin) && (
          <button
            onClick={() => setIsExpenseModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Record Expense
          </button>
        )}
      </div>

      {errorMsg && <Alert type="error" message={errorMsg} />}
      {successMsg && <Alert type="success" message={successMsg} />}

      {/* P&L Statement Card */}
      {pnl && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
              Executive Profit & Loss Statement (Real-Time)
            </h3>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
              ACID Computed
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-xs font-semibold text-slate-500 uppercase">Gross Revenue (Delivered)</span>
              <p className="text-2xl font-bold text-slate-900 mt-1">{formatCurrency(pnl.total_revenue)}</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-xs font-semibold text-slate-500 uppercase">Cost of Goods Sold (COGS)</span>
              <p className="text-2xl font-bold text-amber-700 mt-1">{formatCurrency(pnl.cogs)}</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-xs font-semibold text-slate-500 uppercase">Operating Expenses</span>
              <p className="text-2xl font-bold text-rose-600 mt-1">{formatCurrency(pnl.total_expenses)}</p>
            </div>
            <div
              className={`p-4 rounded-xl border ${
                Number(pnl.net_operating_profit) >= 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <span className="text-xs font-semibold uppercase opacity-80">Net Operating Profit</span>
              <p className="text-2xl font-bold mt-1">{formatCurrency(pnl.net_operating_profit)}</p>
              <p className="text-xs mt-1 font-semibold opacity-90">
                Margin: {pnl.profit_margin_percent}%
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Expenses Table */}
      <div>
        <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
          <Receipt className="w-4 h-4 text-blue-600" />
          Operating Expense Vouchers
        </h3>
        {loading ? (
          <LoadingSpinner size="lg" className="py-16" />
        ) : (
          <DataTable
            columns={expenseColumns}
            data={expenses}
            searchPlaceholder="Search expense category or description..."
            searchKeys={['category', 'description', 'reference_number']}
          />
        )}
      </div>

      {/* Record Expense Modal */}
      <Modal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        title="Record Operating Expense"
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Category *
              </label>
              <select
                required
                value={expenseForm.category}
                onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="RENT">Facility Rent</option>
                <option value="UTILITIES">Utilities (Electricity, Water)</option>
                <option value="SALARIES">Staff Salaries</option>
                <option value="LOGISTICS">Logistics & Freight</option>
                <option value="MAINTENANCE">Equipment Maintenance</option>
                <option value="MARKETING">Marketing & Advertising</option>
                <option value="SUPPLIES">Consumables & Supplies</option>
                <option value="OTHER">Other Operating Cost</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Amount ($) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Expense Date *
              </label>
              <input
                type="date"
                required
                value={expenseForm.expense_date}
                onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Reference / Receipt #
              </label>
              <input
                type="text"
                value={expenseForm.reference_number}
                onChange={(e) => setExpenseForm({ ...expenseForm, reference_number: e.target.value })}
                placeholder="e.g. INV-ELEC-992"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Description / Notes *
            </label>
            <textarea
              required
              rows="2"
              value={expenseForm.description}
              onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
              placeholder="e.g. Workshop electricity bill for current billing cycle"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsExpenseModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Recording...' : 'Save Expense Voucher'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default FinancePage;

