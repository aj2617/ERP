import React, { useState } from 'react';
import { Search, ChevronLeft, ChevronRight, AlertCircle, Inbox, Download } from 'lucide-react';
import LoadingSpinner from './LoadingSpinner';
import { exportToCSV } from '../../utils/businessTools';

export const DataTable = ({
  columns,
  data = [],
  keyField = 'id',
  loading = false,
  error = null,
  onRetry = null,
  searchable = true,
  searchPlaceholder = 'Search records...',
  searchValue = null,
  onSearchChange = null,
  searchKeys = [],
  emptyMessage = 'No records found matching criteria.',
  emptyTitle = 'No Records',
  actions = null,
  headerAction = null,
  filterComponent = null,
  exportFilename = 'erp_export',
  exportable = true,
  // Server-side / Client-side pagination
  pagination = false,
  page = 1,
  pageSize = 10,
  totalCount = null,
  onPageChange = null,
}) => {
  const [localSearch, setLocalSearch] = useState('');
  const [localPage, setLocalPage] = useState(1);

  const activeSearch = searchValue !== null ? searchValue : localSearch;

  // Filter client-side if server pagination/filtering not active
  let displayData = data;
  if (searchValue === null && localSearch && searchKeys.length > 0) {
    const term = localSearch.toLowerCase();
    displayData = data.filter((item) =>
      searchKeys.some((k) => {
        const val = item[k];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(term);
      })
    );
  }

  // Client-side pagination if server onPageChange is not provided
  let paginatedData = displayData;
  let computedTotalPages = 1;
  const activePage = onPageChange ? page : localPage;
  const count = totalCount !== null ? totalCount : displayData.length;

  if (pagination) {
    computedTotalPages = Math.max(1, Math.ceil(count / pageSize));
    if (!onPageChange) {
      const startIndex = (localPage - 1) * pageSize;
      paginatedData = displayData.slice(startIndex, startIndex + pageSize);
    }
  }

  const handleSearch = (e) => {
    const val = e.target.value;
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setLocalSearch(val);
      setLocalPage(1);
    }
  };

  const handleNextPage = () => {
    if (activePage < computedTotalPages) {
      if (onPageChange) onPageChange(activePage + 1);
      else setLocalPage(activePage + 1);
    }
  };

  const handlePrevPage = () => {
    if (activePage > 1) {
      if (onPageChange) onPageChange(activePage - 1);
      else setLocalPage(activePage - 1);
    }
  };

  const handleExportCSV = () => {
    const exportCols = columns.filter((c) => c.accessor || c.csvValue);
    const headers = exportCols.map((c) => c.header);
    const rows = displayData.map((row) =>
      exportCols.map((c) => {
        if (typeof c.csvValue === 'function') return c.csvValue(row);
        if (c.accessor) return row[c.accessor] ?? '';
        return '';
      })
    );
    exportToCSV(exportFilename, headers, rows);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col">
      {/* Header Toolbar */}
      {(searchable || headerAction || filterComponent || exportable) && (
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 w-full sm:w-auto flex-1">
            {searchable && (
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={searchPlaceholder}
                  value={activeSearch}
                  onChange={handleSearch}
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors shadow-2xs"
                />
              </div>
            )}
            {filterComponent}
          </div>
          <div className="w-full sm:w-auto flex items-center justify-end gap-2 shrink-0">
            {exportable && displayData.length > 0 && (
              <button
                type="button"
                onClick={handleExportCSV}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors shadow-2xs"
                title="Download Excel / CSV"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Export CSV</span>
              </button>
            )}
            {headerAction}
          </div>
        </div>
      )}

      {/* Main Table Content */}
      <div className="overflow-x-auto relative min-h-[160px]">
        {loading && (
          <div className="absolute inset-0 bg-white/70 backdrop-blur-2xs flex items-center justify-center z-10">
            <LoadingSpinner size="md" />
          </div>
        )}

        {error ? (
          <div className="p-8 text-center flex flex-col items-center justify-center text-rose-600">
            <AlertCircle className="w-10 h-10 mb-2" />
            <p className="font-semibold text-sm">Failed to load data</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">{String(error)}</p>
            {onRetry && (
              <button
                onClick={onRetry}
                className="mt-3 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-lg border border-rose-200 transition-colors"
              >
                Retry Request
              </button>
            )}
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] font-semibold tracking-wider border-b border-slate-200">
              <tr>
                {columns.map((col, idx) => (
                  <th key={idx} className={`px-4 py-3.5 ${col.className || ''}`}>
                    {col.header}
                  </th>
                ))}
                {actions && <th className="px-4 py-3.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedData.length === 0 && !loading ? (
                <tr>
                  <td colSpan={columns.length + (actions ? 1 : 0)} className="px-4 py-12 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Inbox className="w-10 h-10 mb-2 stroke-1" />
                      <p className="font-semibold text-slate-700 text-sm">{emptyTitle}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{emptyMessage}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedData.map((row, rowIdx) => (
                  <tr
                    key={row[keyField] || rowIdx}
                    className="hover:bg-slate-50/75 transition-colors group"
                  >
                    {columns.map((col, idx) => (
                      <td key={idx} className={`px-4 py-3 text-slate-700 ${col.className || ''}`}>
                        {col.render ? col.render(row) : row[col.accessor]}
                      </td>
                    ))}
                    {actions && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {actions(row)}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      {pagination && (
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex flex-col sm:flex-row justify-between items-center gap-2">
          <span>
            Showing <strong className="text-slate-800">{paginatedData.length}</strong> of{' '}
            <strong className="text-slate-800">{count}</strong> total records
          </span>
          <div className="flex items-center gap-2">
            <span className="mr-2">
              Page <strong className="text-slate-800">{activePage}</strong> of{' '}
              <strong className="text-slate-800">{computedTotalPages}</strong>
            </span>
            <button
              onClick={handlePrevPage}
              disabled={activePage <= 1 || loading}
              className="p-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              title="Previous Page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={handleNextPage}
              disabled={activePage >= computedTotalPages || loading}
              className="p-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              title="Next Page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataTable;
