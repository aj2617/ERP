import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { financeApi } from '../../api/finance';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { formatBDT } from '../../utils/businessTools';
import { Plus, DollarSign } from 'lucide-react';

const expenseSchema = z.object({
  category: z.string().min(1, 'Category is required'),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than zero'),
  expense_date: z.string().min(1, 'Date is required'),
  description: z.string().min(3, 'Description is required'),
});

export const ExpensesPage = () => {
  const { isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      category: 'UTILITY',
      expense_date: new Date().toISOString().split('T')[0],
      amount: 100,
    },
  });

  const fetchExpenses = async () => {
    setLoading(true);
    try {
      const res = await financeApi.getExpenses();
      setExpenses(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load operational expenses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExpenses();
  }, []);

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    try {
      await financeApi.createExpense(data);
      setSuccess('Operational expense logged successfully.');
      toast.success('Operational expense recorded!');
      setIsModalOpen(false);
      reset();
      fetchExpenses();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to record expense.');
      setError(msg);
      toast.error(msg);
    }
  };

  const columns = [
    {
      header: 'Expense Date',
      render: (row) => new Date(row.expense_date).toLocaleDateString(),
    },
    {
      header: 'Category',
      render: (row) => <StatusBadge status={row.category} />,
    },
    {
      header: 'Amount',
      render: (row) => formatBDT(row.amount),
      csvValue: (row) => row.amount || 0,
      className: 'font-mono font-bold text-rose-600',
    },
    { header: 'Description', accessor: 'description', className: 'text-sm text-slate-800' },
    {
      header: 'Voucher #',
      accessor: 'voucher_number',
      className: 'font-mono text-xs text-slate-500',
      render: (row) => row.voucher_number || '—',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Operating Expenses</h2>
          <p className="text-xs text-slate-500">
            Plant overhead, factory utilities, facility rent, maintenance, and logistics vouchers
          </p>
        </div>
        {(isManager || isAdmin) && (
          <button
            onClick={() => {
              reset();
              setIsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Record Expense
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={expenses}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="operating_expenses"
        searchPlaceholder="Search expenses by category or description..."
        searchKeys={['category', 'description', 'voucher_number']}
      />

      {/* Record Expense Modal */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Record Operational Expense">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Category *
              </label>
              <select
                {...register('category')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="UTILITY">Plant Utilities (Power/Water)</option>
                <option value="RENT">Facility Rent</option>
                <option value="MAINTENANCE">Equipment Maintenance</option>
                <option value="SALARY">Wages & Salaries</option>
                <option value="LOGISTICS">Freight & Logistics</option>
                <option value="GENERAL">General & Administrative</option>
              </select>
              {errors.category && <p className="text-xs text-rose-600 mt-1">{errors.category.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Amount ($) *
              </label>
              <input
                type="number"
                step="0.01"
                {...register('amount')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono font-bold"
              />
              {errors.amount && <p className="text-xs text-rose-600 mt-1">{errors.amount.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Expense Date *
              </label>
              <input
                type="date"
                {...register('expense_date')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.expense_date && (
                <p className="text-xs text-rose-600 mt-1">{errors.expense_date.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Voucher #
              </label>
              <p className="w-full px-3 py-2 text-sm bg-slate-100 border border-slate-200 rounded-lg text-slate-500 font-mono">
                Auto-generated on save
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Description / Memo *
            </label>
            <textarea
              rows="2"
              {...register('description')}
              placeholder="e.g. Quarterly scheduled maintenance for automated CNC router"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
            {errors.description && (
              <p className="text-xs text-rose-600 mt-1">{errors.description.message}</p>
            )}
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs disabled:opacity-50"
            >
              {isSubmitting ? 'Recording...' : 'Record Expense Voucher'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ExpensesPage;

