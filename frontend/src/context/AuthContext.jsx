import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { authApi } from '../api/auth';
import { getAccessToken, clearAuthTokens } from '../api/client';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const savedUser = sessionStorage.getItem('erp_session_user');
    return savedUser ? JSON.parse(savedUser) : null;
  });
  const [token, setToken] = useState(() => getAccessToken());
  const [loading, setLoading] = useState(() => Boolean(getAccessToken()));
  const skipNextFetchRef = useRef(false);

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => {});
    clearAuthTokens();
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      setLoading(false);
      return;
    }

    const fetchUser = async () => {
      const currentToken = getAccessToken();
      if (currentToken) {
        try {
          const userData = await authApi.getCurrentUser();
          setUser(userData);
        } catch (error) {
          console.error('Failed to verify user profile:', error);
          await logout();
        }
      }
      setLoading(false);
    };

    fetchUser();
  }, [token, logout]);

  const login = useCallback(async (username, password) => {
    const data = await authApi.login(username, password);
    skipNextFetchRef.current = true;
    setToken(data.access);
    setUser(data.user);
    return data.user;
  }, []);

  const userRoles = useMemo(() => user?.roles || [], [user]);
  const isAdmin = Boolean(user?.is_superuser || userRoles.includes('Admin'));
  const isManager = Boolean(isAdmin || userRoles.includes('Manager'));
  const isInventoryStaff = Boolean(isManager || userRoles.includes('Inventory Staff'));
  const isPurchaseStaff = Boolean(isManager || userRoles.includes('Purchase Staff'));
  const isProductionStaff = Boolean(isManager || userRoles.includes('Production Staff'));
  const isSalesStaff = Boolean(isManager || userRoles.includes('Sales Staff'));

  const hasAnyRole = useCallback(
    (allowedRoles) => {
      if (!allowedRoles || allowedRoles.length === 0) return true;
      if (isAdmin) return true;
      return allowedRoles.some((role) => userRoles.includes(role));
    },
    [isAdmin, userRoles]
  );

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      login,
      logout,
      userRoles,
      isAdmin,
      isManager,
      isInventoryStaff,
      isPurchaseStaff,
      isProductionStaff,
      isSalesStaff,
      hasAnyRole,
    }),
    [
      user,
      token,
      loading,
      login,
      logout,
      userRoles,
      isAdmin,
      isManager,
      isInventoryStaff,
      isPurchaseStaff,
      isProductionStaff,
      isSalesStaff,
      hasAnyRole,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
