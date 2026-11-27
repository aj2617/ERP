import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { inventoryApi } from '../../api/inventory';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { AlertTriangle, Filter, PlusCircle } from 'lucide-react';

export const InventoryPage = () => {
  const { isInventoryStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [stocks, setStocks] = useState([]);
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [lowStockAlerts, setLowStockAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterLowStock, setFilterLowStock] = useState(false);

  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [adjustForm, setAdjustForm] = useState({
    product: '',
    warehouse: '',
    direction: 'IN',
    quantity: '10',
    reason: 'Physical Stock Count Adjustment',
  });

  const fetchStockData = async () => {
    setLoading(true);
    try {
      const [stockRes, alertRes, prodRes, whRes] = await Promise.all([
        inventoryApi.getStocks(),
        inventoryApi.getLowStockAlerts().catch(() => ({ data: [] })),
        inventoryApi.getProducts().catch(() => ({ data: [] })),
        inventoryApi.getWarehouses().catch(() => ({ data: [] })),
      ]);
      setStocks(stockRes.data?.results || stockRes.data || []);
      setLowStockAlerts(alertRes.data || []);
      setProducts(prodRes.data?.results || prodRes.data || []);
      setWarehouses(whRes.data?.results || whRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load inventory stocks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStockData();
  }, []);

  const handleAdjustStock = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await inventoryApi.adjustStock({
        product: adjustForm.product,
        warehouse: adjustForm.warehouse,
        direction: adjustForm.direction,
        quantity: parseFloat(adjustForm.quantity),
        reason: adjustForm.reason,
      });
      toast.success(res.data?.message || 'Stock adjusted successfully!');
      setIsAdjustModalOpen(false);
      fetchStockData();
    } catch (err) {
      const msg = extractApiError(err, 'Stock adjustment failed.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const lowStockProductIds = new Set(lowStockAlerts.map((a) => a.id));

  const displayData = filterLowStock
    ? stocks.filter((s) => lowStockProductIds.has(s.product))
    : stocks;

  const columns = [
    { header: 'Warehouse', accessor: 'warehouse_name', className: 'font-medium' },
    {
      header: 'Product Name',
      csvValue: (row) => row.product_name,
      render: (row) => {
        const isLow = lowStockProductIds.has(row.product);
        return (
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            {row.product_name}
            {isLow && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-rose-50 text-rose-600 border border-rose-200">
                Low Buffer
              </span>
            )}
          </span>
        );
      },
    },
    { header: 'SKU', accessor: 'product_sku', className: 'font-mono text-xs text-slate-500' },
    {
      header: 'Total Qty',
      csvValue: (row) => row.quantity_on_hand || 0,
      render: (row) => Number(row.quantity_on_hand || 0).toLocaleString(),
      className: 'font-semibold',
    },
    {
      header: 'Reserved Qty',
      csvValue: (row) => row.quantity_reserved || 0,
      render: (row) => Number(row.quantity_reserved || 0).toLocaleString(),
      className: 'text-amber-600',
    },
    {
      header: 'Available for Use',
      csvValue: (row) => row.quantity_available || 0,
      render: (row) => {
        const avail = Number(row.quantity_available || 0);
        return (
          <span className={`font-bold font-mono ${avail > 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
            {avail.toLocaleString()}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Inventory Stock Levels</h2>
          <p className="text-xs text-slate-500">
            Real-time batch-level inventory tracking, reserved quantities, and safety stock levels
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFilterLowStock((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              filterLowStock
                ? 'bg-amber-500 text-white border-amber-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            {filterLowStock ? 'Showing Low Stock Only' : 'Filter Low Stock Buffer'}
          </button>
          {(isInventoryStaff || isManager || isAdmin) && (
            <button
              type="button"
              onClick={() => setIsAdjustModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
            >
              <PlusCircle className="w-3.5 h-3.5" /> Stock Adjustment
            </button>
          )}
        </div>
      </div>

      {lowStockAlerts.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <p className="text-xs text-amber-900">
              <strong className="font-semibold">{lowStockAlerts.length} Products</strong> have dropped below
              their minimum configured safety thresholds. Immediate reorder recommended.
            </p>
          </div>
          <Link
            to={`/purchase-orders?reorder=${lowStockAlerts[0].id}`}
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shrink-0"
          >
            Quick Reorder ({lowStockAlerts[0].sku})
          </Link>
        </div>
      )}

      {error && <Alert type="error" message={error} />}

      <DataTable
        columns={columns}
        data={displayData}
        loading={loading}
        pagination={true}
        pageSize={12}
        exportFilename="live_inventory_stock"
        searchPlaceholder="Search by warehouse, product or SKU..."
        searchKeys={['warehouse_name', 'product_name', 'product_sku']}
      />

      {/* Manual Stock Adjustment Modal */}
      <Modal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        title="Manual Stock Adjustment (In / Out)"
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Product *
            </label>
            <select
              required
              value={adjustForm.product}
              onChange={(e) => {
                const prodId = e.target.value;
                const prod = products.find((p) => String(p.id) === String(prodId));
                const preferredType = prod?.type === 'RAW_MATERIAL' ? 'RAW_MATERIALS' : 'FINISHED_GOODS';
                const wh = warehouses.find((w) => w.warehouse_type === preferredType) || warehouses[0];
                setAdjustForm({
                  ...adjustForm,
                  product: prodId,
                  warehouse: wh ? String(wh.id) : adjustForm.warehouse,
                });
              }}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="">-- Select Product --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} ({p.type === 'RAW_MATERIAL' ? 'Raw' : 'Finished'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Warehouse *
              </label>
              <select
                required
                value={adjustForm.warehouse}
                onChange={(e) => setAdjustForm({ ...adjustForm, warehouse: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="">-- Select Warehouse --</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Adjustment Type *
              </label>
              <select
                value={adjustForm.direction}
                onChange={(e) => setAdjustForm({ ...adjustForm, direction: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-semibold"
              >
                <option value="IN">Stock In (+ Add)</option>
                <option value="OUT">Stock Out (- Deduct)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Quantity *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Reason / Note *
              </label>
              <input
                type="text"
                required
                value={adjustForm.reason}
                onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                placeholder="e.g. Damaged plank write-off or opening balance"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsAdjustModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Saving...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default InventoryPage;
