import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, History, Send } from 'lucide-react';
import api, { extractError } from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

export default function MissingDocumentsPage() {
  const { isRole } = useAuth();
  const canManage = isRole('admin', 'iqac_coordinator');

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyItem, setHistoryItem] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/missing-documents');
      setItems(res.data || []);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sendReminder = async (record) => {
    setError('');
    setNotice('');
    try {
      const res = await api.post(`/missing-documents/${record.id}/remind`, {});
      if (res.data.sent) {
        setNotice(`WhatsApp reminder sent to ${record.faculty_name}.`);
      } else {
        setNotice(`Reminder logged (WhatsApp status: ${res.data.status}). ${res.data.error || ''}`);
      }
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const markResolved = async (record) => {
    setError('');
    try {
      await api.put(`/missing-documents/${record.id}`, { follow_up_status: 'resolved' });
      setNotice(`Marked ${record.activity_name} as resolved.`);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        Track incomplete evidence submissions based on configurable institutional activity rules.
      </p>

      {notice && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="panel overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState title="No missing documents" description="All tracked activities have complete documentation." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">Activity</th>
                  <th className="table-header">Department</th>
                  <th className="table-header">Faculty</th>
                  <th className="table-header">Missing Document Types</th>
                  <th className="table-header">Status</th>
                  <th className="table-header text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="table-cell">
                      <div className="font-medium text-slate-900">{m.activity_name}</div>
                      <div className="font-mono text-xs text-slate-500">{m.evidence_code}</div>
                    </td>
                    <td className="table-cell">{m.department_name || '-'}</td>
                    <td className="table-cell">
                      <div>{m.faculty_name || '-'}</div>
                      <div className="text-xs text-slate-500">{m.faculty_whatsapp || ''}</div>
                    </td>
                    <td className="table-cell text-xs">
                      {(m.missing_document_types || []).length === 0
                        ? 'None (Resolved)'
                        : m.missing_document_types
                            .map((d) => d.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()))
                            .join(', ')}
                    </td>
                    <td className="table-cell">
                      <StatusBadge status={m.follow_up_status} />
                    </td>
                    <td className="table-cell text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setHistoryItem(m)}
                          className="btn-secondary px-2.5 py-1 text-xs"
                          title="Reminder History"
                        >
                          <History className="h-3.5 w-3.5" /> ({(m.reminder_history || []).length})
                        </button>
                        {canManage && m.follow_up_status !== 'resolved' && (
                          <>
                            <button
                              type="button"
                              onClick={() => sendReminder(m)}
                              className="btn-primary px-2.5 py-1 text-xs"
                            >
                              <Send className="h-3.5 w-3.5" /> Remind
                            </button>
                            <button
                              type="button"
                              onClick={() => markResolved(m)}
                              className="btn-secondary px-2.5 py-1 text-xs"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Received
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(historyItem)}
        onClose={() => setHistoryItem(null)}
        title={`Reminder History — ${historyItem?.activity_name || ''}`}
      >
        {(historyItem?.reminder_history || []).length === 0 ? (
          <p className="text-sm text-slate-500">No reminders have been sent yet.</p>
        ) : (
          <div className="space-y-3">
            {historyItem.reminder_history.map((h, i) => (
              <div key={i} className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex items-center justify-between font-semibold text-slate-800">
                  <span>By {h.sent_by || 'System'} • {h.channel}</span>
                  <StatusBadge status={h.status} />
                </div>
                <p className="mt-1 whitespace-pre-wrap text-slate-600">{h.message}</p>
                {h.error && <p className="mt-1 text-red-600">Error: {h.error}</p>}
                <p className="mt-1 text-[11px] text-slate-400">
                  {h.sent_at ? new Date(h.sent_at).toLocaleString() : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
