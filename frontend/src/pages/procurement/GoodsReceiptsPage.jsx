import React, { useEffect, useState } from 'react';
import { procurementApi } from '../../api/procurement';
import DataTable from '../../components/common/DataTable';
import Alert from '../../components/common/Alert';
import { printDocument } from '../../utils/businessTools';
import { PackageCheck, Printer } from 'lucide-react';

export const GoodsReceiptsPage = () => {
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReceipts = async () => {
    setLoading(true);
    try {
      const res = await procurementApi.getGoodsReceipts();
      setReceipts(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load goods receipts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReceipts();
  }, []);

  const columns = [
    { header: 'GRN Number', accessor: 'grn_number', className: 'font-mono font-bold text-cyan-600' },
    { header: 'PO Reference', accessor: 'po_number', className: 'font-mono font-medium text-slate-800' },
    { header: 'Warehouse Received', accessor: 'warehouse_name', className: 'font-medium' },
    {
      header: 'Received Date',
      render: (row) => (row.receipt_date ? new Date(row.receipt_date).toLocaleDateString() : '—'),
    },
    {
      header: 'Delivery Note',
      accessor: 'delivery_note_reference',
      className: 'font-mono text-xs text-slate-500',
      render: (row) => row.delivery_note_reference || '—',
    },
    {
      header: 'Items Intake',
      render: (row) => `${(row.items || []).length} Item(s)`,
      className: 'text-slate-500 font-mono text-xs',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Goods Receipts (GRN)</h2>
        <p className="text-xs text-slate-500">
          Inbound warehouse receiving slips, batch records, and inventory replenishment vouchers
        </p>
      </div>

      {error && <Alert type="error" message={error} />}

      <DataTable
        columns={columns}
        data={receipts}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="goods_receipts_grn"
        searchPlaceholder="Search by GRN number, PO reference, or warehouse..."
        searchKeys={['grn_number', 'po_number', 'warehouse_name', 'delivery_note_reference']}
        actions={(row) => (
          <button
            type="button"
            onClick={() =>
              printDocument({
                docType: 'Goods Receipt Note (GRN)',
                docNumber: row.grn_number,
                date: row.receipt_date ? new Date(row.receipt_date).toLocaleDateString() : '',
                partyLabel: 'Receiving Warehouse',
                partyName: row.warehouse_name,
                partyMeta: `PO Reference: ${row.po_number || '—'} • Delivery Note: ${row.delivery_note_reference || '—'}`,
                status: row.status,
                items: (row.items || []).map((i) => ({
                  sku: i.product_sku,
                  name: i.product_name,
                  qty: i.quantity_accepted,
                })),
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
            title="Print GRN Slip / PDF"
          >
            <Printer className="w-3.5 h-3.5" /> GRN PDF
          </button>
        )}
      />
    </div>
  );
};

export default GoodsReceiptsPage;

