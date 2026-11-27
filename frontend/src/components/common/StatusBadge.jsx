import React from 'react';

const STATUS_CONFIGS = {
  // Production order statuses
  PLANNED: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  RELEASED: { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200' },
  IN_PROGRESS: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  QUALITY_CHECK: { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200' },
  COMPLETED: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  CANCELLED: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },

  // Procurement / PO / GRN statuses
  DRAFT: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300' },
  SUBMITTED: { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  APPROVED: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
  PARTIALLY_RECEIVED: { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200' },
  PARTIAL: { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200' },
  RECEIVED: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  VERIFIED: { bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200' },

  // Sales order / delivery statuses
  CONFIRMED: { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  PROCESSING: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  DELIVERED: { bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200' },
  DISPATCHED: { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  INVOICED: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
  RETURNED: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },

  // QC check results
  PASSED: { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200' },
  FAILED: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  PARTIALLY_PASSED: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },

  // Payment / finance statuses
  PAID: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  PARTIALLY_PAID: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  UNPAID: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
  OVERDUE: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  PENDING: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200' },
  REJECTED: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },

  // Active flags
  ACTIVE: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  INACTIVE: { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-300' },

  // Roles
  ADMIN: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
  MANAGER: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
  'INVENTORY STAFF': { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  'PURCHASE STAFF': { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  'PRODUCTION STAFF': { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200' },
  'SALES STAFF': { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },

  // Product types
  RAW_MATERIAL: { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  WORK_IN_PROGRESS: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  FINISHED_GOOD: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  FINISHED_GOODS: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },

  // Warehouse types
  RAW_MATERIALS: { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  SCRAP: { bg: 'bg-stone-100', text: 'text-stone-700', border: 'border-stone-300' },
  GENERAL: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300' },

  // Stock transaction types
  PURCHASE_RECEIPT: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  PRODUCTION_ISSUE: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  PRODUCTION_RECEIPT: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  SALES_DISPATCH: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
  ADJUSTMENT_IN: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  ADJUSTMENT_OUT: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },

  // Expense categories
  UTILITY: { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  RENT: { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200' },
  MAINTENANCE: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  SALARY: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  LOGISTICS: { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200' },
};

export const StatusBadge = ({ status, label }) => {
  const normalized = (status || '').toUpperCase().replace(/\s+/g, '_');
  const config = STATUS_CONFIGS[normalized] || {
    bg: 'bg-slate-100',
    text: 'text-slate-600',
    border: 'border-slate-200',
  };

  const displayLabel = label || status?.replace(/_/g, ' ') || 'Unknown';

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${config.bg} ${config.text} ${config.border}`}
    >
      <span className="w-1.5 h-1.5 rounded-full mr-1.5 bg-current opacity-70"></span>
      {displayLabel}
    </span>
  );
};

export default StatusBadge;

