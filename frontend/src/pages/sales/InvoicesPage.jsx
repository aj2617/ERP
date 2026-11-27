import React, { useEffect, useState } from 'react';
import { salesApi } from '../../api/sales';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { formatBDT, printDocument } from '../../utils/businessTools';
import { FileText, DollarSign, Printer } from 'lucide-react';

export const InvoicesPage = () => {
  const { isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Payment Modal
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    invoice: '',
    customer: '',
    amount: '',
    payment_method: 'BANK_TRANSFER',
    transaction_id: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const res = await salesApi.getInvoices();
      setInvoices(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load commercial invoices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await salesApi.createPayment(paymentForm.invoice, {
        amount: parseFloat(paymentForm.amount),
        payment_method: paymentForm.payment_method,
        transaction_reference: paymentForm.transaction_id,
      });
      setSuccess('Customer payment captured and credited to invoice balance.');
      toast.success('Customer payment recorded!');
      setIsPaymentModalOpen(false);
      fetchInvoices();
    } catch (err) {
      const msg = extractApiError(err, 'Payment logging failed.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { header: 'Invoice #', accessor: 'invoice_number', className: 'font-mono font-bold text-blue-600' },
    { header: 'Customer', accessor: 'customer_name', className: 'font-medium' },
    {
      header: 'Total Billed',
      render: (row) => formatBDT(row.total_amount),
      csvValue: (row) => row.total_amount,
      className: 'font-mono font-semibold',
    },
    {
      header: 'Paid Amount',
      render: (row) => (
        <span className="text-emerald-600 font-mono font-semibold">{formatBDT(row.paid_amount)}</span>
      ),
      csvValue: (row) => row.paid_amount,
    },
    {
      header: 'Balance Due',
      render: (row) => {
        const bal = Number(row.remaining_balance || 0);
        return (
          <span className={`font-mono font-bold ${bal > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
            {formatBDT(bal)}
          </span>
        );
      },
      csvValue: (row) => row.remaining_balance || 0,
    },
    {
      header: 'Status',
      render: (row) => <StatusBadge status={row.payment_status} />,
    },
    {
      header: 'Due Date',
      render: (row) => (row.due_date ? new Date(row.due_date).toLocaleDateString() : '—'),
      className: 'text-xs text-slate-500',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Commercial Invoices</h2>
        <p className="text-xs text-slate-500">
          Accounts receivable, customer billing statements, and payment reconciliation
        </p>
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={invoices}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="invoices_report"
        searchPlaceholder="Search invoice # or customer name..."
        searchKeys={['invoice_number', 'customer_name']}
        actions={(row) => (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={async () => {
                let items = [];
                if (row.sales_order) {
                  try {
                    const soRes = await salesApi.getOrder(row.sales_order);
                    items = (soRes.data?.items || []).map((i) => ({
                      sku: i.product_sku,
                      name: i.product_name,
                      qty: i.quantity_ordered,
                      unitPrice: i.unit_price,
                      subtotal: i.subtotal,
                    }));
                  } catch {
                    // Fallback single-line summary if order details unavailable
                  }
                }
                if (items.length === 0) {
                  items = [
                    {
                      sku: row.so_number || 'INV',
                      name: `Sales Order ${row.so_number || ''}`,
                      qty: 1,
                      unitPrice: row.total_amount,
                      subtotal: row.total_amount,
                    },
                  ];
                }
                printDocument({
                  docType: 'Commercial Invoice',
                  docNumber: row.invoice_number,
                  date: row.issue_date ? new Date(row.issue_date).toLocaleDateString() : '',
                  partyLabel: 'Billed To (Customer)',
                  partyName: row.customer_name,
                  status: row.payment_status,
                  items,
                  totalAmount: row.total_amount,
                  paidAmount: row.paid_amount,
                });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
              title="Print / Download PDF"
            >
              <Printer className="w-3.5 h-3.5" /> PDF
            </button>
            {row.payment_status !== 'PAID' && (isManager || isAdmin) && (
              <button
                onClick={() => {
                  setPaymentForm({
                    invoice: row.id,
                    customer: row.customer,
                    amount: row.remaining_balance,
                    payment_method: 'BANK_TRANSFER',
                    transaction_id: `PAY-${Date.now().toString().slice(-6)}`,
                  });
                  setIsPaymentModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
              >
                <DollarSign className="w-3.5 h-3.5" /> Collect Payment
              </button>
            )}
          </div>
        )}
      />

      {/* Record Payment Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        title="Capture Customer Payment"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Amount Received (৳) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Payment Method *
              </label>
              <select
                value={paymentForm.payment_method}
                onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="BANK_TRANSFER">Bank EFT / Wire Transfer</option>
                <option value="BKASH">bKash</option>
                <option value="NAGAD">Nagad</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Transaction ID / Ref #
            </label>
            <input
              type="text"
              value={paymentForm.transaction_id}
              onChange={(e) => setPaymentForm({ ...paymentForm, transaction_id: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsPaymentModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Processing...' : 'Confirm Payment Receipt'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default InvoicesPage;

