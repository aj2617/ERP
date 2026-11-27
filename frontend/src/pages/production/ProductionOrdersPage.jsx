import React, { useEffect, useState } from 'react';
import { productionApi } from '../../api/production';
import { inventoryApi } from '../../api/inventory';
import { salesApi } from '../../api/sales';
import { accountsApi } from '../../api/accounts';
import { extractApiError } from '../../api/client';
import { formatBDT } from '../../utils/businessTools';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import OrderStepper from '../../components/common/OrderStepper';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Alert from '../../components/common/Alert';
import { Plus, Play, CheckCircle, Calculator, Factory, XCircle, ShieldCheck } from 'lucide-react';

export const ProductionOrdersPage = () => {
  const { isProductionStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [boms, setBOMs] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [salesOrders, setSalesOrders] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [orderForm, setOrderForm] = useState({
    bom: '',
    target_quantity: '5',
    target_warehouse: '',
    sales_order: '',
    assigned_to: '',
  });

  const [selectedOrder, setSelectedOrder] = useState(null);

  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [completeForm, setCompleteForm] = useState({
    quantity_produced: '5',
    batch_number: '',
  });

  const [costBreakdown, setCostBreakdown] = useState(null);
  const [isCostModalOpen, setIsCostModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Starting an order issues raw materials from a *source* warehouse, which is
  // different from the order's target (finished goods) warehouse.
  const [isStartModalOpen, setIsStartModalOpen] = useState(false);
  const [startForm, setStartForm] = useState({ warehouse: '' });
  const [cancellingOrder, setCancellingOrder] = useState(null);
  const [isQCModalOpen, setIsQCModalOpen] = useState(false);
  const [qcForm, setQCForm] = useState({
    output_batch: '',
    quantity_inspected: '',
    quantity_passed: '',
    quantity_failed: '0',
    failure_reason: '',
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      const [orderRes, bomRes, whRes, stockRes, soRes, empRes] = await Promise.all([
        productionApi.getOrders(),
        productionApi.getBOMs(),
        inventoryApi.getWarehouses(),
        inventoryApi.getStocks(),
        salesApi.getOrders().catch(() => ({ data: [] })),
        accountsApi.getEmployees().catch(() => ({ data: [] })),
      ]);
      setOrders(orderRes.data?.results || orderRes.data || []);
      setBOMs(bomRes.data?.results || bomRes.data || []);
      setWarehouses(whRes.data?.results || whRes.data || []);
      setStocks(stockRes.data?.results || stockRes.data || []);
      setSalesOrders(soRes.data?.results || soRes.data || []);
      setEmployees(empRes.data?.results || empRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load production orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const bom = boms.find((b) => String(b.id) === String(orderForm.bom));
      await productionApi.createOrder({
        product: bom?.product,
        bom: orderForm.bom,
        target_quantity: parseFloat(orderForm.target_quantity),
        target_warehouse: orderForm.target_warehouse,
        sales_order: orderForm.sales_order || null,
        assigned_to: orderForm.assigned_to || null,
      });
      setSuccess('Production order scheduled.');
      toast.success('Work order scheduled!');
      setIsOrderModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to create work order.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openStartModal = (order) => {
    setSelectedOrder(order);
    // Prefer a raw-materials warehouse as the default source.
    const rawWh = warehouses.find((w) => w.warehouse_type === 'RAW_MATERIALS');
    setStartForm({ warehouse: rawWh?.id || warehouses[0]?.id || '' });
    setIsStartModalOpen(true);
  };

  const handleStartOrder = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await productionApi.startOrder(selectedOrder.id, startForm.warehouse);
      setSuccess(`Work order #${selectedOrder.order_number} started. Raw materials issued from stock.`);
      toast.success(`Work order #${selectedOrder.order_number} started!`);
      setIsStartModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to start order.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteOrder = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await productionApi.completeOrder(selectedOrder.id, {
        quantity_produced: parseFloat(completeForm.quantity_produced),
        batch_number: completeForm.batch_number,
      });
      setSuccess('Production completed! Batch output awaiting QC.');
      toast.success('Production completed! Ready for QC inspection.');
      setIsCompleteModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to complete production.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openQCModal = (order) => {
    setSelectedOrder(order);
    const batch = (order.outputs || [])[0];
    const qty = batch ? String(batch.quantity_produced) : String(order.produced_quantity || order.target_quantity);
    setQCForm({
      output_batch: batch ? String(batch.id) : '',
      quantity_inspected: qty,
      quantity_passed: qty,
      quantity_failed: '0',
      failure_reason: '',
    });
    setIsQCModalOpen(true);
  };

  const handleInspectQC = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setError('');
    setSubmitting(true);
    try {
      await productionApi.inspectOrder(selectedOrder.id, {
        output_batch: qcForm.output_batch,
        quantity_inspected: parseFloat(qcForm.quantity_inspected),
        quantity_passed: parseFloat(qcForm.quantity_passed),
        quantity_failed: parseFloat(qcForm.quantity_failed || 0),
        failure_reason: qcForm.failure_reason || null,
      });
      setSuccess(`QC passed for ${selectedOrder.order_number}! Finished goods added to stock.`);
      toast.success(`QC completed! Finished goods added to stock.`);
      setIsQCModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to submit QC inspection.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const viewCostBreakdown = async (orderId) => {
    try {
      const res = await productionApi.costBreakdown(orderId);
      setCostBreakdown(res.data);
      setIsCostModalOpen(true);
    } catch {
      setError('Failed to compute cost breakdown.');
    }
  };

  const columns = [
    { header: 'Order #', accessor: 'order_number', className: 'font-mono font-bold text-blue-600' },
    { header: 'Furniture Item', accessor: 'product_name', className: 'font-semibold' },
    {
      header: 'Sales Order / Staff',
      render: (row) => (
        <div className="text-xs">
          <div className="font-mono text-slate-700">{row.sales_order_number || 'Stock Build'}</div>
          {row.assigned_to_name && (
            <div className="text-[11px] text-slate-500">Staff: {row.assigned_to_name}</div>
          )}
        </div>
      ),
    },
    {
      header: 'Target Qty',
      render: (row) => Number(row.target_quantity).toLocaleString(),
      className: 'font-medium',
    },
    {
      header: 'Produced',
      render: (row) => Number(row.produced_quantity || 0).toLocaleString(),
      className: 'font-bold text-emerald-600',
    },
    {
      header: 'Workflow Progress',
      render: (row) => (
        <OrderStepper
          currentStatus={row.status}
          steps={[
            { key: 'PLANNED', label: 'Planned' },
            { key: 'IN_PROGRESS', label: 'In Progress' },
            { key: 'QUALITY_CHECK', label: 'QC' },
            { key: 'COMPLETED', label: 'Done' },
          ]}
        />
      ),
    },
    {
      header: 'Date Created',
      render: (row) => new Date(row.created_at).toLocaleDateString(),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Production Orders</h2>
          <p className="text-xs text-slate-500">
            Shop floor work orders, assembly execution, material consumption, and batch logging
          </p>
        </div>
        {(isProductionStaff || isManager || isAdmin) && (
          <button
            onClick={() => {
              const fgWh = warehouses.find((w) => w.warehouse_type === 'FINISHED_GOODS') || warehouses[0];
              setOrderForm((prev) => ({ ...prev, target_warehouse: prev.target_warehouse || fgWh?.id || '' }));
              setIsOrderModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> New Work Order
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={orders}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="production_orders"
        searchPlaceholder="Search by order number or product..."
        searchKeys={['order_number', 'product_name']}
        actions={(row) => (
          <div className="flex items-center justify-end gap-1.5">
            {row.status === 'PLANNED' && (
              <button
                onClick={() => openStartModal(row)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-md border border-blue-200"
              >
                <Play className="w-3 h-3" /> Start
              </button>
            )}
            {row.status === 'IN_PROGRESS' && (
              <button
                onClick={() => {
                  setSelectedOrder(row);
                  setCompleteForm({
                    quantity_produced: row.target_quantity,
                    batch_number: `BATCH-PROD-${Date.now().toString().slice(-5)}`,
                  });
                  setIsCompleteModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
              >
                <CheckCircle className="w-3 h-3" /> Complete
              </button>
            )}
            {row.status === 'QUALITY_CHECK' && (
              <button
                onClick={() => openQCModal(row)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-md border border-indigo-200"
              >
                <ShieldCheck className="w-3 h-3" /> Inspect QC
              </button>
            )}
            <button
              onClick={() => viewCostBreakdown(row.id)}
              className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold rounded-md border border-slate-200"
              title="Costing Breakdown"
            >
              <Calculator className="w-3.5 h-3.5" />
            </button>
            {row.status === 'PLANNED' && (
              <button
                onClick={() => setCancellingOrder(row)}
                className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-md border border-rose-200"
                title="Cancel Work Order"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      />

      <ConfirmDialog
        isOpen={Boolean(cancellingOrder)}
        onClose={() => setCancellingOrder(null)}
        onConfirm={async () => {
          setSubmitting(true);
          try {
            await productionApi.cancelOrder(cancellingOrder.id);
            toast.success(`Work Order ${cancellingOrder.order_number} cancelled.`);
            setCancellingOrder(null);
            fetchData();
          } catch (err) {
            const msg = extractApiError(err, 'Failed to cancel work order.');
            setError(msg);
            toast.error(msg);
          } finally {
            setSubmitting(false);
          }
        }}
        loading={submitting}
        title="Cancel Work Order"
        message={`Cancel Planned Work Order ${cancellingOrder?.order_number}?`}
        confirmLabel="Yes, Cancel Work Order"
      />

      {/* New Work Order Modal */}
      <Modal isOpen={isOrderModalOpen} onClose={() => setIsOrderModalOpen(false)} title="Schedule Work Order">
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Bill of Materials (BOM) Recipe *
            </label>
            <select
              required
              value={orderForm.bom}
              onChange={(e) => setOrderForm({ ...orderForm, bom: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Select BOM Recipe --</option>
              {boms.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.product_name} ({b.bom_code} · {b.version})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Target Quantity to Produce *
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={orderForm.target_quantity}
              onChange={(e) => setOrderForm({ ...orderForm, target_quantity: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Finished Goods Warehouse *
            </label>
            <select
              required
              value={orderForm.target_warehouse}
              onChange={(e) => setOrderForm({ ...orderForm, target_warehouse: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Select Target Warehouse --</option>
              {warehouses
                .filter((w) => w.warehouse_type === 'FINISHED_GOODS' || w.warehouse_type === 'GENERAL')
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} ({w.name})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Link Sales Order (Optional)
              </label>
              <select
                value={orderForm.sales_order}
                onChange={(e) => setOrderForm({ ...orderForm, sales_order: e.target.value })}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
              >
                <option value="">-- Stock Build (No SO) --</option>
                {salesOrders
                  .filter((so) => so.status !== 'CANCELLED')
                  .map((so) => (
                    <option key={so.id} value={so.id}>
                      {so.so_number} ({so.customer_name})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Assign Staff (Optional)
              </label>
              <select
                value={orderForm.assigned_to}
                onChange={(e) => setOrderForm({ ...orderForm, assigned_to: e.target.value })}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
              >
                <option value="">-- Unassigned --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name || emp.username} ({emp.department})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Raw Material Stock & Cost Preview */}
          {(() => {
            const selectedBom = boms.find((b) => String(b.id) === String(orderForm.bom));
            const qty = Math.max(0, parseFloat(orderForm.target_quantity) || 0);
            if (!selectedBom || !selectedBom.items?.length || qty <= 0) return null;

            return (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Live Material Check (for {qty} units)
                </p>
                <div className="space-y-1.5">
                  {selectedBom.items.map((item) => {
                    const scrapFactor = 1 + (parseFloat(item.scrap_percentage || 0) / 100);
                    const needed = parseFloat(item.quantity_required) * qty * scrapFactor;
                    const available = stocks
                      .filter((s) => String(s.product) === String(item.raw_material))
                      .reduce((acc, s) => acc + parseFloat(s.available_quantity ?? s.quantity_on_hand ?? 0), 0);
                    const ok = available >= needed;
                    return (
                      <div key={item.id} className="flex items-center justify-between text-xs">
                        <span className="text-slate-700 font-medium truncate pr-2">
                          {item.raw_material_name || item.raw_material_sku}
                        </span>
                        <span className={`font-mono font-semibold shrink-0 ${ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                          Need {needed.toFixed(1)} / Avail {available.toFixed(1)} {ok ? '✅' : '⚠️ Short'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsOrderModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Scheduling...' : 'Schedule Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Start Order Modal */}
      <Modal
        isOpen={isStartModalOpen}
        onClose={() => setIsStartModalOpen(false)}
        title={`Start Production #${selectedOrder?.order_number || ''}`}
      >
        <form onSubmit={handleStartOrder} className="space-y-4">
          <p className="text-xs text-slate-500">
            Starting this work order issues and deducts every raw material in the BOM from the
            selected source warehouse.
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Source Raw Material Warehouse *
            </label>
            <select
              required
              value={startForm.warehouse}
              onChange={(e) => setStartForm({ ...startForm, warehouse: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Select Source Warehouse --</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} ({w.name})
                </option>
              ))}
            </select>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsStartModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs"
            >
              {submitting ? 'Issuing Materials...' : 'Start & Issue Materials'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Inline Quality Control Inspection Modal */}
      <Modal
        isOpen={isQCModalOpen}
        onClose={() => setIsQCModalOpen(false)}
        title={`Quality Inspection — ${selectedOrder?.order_number}`}
      >
        <form onSubmit={handleInspectQC} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Inspected *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={qcForm.quantity_inspected}
                onChange={(e) => setQCForm({ ...qcForm, quantity_inspected: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-1">
                Passed *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={qcForm.quantity_passed}
                onChange={(e) => {
                  const passed = parseFloat(e.target.value) || 0;
                  const total = parseFloat(qcForm.quantity_inspected) || 0;
                  setQCForm({
                    ...qcForm,
                    quantity_passed: e.target.value,
                    quantity_failed: String(Math.max(0, total - passed)),
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-emerald-50 border border-emerald-300 rounded-lg font-bold text-emerald-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-rose-700 uppercase tracking-wider mb-1">
                Failed
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={qcForm.quantity_failed}
                onChange={(e) => setQCForm({ ...qcForm, quantity_failed: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-rose-50 border border-rose-300 rounded-lg font-bold text-rose-800"
              />
            </div>
          </div>

          {Number(qcForm.quantity_failed) > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Failure / Defect Reason
              </label>
              <input
                type="text"
                value={qcForm.failure_reason}
                onChange={(e) => setQCForm({ ...qcForm, failure_reason: e.target.value })}
                placeholder="e.g. Surface finish scratch or joint alignment"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsQCModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-xs"
            >
              {submitting ? 'Completing QC...' : 'Submit QC & Stock Finished Goods'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Complete Order Modal */}
      <Modal
        isOpen={isCompleteModalOpen}
        onClose={() => setIsCompleteModalOpen(false)}
        title={`Complete Production #${selectedOrder?.order_number}`}
      >
        <form onSubmit={handleCompleteOrder} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Units Produced *
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={completeForm.quantity_produced}
              onChange={(e) => setCompleteForm({ ...completeForm, quantity_produced: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Batch Number *
            </label>
            <input
              type="text"
              required
              value={completeForm.batch_number}
              onChange={(e) => setCompleteForm({ ...completeForm, batch_number: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsCompleteModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Completing...' : 'Mark Completed'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cost Breakdown Dialog */}
      <Modal isOpen={isCostModalOpen} onClose={() => setIsCostModalOpen(false)} title="Manufacturing Cost Breakdown">
        {costBreakdown && (
          <div className="space-y-4">
            <div className="p-4 bg-slate-50 rounded-xl space-y-1.5 border border-slate-200">
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">Order:</span>
                <span className="font-mono font-bold text-slate-800">{costBreakdown.order_number}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">Product SKU:</span>
                <span className="font-mono font-bold text-slate-800">{costBreakdown.product_sku}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">Target Qty:</span>
                <span className="font-bold text-slate-800">{costBreakdown.target_quantity}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">Produced Units:</span>
                <span className="font-bold text-slate-800">{costBreakdown.produced_quantity}</span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Actual Material Consumed:</span>
                <span className="font-semibold text-slate-800">
                  {formatBDT(costBreakdown.total_material_cost)}
                </span>
              </div>
              <div className="flex justify-between py-2 border-t-2 border-slate-200 text-sm font-bold">
                <span className="text-slate-800">Total Production Cost:</span>
                <span className="text-blue-600">
                  {formatBDT(costBreakdown.total_material_cost)}
                </span>
              </div>
              <div className="flex justify-between py-1 text-xs font-semibold text-emerald-600">
                <span>Unit Production Cost:</span>
                <span>{formatBDT(costBreakdown.unit_production_cost)} / unit</span>
              </div>
            </div>

            {(costBreakdown.consumptions || []).length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Material Consumption Detail
                </h4>
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="text-left px-2 py-1.5 font-semibold">Material</th>
                        <th className="text-right px-2 py-1.5 font-semibold">Qty</th>
                        <th className="text-right px-2 py-1.5 font-semibold">Unit Cost</th>
                        <th className="text-right px-2 py-1.5 font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {costBreakdown.consumptions.map((c, idx) => (
                        <tr key={idx}>
                          <td className="px-2 py-1.5 font-mono text-slate-700">{c.product_sku}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-slate-700">
                            {Number(c.quantity_consumed).toLocaleString()}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-slate-700">
                            {formatBDT(c.unit_cost)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono font-bold text-slate-800">
                            {formatBDT(c.total_cost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="pt-4 flex justify-end border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsCostModalOpen(false)}
                className="px-4 py-2 bg-slate-800 text-white rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default ProductionOrdersPage;

