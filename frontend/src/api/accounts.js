import apiClient from './client';

export const accountsApi = {
  // Users
  getUsers: (params) => apiClient.get('/users/', { params }),
  getUser: (id) => apiClient.get(`/users/${id}/`),
  createUser: (data) => apiClient.post('/users/', data),
  updateUser: (id, data) => apiClient.patch(`/users/${id}/`, data),

  // Employees
  getEmployees: (params) => apiClient.get('/employees/', { params }),
  getEmployee: (id) => apiClient.get(`/employees/${id}/`),
  createEmployee: (data) => apiClient.post('/employees/', data),
  updateEmployee: (id, data) => apiClient.patch(`/employees/${id}/`, data),

  // Audit Logs
  getAuditLogs: (params) => apiClient.get('/audit-logs/', { params }),
};
