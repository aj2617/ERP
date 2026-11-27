import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { procurementApi } from '../../api/procurement';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Alert from '../../components/common/Alert';
import { Plus, Truck, Pencil, Trash2 } from 'lucide-react';

const supplierSchema = z.object({
  code: z.string().min(2, 'Supplier code is required'),
  name: z.string().min(2, 'Supplier name is required'),
  contact_person: z.string().optional(),
  email: z.string().email('Valid email is required'),
  phone: z.string().min(2, 'Phone is required'),
  address: z.string().min(3, 'Address is required'),
  tax_id: z.string().optional(),
  payment_terms_days: z.coerce.number().min(0, 'Payment terms must be positive'),
});

export const SuppliersPage = () => {
  const { isPurchaseStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [deletingSupplier, setDeletingSupplier] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      payment_terms_days: 30,
    },
  });

  const fetchSuppliers = async () => {
    setLoading(true);
    try {
      const res = await procurementApi.getSuppliers();
      setSuppliers(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load supplier directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSuppliers();
  }, []);

  const openCreateModal = () => {
    setEditingSupplier(null);
    reset({
      code: '',
      name: '',
      contact_person: '',
      email: '',
      phone: '',
      address: '',
      tax_id: '',
      payment_terms_days: 30,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (sup) => {
    setEditingSupplier(sup);
    reset({
      code: sup.code,
      name: sup.name,
      contact_person: sup.contact_person || '',
      email: sup.email,
      phone: sup.phone,
      address: sup.address,
      tax_id: sup.tax_id || '',
      payment_terms_days: Number(sup.payment_terms_days ?? 30),
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    try {
      if (editingSupplier) {
        await procurementApi.updateSupplier(editingSupplier.id, data);
        setSuccess(`Supplier "${data.name}" updated successfully.`);
        toast.success(`Supplier "${data.name}" updated!`);
      } else {
        await procurementApi.createSupplier(data);
        setSuccess(`Supplier "${data.name}" added successfully.`);
        toast.success(`Supplier "${data.name}" added!`);
      }
      setIsModalOpen(false);
      setEditingSupplier(null);
      reset();
      fetchSuppliers();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to save supplier.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingSupplier) return;
    setDeleting(true);
    try {
      await procurementApi.deleteSupplier(deletingSupplier.id);
      toast.success(`Supplier "${deletingSupplier.name}" deleted.`);
      setDeletingSupplier(null);
      fetchSuppliers();
    } catch (err) {
      const msg = extractApiError(err, 'Cannot delete supplier with existing purchase orders.');
      setError(msg);
      toast.error(msg);
      setDeletingSupplier(null);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    { header: 'Code', accessor: 'code', className: 'font-mono font-bold text-blue-600' },
    { header: 'Supplier Name', accessor: 'name', className: 'font-semibold text-slate-900' },
    {
      header: 'Contact Person',
      render: (row) => row.contact_person || '—',
      className: 'text-slate-600',
    },
    { header: 'Email', accessor: 'email', className: 'text-slate-500' },
    { header: 'Phone', accessor: 'phone' },
    { header: 'Tax ID', accessor: 'tax_id', className: 'font-mono text-xs' },
    {
      header: 'Payment Terms',
      render: (row) => `${row.payment_terms_days} Days`,
      className: 'font-medium text-xs',
    },
    { header: 'POs', accessor: 'po_count', className: 'font-mono text-xs text-slate-600' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Raw Material Suppliers</h2>
          <p className="text-xs text-slate-500">
            Vendors, lumber mills, hardware suppliers, and commercial trade terms
          </p>
        </div>
        {(isPurchaseStaff || isManager || isAdmin) && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Supplier
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={suppliers}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="suppliers_directory"
        searchPlaceholder="Search suppliers by name, code, email or tax ID..."
        searchKeys={['name', 'code', 'contact_person', 'email', 'tax_id']}
        actions={
          (isPurchaseStaff || isManager || isAdmin)
            ? (row) => (
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
                    title="Edit Supplier"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingSupplier(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-md border border-rose-200"
                    title="Delete Supplier"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )
            : null
        }
      />

      <ConfirmDialog
        isOpen={Boolean(deletingSupplier)}
        onClose={() => setDeletingSupplier(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Delete Supplier"
        message={`Delete "${deletingSupplier?.name}" (${deletingSupplier?.code})? Suppliers with existing purchase orders cannot be deleted.`}
        confirmLabel="Delete Supplier"
      />

      {/* Add / Edit Supplier Modal with Zod */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingSupplier(null);
        }}
        title={editingSupplier ? `Edit Supplier — ${editingSupplier.code}` : 'Register Supplier'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Supplier Code *
              </label>
              <input
                type="text"
                {...register('code')}
                placeholder="e.g. SUP-001"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {errors.code && <p className="text-xs text-rose-600 mt-1">{errors.code.message}</p>}
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Supplier / Company Name *
              </label>
              <input
                type="text"
                {...register('name')}
                placeholder="e.g. Apex Timber Mills Ltd."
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
                placeholder="Jane Miller"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Email Address *
              </label>
              <input
                type="email"
                {...register('email')}
                placeholder="sales@supplier.com"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Phone Number *
              </label>
              <input
                type="text"
                {...register('phone')}
                placeholder="+1 555-0192"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone.message}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Address *
            </label>
            <textarea
              rows="2"
              {...register('address')}
              placeholder="e.g. 42 Mill Lane, Timber Yard, Industrial Zone"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
            {errors.address && <p className="text-xs text-rose-600 mt-1">{errors.address.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Tax / VAT Number
              </label>
              <input
                type="text"
                {...register('tax_id')}
                placeholder="TAX-GB-99201"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Payment Terms (Days) *
              </label>
              <input
                type="number"
                min="0"
                {...register('payment_terms_days')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {errors.payment_terms_days && (
                <p className="text-xs text-rose-600 mt-1">{errors.payment_terms_days.message}</p>
              )}
            </div>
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
              {isSubmitting ? 'Registering...' : 'Register Supplier'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default SuppliersPage;

