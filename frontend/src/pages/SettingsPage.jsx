import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Save, XCircle } from 'lucide-react';
import api, { extractError } from '../api/client';
import LoadingSpinner from '../components/LoadingSpinner';
import { useAuth } from '../context/AuthContext';

export default function SettingsPage() {
  const { isRole } = useAuth();
  const isAdmin = isRole('admin');

  const [form, setForm] = useState(null);
  const [years, setYears] = useState([]);
  const [newYear, setNewYear] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, yRes] = await Promise.all([
        api.get('/settings'),
        api.get('/settings/academic-years'),
      ]);
      setForm(sRes.data);
      setYears(yRes.data || []);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await api.put('/settings', {
        institution_name: form.institution_name,
        institution_code: form.institution_code,
        default_academic_year: form.default_academic_year,
        ai_provider: form.ai_provider,
        ai_model: form.ai_model,
        ai_api_key: form.ai_api_key,
        whatsapp_phone_number_id: form.whatsapp_phone_number_id,
        whatsapp_access_token: form.whatsapp_access_token,
        whatsapp_verify_token: form.whatsapp_verify_token,
        cloudinary_folder_template: form.cloudinary_folder_template,
      });
      setForm((prev) => ({ ...prev, ...res.data }));
      setNotice('Settings saved successfully.');
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const addAcademicYear = async (e) => {
    e.preventDefault();
    if (!newYear.trim()) return;
    try {
      await api.post('/settings/academic-years', { label: newYear.trim(), is_active: false });
      setNewYear('');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  };

  if (loading || !form) return <LoadingSpinner />;

  const status = form.integration_status || {};

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Integration Status Bar */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          { label: 'WhatsApp Cloud API', ok: status.whatsapp_configured },
          { label: 'Vision LLM AI Provider', ok: status.ai_configured },
          { label: 'Cloudinary Storage', ok: status.cloudinary_configured },
        ].map((item) => (
          <div key={item.label} className="panel flex items-center justify-between p-4">
            <span className="text-sm font-medium text-slate-800">{item.label}</span>
            {item.ok ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Configured
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                <XCircle className="h-4 w-4" /> Needs Credentials
              </span>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">Institution Information</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="label-text">Institution Name</label>
              <input
                type="text"
                value={form.institution_name || ''}
                onChange={(e) => setForm({ ...form, institution_name: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Institution Code</label>
              <input
                type="text"
                value={form.institution_code || ''}
                onChange={(e) => setForm({ ...form, institution_code: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Default Academic Year</label>
              <input
                type="text"
                value={form.default_academic_year || ''}
                onChange={(e) => setForm({ ...form, default_academic_year: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">AI / Vision LLM Provider</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="label-text">Provider</label>
              <select
                value={form.ai_provider || 'disabled'}
                onChange={(e) => setForm({ ...form, ai_provider: e.target.value })}
                className="input-field"
              >
                <option value="disabled">Disabled (OCR / Manual Review)</option>
                <option value="openai">OpenAI (GPT-4o / Vision)</option>
                <option value="gemini">Google Gemini (Vision)</option>
              </select>
            </div>
            <div>
              <label className="label-text">Model Name</label>
              <input
                type="text"
                value={form.ai_model || ''}
                onChange={(e) => setForm({ ...form, ai_model: e.target.value })}
                placeholder="gpt-4o-mini or gemini-2.0-flash"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">API Key</label>
              <input
                type="password"
                value={form.ai_api_key || ''}
                onChange={(e) => setForm({ ...form, ai_api_key: e.target.value })}
                placeholder="Leave blank to keep existing"
                className="input-field"
              />
            </div>
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">WhatsApp Cloud API</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="label-text">WhatsApp Phone Number ID</label>
              <input
                type="text"
                value={form.whatsapp_phone_number_id || ''}
                onChange={(e) => setForm({ ...form, whatsapp_phone_number_id: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">WhatsApp Access Token</label>
              <input
                type="password"
                value={form.whatsapp_access_token || ''}
                onChange={(e) => setForm({ ...form, whatsapp_access_token: e.target.value })}
                placeholder="Leave blank to keep existing"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">WhatsApp Webhook Verify Token</label>
              <input
                type="password"
                value={form.whatsapp_verify_token || ''}
                onChange={(e) => setForm({ ...form, whatsapp_verify_token: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
        </div>

        {isAdmin && (
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        )}
      </form>

      <div className="panel p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Academic Years</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          {years.map((y) => (
            <span
              key={y.id}
              className={`rounded border px-3 py-1 text-xs font-medium ${
                y.is_active
                  ? 'border-navy-800 bg-navy-800 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {y.label} {y.is_active ? '(Active)' : ''}
            </span>
          ))}
        </div>
        {isAdmin && (
          <form onSubmit={addAcademicYear} className="flex max-w-sm gap-2">
            <input
              type="text"
              value={newYear}
              onChange={(e) => setNewYear(e.target.value)}
              placeholder="e.g. 2027-2028"
              className="input-field"
            />
            <button type="submit" className="btn-secondary whitespace-nowrap">Add Year</button>
          </form>
        )}
      </div>
    </div>
  );
}
