import React, { Suspense, useState, useEffect } from 'react';
import LoadingSpinner from './LoadingSpinner';

export const TabbedWorkspace = ({ title, subtitle, tabs, defaultTab }) => {
  const visibleTabs = tabs.filter((t) => t.visible !== false);
  const [activeKey, setActiveKey] = useState(defaultTab || visibleTabs[0]?.key);

  useEffect(() => {
    if (defaultTab && visibleTabs.some((t) => t.key === defaultTab)) {
      setActiveKey(defaultTab);
    }
  }, [defaultTab]);

  const activeTab = visibleTabs.find((t) => t.key === activeKey) || visibleTabs[0];
  const ActiveComponent = activeTab?.component;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>

        {/* Clean Minimal Pill Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.key === activeTab?.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveKey(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-white text-blue-600 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5" />}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Suspense
        fallback={
          <div className="flex items-center justify-center py-16">
            <LoadingSpinner size="lg" />
          </div>
        }
      >
        {ActiveComponent && <ActiveComponent />}
      </Suspense>
    </div>
  );
};

export default TabbedWorkspace;
