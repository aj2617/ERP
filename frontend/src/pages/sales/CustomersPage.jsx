import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { salesApi } from '../../api/sales';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Alert from '../../components/common/Alert';
import { formatBDT } from '../../utils/businessTools';
import { Plus, Users, Pencil, Trash2 } from 'lucide-react';

const customerSchema = z.object({
  customer_code: z.string().min(2, 'Customer code is required'),
  name: z.string().min(2, 'Customer name is required'),
  contact_person: z.string().optional(),
  email: z.string().email('Please enter a valid email address'),
  phone: z.string().min(2, 'Phone is required'),
  billing_address: z.string().min(3, 'Billing address is required'),
  shipping_address: z.string().min(3, 'Shipping address is required'),
  credit_limit: z.coerce.number().min(0, 'Credit limit must be positive'),
});

export const CustomersPage = () => {
  const { isSalesStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [deletingCustomer, setDeletingCustomer] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      credit_limit: 50000,
    },
  });

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const res = await salesApi.getCustomers();
      setCustomers(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load customer directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  const openCreateModal = () => {
    setEditingCustomer(null);
    reset({
      customer_code: '',
      name: '',
      contact_person: '',
      email: '',
      phone: '',
      billing_address: '',
      shipping_address: '',
      credit_limit: 50000,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (cust) => {
    setEditingCustomer(cust);
    reset({
      customer_code: cust.customer_code,
      name: cust.name,
      contact_person: cust.contact_person || '',
      email: cust.email,
      phone: cust.phone,
      billing_address: cust.billing_address,
      shipping_address: cust.shipping_address,
      credit_limit: Number(cust.credit_limit || 0),
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    try {
      if (editingCustomer) {
        await salesApi.updateCustomer(editingCustomer.id, data);
        setSuccess(`Customer "${data.name}" updated successfully.`);
        toast.success(`Customer "${data.name}" updated!`);
      } else {
        await salesApi.createCustomer(data);
        setSuccess(`Customer account "${data.name}" added successfully.`);
        toast.success(`Customer "${data.name}" added!`);
      }
      setIsModalOpen(false);
      setEditingCustomer(null);
      reset();
      fetchCustomers();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to save customer.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCustomer) return;
    setDeleting(true);
    try {
      await salesApi.deleteCustomer(deletingCustomer.id);
      toast.success(`Customer "${deletingCustomer.name}" deleted.`);
      setDeletingCustomer(null);
      fetchCustomers();
    } catch (err) {
      const msg = extractApiError(err, 'Cannot delete customer with existing sales orders or invoices.');
      setError(msg);
      toast.error(msg);
      setDeletingCustomer(null);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    { header: 'Code', accessor: 'customer_code', className: 'font-mono font-bold text-blue-600' },
    { header: 'Customer / Client Name', accessor: 'name', className: 'font-semibold text-slate-900' },
    {
      header: 'Contact Person',
      accessor: 'contact_person',
      className: 'text-slate-600',
      render: (row) => row.contact_person || '—',
    },
    {
      header: 'Email Address',
      accessor: 'email',
      className: 'text-slate-500',
      render: (row) => row.email || '—',
    },
    {
      header: 'Phone Number',
      accessor: 'phone',
      render: (row) => row.phone || '—',
    },
    {
      header: 'Credit Limit',
      render: (row) => formatBDT(row.credit_limit),
      csvValue: (row) => row.credit_limit || 0,
      className: 'font-mono text-slate-700',
    },
    {
      header: 'Outstanding Balance',
      render: (row) => {
        const bal = Number(row.outstanding_balance || 0);
        return (
          <span className={`font-mono font-bold ${bal > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
            {formatBDT(bal)}
          </span>
        );
      },
      csvValue: (row) => row.outstanding_balance || 0,
    },
    {
      header: 'Orders',
      accessor: 'order_count',
      className: 'font-mono text-xs text-slate-500',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Customers Directory</h2>
          <p className="text-xs text-slate-500">
            Corporate buyers, distributors, wholesale accounts, and credit limits
          </p>
        </div>
        {(isSalesStaff || isManager || isAdmin) && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Customer
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={customers}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="customers_directory"
        searchPlaceholder="Search customer by name, code, email or phone..."
        searchKeys={['name', 'customer_code', 'contact_person', 'email', 'phone']}
        actions={
          (isSalesStaff || isManager || isAdmin)
            ? (row) => (
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
                    title="Edit Customer"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingCustomer(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-md border border-rose-200"
                    title="Delete Customer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )
            : null
        }
      />

      <ConfirmDialog
        isOpen={Boolean(deletingCustomer)}
        onClose={() => setDeletingCustomer(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Delete Customer"
        message={`Delete "${deletingCustomer?.name}" (${deletingCustomer?.customer_code})? Customers with existing orders or invoices cannot be deleted.`}
        confirmLabel="Delete Customer"
      />

      {/* Add / Edit Customer Modal with Zod */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingCustomer(null);
        }}
        title={editingCustomer ? `Edit Customer — ${editingCustomer.customer_code}` : 'Create Customer Profile'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Customer Code *
              </label>
              <input
                type="text"
                {...register('customer_code')}
                placeholder="e.g. CUS-001"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {errors.customer_code && (
                <p className="text-xs text-rose-600 mt-1">{errors.customer_code.message}</p>
              )}
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Customer / Company Name *
              </label>
              <input
                type="text"
                {...register('name')}
                placeholder="e.g. Modern Living Showroom"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Contact Person
              </label>
              <input
                type="text"
                {...register('contact_person')}
                placeholder="e.g. Jane Doe"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Email *
              </label>
              <input
                type="email"
                {...register('email')}
                placeholder="purchasing@modernliving.com"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Phone *
              </label>
              <input
                type="text"
                {...register('phone')}
                placeholder="+1 555-8831"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Billing Address *
              </label>
              <textarea
                rows="2"
                {...register('billing_address')}
                placeholder="e.g. 14 Riverside Drive, Industrial Zone"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.billing_address && (
                <p className="text-xs text-rose-600 mt-1">{errors.billing_address.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Shipping Address *
              </label>
              <textarea
                rows="2"
                {...register('shipping_address')}
                placeholder="e.g. 14 Riverside Drive, Industrial Zone"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.shipping_address && (
                <p className="text-xs text-rose-600 mt-1">{errors.shipping_address.message}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Credit Limit ($) *
            </label>
            <input
              type="number"
              step="1000"
              {...register('credit_limit')}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
            {errors.credit_limit && (
              <p className="text-xs text-rose-600 mt-1">{errors.credit_limit.message}</p>
            )}
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Create Customer'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default CustomersPage;

