import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import api, { extractError } from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';

const INITIAL_FORM = {
  code: '',
  name: '',
  hod_name: '',
  description: '',
  target_evidence_count: 35,
};

export default function DepartmentsPage() {
  const { isRole } = useAuth();
  const isAdmin = isRole('admin');
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/departments');
      setDepartments(res.data || []);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(INITIAL_FORM);
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditing(dept);
    setForm({
      code: dept.code,
      name: dept.name,
      hod_name: dept.hod_name || '',
      description: dept.description || '',
      target_evidence_count: dept.target_evidence_count ?? 35,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await api.put(`/departments/${editing.id}`, form);
      } else {
        await api.post('/departments', form);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const handleDelete = async (dept) => {
    if (!window.confirm(`Delete department ${dept.name}?`)) return;
    try {
      await api.delete(`/departments/${dept.id}`);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Manage academic departments, target evidence counts, and collection progress.
        </p>
        {isAdmin && (
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Add Department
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
        ) : departments.length === 0 ? (
          <EmptyState title="No departments configured" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">Code</th>
                  <th className="table-header">Department</th>
                  <th className="table-header">HOD</th>
                  <th className="table-header">Faculty</th>
                  <th className="table-header">Evidence</th>
                  <th className="table-header">Pending</th>
                  <th className="table-header">Progress</th>
                  {isAdmin && <th className="table-header text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="table-cell font-mono text-xs font-semibold text-navy-800">{d.code}</td>
                    <td className="table-cell font-medium text-slate-900">{d.name}</td>
                    <td className="table-cell">{d.hod_name || '-'}</td>
                    <td className="table-cell">{d.faculty_count ?? 0}</td>
                    <td className="table-cell">
                      {d.total_evidence ?? 0} / {d.target_evidence_count ?? 0}
                    </td>
                    <td className="table-cell">{d.pending_evidence ?? 0}</td>
                    <td className="table-cell w-40">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded-full bg-slate-200">
                          <div
                            className="h-2 rounded-full bg-navy-800"
                            style={{ width: `${Math.min(100, d.collection_percentage || 0)}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium text-slate-600">
                          {d.collection_percentage ?? 0}%
                        </span>
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="table-cell text-right">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => openEdit(d)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy-800">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleDelete(d)} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600">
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Department' : 'Create Department'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-text">Code *</label>
              <input
                type="text"
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="CSE"
                className="input-field"
              />
            </div>
            <div className="col-span-2">
              <label className="label-text">Department Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Computer Science & Engineering"
                className="input-field"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">HOD Name</label>
              <input
                type="text"
                value={form.hod_name}
                onChange={(e) => setForm({ ...form, hod_name: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Target Evidence Count</label>
              <input
                type="number"
                min={0}
                value={form.target_evidence_count}
                onChange={(e) => setForm({ ...form, target_evidence_count: Number(e.target.value) })}
                className="input-field"
              />
            </div>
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
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
