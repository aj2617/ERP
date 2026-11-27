import React, { useEffect, useState } from 'react';
import { salesApi } from '../../api/sales';
import { inventoryApi } from '../../api/inventory';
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
import { Plus, CheckCircle, Truck, FileText, ShoppingCart, XCircle } from 'lucide-react';

export const SalesOrdersPage = () => {
  const { isSalesStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [finishedProducts, setFinishedProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Create Order Modal
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [orderForm, setOrderForm] = useState({
    customer: '',
    items: [{ product: '', quantity: '1', unit_price: '450.00' }],
  });

  // Dispatch Modal
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({
    warehouse: '',
    tracking_number: '',
    items: [],
  });

  const [submitting, setSubmitting] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [orderRes, custRes, prodRes, whRes] = await Promise.all([
        salesApi.getOrders(),
        salesApi.getCustomers(),
        inventoryApi.getProducts({ product_type: 'FINISHED_GOODS' }),
        inventoryApi.getWarehouses(),
      ]);
      setOrders(orderRes.data?.results || orderRes.data || []);
      setCustomers(custRes.data?.results || custRes.data || []);
      setFinishedProducts(prodRes.data?.results || prodRes.data || []);
      setWarehouses(whRes.data?.results || whRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load sales orders.');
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
      await salesApi.createOrder({
        customer: orderForm.customer,
        items: orderForm.items.map((i) => ({
          product: i.product,
          quantity: parseFloat(i.quantity),
          unit_price: parseFloat(i.unit_price),
        })),
      });
      setSuccess('Sales order created in Draft status.');
      toast.success('Sales order created in Draft!');
      setIsOrderModalOpen(false);
      setOrderForm({ customer: '', items: [{ product: '', quantity: '1', unit_price: '450.00' }] });
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to create sales order.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmOrder = async (orderId) => {
    setError('');
    setSuccess('');
    try {
      await salesApi.confirmOrder(orderId);
      setSuccess(`Order #${orderId} confirmed. Credit check passed & stock reserved.`);
      toast.success(`Sales Order #${orderId} confirmed!`);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Order confirmation failed.');
      setError(msg);
      toast.error(msg);
    }
  };

  const openDispatchModal = (order) => {
    setSelectedOrder(order);
    const fgWh = warehouses.find((w) => w.warehouse_type === 'FINISHED_GOODS')
      || warehouses.find((w) => w.warehouse_type === 'GENERAL')
      || warehouses[0];
    setDispatchForm({
      warehouse: fgWh?.id || '',
      tracking_number: `TRK-${Date.now().toString().slice(-6)}`,
      items: (order.items || []).map((item) => ({
        order_item_id: item.id,
        product_name: item.product_name,
        ordered_quantity: item.quantity_ordered,
        delivered_quantity: item.quantity_delivered,
        remaining_quantity: Number(item.remaining_to_deliver || 0),
        quantity_to_deliver: Number(item.remaining_to_deliver || 0),
      })),
    });
    setIsDispatchModalOpen(true);
  };

  const handleDispatch = async (e) => {
    e.preventDefault();
    setError('');
    const itemsToDispatch = dispatchForm.items
      .filter((i) => Number(i.quantity_to_deliver) > 0)
      .map((i) => ({
        so_item: i.order_item_id,
        quantity_delivered: parseFloat(i.quantity_to_deliver),
      }));

    if (itemsToDispatch.length === 0) {
      const msg = 'Please specify at least one item quantity greater than zero to dispatch.';
      setError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      await salesApi.dispatchDelivery(selectedOrder.id, {
        dispatch_warehouse: dispatchForm.warehouse,
        tracking_number: dispatchForm.tracking_number,
        items: itemsToDispatch,
      });
      setSuccess('Goods dispatched! Finished stock automatically deducted.');
      toast.success('Delivery dispatched & stock deducted!');
      setIsDispatchModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Dispatch execution failed.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateInvoice = async (orderId) => {
    setError('');
    setSuccess('');
    try {
      await salesApi.createInvoice(orderId);
      setSuccess(`Commercial invoice generated for order #${orderId}.`);
      toast.success(`Invoice generated for order #${orderId}!`);
      fetchData();
    } catch (err) {
      const msg = extractApiError(err, 'Invoice generation failed.');
      setError(msg);
      toast.error(msg);
    }
  };

  const columns = [
    { header: 'Order #', accessor: 'so_number', className: 'font-mono font-bold text-blue-600' },
    { header: 'Customer', accessor: 'customer_name', className: 'font-semibold' },
    {
      header: 'Total Value',
      render: (row) => formatBDT(row.total_amount),
      csvValue: (row) => row.total_amount,
      className: 'font-mono font-bold text-slate-800',
    },
    {
      header: 'Workflow Progress',
      render: (row) => (
        <OrderStepper
          currentStatus={row.status}
          steps={[
            { key: 'DRAFT', label: 'Draft' },
            { key: 'CONFIRMED', label: 'Confirmed' },
            { key: 'DELIVERED', label: 'Delivered' },
            { key: 'INVOICED', label: 'Invoiced' },
          ]}
        />
      ),
    },
    {
      header: 'Order Date',
      render: (row) => (row.order_date ? new Date(row.order_date).toLocaleDateString() : '—'),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Sales Orders</h2>
          <p className="text-xs text-slate-500">
            Wholesale and retail client bookings, stock availability reservations, and fulfillment
          </p>
        </div>
        {(isSalesStaff || isManager || isAdmin) && (
          <button
            onClick={() => setIsOrderModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> New Sales Order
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
        exportFilename="sales_orders"
        searchPlaceholder="Search by order number or customer..."
        searchKeys={['so_number', 'customer_name', 'customer_code']}
        actions={(row) => (
          <div className="flex items-center justify-end gap-1.5">
            {row.status === 'DRAFT' && (
              <button
                onClick={() => handleConfirmOrder(row.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-semibold rounded-md border border-purple-200"
              >
                <CheckCircle className="w-3.5 h-3.5" /> Confirm
              </button>
            )}
            {(row.status === 'CONFIRMED' || row.status === 'PROCESSING') && (
              <button
                onClick={() => openDispatchModal(row)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
              >
                <Truck className="w-3.5 h-3.5" /> Dispatch
              </button>
            )}
            {(row.status === 'CONFIRMED' || row.status === 'PROCESSING' || row.status === 'DELIVERED') && (
              <button
                onClick={() => handleCreateInvoice(row.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-md border border-blue-200"
              >
                <FileText className="w-3.5 h-3.5" /> Invoice
              </button>
            )}
            {(row.status === 'DRAFT' || row.status === 'CONFIRMED') && (
              <button
                onClick={() => setCancellingOrder(row)}
                className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-md border border-rose-200"
                title="Cancel Order"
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
            await salesApi.cancelOrder(cancellingOrder.id);
            toast.success(`Sales Order ${cancellingOrder.so_number} cancelled.`);
            setCancellingOrder(null);
            fetchData();
          } catch (err) {
            const msg = extractApiError(err, 'Failed to cancel sales order.');
            setError(msg);
            toast.error(msg);
          } finally {
            setSubmitting(false);
          }
        }}
        loading={submitting}
        title="Cancel Sales Order"
        message={`Are you sure you want to cancel Sales Order ${cancellingOrder?.so_number}?`}
        confirmLabel="Yes, Cancel Order"
      />

      {/* Create Sales Order Modal */}
      <Modal isOpen={isOrderModalOpen} onClose={() => setIsOrderModalOpen(false)} title="New Sales Order">
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Customer *
            </label>
            <select
              required
              value={orderForm.customer}
              onChange={(e) => setOrderForm({ ...orderForm, customer: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Select Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (Credit: {formatBDT(c.credit_limit)})
                </option>
              ))}
            </select>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Order Line Items</h4>
            {orderForm.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 mb-2 items-center">
                <div className="col-span-6">
                  <select
                    required
                    value={item.product}
                    onChange={(e) => {
                      const updated = [...orderForm.items];
                      updated[idx].product = e.target.value;
                      const prod = finishedProducts.find((p) => String(p.id) === String(e.target.value));
                      if (prod && prod.unit_price) {
                        updated[idx].unit_price = String(prod.unit_price);
                      }
                      setOrderForm({ ...orderForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="">Select Finished Good</option>
                    {finishedProducts.map((p) => (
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
                      const updated = [...orderForm.items];
                      updated[idx].quantity = e.target.value;
                      setOrderForm({ ...orderForm, items: updated });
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
                    placeholder="Price (৳)"
                    value={item.unit_price}
                    onChange={(e) => {
                      const updated = [...orderForm.items];
                      updated[idx].unit_price = e.target.value;
                      setOrderForm({ ...orderForm, items: updated });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setOrderForm({
                  ...orderForm,
                  items: [...orderForm.items, { product: '', quantity: '1', unit_price: '0.00' }],
                })
              }
              className="mt-1 text-xs text-blue-600 font-semibold hover:underline"
            >
              + Add Item Row
            </button>
          </div>

          {/* Live Order Total & Customer Credit Preview */}
          {(() => {
            const total = orderForm.items.reduce(
              (sum, i) => sum + (parseFloat(i.quantity) || 0) * (parseFloat(i.unit_price) || 0),
              0
            );
            const cust = customers.find((c) => String(c.id) === String(orderForm.customer));
            const creditLimit = cust ? parseFloat(cust.credit_limit || 0) : 0;
            const exceeds = cust && creditLimit > 0 && total > creditLimit;

            return (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-500 font-medium">Estimated Order Total:</span>
                  <span className="ml-2 font-mono font-bold text-slate-900">
                    {formatBDT(total)}
                  </span>
                </div>
                {cust && (
                  <span className={`font-semibold ${exceeds ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {exceeds ? `⚠️ Exceeds Credit (${formatBDT(creditLimit)})` : `Credit OK (${formatBDT(creditLimit)})`}
                  </span>
                )}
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
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs"
            >
              {submitting ? 'Creating...' : 'Create Sales Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Dispatch Modal */}
      <Modal
        isOpen={isDispatchModalOpen}
        onClose={() => setIsDispatchModalOpen(false)}
        title={`Dispatch Delivery for Order #${selectedOrder?.so_number}`}
      >
        <form onSubmit={handleDispatch} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Dispatch Warehouse *
              </label>
              <select
                required
                value={dispatchForm.warehouse}
                onChange={(e) => setDispatchForm({ ...dispatchForm, warehouse: e.target.value })}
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
                Waybill / Tracking # *
              </label>
              <input
                type="text"
                required
                value={dispatchForm.tracking_number}
                onChange={(e) => setDispatchForm({ ...dispatchForm, tracking_number: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Items to Dispatch (Auto-deducts stock)
            </h4>
            {dispatchForm.items.map((item, idx) => (
              <div key={idx} className="p-3 bg-slate-50 rounded-xl mb-2 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-800">{item.product_name}</p>
                  <p className="text-[11px] text-slate-500">
                    Ordered: {item.ordered_quantity} | Delivered: {item.delivered_quantity}
                  </p>
                </div>
                <div className="w-28">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={item.remaining_quantity}
                    value={item.quantity_to_deliver}
                    onChange={(e) => {
                      const updated = [...dispatchForm.items];
                      updated[idx].quantity_to_deliver = e.target.value;
                      setDispatchForm({ ...dispatchForm, items: updated });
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
              onClick={() => setIsDispatchModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Dispatching...' : 'Confirm Delivery Dispatch'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default SalesOrdersPage;

