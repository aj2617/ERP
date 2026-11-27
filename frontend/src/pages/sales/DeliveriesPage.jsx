import React, { useEffect, useState } from 'react';
import { salesApi } from '../../api/sales';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Alert from '../../components/common/Alert';
import { printDocument } from '../../utils/businessTools';
import { Send, Truck, Printer } from 'lucide-react';

export const DeliveriesPage = () => {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDeliveries = async () => {
    setLoading(true);
    try {
      const res = await salesApi.getDeliveries();
      setDeliveries(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load delivery records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeliveries();
  }, []);

  const columns = [
    { header: 'Delivery #', accessor: 'delivery_number', className: 'font-mono font-bold text-teal-600' },
    { header: 'Sales Order', accessor: 'so_number', className: 'font-mono font-medium text-slate-800' },
    { header: 'Customer', accessor: 'customer_name', className: 'font-medium text-slate-700' },
    {
      header: 'Tracking / Waybill',
      accessor: 'tracking_number',
      className: 'font-mono text-xs text-slate-600',
    },
    {
      header: 'Delivery Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      header: 'Dispatch Date',
      render: (row) => new Date(row.delivery_date).toLocaleDateString(),
    },
    {
      header: 'Items Consigned',
      render: (row) => `${(row.items || []).length} Item(s)`,
      className: 'text-xs text-slate-500 font-mono',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Outbound Deliveries</h2>
        <p className="text-xs text-slate-500">
          Dispatched freight waybills, carrier tracking, and consigned customer deliveries
        </p>
      </div>

      {error && <Alert type="error" message={error} />}

      <DataTable
        columns={columns}
        data={deliveries}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="deliveries_challan_log"
        searchPlaceholder="Search delivery #, sales order or tracking..."
        searchKeys={['delivery_number', 'so_number', 'customer_name', 'tracking_number']}
        actions={(row) => (
          <button
            type="button"
            onClick={() =>
              printDocument({
                docType: 'Delivery Challan',
                docNumber: row.delivery_number,
                date: row.delivery_date ? new Date(row.delivery_date).toLocaleDateString() : '',
                partyLabel: 'Consigned To (Customer)',
                partyName: row.customer_name,
                partyMeta: `Sales Order: ${row.so_number || '—'} • Waybill: ${row.tracking_number || '—'}`,
                status: row.status,
                items: (row.items || []).map((i) => ({
                  sku: i.product_sku,
                  name: i.product_name,
                  qty: i.quantity_delivered,
                })),
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
            title="Print Delivery Challan / PDF"
          >
            <Printer className="w-3.5 h-3.5" /> Challan PDF
          </button>
        )}
      />
    </div>
  );
};

export default DeliveriesPage;

