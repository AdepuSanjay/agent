import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import api, { extractError } from '../api/client';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

export default function EvidenceDetailPage() {
  const { id } = useParams();
  const { isRole } = useAuth();
  const canReview = isRole('admin', 'iqac_coordinator');

  const [evidence, setEvidence] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [remarks, setRemarks] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewMime, setPreviewMime] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/evidence/${id}`);
      setEvidence(res.data);
      setRemarks(res.data.reviewer_remarks || '');
    } catch (err) {
      setError(extractError(err, 'Could not load evidence record.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [load]);

  const handleDecision = async (action) => {
    setActionBusy(true);
    setMessage('');
    setError('');
    try {
      const res = await api.post(`/approvals/${id}/decision`, {
        action,
        reviewer_remarks: remarks,
      });
      setEvidence(res.data);
      setMessage(`Evidence marked as ${action.replace('_', ' ')}.`);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleReprocess = async () => {
    setActionBusy(true);
    setMessage('');
    try {
      await api.post(`/evidence/${id}/reprocess`);
      setMessage('AI reprocessing has been queued. Refresh shortly for updated metadata.');
      setTimeout(load, 1500);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setActionBusy(false);
    }
  };

  const openFile = async (doc, asDownload = false) => {
    try {
      const res = await api.get(`/evidence/${id}/files/${doc.doc_id}`, {
        params: { download: asDownload },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: doc.mime_type || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      if (asDownload) {
        const a = document.createElement('a');
        a.href = url;
        a.download = doc.filename || 'evidence_file';
        a.click();
        URL.revokeObjectURL(url);
      } else {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(url);
        setPreviewMime(doc.mime_type || '');
      }
    } catch (err) {
      setError(extractError(err, 'Failed to fetch document file.'));
    }
  };

  if (loading) return <LoadingSpinner />;
  if (!evidence) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'Evidence record not found.'}
        </div>
        <Link to="/evidence" className="btn-secondary">
          <ArrowLeft className="h-4 w-4" /> Back to Evidence
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/evidence" className="btn-secondary px-3 py-1.5 text-xs">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-navy-800">
                {evidence.evidence_code}
              </span>
              <StatusBadge status={evidence.approval_status} />
              <StatusBadge status={evidence.processing_status} />
            </div>
            <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
              {evidence.activity_name}
            </h2>
          </div>
        </div>
        {canReview && (
          <button type="button" onClick={handleReprocess} disabled={actionBusy} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Reprocess with AI
          </button>
        )}
      </div>

      {message && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left column */}
        <div className="space-y-5 lg:col-span-2">
          <div className="panel p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Extracted Evidence Metadata</h3>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Department</dt>
                <dd className="font-medium text-slate-800">{evidence.department_name || '-'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Academic Year</dt>
                <dd className="font-medium text-slate-800">{evidence.academic_year}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Event Type</dt>
                <dd className="font-medium text-slate-800">{evidence.event_type || 'Unknown'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Activity Date</dt>
                <dd className="font-medium text-slate-800">{evidence.activity_date || 'Unknown'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Faculty Submitter</dt>
                <dd className="font-medium text-slate-800">{evidence.faculty_name || '-'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Participant Count</dt>
                <dd className="font-medium text-slate-800">
                  {evidence.participant_count ?? 'Not extracted'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Submission Source</dt>
                <dd className="font-medium uppercase text-slate-800">{evidence.source}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">AI Confidence</dt>
                <dd className="font-medium text-slate-800">
                  {Math.round((evidence.ai_confidence || 0) * 100)}% ({evidence.ai_status || 'unknown'})
                </dd>
              </div>
            </dl>
            {evidence.ai_error && (
              <div className="mt-4 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <strong>AI Note:</strong> {evidence.ai_error}
              </div>
            )}
          </div>

          {/* Attached Files & Preview */}
          <div className="panel p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Attached Documents</h3>
            {(evidence.documents || []).length === 0 ? (
              <p className="text-sm text-slate-500">No physical files attached to this record.</p>
            ) : (
              <div className="space-y-2">
                {evidence.documents.map((doc) => (
                  <div
                    key={doc.doc_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2 text-sm">
                      <FileText className="h-4 w-4 text-navy-700" />
                      <div>
                        <div className="font-medium text-slate-800">{doc.filename}</div>
                        <div className="text-xs text-slate-500">
                          {doc.mime_type} • {(doc.size_bytes / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openFile(doc, false)}
                        className="btn-secondary px-2.5 py-1 text-xs"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => openFile(doc, true)}
                        className="btn-secondary px-2.5 py-1 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {previewUrl && (
              <div className="mt-4 overflow-hidden rounded border border-slate-200 bg-slate-100">
                {previewMime.startsWith('image/') ? (
                  <img src={previewUrl} alt="Evidence preview" className="mx-auto max-h-96 object-contain" />
                ) : previewMime === 'application/pdf' ? (
                  <iframe src={previewUrl} title="PDF Preview" className="h-96 w-full" />
                ) : (
                  <p className="p-4 text-sm text-slate-600">Preview unavailable for this file type. Use Download.</p>
                )}
              </div>
            )}
          </div>

          {evidence.extracted_text && (
            <div className="panel p-5">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">Extracted Text (OCR / PDF)</h3>
              <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs text-slate-700">
                {evidence.extracted_text}
              </pre>
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-5">
          <div className="panel p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Suggested Criteria</h3>
            {(evidence.suggested_criteria || []).length === 0 ? (
              <p className="text-xs text-slate-500">No criteria recommendations yet.</p>
            ) : (
              <div className="space-y-2.5">
                {evidence.suggested_criteria.map((c, idx) => (
                  <div key={idx} className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="flex items-center justify-between font-semibold text-navy-800">
                      <span>
                        {c.framework} Criterion {c.criterion}
                      </span>
                      <span>{Math.round((c.confidence || 0) * 100)}%</span>
                    </div>
                    {c.reason && <p className="mt-1 text-slate-600">{c.reason}</p>}
                    <p className="mt-1 text-[11px] font-medium text-slate-500">
                      {c.verified_by_reviewer ? 'Verified by IQAC Reviewer' : 'AI Suggested (Unverified)'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="panel p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Missing Documents
            </h3>
            {(evidence.missing_documents || []).length === 0 ? (
              <p className="text-xs text-emerald-700">No missing documents detected for configured rules.</p>
            ) : (
              <ul className="list-inside list-disc space-y-1 text-xs text-amber-800">
                {evidence.missing_documents.map((doc) => (
                  <li key={doc}>{doc.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</li>
                ))}
              </ul>
            )}
          </div>

          {canReview && (
            <div className="panel p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">IQAC Review Decision</h3>
              <label className="label-text">Reviewer Remarks</label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Add verification comments or correction instructions..."
                className="input-field"
              />
              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleDecision('approved')}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" /> Approve Evidence
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleDecision('correction_requested')}
                  className="btn-secondary w-full"
                >
                  Request Corrections
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleDecision('rejected')}
                  className="btn-danger w-full"
                >
                  <XCircle className="h-4 w-4" /> Reject Evidence
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
