import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

// In-memory token store for security, with sessionStorage backup (avoiding persistent localStorage)
let inMemoryAccessToken = sessionStorage.getItem('erp_session_access') || null;

export const setAuthTokens = (access, refresh) => {
  inMemoryAccessToken = access;
  if (access) {
    sessionStorage.setItem('erp_session_access', access);
  } else {
    sessionStorage.removeItem('erp_session_access');
  }
  if (refresh) {
    sessionStorage.setItem('erp_session_refresh', refresh);
  } else {
    sessionStorage.removeItem('erp_session_refresh');
  }
};

export const getAccessToken = () => inMemoryAccessToken || sessionStorage.getItem('erp_session_access');
export const getRefreshToken = () => sessionStorage.getItem('erp_session_refresh');

export const clearAuthTokens = () => {
  inMemoryAccessToken = null;
  sessionStorage.removeItem('erp_session_access');
  sessionStorage.removeItem('erp_session_refresh');
  sessionStorage.removeItem('erp_session_user');
};

export const extractApiError = (err, fallback = 'An unexpected error occurred.') => {
  const data = err?.response?.data;
  if (!data) return err?.message || fallback;
  if (typeof data.message === 'string' && data.message) return data.message;
  if (typeof data.detail === 'string' && data.detail) return data.detail;
  if (typeof data.error === 'string' && data.error) return data.error;
  if (data.errors && typeof data.errors === 'object') {
    const firstKey = Object.keys(data.errors)[0];
    const firstVal = data.errors[firstKey];
    if (Array.isArray(firstVal) && firstVal[0]) return `${firstKey}: ${firstVal[0]}`;
    if (typeof firstVal === 'string') return firstVal;
  }
  return fallback;
};

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Request interceptor to attach JWT access token and Idempotency-Key on mutations
apiClient.interceptors.request.use(
  (config) => {
    const token = getAccessToken();
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    if (
      config.method === 'post' &&
      !config.headers['Idempotency-Key'] &&
      !config.url?.includes('/auth/')
    ) {
      config.headers['Idempotency-Key'] =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor to handle 401 & token refresh
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Prevent refresh loop on login or refresh endpoint
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url.includes('/auth/login/') &&
      !originalRequest.url.includes('/auth/refresh/')
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers['Authorization'] = `Bearer ${token}`;
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = getRefreshToken();
      if (!refreshToken) {
        isRefreshing = false;
        clearAuthTokens();
        window.location.href = '/login';
        return Promise.reject(error);
      }

      try {
        const response = await axios.post(`${API_BASE_URL}/auth/refresh/`, {
          refresh: refreshToken,
        });

        const newAccessToken = response.data.access;
        setAuthTokens(newAccessToken, response.data.refresh || refreshToken);

        apiClient.defaults.headers.common['Authorization'] = `Bearer ${newAccessToken}`;
        originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`;

        processQueue(null, newAccessToken);
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearAuthTokens();
        window.location.href = '/login';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
