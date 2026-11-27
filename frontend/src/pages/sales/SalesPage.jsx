import React, { useEffect, useState } from 'react';
import { salesApi } from '../../api/sales';
import { inventoryApi } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import {
  Plus,
  ShoppingCart,
  CheckCircle,
  Truck,
  FileText,
  DollarSign,
  Users,
} from 'lucide-react';

export const SalesPage = () => {
  const { isSalesStaff, isManager, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('orders');
  const [loading, setLoading] = useState(true);

  const [orders, setOrders] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [finishedProducts, setFinishedProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  // Create Sales Order Modal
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

  // Record Payment Modal
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    invoice: '',
    customer: '',
    amount: '',
    payment_method: 'BANK_TRANSFER',
    transaction_id: '',
  });

  // Create Customer Modal
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerForm, setCustomerForm] = useState({
    name: '',
    email: '',
    phone: '',
    credit_limit: '50000.00',
    payment_terms: 'NET_30',
  });

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [orderRes, invRes, custRes, prodRes, whRes] = await Promise.all([
        salesApi.getOrders(),
        salesApi.getInvoices(),
        salesApi.getCustomers(),
        inventoryApi.getProducts({ product_type: 'FINISHED_GOODS' }),
        inventoryApi.getWarehouses(),
      ]);

      setOrders(orderRes.data?.results || orderRes.data || []);
      setInvoices(invRes.data?.results || invRes.data || []);
      setCustomers(custRes.data?.results || custRes.data || []);
      setFinishedProducts(prodRes.data?.results || prodRes.data || []);
      setWarehouses(whRes.data?.results || whRes.data || []);
    } catch (err) {
      console.error('Failed to load sales data:', err);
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
      await salesApi.createOrder({
        customer: orderForm.customer,
        items: orderForm.items.map((i) => ({
          product: i.product,
          quantity: parseFloat(i.quantity),
          unit_price: parseFloat(i.unit_price),
        })),
      });
      setSuccessMsg('Sales order created successfully in Draft status.');
      setIsOrderModalOpen(false);
      setOrderForm({ customer: '', items: [{ product: '', quantity: '1', unit_price: '450.00' }] });
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.response?.data?.detail || 'Failed to create sales order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmOrder = async (orderId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await salesApi.confirmOrder(orderId);
      setSuccessMsg(`Order #${orderId} confirmed. Credit check passed & stock reserved.`);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Order confirmation failed.');
    }
  };

  const openDispatchModal = (order) => {
    setSelectedOrder(order);
    const initialItems = (order.items || []).map((item) => ({
      order_item_id: item.id,
      product_name: item.product_name,
      ordered_quantity: item.quantity,
      delivered_quantity: item.delivered_quantity,
      remaining_quantity: Number(item.quantity) - Number(item.delivered_quantity),
      quantity_to_deliver: Number(item.quantity) - Number(item.delivered_quantity),
    }));

    setDispatchForm({
      warehouse: warehouses[0]?.id || '',
      tracking_number: `TRK-${Date.now().toString().slice(-6)}`,
      items: initialItems,
    });
    setIsDispatchModalOpen(true);
  };

  const handleDispatch = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const payload = {
        warehouse_id: dispatchForm.warehouse,
        tracking_number: dispatchForm.tracking_number,
        items: dispatchForm.items
          .filter((i) => Number(i.quantity_to_deliver) > 0)
          .map((i) => ({
            order_item_id: i.order_item_id,
            delivered_quantity: parseFloat(i.quantity_to_deliver),
          })),
      };

      await salesApi.dispatchDelivery(selectedOrder.id, payload);
      setSuccessMsg('Goods dispatched! Finished stock automatically deducted.');
      setIsDispatchModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Dispatch execution failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateInvoice = async (orderId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await salesApi.createInvoice(orderId);
      setSuccessMsg(`Commercial invoice generated for order #${orderId}.`);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Invoice generation failed.');
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await salesApi.createPayment(paymentForm.invoice, {
        ...paymentForm,
        amount: parseFloat(paymentForm.amount),
      });
      setSuccessMsg('Customer payment captured.');
      setIsPaymentModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Payment logging failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCustomer = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await salesApi.createCustomer({
        ...customerForm,
        credit_limit: parseFloat(customerForm.credit_limit),
      });
      setSuccessMsg('Customer account created.');
      setIsCustomerModalOpen(false);
      fetchData();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Failed to create customer.');
    } finally {
      setSubmitting(false);
    }
  };

  const orderColumns = [
    { header: 'Order #', accessor: 'order_number', className: 'font-mono font-bold text-blue-600' },
    { header: 'Customer', accessor: 'customer_name', className: 'font-semibold' },
    {
      header: 'Total Value',
      render: (row) => `$${Number(row.total_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      className: 'font-bold',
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

  const invoiceColumns = [
    { header: 'Invoice #', accessor: 'invoice_number', className: 'font-mono font-bold' },
    { header: 'Customer', accessor: 'customer_name', className: 'font-medium' },
    {
      header: 'Total Billed',
      render: (row) => `$${Number(row.total_amount).toFixed(2)}`,
    },
    {
      header: 'Paid Amount',
      render: (row) => (
        <span className="text-emerald-600 font-semibold">${Number(row.paid_amount || 0).toFixed(2)}</span>
      ),
    },
    {
      header: 'Balance Due',
      render: (row) => {
        const bal = Number(row.balance_due || 0);
        return (
          <span className={`font-bold ${bal > 0 ? 'text-rose-600' : 'text-slate-500'}`}>
            ${bal.toFixed(2)}
          </span>
        );
      },
    },
    {
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  const customerColumns = [
    { header: 'Customer Name', accessor: 'name', className: 'font-semibold' },
    { header: 'Email', accessor: 'email', className: 'text-slate-500' },
    { header: 'Phone', accessor: 'phone' },
    {
      header: 'Credit Limit',
      render: (row) => `$${Number(row.credit_limit || 0).toLocaleString()}`,
    },
    {
      header: 'Outstanding Balance',
      render: (row) => (
        <span className="font-bold text-amber-600">
          ${Number(row.outstanding_balance || 0).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Sales & Fulfillment</h2>
          <p className="text-sm text-slate-500">
            Customer orders, credit management, warehouse dispatch, and customer billing
          </p>
        </div>
        <div className="flex gap-2">
          {(isSalesStaff || isManager || isAdmin) && (
            <>
              <button
                onClick={() => setIsOrderModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-xs"
              >
                <Plus className="w-4 h-4" /> New Sales Order
              </button>
              <button
                onClick={() => setIsCustomerModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-semibold shadow-xs"
              >
                <Users className="w-4 h-4" /> Add Customer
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
          <ShoppingCart className="w-4 h-4" /> Sales Orders ({orders.length})
        </button>
        <button
          onClick={() => setActiveTab('invoices')}
          className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'invoices'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileText className="w-4 h-4" /> Invoices ({invoices.length})
        </button>
        <button
          onClick={() => setActiveTab('customers')}
          className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === 'customers'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" /> Customers Directory ({customers.length})
        </button>
      </div>

      {/* Tab Panels */}
      {loading ? (
        <LoadingSpinner size="lg" className="py-16" />
      ) : activeTab === 'orders' ? (
        <DataTable
          columns={orderColumns}
          data={orders}
          searchPlaceholder="Search order number or customer..."
          searchKeys={['order_number', 'customer_name']}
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
              {row.status === 'CONFIRMED' && (
                <>
                  <button
                    onClick={() => openDispatchModal(row)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
                  >
                    <Truck className="w-3.5 h-3.5" /> Dispatch
                  </button>
                  <button
                    onClick={() => handleCreateInvoice(row.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-md border border-blue-200"
                  >
                    <FileText className="w-3.5 h-3.5" /> Invoice
                  </button>
                </>
              )}
            </div>
          )}
        />
      ) : activeTab === 'invoices' ? (
        <DataTable
          columns={invoiceColumns}
          data={invoices}
          searchPlaceholder="Search invoices..."
          searchKeys={['invoice_number', 'customer_name']}
          actions={(row) => (
            <div>
              {row.status !== 'PAID' && (
                <button
                  onClick={() => {
                    setPaymentForm({
                      invoice: row.id,
                      customer: row.customer,
                      amount: row.balance_due,
                      payment_method: 'BANK_TRANSFER',
                      transaction_id: `PAY-${Date.now().toString().slice(-6)}`,
                    });
                    setIsPaymentModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
                >
                  <DollarSign className="w-3.5 h-3.5" /> Collect Payment
                </button>
              )}
            </div>
          )}
        />
      ) : (
        <DataTable
          columns={customerColumns}
          data={customers}
          searchPlaceholder="Search customer directory..."
          searchKeys={['name', 'email', 'phone']}
        />
      )}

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
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="">Select Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (Credit: ${c.credit_limit})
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
                    placeholder="Price ($)"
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
                  items: [...orderForm.items, { product: '', quantity: '1', unit_price: '450.00' }],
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
        title={`Dispatch Delivery for Order #${selectedOrder?.order_number}`}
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
              Items to Dispatch (Auto-deducts Finished Goods Stock)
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

      {/* Record Payment Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        title="Capture Customer Payment"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Amount Received ($) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Payment Method *
              </label>
              <select
                value={paymentForm.payment_method}
                onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="BANK_TRANSFER">Bank Wire Transfer</option>
                <option value="CREDIT_CARD">Credit Card</option>
                <option value="CHECK">Check</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Transaction ID / Ref #
            </label>
            <input
              type="text"
              value={paymentForm.transaction_id}
              onChange={(e) => setPaymentForm({ ...paymentForm, transaction_id: e.target.value })}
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
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Processing...' : 'Confirm Payment Receipt'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Customer Modal */}
      <Modal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        title="Add Customer Account"
      >
        <form onSubmit={handleCreateCustomer} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Customer / Company Name *
            </label>
            <input
              type="text"
              required
              value={customerForm.name}
              onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Email
              </label>
              <input
                type="email"
                value={customerForm.email}
                onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Phone
              </label>
              <input
                type="text"
                value={customerForm.phone}
                onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Credit Limit ($) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={customerForm.credit_limit}
                onChange={(e) => setCustomerForm({ ...customerForm, credit_limit: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Payment Terms *
              </label>
              <select
                value={customerForm.payment_terms}
                onChange={(e) => setCustomerForm({ ...customerForm, payment_terms: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="IMMEDIATE">Immediate Cash</option>
                <option value="NET_15">Net 15 Days</option>
                <option value="NET_30">Net 30 Days</option>
                <option value="NET_60">Net 60 Days</option>
              </select>
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsCustomerModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold"
            >
              {submitting ? 'Saving...' : 'Create Customer'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default SalesPage;

