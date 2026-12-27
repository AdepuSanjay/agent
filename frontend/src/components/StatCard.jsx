import React from 'react';

export default function StatCard({ label, value, sublabel, icon: Icon, accent = 'text-navy-800 bg-navy-50' }) {
  return (
    <div className="panel flex items-start justify-between p-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-1.5 text-2xl font-semibold text-slate-900">{value}</p>
        {sublabel && <p className="mt-1 text-xs text-slate-500">{sublabel}</p>}
      </div>
      {Icon && (
        <div className={`rounded-md p-2 ${accent}`}>
          <Icon className="h-5 w-5" />
        </div>
      )}
    </div>
  );
}
