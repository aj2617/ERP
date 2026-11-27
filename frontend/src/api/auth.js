import apiClient, { setAuthTokens, clearAuthTokens, getRefreshToken } from './client';

export const authApi = {
  login: async (username, password) => {
    const response = await apiClient.post('/auth/login/', { username, password });
    const payload = response.data?.data || response.data;
    const { access, refresh, user } = payload;
    setAuthTokens(access, refresh);
    if (user) {
      sessionStorage.setItem('erp_session_user', JSON.stringify(user));
    }
    return payload;
  },

  logout: async () => {
    const refreshToken = getRefreshToken();
    try {
      if (refreshToken) {
        await apiClient.post('/auth/logout/', { refresh: refreshToken });
      }
    } finally {
      clearAuthTokens();
    }
  },

  getCurrentUser: async () => {
    const response = await apiClient.get('/auth/me/');
    const userData = response.data?.data || response.data;
    if (userData) {
      sessionStorage.setItem('erp_session_user', JSON.stringify(userData));
    }
    return userData;
  },
};
