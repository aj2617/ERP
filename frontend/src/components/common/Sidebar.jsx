import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard,
  Boxes,
  Truck,
  Factory,
  ShoppingCart,
  DollarSign,
  Settings,
  X,
} from 'lucide-react';

export const Sidebar = ({ isOpen, onClose }) => {
  const { isAdmin, isManager, isInventoryStaff, isPurchaseStaff, isProductionStaff, isSalesStaff } =
    useAuth();

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: true },
    {
      to: '/inventory',
      label: 'Inventory',
      icon: Boxes,
      visible: isInventoryStaff || isManager || isAdmin,
    },
    {
      to: '/purchase-orders',
      label: 'Purchasing',
      icon: Truck,
      visible: isPurchaseStaff || isInventoryStaff || isManager || isAdmin,
    },
    {
      to: '/production-orders',
      label: 'Production',
      icon: Factory,
      visible: isProductionStaff || isManager || isAdmin,
    },
    {
      to: '/sales-orders',
      label: 'Sales',
      icon: ShoppingCart,
      visible: isSalesStaff || isManager || isAdmin,
    },
    {
      to: '/reports',
      label: 'Finance',
      icon: DollarSign,
      visible: isSalesStaff || isManager || isAdmin,
    },
    { to: '/settings', label: 'Settings & Team', icon: Settings, visible: true },
  ];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-2xs z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed lg:static top-0 bottom-0 left-0 z-50 w-56 bg-slate-900 text-slate-300 flex flex-col shrink-0 transform transition-transform duration-200 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } border-r border-slate-800`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <span className="text-xs font-bold tracking-wider text-slate-400 uppercase">
            Menu
          </span>
          {onClose && (
            <button
              onClick={onClose}
              className="lg:hidden p-1 text-slate-400 hover:text-white rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => onClose && onClose()}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
        </nav>

        <div className="p-3 border-t border-slate-800 text-[11px] text-slate-500 text-center">
          Smart ERP • Minimal Edition
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
