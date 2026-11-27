import React from 'react';
import { Check } from 'lucide-react';

/**
 * Compact visual workflow progress bar for orders.
 * steps: [{ key: 'DRAFT', label: 'Draft' }, ...]
 * currentStatus: string (e.g. 'APPROVED')
 */
export const OrderStepper = ({ steps, currentStatus }) => {
  const normalized = (currentStatus || '').toUpperCase();
  // Map intermediate statuses cleanly
  const aliasMap = {
    PARTIALLY_RECEIVED: 'APPROVED',
    PROCESSING: 'CONFIRMED',
    RELEASED: 'IN_PROGRESS',
    CANCELLED: 'DRAFT',
  };
  const effectiveStatus = aliasMap[normalized] || normalized;
  const isPartial = normalized === 'PARTIALLY_RECEIVED' || normalized === 'PROCESSING';
  const activeIndex = Math.max(
    0,
    steps.findIndex((s) => s.key === effectiveStatus)
  );

  if (normalized === 'CANCELLED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
        Cancelled
      </span>
    );
  }

  return (
    <div className="flex items-center gap-1">
      {steps.map((step, idx) => {
        const isDone = idx < activeIndex || (idx === activeIndex && idx === steps.length - 1);
        const isCurrent = idx === activeIndex && idx < steps.length - 1;

        return (
          <React.Fragment key={step.key}>
            <div
              title={step.label}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                isDone
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : isCurrent
                  ? 'bg-blue-50 text-blue-700 border-blue-300 ring-1 ring-blue-200'
                  : 'bg-slate-50 text-slate-400 border-slate-200'
              }`}
            >
              {isDone && <Check className="w-2.5 h-2.5" />}
              <span>{step.label}{isCurrent && isPartial ? ' (Partial)' : ''}</span>
            </div>
            {idx < steps.length - 1 && (
              <span
                className={`w-2.5 h-0.5 rounded ${
                  idx < activeIndex ? 'bg-emerald-400' : 'bg-slate-200'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

export default OrderStepper;
