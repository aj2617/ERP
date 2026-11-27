import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { procurementApi } from '../../api/procurement';
import { inventoryApi } from '../../api/inventory';
import { extractApiError } from '../../api/client';
import { formatBDT, printDocument } from '../../utils/businessTools';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import OrderStepper from '../../components/common/OrderStepper';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Alert from '../../components/common/Alert';
import { Plus, CheckCircle, PackageCheck, FileSpreadsheet, Printer, CreditCard, XCircle } from 'lucide-react';

export const PurchaseOrdersPage = () => {
  const { isPurchaseStaff, isInventoryStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // PO Creation Form Modal
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [poForm, setPOForm] = useState({
    supplier: '',
    items: [{ product: '', quantity: '10', unit_price: '50.00' }],
  });

  // Goods Receipt Modal
  const [isGRNModalOpen, setIsGRNModalOpen] = useState(false);
  const [selectedPO, setSelectedPO] = useState(null);
  const [grnForm, setGRNForm] = useState({
    warehouse: '',
    batch_number: '',
    received_items: [],
  });

  const [submitting, setSubmitting] = useState(false);
  const [cancellingPO, setCancellingPO] = useState(null);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    amount: '',
    payment_method: 'BANK_TRANSFER',
    transaction_id: '',
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      const [poRes, supRes, prodRes, whRes] = await Promise.all([
        procurementApi.getPurchaseOrders(),
        procurementApi.getSuppliers(),
        inventoryApi.getProducts({ product_type: 'RAW_MATERIAL' }),
        inventoryApi.getWarehouses(),
      ]);
      setOrders(poRes.data?.results || poRes.data || []);
      setSuppliers(supRes.data?.results || supRes.data || []);
      setProducts(prodRes.data?.results || prodRes.data || []);
      setWarehouses(whRes.data?.results || whRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load purchase orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Auto-open Create PO modal pre-filled when navigated via Dashboard Quick Reorder
  useEffect(() => {
    const reorderId = searchParams.get('reorder');
    if (reorderId && products.length > 0) {
      const prod = products.find((p) => String(p.id) === String(reorderId));
      if (prod) {
        setPOForm({
          supplier: suppliers[0]?.id ? String(suppliers[0].id) : '',
          items: [
            {
              product: String(prod.id),
              quantity: String(Number(prod.reorder_quantity || 50)),
              unit_price: String(prod.unit_cost || '0.00'),
            },
          ],
        });
        setIsPOModalOpen(true);
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, products, suppliers, setSearchParams]);

  const handleApprovePO = async (poId) => {
    setError('');
    setSuccess('');
    try {
      await procurementApi.approvePurchaseOrder(poId);
      setSuccess(`Purchase Order #${poId} approved.`);
      toast.success(`Purchase Order #${poId} approved and ready for receiving!`);
      fetchData();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to approve PO';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleCreatePO = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await procurementApi.createPurchaseOrder({
        supplier: poForm.supplier,
        items: poForm.items.map((i) => ({
          product: i.product,
          quantity: parseFloat(i.quantity),
          unit_price: parseFloat(i.unit_price),
        })),
      });
      setSuccess('Purchase Order created successfully.');
      toast.success('Purchase Order created in Draft!');
      setIsPOModalOpen(false);
      setPOForm({ supplier: '', items: [{ product: '', quantity: '10', unit_price: '0.00' }] });
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to create PO.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openGRNModal = (po) => {
    setSelectedPO(po);
    const rawWh = warehouses.find((w) => w.warehouse_type === 'RAW_MATERIALS')
      || warehouses.find((w) => w.warehouse_type === 'GENERAL')
      || warehouses[0];
    setGRNForm({
      warehouse: rawWh?.id || '',
      batch_number: `BATCH-${Date.now().toString().slice(-6)}`,
      received_items: (po.items || []).map((item) => ({
        po_item_id: item.id,
        product_name: item.product_name,
        ordered_quantity: item.quantity_ordered,
        received_quantity: item.quantity_received,
        remaining_quantity: Number(item.remaining_to_receive || 0),
        quantity_to_receive: Number(item.remaining_to_receive || 0),
      })),
    });
    setIsGRNModalOpen(true);
  };

  const handleReceiveGoods = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await procurementApi.createGoodsReceipt({
        purchase_order: selectedPO.id,
        warehouse: grnForm.warehouse,
        delivery_note_reference: grnForm.batch_number,
        items: grnForm.received_items
          .filter((i) => Number(i.quantity_to_receive) > 0)
          .map((i) => ({
            po_item: i.po_item_id,
            quantity_accepted: parseFloat(i.quantity_to_receive),
            quantity_rejected: 0,
          })),
      });
      setSuccess('Goods receipt processed! Inventory stocks updated.');
      toast.success('Goods received! Inventory stocks updated.');
      setIsGRNModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Goods intake failed.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { header: 'PO Number', accessor: 'po_number', className: 'font-mono font-bold text-blue-600' },
    { header: 'Supplier', accessor: 'supplier_name', className: 'font-semibold' },
    {
      header: 'Total Value',
      render: (row) => formatBDT(row.total_amount),
      csvValue: (row) => row.total_amount,
      className: 'font-bold font-mono',
    },
    {
      header: 'Workflow Progress',
      render: (row) => (
        <OrderStepper
          currentStatus={row.status}
          steps={[
            { key: 'DRAFT', label: 'Draft' },
            { key: 'APPROVED', label: 'Approved' },
            { key: 'COMPLETED', label: 'Received' },
          ]}
        />
      ),
    },
    {
      header: 'Order Date',
      render: (row) => (row.order_date ? new Date(row.order_date).toLocaleDateString() : '—'),
    },
    {
      header: 'Balance Due',
      render: (row) => formatBDT(row.balance_due),
      csvValue: (row) => row.balance_due || 0,
      className: 'font-mono text-xs text-slate-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Purchase Orders</h2>
          <p className="text-xs text-slate-500">
            Raw material requisition, managerial approvals, and partial/full goods receiving
          </p>
        </div>
        {(isPurchaseStaff || isManager || isAdmin) && (
          <button
            onClick={() => setIsPOModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Create PO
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
        exportFilename="purchase_orders"
        searchPlaceholder="Search PO by number or supplier..."
        searchKeys={['po_number', 'supplier_name', 'supplier_code']}
        actions={(row) => (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() =>
                printDocument({
                  docType: 'Purchase Order',
                  docNumber: row.po_number,
                  date: row.order_date ? new Date(row.order_date).toLocaleDateString() : '',
                  partyLabel: 'Supplier / Vendor',
                  partyName: row.supplier_name,
                  partyMeta: `Supplier Code: ${row.supplier_code || '—'}`,
                  status: row.status,
                  items: (row.items || []).map((i) => ({
                    sku: i.product_sku,
                    name: i.product_name,
                    qty: i.quantity_ordered,
                    unitPrice: i.unit_price,
                    subtotal: i.subtotal,
                  })),
                  totalAmount: row.total_amount,
                  paidAmount: row.total_paid ?? null,
                  notes: row.notes || '',
                })
              }
              className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
              title="Print Purchase Order / PDF"
            >
              <Printer className="w-3.5 h-3.5" /> PDF
            </button>
            {row.status === 'DRAFT' && (isManager || isAdmin) && (
              <button
                onClick={() => handleApprovePO(row.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-md border border-indigo-200"
              >
                <CheckCircle className="w-3.5 h-3.5" /> Approve
              </button>
            )}
            {(row.status === 'APPROVED' || row.status === 'PARTIALLY_RECEIVED') &&
              (isInventoryStaff || isManager || isAdmin) && (
              <button
                onClick={() => openGRNModal(row)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
              >
                <PackageCheck className="w-3.5 h-3.5" /> Receive Goods
              </button>
            )}
            {Number(row.balance_due || 0) > 0 && row.status !== 'DRAFT' && row.status !== 'CANCELLED' && (isManager || isAdmin) && (
              <button
                onClick={() => {
                  setSelectedPO(row);
                  setPayForm({
                    amount: String(row.balance_due),
                    payment_method: 'BANK_TRANSFER',
                    transaction_id: `SUP-PAY-${Date.now().toString().slice(-5)}`,
                  });
                  setIsPayModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold rounded-md border border-amber-200"
              >
                <CreditCard className="w-3.5 h-3.5" /> Pay
              </button>
            )}
            {(row.status === 'DRAFT' || row.status === 'APPROVED') &&
              (isPurchaseStaff || isManager || isAdmin) && (
              <button
                type="button"
                onClick={() => setCancellingPO(row)}
                className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-md border border-rose-200"
                title="Cancel Purchase Order"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      />

      <ConfirmDialog
        isOpen={Boolean(cancellingPO)}
        onClose={() => setCancellingPO(null)}
        onConfirm={async () => {
          setSubmitting(true);
          try {
            await procurementApi.cancelPurchaseOrder(cancellingPO.id);
            toast.success(`Purchase Order ${cancellingPO.po_number} cancelled.`);
            setCancellingPO(null);
            fetchData();
          } catch (err) {
            const msg = extractApiError(err, 'Failed to cancel PO.');
            setError(msg);
            toast.error(msg);
          } finally {
            setSubmitting(false);
          }
        }}
        loading={submitting}
        title="Cancel Purchase Order"
        message={`Are you sure you want to cancel Purchase Order ${cancellingPO?.po_number}?`}
        confirmLabel="Yes, Cancel PO"
      />

      {/* Create PO Modal */}
      <Modal isOpen={isPOModalOpen} onClose={() => setIsPOModalOpen(false)} title="Issue Purchase Order">
        <form onSubmit={handleCreatePO} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Supplier *
            </label>
            <select
              required
              value={poForm.supplier}
              onChange={(e) => setPOForm({ ...poForm, supplier: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Select Supplier --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.tax_id || 'No Tax ID'})
                </option>
              ))}
            </select>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Order Line Items</h4>
            {poForm.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 mb-2 items-center">
                <div className="col-span-6">
                  <select
                    required
                    value={item.product}
                    onChange={(e) => {
                      const updated = [...poForm.items];
                      updated[idx].product = e.target.value;
                      const prod = products.find((p) => String(p.id) === String(e.target.value));
                      if (prod && prod.unit_cost) {
                        updated[idx].unit_price = String(prod.unit_cost);
                      }
                      setPOForm({ ...poForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="">Select Raw Material</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-3">
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => {
                      const updated = [...poForm.items];
                      updated[idx].quantity = e.target.value;
                      setPOForm({ ...poForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className={poForm.items.length > 1 ? 'col-span-2' : 'col-span-3'}>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="Price (৳)"
                    value={item.unit_price}
                    onChange={(e) => {
                      const updated = [...poForm.items];
                      updated[idx].unit_price = e.target.value;
                      setPOForm({ ...poForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                {poForm.items.length > 1 && (
                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setPOForm({
                          ...poForm,
                          items: poForm.items.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-rose-500 hover:text-rose-700 text-xs font-bold px-1.5 py-1"
                      title="Remove Row"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setPOForm({
                  ...poForm,
                  items: [...poForm.items, { product: '', quantity: '10', unit_price: '0.00' }],
                })
              }
              className="mt-1 text-xs text-blue-600 font-semibold hover:underline"
            >
              + Add Item Row
            </button>
          </div>

          {/* Live PO Total Preview */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Estimated PO Total:</span>
            <span className="font-mono font-bold text-slate-900">
              {formatBDT(
                poForm.items.reduce(
                  (sum, i) => sum + (parseFloat(i.quantity) || 0) * (parseFloat(i.unit_price) || 0),
                  0
                )
              )}
            </span>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsPOModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs"
            >
              {submitting ? 'Submitting...' : 'Submit Purchase Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Goods Receipt Modal */}
      <Modal
        isOpen={isGRNModalOpen}
        onClose={() => setIsGRNModalOpen(false)}
        title={`Receive Goods - ${selectedPO?.po_number || ''}`}
      >
        <form onSubmit={handleReceiveGoods} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Warehouse *
              </label>
              <select
                required
                value={grnForm.warehouse}
                onChange={(e) => setGRNForm({ ...grnForm, warehouse: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Batch Number *
              </label>
              <input
                type="text"
                required
                value={grnForm.batch_number}
                onChange={(e) => setGRNForm({ ...grnForm, batch_number: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Quantities Received
            </h4>
            {grnForm.received_items.map((item, idx) => (
              <div key={idx} className="p-3 bg-slate-50 rounded-xl mb-2 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-800">{item.product_name}</p>
                  <p className="text-[11px] text-slate-500">
                    Ordered: {item.ordered_quantity} | Previously Received: {item.received_quantity}
                  </p>
                </div>
                <div className="w-28">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={item.remaining_quantity}
                    value={item.quantity_to_receive}
                    onChange={(e) => {
                      const updated = [...grnForm.received_items];
                      updated[idx].quantity_to_receive = e.target.value;
                      setGRNForm({ ...grnForm, received_items: updated });
                    }}
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md font-bold text-center"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsGRNModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Processing...' : 'Confirm Goods Intake'}
            </button>
          </div>
        </form>
      </Modal>
      {/* Supplier Payment Modal */}
      <Modal
        isOpen={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        title={`Pay Supplier — ${selectedPO?.po_number}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSubmitting(true);
            try {
              await procurementApi.createPayment({
                purchase_order: selectedPO.id,
                amount: parseFloat(payForm.amount),
                payment_method: payForm.payment_method,
                transaction_id: payForm.transaction_id,
              });
              toast.success(`Supplier payment recorded for ${selectedPO.po_number}!`);
              setIsPayModalOpen(false);
              fetchData();
            } catch (err) {
              const msg = extractApiError(err, 'Supplier payment failed.');
              setError(msg);
              toast.error(msg);
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Amount (৳) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Payment Method *
              </label>
              <select
                value={payForm.payment_method}
                onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="BANK_TRANSFER">Bank EFT / Wire</option>
                <option value="BKASH">bKash</option>
                <option value="NAGAD">Nagad</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Transaction Reference
            </label>
            <input
              type="text"
              value={payForm.transaction_id}
              onChange={(e) => setPayForm({ ...payForm, transaction_id: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsPayModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Paying...' : 'Confirm Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default PurchaseOrdersPage;

