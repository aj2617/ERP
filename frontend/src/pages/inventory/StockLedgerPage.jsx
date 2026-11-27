import React, { useEffect, useState } from 'react';
import { inventoryApi } from '../../api/inventory';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Alert from '../../components/common/Alert';
import { History } from 'lucide-react';

export const StockLedgerPage = () => {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTransactions = async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getTransactions();
      setTransactions(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load stock transaction ledger.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, []);

  const columns = [
    {
      header: 'Timestamp',
      render: (row) => new Date(row.created_at).toLocaleString(),
      className: 'text-xs text-slate-500 whitespace-nowrap',
    },
    { header: 'Reference', accessor: 'transaction_reference', className: 'font-mono text-xs text-slate-500' },
    { header: 'Warehouse', accessor: 'warehouse_code', className: 'font-medium' },
    { header: 'Product', accessor: 'product_name', className: 'font-semibold text-slate-800' },
    {
      header: 'Event Type',
      render: (row) => <StatusBadge status={row.transaction_type} />,
    },
    {
      header: 'Stock Delta',
      render: (row) => {
        const qty = Number(row.quantity || 0);
        // The ledger records an explicit IN/OUT direction for every movement.
        const isInbound = row.direction === 'IN';
        return (
          <span className={`font-mono font-bold ${isInbound ? 'text-emerald-600' : 'text-rose-600'}`}>
            {isInbound ? `+${qty}` : `-${qty}`}
          </span>
        );
      },
    },
    {
      header: 'Balance After',
      render: (row) => Number(row.balance_after || 0).toLocaleString(),
      className: 'font-mono text-slate-600',
    },
    {
      header: 'Reference Document',
      render: (row) =>
        row.reference_document_type
          ? `${row.reference_document_type} #${row.reference_document_id ?? ''}`
          : '—',
      className: 'font-mono text-xs text-blue-600',
    },
    { header: 'Recorded By', accessor: 'created_by_username', className: 'text-xs text-slate-400' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Stock Transaction Ledger</h2>
        <p className="text-xs text-slate-500">
          Immutable double-entry log of all inventory movements, production intakes, consumptions, and customer dispatches
        </p>
      </div>

      {error && <Alert type="error" message={error} />}

      <DataTable
        columns={columns}
        data={transactions}
        loading={loading}
        pagination={true}
        pageSize={15}
        exportFilename="stock_ledger"
        searchPlaceholder="Search by product, warehouse, or reference doc..."
        searchKeys={[
          'product_name',
          'warehouse_code',
          'transaction_reference',
          'reference_document_type',
          'transaction_type',
        ]}
      />
    </div>
  );
};

export default StockLedgerPage;

