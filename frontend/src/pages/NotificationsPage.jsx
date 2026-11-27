import React, { useEffect, useState } from 'react';
import { financeApi } from '../api/finance';
import DataTable from '../components/common/DataTable';
import StatusBadge from '../components/common/StatusBadge';
import Alert from '../components/common/Alert';
import { Bell, CheckCheck, Check } from 'lucide-react';

export const NotificationsPage = () => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const res = await financeApi.getNotifications();
      setNotifications(res.data?.results || res.data || []);
      setError('');
    } catch (err) {
      setError('Failed to load system notifications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const handleMarkAsRead = async (id) => {
    setError('');
    try {
      await financeApi.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch {
      setError('Failed to mark notification as read.');
    }
  };

  const handleMarkAllRead = async () => {
    setError('');
    try {
      await financeApi.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setSuccess('All notifications marked as read.');
    } catch {
      setError('Failed to mark all notifications as read.');
    }
  };

  const columns = [
    {
      header: 'Timestamp',
      render: (row) => new Date(row.created_at).toLocaleString(),
      className: 'text-xs text-slate-500 whitespace-nowrap',
    },
    { header: 'Title / Event', accessor: 'title', className: 'font-semibold text-slate-800' },
    { header: 'Notification Message', accessor: 'message', className: 'text-xs text-slate-600 max-w-md' },
    {
      header: 'Status',
      render: (row) => (
        <StatusBadge
          status={row.is_read ? 'PASSED' : 'PENDING'}
          label={row.is_read ? 'Read' : 'Unread'}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">System Notifications</h2>
          <p className="text-xs text-slate-500">
            Real-time shop floor alerts, low stock warnings, order status changes, and approvals
          </p>
        </div>
        <button
          onClick={handleMarkAllRead}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold shadow-xs"
        >
          <CheckCheck className="w-4 h-4" /> Mark All as Read
        </button>
      </div>

      {error && <Alert type="error" message={error} />}
      {success && <Alert type="success" message={success} />}

      <DataTable
        columns={columns}
        data={notifications}
        loading={loading}
        pagination={true}
        pageSize={15}
        searchPlaceholder="Search notifications..."
        searchKeys={['title', 'message']}
        actions={(row) => (
          <div>
            {!row.is_read && (
              <button
                onClick={() => handleMarkAsRead(row.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200"
              >
                <Check className="w-3.5 h-3.5" /> Mark Read
              </button>
            )}
          </div>
        )}
      />
    </div>
  );
};

export default NotificationsPage;

