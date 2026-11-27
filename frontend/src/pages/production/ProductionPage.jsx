import React, { useEffect, useState } from 'react';
import { productionApi } from '../../api/production';
import { inventoryApi } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import {
  Plus,
  Play,
  CheckCircle,
  ShieldCheck,
  Calculator,
  Factory,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';

export const ProductionPage = () => {
  const { isProductionStaff, isManager, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('orders');
  const [loading, setLoading] = useState(true);

  const [orders, setOrders] = useState([]);
  const [boms, setBOMs] = useState([]);
  const [qualityChecks, setQualityChecks] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [finishedProducts, setFinishedProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  // Modals
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [orderForm, setOrderForm] = useState({
    bom: '',
    target_quantity: '5',
    target_warehouse: '',
  });

  const [isBOMModalOpen, setIsBOMModalOpen] = useState(false);
  const [bomForm, setBOMForm] = useState({
    product: '',
    version: '1.0',
    items: [{ raw_material: '', quantity: '2', scrap_percentage: '0.05' }],
  });

  const [selectedOrder, setSelectedOrder] = useState(null);

  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [completeForm, setCompleteForm] = useState({
    quantity_produced: '5',
    batch_number: '',
  });

  const [isQCModalOpen, setIsQCModalOpen] = useState(false);
  const [qcForm, setQCForm] = useState({
    production_order: '',
    output_batch: '',
    status: 'PASSED',
    inspected_quantity: '5',
    accepted_quantity: '5',
    rejected_quantity: '0',
    notes: 'All dimensions and lacquer pass quality tolerances.',
  });

  const [costBreakdown, setCostBreakdown] = useState(null);
  const [isCostModalOpen, setIsCostModalOpen] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [orderRes, bomRes, qcRes, rawRes, finRes, whRes] = await Promise.all([
        productionApi.getOrders(),
        productionApi.getBOMs(),
        productionApi.getQualityChecks(),
        inventoryApi.getProducts({ product_type: 'RAW_MATERIAL' }),
        inventoryApi.getProducts({ product_type: 'FINISHED_GOODS' }),
        inventoryApi.getWarehouses(),
      ]);

      setOrders(orderRes.data?.results || orderRes.data || []);
      setBOMs(bomRes.data?.results || bomRes.data || []);
      setQualityChecks(qcRes.data?.results || qcRes.data || []);
      setRawMaterials(rawRes.data?.results || rawRes.data || []);
      setFinishedProducts(finRes.data?.results || finRes.data || []);
      setWarehouses(whRes.data?.results || whRes.data || []);
    } catch (err) {
      console.error('Failed to load production data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const bom = boms.find((b) => String(b.id) === String(orderForm.bom));
      await productionApi.createOrder({
        product: bom?.product,
        bom: orderForm.bom,
        target_quantity: parseFloat(orderForm.target_quantity),
        target_warehouse: orderForm.target_warehouse,
      });
      setSuccessMsg('Production work order scheduled.');
      setIsOrderModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.response?.data?.detail || 'Failed to create work order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartOrder = async (orderId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const order = orders.find((o) => o.id === orderId);
      await productionApi.startOrder(orderId, order?.target_warehouse);
      setSuccessMsg(`Order #${orderId} started. Raw materials issued from stock.`);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.response?.data?.detail || 'Failed to start order.');
    }
  };

  const handleCompleteOrder = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await productionApi.completeOrder(selectedOrder.id, {
        quantity_produced: parseFloat(completeForm.quantity_produced),
        batch_number: completeForm.batch_number,
      });
      setSuccessMsg(`Production completed. Batch output logged awaiting Quality Inspection.`);
      setIsCompleteModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.response?.data?.detail || 'Failed to complete production.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateQC = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await productionApi.inspectOrder(qcForm.production_order, {
        output_batch: qcForm.output_batch,
        quantity_inspected: parseFloat(qcForm.inspected_quantity),
        quantity_passed: parseFloat(qcForm.accepted_quantity),
        quantity_failed: parseFloat(qcForm.rejected_quantity),
        failure_reason: qcForm.notes,
      });
      setSuccessMsg('Quality check recorded. Finished goods stock updated.');
      setIsQCModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.response?.data?.detail || 'Failed to record QC check.');
    } finally {
      setSubmitting(false);
    }
  };

  const viewCostBreakdown = async (orderId) => {
    try {
      const res = await productionApi.costBreakdown(orderId);
      setCostBreakdown(res.data);
      setIsCostModalOpen(true);
    } catch (err) {
      setErrorMsg('Failed to compute cost breakdown.');
    }
  };

  const orderColumns = [
    { header: 'Order #', accessor: 'order_number', className: 'font-mono font-bold text-blue-600' },
    { header: 'Finished Product', accessor: 'product_name', className: 'font-semibold' },
    {
      header: 'Target Qty',
      render: (row) => Number(row.target_quantity).toLocaleString(),
    },
    {
      header: 'Produced',
      render: (row) => Number(row.produced_quantity || 0).toLocaleString(),
    },
    {
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      header: 'Created Date',
      render: (row) => new Date(row.created_at).toLocaleDateString(),
    },
  ];

  const bomColumns = [
    { header: 'Finished Good', accessor: 'product_name', className: 'font-semibold' },
    { header: 'Version', accessor: 'version', className: 'font-mono' },
    {
      header: 'Status',
      render: (row) => <StatusBadge status={row.is_active ? 'ACTIVE' : 'INACTIVE'} />,
    },
    {
      header: 'Components',
      render: (row) => `${(row.items || []).length} Raw Materials`,
    },
  ];

  const qcColumns = [
    { header: 'QC #', accessor: 'check_number', className: 'font-mono font-bold' },
    { header: 'Order #', accessor: 'production_order_number', className: 'font-mono' },
    {
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      header: 'Inspected',
      render: (row) => Number(row.inspected_quantity).toLocaleString(),
    },
    {
      header: 'Accepted',
      render: (row) => (
        <span className="font-semibold text-emerald-600">
          {Number(row.accepted_quantity).toLocaleString()}
        </span>
      ),
    },
    {
      header: 'Rejected',
      render: (row) => (
        <span className="font-semibold text-rose-600">
          {Number(row.rejected_quantity).toLocaleString()}
        </span>
      ),
    },
    {
      header: 'Inspection Date',
      render: (row) => new Date(row.check_date).toLocaleDateString(),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Production & Assembly</h2>
          <p className="text-sm text-slate-500">
            BOM recipes, shop floor work orders, consumption logging, and quality assurance
          </p>
        </div>
        <div className="flex gap-2">
          {(isProductionStaff || isManager || isAdmin) && (
            <>
              <button
                onClick={() => setIsOrderModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-xs"
              >
                <Plus className="w-4 h-4" /> New Work Order
              </button>
              <button
                onClick={() => setIsQCModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-semibold shadow-xs"
              >
                <ShieldCheck className="w-4 h-4" /> Log QC Check
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && <Alert type="error" message={errorMsg} />}
      {successMsg && <Alert type="success" message={successMsg} />}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-6">
        <button
          onClick={() => setActiveTab('orders')}
          className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'orders'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Factory className="w-4 h-4" /> Work Orders ({orders.length})
        </button>
        <button
          onClick={() => setActiveTab('boms')}
          className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'boms'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" /> Bills of Materials ({boms.length})
        </button>
        <button
          onClick={() => setActiveTab('qc')}
          className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'qc'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4" /> Quality Assurance ({qualityChecks.length})
        </button>
      </div>

      {/* Tab Content */}
      {loading ? (
        <LoadingSpinner size="lg" className="py-16" />
      ) : activeTab === 'orders' ? (
        <DataTable
          columns={orderColumns}
          data={orders}
          searchPlaceholder="Search order number or product..."
          searchKeys={['order_number', 'product_name']}
          actions={(row) => (
            <div className="flex items-center justify-end gap-1.5">
              {row.status === 'PLANNED' && (
                <button
                  onClick={() => handleStartOrder(row.id)}
                  title="Check stock & start assembly"
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-md border border-blue-200"
                >
                  <Play className="w-3 h-3" /> Start
                </button>
              )}
              {row.status === 'IN_PROGRESS' && (
                <>
                  <button
                    onClick={() => {
                      setSelectedOrder(row);
                      setMaterialForm({
                        raw_material: rawMaterials[0]?.id || '',
                        warehouse: warehouses[0]?.id || '',
                        quantity: '2',
                        batch_number: 'BATCH-MAT-01',
                      });
                      setIsMaterialModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold rounded-md border border-amber-200"
                  >
                    Issue Material
                  </button>
                  <button
                    onClick={() => {
                      setSelectedOrder(row);
                      setCompleteForm({
                        warehouse: warehouses[0]?.id || '',
                        quantity_produced: row.target_quantity,
                        batch_number: `BATCH-PROD-${Date.now().toString().slice(-5)}`,
                      });
                      setIsCompleteModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
                  >
                    <CheckCircle className="w-3 h-3" /> Complete
                  </button>
                </>
              )}
              <button
                onClick={() => viewCostBreakdown(row.id)}
                title="View Costing Analysis"
                className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold rounded-md border border-slate-200"
              >
                <Calculator className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        />
      ) : activeTab === 'boms' ? (
        <DataTable
          columns={bomColumns}
          data={boms}
          searchPlaceholder="Search BOM product..."
          searchKeys={['product_name', 'version']}
        />
      ) : (
        <DataTable
          columns={qcColumns}
          data={qualityChecks}
          searchPlaceholder="Search quality inspection..."
          searchKeys={['check_number', 'production_order_number']}
        />
      )}

      {/* New Work Order Modal */}
      <Modal isOpen={isOrderModalOpen} onClose={() => setIsOrderModalOpen(false)} title="Schedule Work Order">
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Bill of Materials (BOM) *
            </label>
            <select
              required
              value={orderForm.bom}
              onChange={(e) => setOrderForm({ ...orderForm, bom: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="">-- Select BOM Recipe --</option>
              {boms.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.product_name} (v{b.version})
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
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>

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

      {/* Record Consumption Modal */}
      <Modal
        isOpen={isMaterialModalOpen}
        onClose={() => setIsMaterialModalOpen(false)}
        title={`Issue Raw Material to #${selectedOrder?.order_number}`}
      >
        <form onSubmit={handleRecordMaterial} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Raw Material *
            </label>
            <select
              required
              value={materialForm.raw_material}
              onChange={(e) => setMaterialForm({ ...materialForm, raw_material: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            >
              {rawMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.sku})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Source Warehouse *
              </label>
              <select
                required
                value={materialForm.warehouse}
                onChange={(e) => setMaterialForm({ ...materialForm, warehouse: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Quantity Consumed *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={materialForm.quantity}
                onChange={(e) => setMaterialForm({ ...materialForm, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsMaterialModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Deducting...' : 'Confirm Material Issue'}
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
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Warehouse *
              </label>
              <select
                required
                value={completeForm.warehouse}
                onChange={(e) => setCompleteForm({ ...completeForm, warehouse: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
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

      {/* Log QC Modal */}
      <Modal isOpen={isQCModalOpen} onClose={() => setIsQCModalOpen(false)} title="Record Quality Inspection">
        <form onSubmit={handleCreateQC} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Production Order *
            </label>
            <select
              required
              value={qcForm.production_order}
              onChange={(e) => setQCForm({ ...qcForm, production_order: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="">-- Select Completed Production Order --</option>
              {orders
                .filter((o) => o.status === 'COMPLETED')
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.order_number} - {o.product_name} ({o.produced_quantity} units)
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Inspected Qty
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={qcForm.inspected_quantity}
                onChange={(e) => setQCForm({ ...qcForm, inspected_quantity: e.target.value })}
                className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Accepted Qty
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={qcForm.accepted_quantity}
                onChange={(e) => setQCForm({ ...qcForm, accepted_quantity: e.target.value })}
                className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-emerald-700 font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Rejected Qty
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={qcForm.rejected_quantity}
                onChange={(e) => setQCForm({ ...qcForm, rejected_quantity: e.target.value })}
                className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-rose-700 font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Inspection Status *
            </label>
            <select
              value={qcForm.status}
              onChange={(e) => setQCForm({ ...qcForm, status: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="PASSED">Passed (Approve finished goods stock intake)</option>
              <option value="FAILED">Failed (Reject lot)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Inspection Findings & Notes
            </label>
            <textarea
              rows="2"
              value={qcForm.notes}
              onChange={(e) => setQCForm({ ...qcForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>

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
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Submitting...' : 'Confirm QC Check'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cost Breakdown Dialog */}
      <Modal
        isOpen={isCostModalOpen}
        onClose={() => setIsCostModalOpen(false)}
        title="Manufacturing Costing Analysis"
      >
        {costBreakdown && (
          <div className="space-y-4">
            <div className="p-4 bg-slate-50 rounded-xl space-y-2 border border-slate-200">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Order:</span>
                <span className="font-mono font-bold text-slate-800">{costBreakdown.order_number}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Produced Units:</span>
                <span className="font-bold text-slate-800">{costBreakdown.produced_quantity}</span>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Material Cost:</span>
                <span className="font-semibold text-slate-800">${Number(costBreakdown.material_cost).toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Labor Cost (20%):</span>
                <span className="font-semibold text-slate-800">${Number(costBreakdown.labor_cost).toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Factory Overhead (10%):</span>
                <span className="font-semibold text-slate-800">${Number(costBreakdown.overhead_cost).toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-2 border-t-2 border-slate-200 text-base font-bold">
                <span className="text-slate-800">Total Production Cost:</span>
                <span className="text-blue-600">${Number(costBreakdown.total_production_cost).toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 text-sm font-semibold text-emerald-600">
                <span>Unit Production Cost:</span>
                <span>${Number(costBreakdown.unit_production_cost).toFixed(2)} / unit</span>
              </div>
            </div>

            <div className="pt-4 flex justify-end border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsCostModalOpen(false)}
                className="px-4 py-2 bg-slate-800 text-white rounded-lg text-sm font-semibold"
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

export default ProductionPage;

