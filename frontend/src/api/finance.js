import apiClient from './client';

export const financeApi = {
  // Expenses
  getExpenses: (params) => apiClient.get('/finance/expenses/', { params }),
  createExpense: (data) => apiClient.post('/finance/expenses/', data),

  // P&L Report. The backend exposes this as `profit-and-loss`; the underscore
  // variant is only retried on a 404 so that auth/permission failures surface
  // instead of being masked by a doomed retry.
  // The backend wraps the statement in `{ success, data }`; unwrap it here.
  getProfitAndLoss: (params) =>
    apiClient
      .get('/finance/expenses/profit-and-loss/', { params })
      .catch((err) => {
        if (err.response?.status === 404) {
          return apiClient.get('/finance/expenses/profit_and_loss/', { params });
        }
        throw err;
      })
      .then((res) => ({ ...res, data: res.data?.data ?? res.data })),

  // Stock Adjustments
  getStockAdjustments: (params) => apiClient.get('/finance/stock-adjustments/', { params }),
  createStockAdjustment: (data) => apiClient.post('/finance/stock-adjustments/', data),

  // Notifications
  getNotifications: (params) => apiClient.get('/finance/notifications/', { params }),
  markAsRead: (id) => apiClient.post(`/finance/notifications/${id}/mark-as-read/`),
  markAllAsRead: () => apiClient.post('/finance/notifications/mark-all-read/'),
};
