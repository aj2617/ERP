import apiClient from './client';

export const productionApi = {
  // BOMs
  getBOMs: (params) => apiClient.get('/production/boms/', { params }),
  getBOM: (id) => apiClient.get(`/production/boms/${id}/`),
  createBOM: (data) =>
    apiClient.post('/production/boms/', {
      product: data.product,
      bom_code: data.bom_code,
      version: data.version,
      notes: data.notes,
      items: (data.items || []).map((item) => ({
        raw_material: item.raw_material,
        quantity_required: item.quantity_required ?? item.quantity,
        scrap_percentage: item.scrap_percentage,
      })),
    }),
  // Both BOM aggregate actions wrap their payload in `{ success, data }`.
  calculateBOM: (id, quantity) =>
    apiClient.get(`/production/boms/${id}/calculate/`, { params: { quantity } }).then((res) => ({
      ...res,
      data: res.data?.data ?? res.data,
    })),
  checkAvailability: (id, quantity, warehouse) =>
    apiClient
      .get(`/production/boms/${id}/check-availability/`, {
        params: { quantity, warehouse },
      })
      .then((res) => ({
        ...res,
        data: res.data?.data ?? res.data,
      })),

  // Production Orders
  getOrders: (params) => apiClient.get('/production/production-orders/', { params }),
  getOrder: (id) => apiClient.get(`/production/production-orders/${id}/`),
  createOrder: (data) =>
    apiClient.post('/production/production-orders/', {
      product: data.product,
      bom: data.bom,
      target_quantity: data.target_quantity,
      target_warehouse: data.target_warehouse,
      start_date: data.start_date,
      ...(data.sales_order ? { sales_order: data.sales_order } : {}),
      ...(data.assigned_to ? { assigned_to: data.assigned_to } : {}),
    }),

  // Starting an order issues and deducts every BOM raw material, so a source
  // `warehouse` is required by the backend.
  startOrder: (id, warehouse) =>
    apiClient.post(`/production/production-orders/${id}/start/`, { warehouse }),
  cancelOrder: (id) =>
    apiClient.post(`/production/production-orders/${id}/cancel/`),

  completeOrder: (id, data) =>
    apiClient.post(`/production/production-orders/${id}/complete/`, {
      quantity_produced: data.quantity_produced,
      batch_number: data.batch_number,
    }),

  // Quality inspection is performed through the order's `inspect` action, which
  // deposits passed units into finished goods stock.
  inspectOrder: (id, data) =>
    apiClient.post(`/production/production-orders/${id}/inspect/`, {
      output_batch: data.output_batch,
      quantity_inspected: data.quantity_inspected,
      quantity_passed: data.quantity_passed,
      quantity_failed: data.quantity_failed,
      failure_reason: data.failure_reason,
    }),

  // The `cost` action wraps the breakdown in `{ success, data }`; unwrap it so
  // callers receive the breakdown object directly.
  costBreakdown: (id) =>
    apiClient.get(`/production/production-orders/${id}/cost/`).then((res) => ({
      ...res,
      data: res.data?.data ?? res.data,
    })),

  // Material Consumptions
  getConsumptions: (params) => apiClient.get('/production/consumptions/', { params }),

  // Production Outputs
  getOutputs: (params) => apiClient.get('/production/outputs/', { params }),

  // Quality Checks
  getQualityChecks: (params) => apiClient.get('/production/quality-checks/', { params }),

  // Reports
  // The backend wraps aggregate reports in `{ success, data }`; unwrap it here so
  // callers receive the summary object directly.
  getSummaryReport: () =>
    apiClient.get('/production/production-orders/summary/').then((res) => ({
      ...res,
      data: res.data?.data ?? res.data,
    })),
};
