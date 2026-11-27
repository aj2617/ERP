import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { inventoryApi } from '../../api/inventory';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Alert from '../../components/common/Alert';
import { formatBDT } from '../../utils/businessTools';
import { Plus, Boxes, Pencil, Trash2 } from 'lucide-react';

const productSchema = z.object({
  sku: z.string().min(2, 'SKU code is required'),
  name: z.string().min(2, 'Product name is required'),
  // `Product.category` is a non-nullable FK, so a category must be chosen.
  category: z.string().min(1, 'Category is required'),
  product_type: z.enum(['RAW_MATERIAL', 'WORK_IN_PROGRESS', 'FINISHED_GOOD']),
  unit_of_measure: z.string().min(1, 'Unit of measure is required'),
  unit_cost: z.coerce.number().min(0, 'Unit cost must be at least 0'),
  unit_price: z.coerce.number().min(0, 'Selling price must be at least 0'),
  min_stock_level: z.coerce.number().min(0, 'Minimum stock level must be positive'),
});

export const ProductsPage = () => {
  const { isInventoryStaff, isManager, isAdmin } = useAuth();
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [deletingProduct, setDeletingProduct] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(productSchema),
    defaultValues: {
      product_type: 'RAW_MATERIAL',
      unit_of_measure: 'PCS',
      unit_cost: 0,
      min_stock_level: 10,
    },
  });

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        inventoryApi.getProducts(),
        inventoryApi.getCategories(),
      ]);
      setProducts(prodRes.data?.results || prodRes.data || []);
      setCategories(catRes.data?.results || catRes.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load product catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const openCreateModal = () => {
    setEditingProduct(null);
    reset({
      sku: '',
      name: '',
      category: categories[0]?.id ? String(categories[0].id) : '',
      product_type: 'RAW_MATERIAL',
      unit_of_measure: 'PCS',
      unit_cost: 0,
      unit_price: 0,
      min_stock_level: 10,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (prod) => {
    setEditingProduct(prod);
    reset({
      sku: prod.sku,
      name: prod.name,
      category: String(prod.category),
      product_type: prod.type,
      unit_of_measure: prod.unit_of_measure,
      unit_cost: Number(prod.unit_cost || 0),
      unit_price: Number(prod.unit_price || 0),
      min_stock_level: Number(prod.minimum_stock_level || 0),
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    const payload = {
      sku: data.sku,
      name: data.name,
      category: data.category,
      type: data.product_type,
      unit_of_measure: data.unit_of_measure,
      unit_cost: data.unit_cost,
      unit_price: data.unit_price,
      minimum_stock_level: data.min_stock_level,
      reorder_quantity: data.min_stock_level,
      ...(editingProduct ? {} : { is_active: true }),
    };

    try {
      if (editingProduct) {
        await inventoryApi.updateProduct(editingProduct.id, payload);
        setSuccess(`Product ${data.sku} updated successfully.`);
        toast.success(`Product ${data.sku} updated!`);
      } else {
        await inventoryApi.createProduct(payload);
        setSuccess(`Product ${data.sku} (${data.name}) created successfully.`);
        toast.success(`Product ${data.sku} created!`);
      }
      setIsModalOpen(false);
      setEditingProduct(null);
      reset();
      fetchProducts();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to save product.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingProduct) return;
    setDeleting(true);
    try {
      await inventoryApi.deleteProduct(deletingProduct.id);
      toast.success(`Product ${deletingProduct.sku} deleted.`);
      setDeletingProduct(null);
      fetchProducts();
    } catch (err) {
      const msg = extractApiError(err, 'Cannot delete product with linked stock or orders.');
      setError(msg);
      toast.error(msg);
      setDeletingProduct(null);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    { header: 'SKU', accessor: 'sku', className: 'font-mono font-bold text-blue-600' },
    { header: 'Product Name', accessor: 'name', className: 'font-semibold' },
    {
      header: 'Category',
      render: (row) => row.category_name || row.category || '—',
    },
    {
      header: 'Classification',
      render: (row) => <StatusBadge status={row.type} />,
    },
    { header: 'UOM', accessor: 'unit_of_measure', className: 'font-mono text-xs' },
    {
      header: 'Unit Cost',
      render: (row) => formatBDT(row.unit_cost),
      csvValue: (row) => row.unit_cost || 0,
      className: 'font-mono font-medium',
    },
    {
      header: 'Selling Price',
      render: (row) => (Number(row.unit_price || 0) > 0 ? formatBDT(row.unit_price) : '—'),
      csvValue: (row) => row.unit_price || 0,
      className: 'font-mono font-semibold text-emerald-700',
    },
    {
      header: 'Min Buffer',
      render: (row) => Number(row.minimum_stock_level || 0).toLocaleString(),
    },
    {
      header: 'Total Stock',
      render: (row) => (
        <span className="font-bold text-slate-800">
          {Number(row.total_stock || 0).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Products Catalog</h2>
          <p className="text-xs text-slate-500">
            Raw materials, sub-assemblies, and manufactured furniture items
          </p>
        </div>
        {(isInventoryStaff || isManager || isAdmin) && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={products}
        loading={loading}
        pagination={true}
        pageSize={10}
        exportFilename="products_catalog"
        searchPlaceholder="Search product by name or SKU..."
        searchKeys={['sku', 'name', 'category_name']}
        actions={
          (isInventoryStaff || isManager || isAdmin)
            ? (row) => (
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md border border-slate-200"
                    title="Edit Product"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingProduct(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-md border border-rose-200"
                    title="Delete Product"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )
            : null
        }
      />

      <ConfirmDialog
        isOpen={Boolean(deletingProduct)}
        onClose={() => setDeletingProduct(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Delete Product"
        message={`Delete "${deletingProduct?.name}" (${deletingProduct?.sku})? Products with existing stock or order history cannot be deleted.`}
        confirmLabel="Delete Product"
      />

      {/* Add Product Modal with Zod */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingProduct(null);
        }}
        title={editingProduct ? `Edit Product — ${editingProduct.sku}` : 'Create New Product'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                SKU Code *
              </label>
              <input
                type="text"
                {...register('sku')}
                placeholder="e.g. WD-OAK-001"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {errors.sku && <p className="text-xs text-rose-600 mt-1">{errors.sku.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Classification *
              </label>
              <select
                {...register('product_type')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="RAW_MATERIAL">Raw Material</option>
                <option value="WORK_IN_PROGRESS">Work In Progress</option>
                <option value="FINISHED_GOOD">Finished Good</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Product Name *
            </label>
            <input
              type="text"
              {...register('name')}
              placeholder="e.g. Solid Oak Planks 200cm"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
            />
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Category *
              </label>
              <select
                {...register('category')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="">-- Select Category --</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errors.category && <p className="text-xs text-rose-600 mt-1">{errors.category.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Unit of Measure *
              </label>
              <select
                {...register('unit_of_measure')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="PCS">Pieces (PCS)</option>
                <option value="SQFT">Square Feet (SQFT)</option>
                <option value="SHEET">Sheets (SHEET)</option>
                <option value="SET">Sets (SET)</option>
                <option value="LITER">Liters (LITER)</option>
                <option value="KG">Kilograms (KG)</option>
                <option value="MTR">Meters (MTR)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Unit Cost (৳) *
              </label>
              <input
                type="number"
                step="0.01"
                {...register('unit_cost')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.unit_cost && <p className="text-xs text-rose-600 mt-1">{errors.unit_cost.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Selling Price (৳) *
              </label>
              <input
                type="number"
                step="0.01"
                {...register('unit_price')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.unit_price && <p className="text-xs text-rose-600 mt-1">{errors.unit_price.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Min Safety Buffer *
              </label>
              <input
                type="number"
                step="0.01"
                {...register('min_stock_level')}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
              {errors.min_stock_level && (
                <p className="text-xs text-rose-600 mt-1">{errors.min_stock_level.message}</p>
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
              {isSubmitting ? 'Saving...' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ProductsPage;

