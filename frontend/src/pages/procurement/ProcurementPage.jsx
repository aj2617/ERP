import React, { useEffect, useState } from 'react';
import { procurementApi } from '../../api/procurement';
import { inventoryApi } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { Plus, CheckCircle, PackageCheck, CreditCard, Truck, FileText } from 'lucide-react';

export const ProcurementPage = () => {
  const { isManager, isAdmin, isPurchaseStaff } = useAuth();
  const [activeTab, setActiveTab] = useState('orders');
  const [loading, setLoading] = useState(true);

  const [orders, setOrders] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  // Create PO Modal
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [poForm, setPOForm] = useState({
    supplier: '',
    items: [{ product: '', quantity: '10', unit_price: '50.00' }],
  });

  // Receive Goods Modal
  const [isGRNModalOpen, setIsGRNModalOpen] = useState(false);
  const [selectedPO, setSelectedPO] = useState(null);
  const [grnForm, setGRNForm] = useState({
    warehouse: '',
    batch_number: '',
    received_items: [],
  });

  // Record Payment Modal
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    supplier: '',
    purchase_order: '',
    amount: '',
    payment_method: 'BANK_TRANSFER',
    reference_number: '',
  });

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [poRes, grnRes, payRes, supRes, prodRes, whRes] = await Promise.all([
        procurementApi.getPurchaseOrders(),
        procurementApi.getGoodsReceipts(),
        procurementApi.getPayments(),
        procurementApi.getSuppliers(),
        inventoryApi.getProducts({ product_type: 'RAW_MATERIAL' }),
        inventoryApi.getWarehouses(),
      ]);

      setOrders(poRes.data?.results || poRes.data || []);
      setReceipts(grnRes.data?.results || grnRes.data || []);
      setPayments(payRes.data?.results || payRes.data || []);
      setSuppliers(supRes.data?.results || supRes.data || []);
      setProducts(prodRes.data?.results || prodRes.data || []);
      setWarehouses(whRes.data?.results || whRes.data || []);
    } catch (err) {
      console.error('Failed to load procurement data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleApprovePO = async (poId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await procurementApi.approvePurchaseOrder(poId);
      setSuccessMsg(`Purchase Order #${poId} approved successfully.`);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.response?.data?.detail || 'Failed to approve PO');
    }
  };

  const handleCreatePO = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const payload = {
        supplier: poForm.supplier,
        items: poForm.items.map((item) => ({
          product: item.product,
          quantity: parseFloat(item.quantity),
          unit_price: parseFloat(item.unit_price),
        })),
      };
      await procurementApi.createPurchaseOrder(payload);
      setSuccessMsg('Purchase Order created successfully.');
      setIsPOModalOpen(false);
      setPOForm({ supplier: '', items: [{ product: '', quantity: '10', unit_price: '50.00' }] });
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to create PO. Check fields.');
    } finally {
      setSubmitting(false);
    }
  };

  const openGRNModal = (po) => {
    setSelectedPO(po);
    const initialItems = (po.items || []).map((item) => ({
      po_item_id: item.id,
      product_name: item.product_name,
      ordered_quantity: item.quantity,
      received_quantity: item.received_quantity,
      remaining_quantity: Number(item.quantity) - Number(item.received_quantity),
      quantity_to_receive: Number(item.quantity) - Number(item.received_quantity),
    }));

    setGRNForm({
      warehouse: warehouses[0]?.id || '',
      batch_number: `BATCH-${Date.now().toString().slice(-6)}`,
      received_items: initialItems,
    });
    setIsGRNModalOpen(true);
  };

  const handleReceiveGoods = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const payload = {
        purchase_order_id: selectedPO.id,
        warehouse_id: grnForm.warehouse,
        batch_number: grnForm.batch_number,
        items: grnForm.received_items
          .filter((item) => Number(item.quantity_to_receive) > 0)
          .map((item) => ({
            po_item_id: item.po_item_id,
            received_quantity: parseFloat(item.quantity_to_receive),
          })),
      };

      await procurementApi.createGoodsReceipt(payload);
      setSuccessMsg(`Goods receipt processed. Stock added to warehouse successfully.`);
      setIsGRNModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.response?.data?.detail || 'Goods intake failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePayment = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await procurementApi.createPayment({
        ...paymentForm,
        purchase_order: paymentForm.purchase_order || null,
        amount: parseFloat(paymentForm.amount),
      });
      setSuccessMsg('Supplier payment logged successfully.');
      setIsPaymentModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Failed to record supplier payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const poColumns = [
    { header: 'PO Number', accessor: 'po_number', className: 'font-mono font-bold text-blue-600' },
    { header: 'Supplier', accessor: 'supplier_name', className: 'font-semibold' },
    {
      header: 'Total Value',
      render: (row) => `$${Number(row.total_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      className: 'font-semibold',
    },
    {
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      header: 'Order Date',
      render: (row) => new Date(row.order_date).toLocaleDateString(),
    },
  ];

  const grnColumns = [
    { header: 'GRN Number', accessor: 'grn_number', className: 'font-mono font-bold text-cyan-600' },
    { header: 'PO Number', accessor: 'po_number', className: 'font-mono' },
    { header: 'Warehouse', accessor: 'warehouse_name', className: 'font-medium' },
    {
      header: 'Received Date',
      render: (row) => new Date(row.received_date).toLocaleDateString(),
    },
  ];

  const paymentColumns = [
    { header: 'Payment Date', render: (row) => new Date(row.payment_date).toLocaleDateString() },
    { header: 'Supplier', accessor: 'supplier_name', className: 'font-medium' },
    {
      header: 'Amount Paid',
      render: (row) => `$${Number(row.amount || 0).toFixed(2)}`,
      className: 'font-bold text-emerald-600',
    },
    { header: 'Method', accessor: 'payment_method' },
    { header: 'Reference', accessor: 'reference_number', className: 'font-mono text-xs' },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Procurement & Supply Chain</h2>
          <p className="text-sm text-slate-500">
            Purchase Orders, partial/full Goods Receiving, and Supplier Settlements
          </p>
        </div>
        <div className="flex gap-2">
          {(isPurchaseStaff || isManager || isAdmin) && (
            <button
              onClick={() => setIsPOModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-xs"
            >
              <Plus className="w-4 h-4" /> Create PO
            </button>
          )}
          {(isManager || isAdmin) && (
            <button
              onClick={() => setIsPaymentModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-semibold shadow-xs"
            >
              <CreditCard className="w-4 h-4" /> Pay Supplier
            </button>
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
          <FileText className="w-4 h-4" /> Purchase Orders ({orders.length})
        </button>
        <button
          onClick={() => setActiveTab('receipts')}
          className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'receipts'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <PackageCheck className="w-4 h-4" /> Goods Receipts ({receipts.length})
        </button>
        <button
          onClick={() => setActiveTab('payments')}
          className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'payments'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <CreditCard className="w-4 h-4" /> Supplier Payments ({payments.length})
        </button>
      </div>

      {loading ? (
        <LoadingSpinner size="lg" className="py-16" />
      ) : activeTab === 'orders' ? (
        <DataTable
          columns={poColumns}
          data={orders}
          searchPlaceholder="Search PO by number or supplier..."
          searchKeys={['po_number', 'supplier_name']}
          actions={(row) => (
            <div className="flex items-center justify-end gap-2">
              {row.status === 'DRAFT' && (isManager || isAdmin) && (
                <button
                  onClick={() => handleApprovePO(row.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-md border border-indigo-200"
                >
                  <CheckCircle className="w-3.5 h-3.5" /> Approve
                </button>
              )}
              {(row.status === 'APPROVED' || row.status === 'PARTIAL') && (
                <button
                  onClick={() => openGRNModal(row)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
                >
                  <PackageCheck className="w-3.5 h-3.5" /> Receive Goods
                </button>
              )}
            </div>
          )}
        />
      ) : activeTab === 'receipts' ? (
        <DataTable
          columns={grnColumns}
          data={receipts}
          searchPlaceholder="Search GRN..."
          searchKeys={['grn_number', 'po_number', 'warehouse_name']}
        />
      ) : (
        <DataTable
          columns={paymentColumns}
          data={payments}
          searchPlaceholder="Search payments..."
          searchKeys={['supplier_name', 'reference_number']}
        />
      )}

      {/* Create PO Modal */}
      <Modal isOpen={isPOModalOpen} onClose={() => setIsPOModalOpen(false)} title="Create Purchase Order">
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
                  {s.name} ({s.tax_number || 'No Tax ID'})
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
                <div className="col-span-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="Price ($)"
                    value={item.unit_price}
                    onChange={(e) => {
                      const updated = [...poForm.items];
                      updated[idx].unit_price = e.target.value;
                      setPOForm({ ...poForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setPOForm({
                  ...poForm,
                  items: [...poForm.items, { product: '', quantity: '10', unit_price: '50.00' }],
                })
              }
              className="mt-1 text-xs text-blue-600 font-semibold hover:underline"
            >
              + Add Item Row
            </button>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsPOModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs"
            >
              {submitting ? 'Creating...' : 'Submit Purchase Order'}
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
                Destination Warehouse *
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
              Quantities Being Received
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

      {/* Record Payment Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        title="Record Supplier Payment"
      >
        <form onSubmit={handleCreatePayment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Supplier *
            </label>
            <select
              required
              value={paymentForm.supplier}
              onChange={(e) => setPaymentForm({ ...paymentForm, supplier: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="">Select Supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Amount ($) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Method *
              </label>
              <select
                value={paymentForm.payment_method}
                onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CHECK">Check</option>
                <option value="CASH">Cash</option>
                <option value="CREDIT_CARD">Credit Card</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Transaction / Reference Number
            </label>
            <input
              type="text"
              value={paymentForm.reference_number}
              onChange={(e) => setPaymentForm({ ...paymentForm, reference_number: e.target.value })}
              placeholder="e.g. WIRE-884920"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsPaymentModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ProcurementPage;

