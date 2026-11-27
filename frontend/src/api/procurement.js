import apiClient from './client';

export const procurementApi = {
  // Suppliers
  getSuppliers: (params) => apiClient.get('/procurement/suppliers/', { params }),
  createSupplier: (data) => apiClient.post('/procurement/suppliers/', data),
  updateSupplier: (id, data) => apiClient.patch(`/procurement/suppliers/${id}/`, data),
  deleteSupplier: (id) => apiClient.delete(`/procurement/suppliers/${id}/`),

  // Purchase Orders
  getPurchaseOrders: (params) => apiClient.get('/procurement/purchase-orders/', { params }),
  getPurchaseOrder: (id) => apiClient.get(`/procurement/purchase-orders/${id}/`),
  createPurchaseOrder: (data) =>
    apiClient.post('/procurement/purchase-orders/', {
      supplier: data.supplier,
      order_date: data.order_date,
      expected_delivery_date: data.expected_delivery_date,
      notes: data.notes,
      items: (data.items || []).map((item) => ({
        product: item.product,
        quantity_ordered: item.quantity_ordered ?? item.quantity,
        unit_price: item.unit_price,
      })),
    }),
  // The backend action is named `approve`, so the route is `/approve/`.
  approvePurchaseOrder: (id) =>
    apiClient.post(`/procurement/purchase-orders/${id}/approve/`),
  cancelPurchaseOrder: (id) =>
    apiClient.post(`/procurement/purchase-orders/${id}/cancel/`),

  // Goods Receipts
  getGoodsReceipts: (params) => apiClient.get('/procurement/goods-receipts/', { params }),
  createGoodsReceipt: (data) =>
    apiClient.post('/procurement/goods-receipts/', {
      purchase_order: data.purchase_order ?? data.purchase_order_id,
      warehouse: data.warehouse ?? data.warehouse_id,
      receipt_date: data.receipt_date,
      delivery_note_reference:
        data.delivery_note_reference ?? data.batch_number,
      notes: data.notes,
      items: (data.items || []).map((item) => ({
        po_item: item.po_item ?? item.po_item_id,
        quantity_accepted:
          item.quantity_accepted ?? item.received_quantity ?? item.quantity_accepted,
        quantity_rejected: item.quantity_rejected ?? 0,
        rejection_reason: item.rejection_reason,
      })),
    }),

  // Supplier Payments
  getPayments: (params) => apiClient.get('/procurement/supplier-payments/', { params }),
  createPayment: (data) =>
    apiClient.post('/procurement/supplier-payments/', {
      purchase_order: data.purchase_order ?? data.purchase_order_id,
      amount: data.amount,
      payment_method: data.payment_method,
      transaction_id: data.transaction_id,
    }),
};
