import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Eye, XCircle } from 'lucide-react';
import api, { extractError } from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

export default function ApprovalsPage() {
  const { isRole } = useAuth();
  const canReview = isRole('admin', 'iqac_coordinator');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/approvals/pending');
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

  const submitDecision = async (action) => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/approvals/${selected.id}/decision`, {
        action,
        reviewer_remarks: remarks,
      });
      setSelected(null);
      setRemarks('');
      load();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        {items.length} evidence submission(s) awaiting IQAC review and criteria verification.
      </p>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="panel overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            title="All caught up"
            description="There are no pending evidence submissions requiring approval."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">Evidence ID</th>
                  <th className="table-header">Activity</th>
                  <th className="table-header">Dept</th>
                  <th className="table-header">Suggested Criteria</th>
                  <th className="table-header">AI Confidence</th>
                  <th className="table-header">Status</th>
                  <th className="table-header text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="table-cell font-mono text-xs text-navy-800">{ev.evidence_code}</td>
                    <td className="table-cell">
                      <div className="font-medium text-slate-900">{ev.activity_name}</div>
                      <div className="text-xs text-slate-500">{ev.faculty_name || '-'}</div>
                    </td>
                    <td className="table-cell">{ev.department_code || '-'}</td>
                    <td className="table-cell text-xs">
                      {(ev.suggested_criteria || []).length > 0
                        ? ev.suggested_criteria.map((c) => `${c.framework} ${c.criterion}`).join(', ')
                        : 'Unclassified'}
                    </td>
                    <td className="table-cell text-xs font-medium">
                      {Math.round((ev.ai_confidence || 0) * 100)}%
                    </td>
                    <td className="table-cell">
                      <StatusBadge status={ev.approval_status} />
                    </td>
                    <td className="table-cell text-right">
                      <div className="flex justify-end gap-2">
                        <Link
                          to={`/evidence/${ev.id}`}
                          className="btn-secondary px-2.5 py-1 text-xs"
                        >
                          <Eye className="h-3.5 w-3.5" /> Inspect
                        </Link>
                        {canReview && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(ev);
                              setRemarks(ev.reviewer_remarks || '');
                            }}
                            className="btn-primary px-2.5 py-1 text-xs"
                          >
                            Review
                          </button>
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
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Review ${selected?.evidence_code || ''}`}
      >
        {selected && (
          <div className="space-y-4">
            <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="font-semibold text-slate-900">{selected.activity_name}</div>
              <div className="mt-1 text-xs text-slate-600">
                {selected.department_name} • Submitted by {selected.faculty_name}
              </div>
              <div className="mt-2 text-xs text-navy-800">
                Suggested:{' '}
                {(selected.suggested_criteria || [])
                  .map((c) => `${c.framework} ${c.criterion} (${Math.round(c.confidence * 100)}%)`)
                  .join(', ') || 'None'}
              </div>
            </div>
            <div>
              <label className="label-text">Reviewer Remarks</label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Enter approval remarks or correction details..."
                className="input-field"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision('correction_requested')}
                className="btn-secondary"
              >
                Request Corrections
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision('rejected')}
                className="btn-danger"
              >
                <XCircle className="h-4 w-4" /> Reject
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision('approved')}
                className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" /> Approve
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
