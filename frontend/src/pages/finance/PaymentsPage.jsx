import React, { useEffect, useState } from 'react';
import { salesApi } from '../../api/sales';
import { procurementApi } from '../../api/procurement';
import DataTable from '../../components/common/DataTable';
import Alert from '../../components/common/Alert';
import { formatBDT } from '../../utils/businessTools';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';

export const PaymentsPage = () => {
  const [activeTab, setActiveTab] = useState('customer'); // 'customer' or 'supplier'
  const [customerPayments, setCustomerPayments] = useState([]);
  const [supplierPayments, setSupplierPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchPayments = async () => {
    setLoading(true);
    try {
      const [custRes, supRes] = await Promise.all([
        salesApi.getPayments(),
        procurementApi.getPayments(),
      ]);
      setCustomerPayments(custRes.data?.results || custRes.data || []);
      setSupplierPayments(supRes.data?.results || supRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load payment ledgers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, []);

  const custColumns = [
    {
      header: 'Payment Date',
      render: (row) => (row.payment_date ? new Date(row.payment_date).toLocaleDateString() : '—'),
    },
    { header: 'Reference', accessor: 'payment_reference', className: 'font-mono text-xs text-slate-500' },
    { header: 'Invoice', accessor: 'invoice_number', className: 'font-mono text-xs text-slate-600' },
    { header: 'Customer', accessor: 'customer_name', className: 'font-semibold text-slate-800' },
    {
      header: 'Amount Collected',
      render: (row) => formatBDT(row.amount),
      csvValue: (row) => row.amount || 0,
      className: 'font-mono font-bold text-emerald-600',
    },
    { header: 'Payment Method', accessor: 'payment_method' },
    {
      header: 'Transaction Reference',
      accessor: 'transaction_reference',
      className: 'font-mono text-xs text-slate-500',
      render: (row) => row.transaction_reference || '—',
    },
  ];

  const supColumns = [
    {
      header: 'Disbursement Date',
      render: (row) => (row.payment_date ? new Date(row.payment_date).toLocaleDateString() : '—'),
    },
    { header: 'Supplier', accessor: 'supplier_name', className: 'font-semibold text-slate-800' },
    { header: 'PO Reference', accessor: 'po_number', className: 'font-mono text-xs text-slate-600' },
    {
      header: 'Amount Disbursed',
      render: (row) => formatBDT(row.amount),
      csvValue: (row) => row.amount || 0,
      className: 'font-mono font-bold text-rose-600',
    },
    { header: 'Payment Method', accessor: 'payment_method' },
    {
      header: 'Transaction ID',
      accessor: 'transaction_id',
      className: 'font-mono text-xs text-slate-500',
      render: (row) => row.transaction_id || '—',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Payments & Cash Movements</h2>
          <p className="text-xs text-slate-500">
            Cash receipts from customers (A/R) and disbursement settlements to suppliers (A/P)
          </p>
        </div>
      </div>

      {error && <Alert type="error" message={error} />}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-6">
        <button
          onClick={() => setActiveTab('customer')}
          className={`pb-3 text-xs font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'customer'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowDownLeft className="w-4 h-4 text-emerald-600" /> Customer Inflows ({customerPayments.length})
        </button>
        <button
          onClick={() => setActiveTab('supplier')}
          className={`pb-3 text-xs font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'supplier'
              ? 'border-rose-600 text-rose-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowUpRight className="w-4 h-4 text-rose-600" /> Supplier Outflows ({supplierPayments.length})
        </button>
      </div>

      {activeTab === 'customer' ? (
        <DataTable
          columns={custColumns}
          data={customerPayments}
          loading={loading}
          pagination={true}
          pageSize={10}
          searchPlaceholder="Search customer payment records..."
          searchKeys={[
            'customer_name',
            'transaction_reference',
            'payment_reference',
            'invoice_number',
            'payment_method',
          ]}
        />
      ) : (
        <DataTable
          columns={supColumns}
          data={supplierPayments}
          loading={loading}
          pagination={true}
          pageSize={10}
          searchPlaceholder="Search supplier disbursement records..."
          searchKeys={[
            'supplier_name',
            'payment_reference',
            'po_number',
            'transaction_id',
            'payment_method',
          ]}
        />
      )}
    </div>
  );
};

export default PaymentsPage;

