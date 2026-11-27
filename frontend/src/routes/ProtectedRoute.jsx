import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/common/LoadingSpinner';
import Alert from '../components/common/Alert';

export const ProtectedRoute = ({ allowedRoles = [] }) => {
  const { user, token, loading, hasAnyRole } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles.length > 0 && !hasAnyRole(allowedRoles)) {
    return (
      <div className="p-8">
        <Alert
          type="error"
          title="Access Restricted"
          message="Your assigned role does not have authorization to access this ERP module. Contact your system administrator."
        />
      </div>
    );
  }

  return <Outlet />;
};

export default ProtectedRoute;

