import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ArrowRight, Boxes, ShoppingCart, FileSpreadsheet, Users, LayoutDashboard } from 'lucide-react';
import { inventoryApi } from '../../api/inventory';
import { salesApi } from '../../api/sales';
import { procurementApi } from '../../api/procurement';
import { useAuth } from '../../context/AuthContext';

export const CommandSearch = () => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const { isAdmin, isManager, isInventoryStaff, isPurchaseStaff, isProductionStaff, isSalesStaff } = useAuth();

  const quickPages = [
    { label: 'Dashboard Overview', to: '/dashboard', icon: LayoutDashboard, visible: true },
    { label: 'Inventory & Live Stock', to: '/inventory', icon: Boxes, visible: isInventoryStaff || isManager || isAdmin },
    { label: 'Purchase Orders & Suppliers', to: '/purchase-orders', icon: FileSpreadsheet, visible: isPurchaseStaff || isInventoryStaff || isManager || isAdmin },
    { label: 'Production & Work Orders', to: '/production-orders', icon: Boxes, visible: isProductionStaff || isManager || isAdmin },
    { label: 'Sales Orders & Invoices', to: '/sales-orders', icon: ShoppingCart, visible: isSalesStaff || isManager || isAdmin },
    { label: 'Finance & Profit/Loss', to: '/reports', icon: FileSpreadsheet, visible: isSalesStaff || isManager || isAdmin },
  ].filter((p) => p.visible);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [open]);

  // Debounced live search across modules
  useEffect(() => {
    if (!open || !query.trim()) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const q = query.trim();
        const [prodRes, soRes, poRes, custRes] = await Promise.allSettled([
          inventoryApi.getProducts({ search: q }),
          salesApi.getOrders({ search: q }),
          procurementApi.getPurchaseOrders({ search: q }),
          salesApi.getCustomers({ search: q }),
        ]);

        const combined = [];
        if (prodRes.status === 'fulfilled') {
          (prodRes.value.data?.results || []).slice(0, 4).forEach((p) =>
            combined.push({
              id: `prod-${p.id}`,
              title: `${p.sku} — ${p.name}`,
              subtitle: `Product • ${p.type === 'RAW_MATERIAL' ? 'Raw Material' : 'Finished Good'}`,
              to: '/products',
              icon: Boxes,
            })
          );
        }
        if (soRes.status === 'fulfilled') {
          (soRes.value.data?.results || []).slice(0, 4).forEach((so) =>
            combined.push({
              id: `so-${so.id}`,
              title: `${so.so_number} — ${so.customer_name || 'Customer'}`,
              subtitle: `Sales Order • ${so.status}`,
              to: '/sales-orders',
              icon: ShoppingCart,
            })
          );
        }
        if (poRes.status === 'fulfilled') {
          (poRes.value.data?.results || []).slice(0, 4).forEach((po) =>
            combined.push({
              id: `po-${po.id}`,
              title: `${po.po_number} — ${po.supplier_name || 'Supplier'}`,
              subtitle: `Purchase Order • ${po.status}`,
              to: '/purchase-orders',
              icon: FileSpreadsheet,
            })
          );
        }
        if (custRes.status === 'fulfilled') {
          (custRes.value.data?.results || []).slice(0, 3).forEach((c) =>
            combined.push({
              id: `cust-${c.id}`,
              title: `${c.customer_code} — ${c.name}`,
              subtitle: `Customer • ${c.phone || c.email}`,
              to: '/customers',
              icon: Users,
            })
          );
        }

        setResults(combined);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query, open]);

  const handleSelect = (to) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-xl transition-colors"
      >
        <Search className="w-3.5 h-3.5 text-slate-400" />
        <span>Quick Search...</span>
        <kbd className="ml-2 px-1.5 py-0.5 text-[10px] font-semibold bg-white border border-slate-200 rounded text-slate-500">
          Ctrl K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products, SKUs, PO#, SO#, or customers..."
                className="flex-1 text-sm text-slate-800 placeholder-slate-400 outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {loading && (
                <p className="text-xs text-slate-400 text-center py-6">Searching ERP records...</p>
              )}

              {!loading && query.trim() && results.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">
                  No matching records found for "{query}".
                </p>
              )}

              {!loading && results.length > 0 && (
                <div className="space-y-1">
                  {results.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item.to)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-blue-50 text-left transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0" />
                          <div className="truncate">
                            <p className="text-xs font-semibold text-slate-800 truncate">{item.title}</p>
                            <p className="text-[11px] text-slate-500">{item.subtitle}</p>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}

              {!query.trim() && (
                <div className="space-y-1">
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Quick Jump
                  </p>
                  {quickPages.map((p) => {
                    const Icon = p.icon;
                    return (
                      <button
                        key={p.to}
                        type="button"
                        onClick={() => handleSelect(p.to)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-slate-50 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4 text-slate-400" />
                          <span className="text-xs font-medium text-slate-700">{p.label}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default CommandSearch;
