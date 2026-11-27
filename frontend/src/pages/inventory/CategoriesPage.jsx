import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { inventoryApi } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Alert from '../../components/common/Alert';
import { Plus, Layers } from 'lucide-react';

const categorySchema = z.object({
  code: z.string().min(2, 'Category code is required'),
  name: z.string().min(2, 'Category name is required'),
  description: z.string().optional(),
});

export const CategoriesPage = () => {
  const { isInventoryStaff, isManager, isAdmin } = useAuth();
  const [categories, setCategories] = useState([]);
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
    resolver: zodResolver(categorySchema),
  });

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getCategories();
      setCategories(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load categories.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    try {
      await inventoryApi.createCategory(data);
      setSuccess(`Category "${data.name}" added successfully.`);
      setIsModalOpen(false);
      reset();
      fetchCategories();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create category.');
    }
  };

  const columns = [
    { header: 'Code', accessor: 'code', className: 'font-mono font-bold text-blue-600' },
    { header: 'Category Name', accessor: 'name', className: 'font-semibold text-slate-900' },
    {
      header: 'Description',
      accessor: 'description',
      className: 'text-slate-500 max-w-md',
      render: (row) => row.description || '—',
    },
    {
      header: 'Products',
      accessor: 'product_count',
      className: 'font-mono text-xs text-slate-600',
    },
    {
      header: 'Created Date',
      render: (row) => (row.created_at ? new Date(row.created_at).toLocaleDateString() : '—'),
      className: 'text-xs text-slate-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Product Categories</h2>
          <p className="text-xs text-slate-500">
            Hierarchical grouping of materials and finished goods collections
          </p>
        </div>
        {(isInventoryStaff || isManager || isAdmin) && (
          <button
            onClick={() => {
              reset();
              setIsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Category
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={categories}
        loading={loading}
        pagination={true}
        pageSize={10}
        searchPlaceholder="Search category name, code or description..."
        searchKeys={['name', 'code', 'description']}
      />

      {/* Add Category Modal */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Create Category">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Category Code *
              </label>
              <input
                type="text"
                {...register('code')}
                placeholder="e.g. TIM"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {errors.code && <p className="text-xs text-rose-600 mt-1">{errors.code.message}</p>}
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Category Name *
              </label>
              <input
                type="text"
                {...register('name')}
                placeholder="e.g. Timber & Lumber"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name.message}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Description
            </label>
            <textarea
              rows="3"
              {...register('description')}
              placeholder="Detailed description of goods grouped under this category"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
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
              {isSubmitting ? 'Creating...' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default CategoriesPage;

