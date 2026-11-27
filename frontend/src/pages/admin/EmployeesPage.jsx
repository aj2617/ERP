import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { accountsApi } from '../../api/accounts';
import { extractApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { Plus, Pencil } from 'lucide-react';

// The Employee model only stores phone/department/is_active alongside the
// linked Django user; personnel details (code, title, hire date, salary) are
// not part of the schema and must not be sent to the API.
const employeeSchema = z.object({
  phone: z.string().optional(),
  department: z.string().min(2, 'Department is required'),
  is_active: z.boolean(),
});

export const EmployeesPage = () => {
  const toast = useToast();
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(employeeSchema),
    defaultValues: {
      phone: '',
      department: 'Plant Operations',
      is_active: true,
    },
  });

  const isActive = watch('is_active');

  const fetchEmployees = async () => {
    setLoading(true);
    try {
      const res = await accountsApi.getEmployees();
      setEmployees(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load employee records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
  }, []);

  const openEditModal = (emp) => {
    setEditingEmployee(emp);
    reset({
      phone: emp.phone || '',
      department: emp.department || '',
      is_active: emp.is_active !== false,
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    const payload = {
      phone: data.phone || '',
      department: data.department,
      is_active: data.is_active,
    };
    try {
      if (editingEmployee) {
        await accountsApi.updateEmployee(editingEmployee.id, payload);
        setSuccess(`Staff profile for ${editingEmployee.username} updated.`);
        toast.success(`Updated ${editingEmployee.username}'s profile!`);
      } else {
        await accountsApi.createEmployee(payload);
        setSuccess('Employee profile saved successfully.');
        toast.success('Employee profile saved!');
      }
      setIsModalOpen(false);
      setEditingEmployee(null);
      reset();
      fetchEmployees();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to save employee profile.');
      setError(msg);
      toast.error(msg);
    }
  };

  const columns = [
    {
      header: 'Username',
      accessor: 'username',
      className: 'font-mono font-bold text-blue-600',
    },
    { header: 'Email', accessor: 'email', className: 'text-slate-500' },
    { header: 'Phone', accessor: 'phone', className: 'font-medium' },
    { header: 'Department', accessor: 'department', className: 'font-medium' },
    {
      header: 'Status',
      render: (row) => (
        <StatusBadge
          status={row.is_active ? 'ACTIVE' : 'INACTIVE'}
          label={row.is_active ? 'Active' : 'Inactive'}
        />
      ),
    },
    {
      header: 'Created',
      render: (row) => (row.created_at ? new Date(row.created_at).toLocaleDateString() : '—'),
      className: 'text-xs text-slate-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Employee Management</h2>
          <p className="text-xs text-slate-500">
            Organizational personnel roster, linked Django user profiles, and operational departments
          </p>
        </div>
        <button
          onClick={() => {
            setEditingEmployee(null);
            reset({ phone: '', department: 'Plant Operations', is_active: true });
            setIsModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
        >
          <Plus className="w-4 h-4" /> Add Employee
        </button>
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={employees}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="staff_directory"
        searchPlaceholder="Search employees by username, email or department..."
        searchKeys={['username', 'email', 'department', 'phone']}
        actions={(row) => (
          <button
            type="button"
            onClick={() => openEditModal(row)}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
          >
            <Pencil className="w-3 h-3" /> Edit
          </button>
        )}
      />

      {/* Add / Edit Employee Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingEmployee(null);
        }}
        title={editingEmployee ? `Edit Staff — ${editingEmployee.username}` : 'Register Employee'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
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
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Department *
              </label>
              <select
                {...register('department')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="Executive Office">Executive Office</option>
                <option value="Plant Operations">Plant Operations</option>
                <option value="Warehouse & Logistics">Warehouse & Logistics</option>
                <option value="Procurement & Supply Chain">Procurement & Supply Chain</option>
                <option value="Assembly Floor">Assembly Floor</option>
                <option value="Corporate Sales">Corporate Sales</option>
                <option value="Quality Assurance">Quality Assurance</option>
              </select>
              {errors.department && (
                <p className="text-xs text-rose-600 mt-1">{errors.department.message}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Employment Status
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" {...register('is_active')} className="rounded" />
              Active employee profile
            </label>
            <p className="mt-1 text-[11px] text-slate-400">
              Current status: {isActive ? 'Active' : 'Inactive'}
            </p>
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
              {isSubmitting ? 'Registering...' : 'Register Employee'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default EmployeesPage;
