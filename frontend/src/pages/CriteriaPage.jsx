import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import api, { extractError } from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';

const INITIAL_FORM = {
  framework: 'NAAC',
  code: '',
  title: '',
  description: '',
  academic_year: '2026-2027',
  weightage: '',
  activity_types: '',
  required_evidence_types: '',
  keywords: '',
};

export default function CriteriaPage() {
  const { isRole } = useAuth();
  const canManage = isRole('admin', 'iqac_coordinator');

  const [criteria, setCriteria] = useState([]);
  const [frameworkFilter, setFrameworkFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/criteria', {
        params: frameworkFilter ? { framework: frameworkFilter } : {},
      });
      setCriteria(res.data || []);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, [frameworkFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const toList = (str) =>
    (str || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const openCreate = () => {
    setEditing(null);
    setForm(INITIAL_FORM);
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({
      framework: c.framework,
      code: c.code,
      title: c.title,
      description: c.description || '',
      academic_year: c.academic_year || '2026-2027',
      weightage: c.weightage ?? '',
      activity_types: (c.activity_types || []).join(', '),
      required_evidence_types: (c.required_evidence_types || []).join(', '),
      keywords: (c.keywords || []).join(', '),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    const payload = {
      framework: form.framework,
      code: form.code,
      title: form.title,
      description: form.description || undefined,
      academic_year: form.academic_year,
      weightage: form.weightage !== '' ? Number(form.weightage) : undefined,
      activity_types: toList(form.activity_types),
      required_evidence_types: toList(form.required_evidence_types),
      keywords: toList(form.keywords),
    };
    try {
      if (editing) {
        await api.put(`/criteria/${editing.id}`, payload);
      } else {
        await api.post('/criteria', payload);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete ${c.framework} Criterion ${c.code}?`)) return;
    try {
      await api.delete(`/criteria/${c.id}`);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {['', 'NAAC', 'NBA', 'NIRF'].map((fw) => (
            <button
              key={fw || 'all'}
              type="button"
              onClick={() => setFrameworkFilter(fw)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                frameworkFilter === fw
                  ? 'bg-navy-800 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {fw || 'All Frameworks'}
            </button>
          ))}
        </div>
        {canManage && (
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Add Criterion
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="panel overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : criteria.length === 0 ? (
          <EmptyState
            title="No accreditation criteria configured"
            description="Add configurable NAAC, NBA, or NIRF criteria to enable automated evidence mapping."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">Framework</th>
                  <th className="table-header">Code</th>
                  <th className="table-header">Title</th>
                  <th className="table-header">Required Evidence</th>
                  <th className="table-header">Year</th>
                  {canManage && <th className="table-header text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {criteria.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="table-cell font-semibold text-navy-800">{c.framework}</td>
                    <td className="table-cell font-mono text-xs">{c.code}</td>
                    <td className="table-cell">
                      <div className="font-medium text-slate-900">{c.title}</div>
                      {c.description && <div className="text-xs text-slate-500">{c.description}</div>}
                    </td>
                    <td className="table-cell text-xs text-slate-600">
                      {(c.required_evidence_types || []).join(', ') || '-'}
                    </td>
                    <td className="table-cell text-xs">{c.academic_year}</td>
                    {canManage && (
                      <td className="table-cell text-right">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => openEdit(c)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy-800">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleDelete(c)} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Criterion' : 'Create Accreditation Criterion'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-text">Framework *</label>
              <select
                value={form.framework}
                disabled={Boolean(editing)}
                onChange={(e) => setForm({ ...form, framework: e.target.value })}
                className="input-field"
              >
                <option value="NAAC">NAAC</option>
                <option value="NBA">NBA</option>
                <option value="NIRF">NIRF</option>
              </select>
            </div>
            <div>
              <label className="label-text">Code *</label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="5.1"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Academic Year *</label>
              <input
                type="text"
                required
                value={form.academic_year}
                onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                placeholder="2026-2027"
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Title *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Mapped Activity Types (comma-separated)</label>
            <input
              type="text"
              value={form.activity_types}
              onChange={(e) => setForm({ ...form, activity_types: e.target.value })}
              placeholder="Workshop, Seminar, FDP"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Required Evidence Types (comma-separated)</label>
            <input
              type="text"
              value={form.required_evidence_types}
              onChange={(e) => setForm({ ...form, required_evidence_types: e.target.value })}
              placeholder="event_circular, attendance_sheet, event_report"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Classification Keywords (comma-separated)</label>
            <input
              type="text"
              value={form.keywords}
              onChange={(e) => setForm({ ...form, keywords: e.target.value })}
              placeholder="workshop, skill, placement, publication"
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
