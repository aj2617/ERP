import React, { useEffect, useState } from 'react';
import { productionApi } from '../../api/production';
import { inventoryApi } from '../../api/inventory';
import { extractApiError } from '../../api/client';
import { formatBDT } from '../../utils/businessTools';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { Plus, Cpu } from 'lucide-react';

export const BOMPage = () => {
  const { isProductionStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [boms, setBOMs] = useState([]);
  const [finishedProducts, setFinishedProducts] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [bomForm, setBOMForm] = useState({
    product: '',
    bom_code: '',
    version: 'v1.0',
    items: [{ raw_material: '', quantity: '2', scrap_percentage: '5' }],
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [bomRes, finRes, rawRes] = await Promise.all([
        productionApi.getBOMs(),
        inventoryApi.getProducts({ product_type: 'FINISHED_GOODS' }),
        inventoryApi.getProducts({ product_type: 'RAW_MATERIAL' }),
      ]);
      setBOMs(bomRes.data?.results || bomRes.data || []);
      setFinishedProducts(finRes.data?.results || finRes.data || []);
      setRawMaterials(rawRes.data?.results || rawRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load Bill of Materials.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateBOM = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await productionApi.createBOM({
        product: bomForm.product,
        bom_code: bomForm.bom_code,
        version: bomForm.version,
        items: bomForm.items.map((i) => ({
          raw_material: i.raw_material,
          quantity: parseFloat(i.quantity),
          scrap_percentage: parseFloat(i.scrap_percentage),
        })),
      });
      setSuccess('BOM formulation defined successfully.');
      toast.success('BOM recipe created!');
      setIsModalOpen(false);
      setBOMForm({
        product: '',
        bom_code: '',
        version: 'v1.0',
        items: [{ raw_material: '', quantity: '2', scrap_percentage: '5' }],
      });
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to create BOM.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { header: 'BOM Code', accessor: 'bom_code', className: 'font-mono font-bold text-blue-600' },
    { header: 'Finished Product', accessor: 'product_name', className: 'font-semibold text-slate-900' },
    { header: 'Version', accessor: 'version', className: 'font-mono text-xs font-bold' },
    {
      header: 'Recipe Status',
      render: (row) => <StatusBadge status={row.is_active ? 'ACTIVE' : 'INACTIVE'} />,
    },
    {
      header: 'Raw Components',
      render: (row) => `${(row.items || []).length} Components`,
      className: 'text-xs text-slate-500 font-medium',
    },
    {
      header: 'Est. Unit Cost',
      render: (row) => formatBDT(row.estimated_unit_cost),
      csvValue: (row) => row.estimated_unit_cost || 0,
      className: 'font-mono text-xs font-semibold text-slate-700',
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
          <h2 className="text-xl font-bold text-slate-900">Bills of Materials (BOM)</h2>
          <p className="text-xs text-slate-500">
            Manufacturing assembly recipes, component requirements, and standard scrap allowances
          </p>
        </div>
        {(isProductionStaff || isManager || isAdmin) && (
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Define BOM
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={boms}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="bom_recipes"
        searchPlaceholder="Search BOM by code, product or version..."
        searchKeys={['bom_code', 'product_name', 'product_sku', 'version']}
      />

      {/* Define BOM Modal */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Define Bill of Materials (BOM)">
        <form onSubmit={handleCreateBOM} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Finished Furniture Item *
              </label>
              <select
                required
                value={bomForm.product}
                onChange={(e) => setBOMForm({ ...bomForm, product: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select Finished Item</option>
                {finishedProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Version *
              </label>
              <input
                type="text"
                required
                value={bomForm.version}
                onChange={(e) => setBOMForm({ ...bomForm, version: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              BOM Code *
            </label>
            <input
              type="text"
              required
              maxLength={50}
              placeholder="e.g. BOM-CHR-001"
              value={bomForm.bom_code}
              onChange={(e) => setBOMForm({ ...bomForm, bom_code: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
            />
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Required Raw Materials Per Unit
            </h4>
            {bomForm.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 mb-2 items-center">
                <div className="col-span-6">
                  <select
                    required
                    value={item.raw_material}
                    onChange={(e) => {
                      const updated = [...bomForm.items];
                      updated[idx].raw_material = e.target.value;
                      setBOMForm({ ...bomForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="">Select Raw Material</option>
                    {rawMaterials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.sku})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => {
                      const updated = [...bomForm.items];
                      updated[idx].quantity = e.target.value;
                      setBOMForm({ ...bomForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-center"
                  />
                </div>
                <div className="col-span-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="Scrap % (5)"
                    value={item.scrap_percentage}
                    onChange={(e) => {
                      const updated = [...bomForm.items];
                      updated[idx].scrap_percentage = e.target.value;
                      setBOMForm({ ...bomForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-center"
                  />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setBOMForm({
                  ...bomForm,
                  items: [...bomForm.items, { raw_material: '', quantity: '1', scrap_percentage: '5' }],
                })
              }
              className="mt-1 text-xs text-blue-600 font-semibold hover:underline"
            >
              + Add Material Row
            </button>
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
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs"
            >
              {submitting ? 'Saving...' : 'Save BOM Formulation'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default BOMPage;

