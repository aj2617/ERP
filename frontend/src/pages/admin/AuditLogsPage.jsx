import React, { useEffect, useState } from 'react';
import { accountsApi } from '../../api/accounts';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Alert from '../../components/common/Alert';
import { ShieldCheck } from 'lucide-react';

export const AuditLogsPage = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchLogs = async () => {
      setLoading(true);
      try {
        const res = await accountsApi.getAuditLogs();
        setLogs(res.data?.results || res.data || []);
      } catch (err) {
        setError('Failed to load system audit trails.');
      } finally {
        setLoading(false);
      }
    };
    fetchLogs();
  }, []);

  const columns = [
    {
      header: 'Timestamp',
      render: (row) => new Date(row.created_at).toLocaleString(),
      className: 'text-xs text-slate-500 whitespace-nowrap',
    },
    { header: 'User', accessor: 'employee_username', className: 'font-semibold text-xs' },
    {
      header: 'Module',
      accessor: 'module',
      className: 'text-xs font-medium text-slate-700',
    },
    {
      header: 'Action',
      render: (row) => <StatusBadge status={row.action} />,
    },
    {
      header: 'Entity',
      render: (row) => `${row.entity_name || ''} #${row.entity_id || ''}`,
      className: 'text-xs text-slate-600',
    },
    { header: 'IP Address', accessor: 'ip_address', className: 'font-mono text-xs text-slate-600' },
    {
      header: 'Audit Details',
      render: (row) => {
        const detail = row.description || '';
        const snapshot = row.payload_snapshot;
        const text =
          typeof snapshot === 'object' && snapshot !== null
            ? `${detail} ${JSON.stringify(snapshot)}`
            : String(detail);
        return (
          <pre className="text-[11px] font-mono text-slate-600 max-w-md truncate">{text}</pre>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Security & Action Audit Logs</h2>
        <p className="text-sm text-slate-500">
          Immutable audit trails of critical business events, user authentications, and state transitions
        </p>
      </div>

      {error && <Alert type="error" message={error} />}

      {loading ? (
        <LoadingSpinner size="lg" className="py-16" />
      ) : (
        <DataTable
          columns={columns}
          data={logs}
          searchPlaceholder="Search audit trails by action, user or IP..."
          searchKeys={['action', 'employee_username', 'ip_address', 'module']}
        />
      )}
    </div>
  );
};

export default AuditLogsPage;

