import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, Plus, Search, Upload } from 'lucide-react';
import api, { extractError } from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';

export default function EvidencePage() {
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [facultyList, setFacultyList] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState({
    search: searchParams.get('search') || '',
    department_id: '',
    academic_year: '',
    framework: '',
    approval_status: '',
    page: 1,
  });
  const [meta, setMeta] = useState({ total: 0, total_pages: 1 });

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [files, setFiles] = useState([]);
  const [form, setForm] = useState({
    activity_name: '',
    activity_date: '',
    event_type: 'Workshop',
    department_id: '',
    academic_year: '2026-2027',
    faculty_id: '',
    document_types: 'event_circular,event_photos',
    caption: '',
  });

  const loadLookups = useCallback(async () => {
    try {
      const [deptRes, facRes, yrRes] = await Promise.all([
        api.get('/departments'),
        api.get('/faculty'),
        api.get('/settings/academic-years'),
      ]);
      setDepartments(deptRes.data || []);
      setFacultyList(facRes.data || []);
      setAcademicYears(yrRes.data || []);
      if ((deptRes.data || []).length > 0) {
        setForm((f) => ({ ...f, department_id: f.department_id || deptRes.data[0].id }));
      }
    } catch {
      // non-fatal
    }
  }, []);

  const loadEvidence = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: filters.page, page_size: 15 };
      if (filters.search) params.search = filters.search;
      if (filters.department_id) params.department_id = filters.department_id;
      if (filters.academic_year) params.academic_year = filters.academic_year;
      if (filters.framework) params.framework = filters.framework;
      if (filters.approval_status) params.approval_status = filters.approval_status;

      const res = await api.get('/evidence', { params });
      setItems(res.data.items || []);
      setMeta({ total: res.data.total || 0, total_pages: res.data.total_pages || 1 });
    } catch (err) {
      setError(extractError(err, 'Failed to fetch evidence records.'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    loadEvidence();
  }, [loadEvidence]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!files || files.length === 0) {
      setUploadError('Please select at least one PDF or image file.');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const fd = new FormData();
      Array.from(files).forEach((file) => fd.append('files', file));
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null) fd.append(k, v);
      });
      await api.post('/evidence/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setUploadOpen(false);
      setFiles([]);
      setForm((f) => ({ ...f, activity_name: '', activity_date: '', caption: '' }));
      loadEvidence();
    } catch (err) {
      setUploadError(extractError(err, 'Upload failed.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-slate-500">
            Showing {items.length} of {meta.total} accreditation evidence records
          </p>
        </div>
        <button type="button" onClick={() => setUploadOpen(true)} className="btn-primary">
          <Plus className="h-4 w-4" />
          Upload Evidence
        </button>
      </div>

      {/* Filters */}
      <div className="panel grid grid-cols-1 gap-3 p-4 md:grid-cols-5">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search activity, code, faculty..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
            className="input-field pl-8"
          />
        </div>
        <select
          value={filters.department_id}
          onChange={(e) => setFilters((f) => ({ ...f, department_id: e.target.value, page: 1 }))}
          className="input-field"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} — {d.name}
            </option>
          ))}
        </select>
        <select
          value={filters.framework}
          onChange={(e) => setFilters((f) => ({ ...f, framework: e.target.value, page: 1 }))}
          className="input-field"
        >
          <option value="">All Frameworks</option>
          <option value="NAAC">NAAC</option>
          <option value="NBA">NBA</option>
          <option value="NIRF">NIRF</option>
        </select>
        <select
          value={filters.approval_status}
          onChange={(e) => setFilters((f) => ({ ...f, approval_status: e.target.value, page: 1 }))}
          className="input-field"
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="correction_requested">Correction Requested</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="panel overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            title="No evidence records found"
            description="Upload evidence documents here or send them through the connected WhatsApp number."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">Evidence ID</th>
                  <th className="table-header">Activity</th>
                  <th className="table-header">Dept</th>
                  <th className="table-header">Faculty</th>
                  <th className="table-header">Criteria</th>
                  <th className="table-header">Source</th>
                  <th className="table-header">Status</th>
                  <th className="table-header text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="table-cell whitespace-nowrap font-mono text-xs text-navy-800">
                      {ev.evidence_code}
                    </td>
                    <td className="table-cell">
                      <div className="font-medium text-slate-900">{ev.activity_name}</div>
                      <div className="text-xs text-slate-500">
                        {ev.event_type || 'Uncategorized'} • {ev.academic_year}
                      </div>
                    </td>
                    <td className="table-cell">{ev.department_code || '-'}</td>
                    <td className="table-cell">{ev.faculty_name || '-'}</td>
                    <td className="table-cell text-xs">
                      {(ev.suggested_criteria || []).length > 0
                        ? ev.suggested_criteria.slice(0, 2).map((c) => `${c.framework} ${c.criterion}`).join(', ')
                        : 'Pending'}
                    </td>
                    <td className="table-cell text-xs uppercase text-slate-500">{ev.source}</td>
                    <td className="table-cell">
                      <StatusBadge status={ev.approval_status} />
                    </td>
                    <td className="table-cell text-right">
                      <Link
                        to={`/evidence/${ev.id}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {meta.total_pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {filters.page} of {meta.total_pages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={filters.page <= 1}
                onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                className="btn-secondary px-3 py-1 text-xs"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={filters.page >= meta.total_pages}
                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                className="btn-secondary px-3 py-1 text-xs"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Upload Modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Accreditation Evidence">
        <form onSubmit={handleUpload} className="space-y-4">
          {uploadError && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {uploadError}
            </div>
          )}
          <div>
            <label className="label-text">Activity Name</label>
            <input
              type="text"
              value={form.activity_name}
              onChange={(e) => setForm({ ...form, activity_name: e.target.value })}
              placeholder="e.g., AI & Machine Learning Workshop"
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">Department *</label>
              <select
                required
                value={form.department_id}
                onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                className="input-field"
              >
                <option value="">Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Academic Year *</label>
              <select
                required
                value={form.academic_year}
                onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                className="input-field"
              >
                {academicYears.length === 0 && <option value="2026-2027">2026-2027</option>}
                {academicYears.map((y) => (
                  <option key={y.id} value={y.label}>
                    {y.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">Event Type</label>
              <select
                value={form.event_type}
                onChange={(e) => setForm({ ...form, event_type: e.target.value })}
                className="input-field"
              >
                <option value="Workshop">Workshop</option>
                <option value="Seminar">Seminar</option>
                <option value="FDP">FDP</option>
                <option value="Industry Interaction">Industry Interaction</option>
                <option value="Research Paper">Research Paper</option>
                <option value="Placement">Placement</option>
                <option value="MoU">MoU</option>
              </select>
            </div>
            <div>
              <label className="label-text">Activity Date</label>
              <input
                type="date"
                value={form.activity_date}
                onChange={(e) => setForm({ ...form, activity_date: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Faculty Submitter (optional)</label>
            <select
              value={form.faculty_id}
              onChange={(e) => setForm({ ...form, faculty_id: e.target.value })}
              className="input-field"
            >
              <option value="">Current logged-in user</option>
              {facultyList.map((fac) => (
                <option key={fac.id} value={fac.id}>
                  {fac.name} ({fac.department_code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Document Types (comma-separated)</label>
            <input
              type="text"
              value={form.document_types}
              onChange={(e) => setForm({ ...form, document_types: e.target.value })}
              placeholder="event_circular, attendance_sheet, event_photos"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Evidence Files (PDF, JPG, PNG, WEBP, DOCX, XLSX) *</label>
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx"
              onChange={(e) => setFiles(e.target.files)}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded file:border-0 file:bg-navy-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-navy-800 hover:file:bg-navy-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUploadOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={uploading} className="btn-primary">
              <Upload className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload & Process'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
