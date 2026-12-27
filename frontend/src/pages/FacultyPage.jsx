import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import api, { extractError } from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';

const INITIAL_FORM = {
  name: '',
  whatsapp_number: '',
  department_id: '',
  email: '',
  designation: '',
  employee_id: '',
};

export default function FacultyPage() {
  const { isRole } = useAuth();
  const canManage = isRole('admin', 'iqac_coordinator');

  const [faculty, setFaculty] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [facRes, deptRes] = await Promise.all([
        api.get('/faculty', { params: search ? { search } : {} }),
        api.get('/departments'),
      ]);
      setFaculty(facRes.data || []);
      setDepartments(deptRes.data || []);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...INITIAL_FORM, department_id: departments[0]?.id || '' });
    setModalOpen(true);
  };

  const openEdit = (f) => {
    setEditing(f);
    setForm({
      name: f.name,
      whatsapp_number: f.whatsapp_number,
      department_id: f.department_id || '',
      email: f.email || '',
      designation: f.designation || '',
      employee_id: f.employee_id || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    const payload = { ...form, email: form.email || undefined };
    try {
      if (editing) {
        await api.put(`/faculty/${editing.id}`, payload);
      } else {
        await api.post('/faculty', payload);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const handleDelete = async (f) => {
    if (!window.confirm(`Remove faculty member ${f.name}?`)) return;
    try {
      await api.delete(`/faculty/${f.id}`);
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search faculty name, WhatsApp number, email..."
          className="input-field max-w-sm"
        />
        {canManage && (
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Register Faculty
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
        ) : faculty.length === 0 ? (
          <EmptyState
            title="No faculty registered"
            description="Register faculty WhatsApp numbers so they can submit evidence without logging in."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">Name</th>
                  <th className="table-header">WhatsApp Number</th>
                  <th className="table-header">Department</th>
                  <th className="table-header">Submissions</th>
                  <th className="table-header">Pending Docs</th>
                  {canManage && <th className="table-header text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {faculty.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50">
                    <td className="table-cell">
                      <div className="font-medium text-slate-900">{f.name}</div>
                      <div className="text-xs text-slate-500">{f.designation || f.email || '-'}</div>
                    </td>
                    <td className="table-cell font-mono text-xs">{f.whatsapp_number}</td>
                    <td className="table-cell">{f.department_code || f.department_name || '-'}</td>
                    <td className="table-cell">{f.submissions_count ?? 0}</td>
                    <td className="table-cell">{f.pending_missing_documents ?? 0}</td>
                    {canManage && (
                      <td className="table-cell text-right">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => openEdit(f)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy-800">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleDelete(f)} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600">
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Faculty Member' : 'Register Faculty WhatsApp Number'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label-text">Full Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">WhatsApp Number (with country code) *</label>
              <input
                type="text"
                required
                value={form.whatsapp_number}
                onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })}
                placeholder="919876543210"
                className="input-field"
              />
            </div>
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
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Employee ID</label>
              <input
                type="text"
                value={form.employee_id}
                onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Designation</label>
            <input
              type="text"
              value={form.designation}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
              placeholder="Assistant Professor"
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Update' : 'Register'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
