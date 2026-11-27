import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { accountsApi } from '../../api/accounts';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { Plus } from 'lucide-react';

const userSchema = z.object({
  username: z.string().min(3, 'Username must be at least 3 characters'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  phone: z.string().optional(),
  department: z.string().optional(),
  roles: z.array(z.string()).optional(),
});

// These map onto the Django Groups the backend checks for RBAC
// (see `core/permissions.py`).
const ROLE_OPTIONS = [
  'Admin',
  'Manager',
  'Inventory Staff',
  'Purchase Staff',
  'Production Staff',
  'Sales Staff',
];

export const UsersPage = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(userSchema),
  });

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await accountsApi.getUsers();
      setUsers(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load user directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    try {
      await accountsApi.createUser(data);
      setSuccess(`User account @${data.username} successfully created.`);
      setIsModalOpen(false);
      reset();
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create user. Ensure username and email are unique.');
    }
  };

  const columns = [
    {
      header: 'Username',
      accessor: 'username',
      className: 'font-mono font-bold text-blue-600',
    },
    {
      header: 'Full Name',
      render: (row) => `${row.first_name || ''} ${row.last_name || ''}`.trim() || '—',
      className: 'font-medium',
    },
    {
      header: 'Email Address',
      accessor: 'email',
      className: 'text-slate-500',
    },
    {
      header: 'System Roles',
      render: (row) => {
        const roles = row.roles || [];
        return (
          <div className="flex flex-wrap gap-1">
            {row.is_superuser && <StatusBadge status="ADMIN" label="Superuser" />}
            {roles.map((r, i) => (
              <StatusBadge key={i} status={typeof r === 'object' ? r.name : r} />
            ))}
            {!row.is_superuser && roles.length === 0 && (
              <span className="text-xs text-slate-400 italic">No roles</span>
            )}
          </div>
        );
      },
    },
    {
      header: 'Department',
      accessor: 'employee.department',
      className: 'font-medium',
      render: (row) => row.employee?.department || '—',
    },
    {
      header: 'Status',
      render: (row) => (
        <StatusBadge
          status={row.is_active ? 'ACTIVE' : 'INACTIVE'}
          label={row.is_active ? 'Active' : 'Disabled'}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">User Accounts Directory</h2>
          <p className="text-xs text-slate-500">
            System accounts, credentials access, and Django permission groups
          </p>
        </div>
        <button
          onClick={() => {
            reset();
            setIsModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors"
        >
          <Plus className="w-4 h-4" /> Add User
        </button>
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={users}
        loading={loading}
        pagination={true}
        pageSize={10}
        searchPlaceholder="Search users by name, username or email..."
        searchKeys={['username', 'first_name', 'last_name', 'email']}
        emptyTitle="No Users Found"
        emptyMessage="No system user accounts match the search criteria."
      />

      {/* Add User Modal with Zod Validation */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Create User Account">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Username *
            </label>
            <input
              type="text"
              {...register('username')}
              placeholder="e.g. jdoe"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
            />
            {errors.username && <p className="text-xs text-rose-600 mt-1">{errors.username.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Email Address *
            </label>
            <input
              type="email"
              {...register('email')}
              placeholder="e.g. jdoe@timbercraft.erp"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
            {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                First Name
              </label>
              <input
                type="text"
                {...register('first_name')}
                placeholder="John"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Last Name
              </label>
              <input
                type="text"
                {...register('last_name')}
                placeholder="Doe"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Initial Password *
            </label>
            <input
              type="password"
              {...register('password')}
              placeholder="Min 8 characters"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
            {errors.password && <p className="text-xs text-rose-600 mt-1">{errors.password.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Department
              </label>
              <input
                type="text"
                {...register('department')}
                placeholder="e.g. Plant Operations"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Phone
              </label>
              <input
                type="tel"
                {...register('phone')}
                placeholder="e.g. +254 700 000000"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              System Roles
            </label>
            <div className="flex flex-wrap gap-3">
              {ROLE_OPTIONS.map((role) => (
                <label
                  key={role}
                  className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    value={role}
                    {...register('roles')}
                    className="rounded"
                  />
                  {role}
                </label>
              ))}
            </div>
            {errors.roles && <p className="text-xs text-rose-600 mt-1">{errors.roles.message}</p>}
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs disabled:opacity-50"
            >
              {isSubmitting ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default UsersPage;

