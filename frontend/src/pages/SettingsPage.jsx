import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Settings, User, Building2, Shield, Lock, CheckCircle2 } from 'lucide-react';

export const SettingsPage = () => {
  const { user, userRoles } = useAuth();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">System & Account Settings</h2>
        <p className="text-xs text-slate-500">
          User profile attributes, enterprise company profile, and application security configurations
        </p>
      </div>

      {/* User Profile Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-sm">Authenticated User Profile</h3>
            <p className="text-xs text-slate-500">Session credential metadata managed by Django Accounts</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">Username</span>
            <p className="font-mono font-bold text-slate-800 mt-0.5">{user?.username}</p>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">Email Address</span>
            <p className="font-bold text-slate-800 mt-0.5">{user?.email || 'user@timbercraft.erp'}</p>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">Assigned Operational Roles</span>
            <p className="font-bold text-blue-600 mt-0.5">{userRoles.join(', ') || 'Staff Member'}</p>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">Access Permissions</span>
            <p className="font-bold text-emerald-600 mt-0.5">
              {user?.is_superuser ? 'Full Superuser (Root)' : 'Role-Based Access Control (RBAC)'}
            </p>
          </div>
        </div>
      </div>

      {/* Manufacturing Enterprise Info */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="p-2 bg-slate-100 text-slate-700 rounded-xl">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-sm">Enterprise Specification</h3>
            <p className="text-xs text-slate-500">Business domain and software engineering architectural properties</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">System Domain</span>
            <p className="font-bold text-slate-800 mt-0.5">Furniture Manufacturing Industry</p>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">Architecture Model</span>
            <p className="font-bold text-slate-800 mt-0.5">2-Tier Client-Server / Modular Monolith</p>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">Database Layer</span>
            <p className="font-bold text-slate-800 mt-0.5">PostgreSQL / 30 3NF Tables</p>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-400 font-medium">Concurrency & Stock Consistency</span>
            <p className="font-bold text-emerald-600 mt-0.5 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Row-Level Locking (`select_for_update`)
            </p>
          </div>
        </div>
      </div>

      {/* Security Best Practices Notice */}
      <div className="bg-slate-900 text-slate-300 rounded-2xl p-6 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-white font-semibold text-sm">
          <Shield className="w-4 h-4 text-blue-400" />
          <span>Security & Credential Sanitation Architecture</span>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          In compliance with enterprise security requirements, sensitive authentication credentials are never
          stored in permanent localStorage. Active JWT access tokens reside in protected browser memory and
          session storage, automatically rotated via token refresh endpoints with request replay queues.
          All business validation and object-level permissions are strictly enforced by the backend API.
        </p>
      </div>
    </div>
  );
};

export default SettingsPage;

