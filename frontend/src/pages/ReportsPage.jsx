import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import api, { extractError } from '../api/client';
import LoadingSpinner from '../components/LoadingSpinner';

const REPORT_TYPES = [
  { value: 'overall', label: 'Overall Evidence Report' },
  { value: 'department', label: 'Department-Wise Progress' },
  { value: 'criteria', label: 'Criteria-Wise Coverage' },
  { value: 'approved', label: 'Approved Evidence Report' },
  { value: 'missing', label: 'Missing Evidence Report' },
];

export default function ReportsPage() {
  const [reportType, setReportType] = useState('overall');
  const [academicYear, setAcademicYear] = useState('');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { report_type: reportType };
      if (academicYear) params.academic_year = academicYear;
      const res = await api.get('/reports/summary', { params });
      setPreview(res.data);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, [reportType, academicYear]);

  useEffect(() => {
    load();
  }, [load]);

  const exportFile = async (format) => {
    try {
      const params = { report_type: reportType, format };
      if (academicYear) params.academic_year = academicYear;
      const res = await api.get('/reports/export', { params, responseType: 'blob' });
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `accreditation_${reportType}_report.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractError(err, 'Report export failed.'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end justify-between gap-4 p-4">
        <div className="flex flex-wrap gap-3">
          <div>
            <label className="label-text">Report Type</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="input-field min-w-[230px]"
            >
              {REPORT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Academic Year (Optional)</label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="e.g. 2026-2027"
              className="input-field w-40"
            />
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => exportFile('excel')} className="btn-secondary">
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Export Excel
          </button>
          <button type="button" onClick={() => exportFile('pdf')} className="btn-primary">
            <FileText className="h-4 w-4" />
            Export PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            {preview?.title || 'Report Preview'}
          </h2>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <Download className="h-3.5 w-3.5" /> {preview?.row_count ?? 0} row(s)
          </span>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : (preview?.rows || []).length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            No matching data for the selected report filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {(preview?.headers || []).map((h) => (
                    <th key={h} className="table-header whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(preview?.rows || []).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="table-cell whitespace-nowrap text-xs">
                        {cell ?? '-'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
