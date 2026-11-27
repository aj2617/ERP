import apiClient from './client';

// The product list filter on the backend is named `type` (see
// `ProductViewSet.get_queryset`), not `product_type`. Callers pass
// `product_type` for readability, so it is translated here.
//
// The backend's canonical choice is the singular `FINISHED_GOOD`, but
// `FINISHED_GOODS` is also accepted and normalized here so that callers do
// not have to care.
const PRODUCT_TYPE_ALIASES = {
  FINISHED_GOODS: 'FINISHED_GOOD',
  FINISHED_GOOD: 'FINISHED_GOOD',
  RAW_MATERIAL: 'RAW_MATERIAL',
  RAW_MATERIALS: 'RAW_MATERIAL',
  WORK_IN_PROGRESS: 'WORK_IN_PROGRESS',
};

const withProductType = (params) => {
  if (!params) return params;
  const { product_type, ...rest } = params;
  if (!product_type) return rest;
  return { ...rest, type: PRODUCT_TYPE_ALIASES[product_type] ?? product_type };
};

export const inventoryApi = {
  // Categories
  getCategories: () => apiClient.get('/inventory/categories/'),
  createCategory: (data) => apiClient.post('/inventory/categories/', data),

  // Products
  getProducts: (params) => apiClient.get('/inventory/products/', { params: withProductType(params) }),
  getProduct: (id) => apiClient.get(`/inventory/products/${id}/`),
  createProduct: (data) => apiClient.post('/inventory/products/', data),
  updateProduct: (id, data) => apiClient.patch(`/inventory/products/${id}/`, data),
  deleteProduct: (id) => apiClient.delete(`/inventory/products/${id}/`),

  // Warehouses
  getWarehouses: () => apiClient.get('/inventory/warehouses/'),
  createWarehouse: (data) => apiClient.post('/inventory/warehouses/', data),

  // Stock
  getStocks: (params) => apiClient.get('/inventory/stocks/', { params }),
  adjustStock: (data) => apiClient.post('/inventory/stocks/adjust/', data),
  // The low-stock endpoint returns a paginated list of products (or
  // `{ success, data }` when pagination is disabled). Normalize both to a
  // plain array of product rows.
  getLowStockAlerts: () =>
    apiClient.get('/inventory/products/low-stock/').then((res) => {
      const payload = res.data;
      const list = Array.isArray(payload)
        ? payload
        : payload?.results || payload?.data?.results || payload?.data || [];
      return { ...res, data: list };
    }),

  // Stock Transactions
  getTransactions: (params) => apiClient.get('/inventory/stock-transactions/', { params }),
};

