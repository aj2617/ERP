import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { inventoryApi } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { Plus, Building } from 'lucide-react';

const warehouseSchema = z.object({
  code: z.string().min(2, 'Warehouse code is required'),
  name: z.string().min(2, 'Warehouse name is required'),
  location: z.string().min(2, 'Location is required'),
  warehouse_type: z.enum(['RAW_MATERIALS', 'FINISHED_GOODS', 'SCRAP', 'GENERAL']),
});

export const WarehousesPage = () => {
  const { isInventoryStaff, isManager, isAdmin } = useAuth();
  const [warehouses, setWarehouses] = useState([]);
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
    resolver: zodResolver(warehouseSchema),
    defaultValues: {
      warehouse_type: 'GENERAL',
    },
  });

  const fetchWarehouses = async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getWarehouses();
      setWarehouses(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load warehouses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWarehouses();
  }, []);

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    try {
      await inventoryApi.createWarehouse(data);
      setSuccess(`Warehouse ${data.code} (${data.name}) created successfully.`);      setIsModalOpen(false);
      reset();
      fetchWarehouses();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create warehouse.');
    }
  };

  const columns = [
    { header: 'Code', accessor: 'code', className: 'font-mono font-bold text-blue-600' },
    { header: 'Warehouse Name', accessor: 'name', className: 'font-semibold' },
    {
      header: 'Physical Location',
      accessor: 'location',
      className: 'text-slate-500',
      render: (row) => row.location || '—',
    },
    {
      header: 'Type',
      render: (row) => <StatusBadge status={row.warehouse_type} />,
    },
    {
      header: 'Items Stored',
      accessor: 'total_items',
      className: 'font-mono text-xs text-slate-600',
    },
    {
      header: 'Created Date',
      render: (row) => (row.created_at ? new Date(row.created_at).toLocaleDateString() : '—'),
      className: 'text-xs text-slate-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Warehouses Directory</h2>
          <p className="text-xs text-slate-500">
            Physical manufacturing plant sheds, raw storage, and finished furniture depots
          </p>
        </div>
        {(isInventoryStaff || isManager || isAdmin) && (
          <button
            onClick={() => {
              reset();
              setIsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Warehouse
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={warehouses}
        loading={loading}
        pagination={true}
        pageSize={10}
        searchPlaceholder="Search warehouse code, name or location..."
        searchKeys={['code', 'name', 'location']}
      />

      {/* Add Warehouse Modal */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Create Warehouse">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Warehouse Code *
              </label>
              <input
                type="text"
                {...register('code')}
                placeholder="e.g. WH-RAW-01"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {errors.code && <p className="text-xs text-rose-600 mt-1">{errors.code.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Warehouse Name *
              </label>
              <input
                type="text"
                {...register('name')}
                placeholder="e.g. Main Timber Storage"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name.message}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Warehouse Type *
            </label>
            <select
              {...register('warehouse_type')}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="RAW_MATERIALS">Raw Materials Warehouse</option>
              <option value="FINISHED_GOODS">Finished Goods Warehouse</option>
              <option value="SCRAP">Scrap &amp; Waste Warehouse</option>
              <option value="GENERAL">General Storage</option>
            </select>
            {errors.warehouse_type && (
              <p className="text-xs text-rose-600 mt-1">{errors.warehouse_type.message}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Physical Address / Location *
            </label>
            <textarea
              rows="2"
              {...register('location')}
              placeholder="e.g. Sector 4, Industrial Zone, Facility Building B"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
            {errors.location && <p className="text-xs text-rose-600 mt-1">{errors.location.message}</p>}
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs disabled:opacity-50"
            >
              {isSubmitting ? 'Creating...' : 'Create Warehouse'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default WarehousesPage;

