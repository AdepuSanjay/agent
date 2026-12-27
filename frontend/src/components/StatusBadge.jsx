import React from 'react';

const STATUS_STYLES = {
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-blue-50 text-blue-700 border-blue-200',
  queued: 'bg-slate-100 text-slate-700 border-slate-200',
  processing: 'bg-sky-50 text-sky-700 border-sky-200',
  reminder_sent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  correction_requested: 'bg-amber-50 text-amber-800 border-amber-200',
  needs_manual_review: 'bg-amber-50 text-amber-800 border-amber-200',
  overdue: 'bg-red-50 text-red-700 border-red-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
};

export default function StatusBadge({ status }) {
  const key = (status || 'pending').toLowerCase();
  const label = key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const classes = STATUS_STYLES[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${classes}`}>
      {label}
    </span>
  );
}
