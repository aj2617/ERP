import apiClient from './client';

export const salesApi = {
  // Customers
  getCustomers: (params) => apiClient.get('/sales/customers/', { params }),
  getCustomer: (id) => apiClient.get(`/sales/customers/${id}/`),
  createCustomer: (data) => apiClient.post('/sales/customers/', data),
  updateCustomer: (id, data) => apiClient.patch(`/sales/customers/${id}/`, data),
  deleteCustomer: (id) => apiClient.delete(`/sales/customers/${id}/`),

  // Sales Orders
  getOrders: (params) => apiClient.get('/sales/sales-orders/', { params }),
  getOrder: (id) => apiClient.get(`/sales/sales-orders/${id}/`),
  createOrder: (data) =>
    apiClient.post('/sales/sales-orders/', {
      customer: data.customer,
      order_date: data.order_date,
      notes: data.notes,
      items: (data.items || []).map((item) => ({
        product: item.product,
        quantity_ordered: item.quantity_ordered ?? item.quantity,
        unit_price: item.unit_price,
      })),
    }),
  confirmOrder: (id) => apiClient.post(`/sales/sales-orders/${id}/confirm/`),
  cancelOrder: (id) => apiClient.post(`/sales/sales-orders/${id}/cancel/`),
  dispatchDelivery: (id, data) =>
    apiClient.post(`/sales/sales-orders/${id}/dispatch/`, {
      dispatch_warehouse: data.dispatch_warehouse ?? data.warehouse_id ?? data.warehouse,
      delivery_date: data.delivery_date,
      tracking_number: data.tracking_number,
      items: (data.items || []).map((item) => ({
        so_item: item.so_item ?? item.order_item_id,
        quantity_delivered:
          item.quantity_delivered ?? item.delivered_quantity ?? item.quantity_delivered,
      })),
    }),

  // Deliveries
  getDeliveries: (params) => apiClient.get('/sales/deliveries/', { params }),

  // Invoices
  getInvoices: (params) => apiClient.get('/sales/invoices/', { params }),
  getInvoice: (id) => apiClient.get(`/sales/invoices/${id}/`),

  // An invoice is generated from a sales order through the order's `invoice`
  // action, which runs the pricing/tax logic in the sales service.
  createInvoice: (salesOrderId, data = {}) =>
    apiClient.post(`/sales/sales-orders/${salesOrderId}/invoice/`, data),

  // Payments (read-only ledger; payments are recorded against an invoice)
  getPayments: (params) => apiClient.get('/sales/payments/', { params }),
  createPayment: (invoiceId, data) =>
    apiClient.post(`/sales/invoices/${invoiceId}/pay/`, {
      amount: data.amount,
      payment_method: data.payment_method,
      transaction_reference: data.transaction_reference ?? data.transaction_id ?? null,
    }),

  // Summary
  // The backend wraps the aggregate in `{ success, data }`; unwrap it here.
  getSummary: () =>
    apiClient.get('/sales/sales-orders/summary/').then((res) => ({
      ...res,
      data: res.data?.data ?? res.data,
    })),
};
