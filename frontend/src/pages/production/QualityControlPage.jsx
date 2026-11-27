import React, { useEffect, useState } from 'react';
import { productionApi } from '../../api/production';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { Plus } from 'lucide-react';

export const QualityControlPage = () => {
  const { isProductionStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [qualityChecks, setQualityChecks] = useState([]);
  const [qcOrders, setQCOders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [isQCModalOpen, setIsQCModalOpen] = useState(false);
  const [qcForm, setQCForm] = useState({
    production_order: '',
    output_batch: '',
    quantity_inspected: '',
    quantity_passed: '',
    quantity_failed: '0',
    failure_reason: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [qcRes, orderRes] = await Promise.all([
        productionApi.getQualityChecks(),
        // Orders awaiting inspection carry a logged output batch; the inspection
        // is performed against one of those batches via the order's `inspect` action.
        productionApi.getOrders({ status: 'QUALITY_CHECK' }),
      ]);
      setQualityChecks(qcRes.data?.results || qcRes.data || []);
      setQCOders(orderRes.data?.results || orderRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load quality assurance records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const selectedOrder = qcOrders.find((o) => String(o.id) === String(qcForm.production_order));
  const selectedBatch = (selectedOrder?.outputs || []).find(
    (b) => String(b.id) === String(qcForm.output_batch)
  );

  const handleOrderChange = (e) => {
    const orderId = e.target.value;
    const order = qcOrders.find((o) => String(o.id) === String(orderId));
    const batches = order?.outputs || [];
    // Default to the first available batch and pre-fill the inspected quantity
    // with that batch's produced quantity.
    const firstBatch = batches[0];
    setQCForm({
      ...qcForm,
      production_order: orderId,
      output_batch: firstBatch ? String(firstBatch.id) : '',
      quantity_inspected: firstBatch ? String(firstBatch.quantity_produced) : '',
      quantity_passed: firstBatch ? String(firstBatch.quantity_produced) : '',
      quantity_failed: '0',
      failure_reason: '',
    });
  };

  const handleBatchChange = (e) => {
    const batchId = e.target.value;
    const batch = (selectedOrder?.outputs || []).find((b) => String(b.id) === String(batchId));
    setQCForm({
      ...qcForm,
      output_batch: batchId,
      quantity_inspected: batch ? String(batch.quantity_produced) : qcForm.quantity_inspected,
      quantity_passed: batch ? String(batch.quantity_produced) : qcForm.quantity_passed,
      quantity_failed: '0',
    });
  };

  const handleCreateQC = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await productionApi.inspectOrder(qcForm.production_order, {
        output_batch: qcForm.output_batch,
        quantity_inspected: parseFloat(qcForm.quantity_inspected),
        quantity_passed: parseFloat(qcForm.quantity_passed),
        quantity_failed: parseFloat(qcForm.quantity_failed || 0),
        failure_reason: qcForm.failure_reason || null,
      });
      setSuccess('Quality check logged! Finished goods stock updated.');
      toast.success('Quality check logged! Finished stock updated.');
      setIsQCModalOpen(false);
      setQCForm({
        production_order: '',
        output_batch: '',
        quantity_inspected: '',
        quantity_passed: '',
        quantity_failed: '0',
        failure_reason: '',
      });
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to submit QC inspection.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { header: 'Batch #', accessor: 'batch_number', className: 'font-mono font-bold text-slate-800' },
    {
      header: 'Order Reference',
      accessor: 'production_order',
      render: (row) => (
        <span className="font-mono font-medium text-blue-600">Order #{row.production_order}</span>
      ),
    },
    {
      header: 'QC Result',
      render: (row) => <StatusBadge status={row.result} />,
    },
    {
      header: 'Inspected',
      render: (row) => Number(row.quantity_inspected).toLocaleString(),
      className: 'font-mono',
    },
    {
      header: 'Passed',
      render: (row) => (
        <span className="font-semibold text-emerald-600 font-mono">
          {Number(row.quantity_passed).toLocaleString()}
        </span>
      ),
    },
    {
      header: 'Failed',
      render: (row) => (
        <span className="font-semibold text-rose-600 font-mono">
          {Number(row.quantity_failed).toLocaleString()}
        </span>
      ),
    },
    {
      header: 'Inspector',
      accessor: 'inspector_username',
      className: 'text-xs text-slate-500 font-medium',
    },
    {
      header: 'Check Date',
      render: (row) => (row.inspection_date ? new Date(row.inspection_date).toLocaleDateString() : '—'),
      className: 'text-xs text-slate-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <>
          <h2 className="text-xl font-bold text-slate-900">Quality Control (QA/QC)</h2>
          <p className="text-xs text-slate-500">
            Batch inspection tolerance checks, defect logging, and finished goods stock admission
          </p>
        </>
        {(isProductionStaff || isManager || isAdmin) && (
          <button
            onClick={() => setIsQCModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Perform QC Inspection
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={qualityChecks}
        loading={loading}
        exportFilename="quality_control_logs"
        pagination={true}
        pageSize={10}
        searchPlaceholder="Search QC record by batch number or result..."
        searchKeys={['batch_number', 'result', 'inspector_username', 'failure_reason']}
      />

      {/* Log QC Modal */}
      <Modal isOpen={isQCModalOpen} onClose={() => setIsQCModalOpen(false)} title="Record Quality Inspection">
        <form onSubmit={handleCreateQC} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Production Order Awaiting Inspection *
            </label>
            <select
              required
              value={qcForm.production_order}
              onChange={handleOrderChange}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Select Production Order --</option>
              {qcOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.order_number} - {o.product_name} ({o.produced_quantity} units)
                </option>
              ))}
            </select>
            {qcOrders.length === 0 && (
              <p className="mt-1 text-[11px] text-amber-600 font-medium">
                No production orders are currently queued for quality inspection.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Output Batch *
            </label>
            <select
              required
              disabled={!qcForm.production_order}
              value={qcForm.output_batch}
              onChange={handleBatchChange}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
            >
              <option value="">-- Select Output Batch --</option>
              {(selectedOrder?.outputs || []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_number} ({b.quantity_produced} units, {b.production_date})
                </option>
              ))}
            </select>
            {selectedBatch && (
              <p className="mt-1 text-[11px] text-slate-500 font-medium">
                Batch produced {selectedBatch.quantity_produced} units on {selectedBatch.production_date}.
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Inspected Qty *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={qcForm.quantity_inspected}
                onChange={(e) => setQCForm({ ...qcForm, quantity_inspected: e.target.value })}
                className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono text-center"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Passed Qty *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={qcForm.quantity_passed}
                onChange={(e) => setQCForm({ ...qcForm, quantity_passed: e.target.value })}
                className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-emerald-700 font-mono font-bold text-center"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Failed Qty
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={qcForm.quantity_failed}
                onChange={(e) => setQCForm({ ...qcForm, quantity_failed: e.target.value })}
                className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-rose-700 font-mono font-bold text-center"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Failure Reason / Inspection Findings
            </label>
            <textarea
              rows="2"
              value={qcForm.failure_reason}
              onChange={(e) => setQCForm({ ...qcForm, failure_reason: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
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
    </div>
  );
};

export default QualityControlPage;
