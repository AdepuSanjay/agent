import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  TrendingUp,
} from 'lucide-react';
import api, { extractError } from '../api/client';
import LoadingSpinner from '../components/LoadingSpinner';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/dashboard/summary');
        setData(res.data);
      } catch (err) {
        setError(extractError(err, 'Failed to load dashboard summary.'));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) return <LoadingSpinner label="Loading accreditation analytics..." />;
  if (error) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error}
      </div>
    );
  }

  const stats = data?.stats || {};
  const charts = data?.charts || {};
  const pieData = (charts.approval_status || []).filter((i) => i.value > 0);

  return (
    <div className="space-y-6">
      {/* KPI Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Total Evidence"
          value={stats.total_evidence ?? 0}
          icon={FileText}
          accent="bg-navy-50 text-navy-800"
        />
        <StatCard
          label="Approved"
          value={stats.approved_evidence ?? 0}
          icon={CheckCircle2}
          accent="bg-emerald-50 text-emerald-700"
        />
        <StatCard
          label="Pending Approvals"
          value={stats.pending_approvals ?? 0}
          icon={Clock}
          accent="bg-blue-50 text-blue-700"
        />
        <StatCard
          label="Missing Docs"
          value={stats.missing_documents ?? 0}
          icon={AlertTriangle}
          accent="bg-amber-50 text-amber-700"
        />
        <StatCard
          label="Departments"
          value={stats.total_departments ?? 0}
          icon={Building2}
          accent="bg-slate-100 text-slate-700"
        />
        <StatCard
          label="Collection Rate"
          value={`${stats.collection_percentage ?? 0}%`}
          icon={TrendingUp}
          accent="bg-indigo-50 text-indigo-700"
        />
      </div>

      {/* Primary Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">
            Department-Wise Evidence Collection
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.department_wise || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="collected" name="Collected" fill="#0f294a" radius={[3, 3, 0, 0]} />
                <Bar dataKey="approved" name="Approved" fill="#2563eb" radius={[3, 3, 0, 0]} />
                <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">
            Monthly Evidence Submissions
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.monthly_submissions || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="submissions"
                  name="Submissions"
                  stroke="#0f294a"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Secondary Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">NAAC Criteria Coverage</h2>
          <div className="h-56">
            {(charts.naac_coverage || []).length === 0 ? (
              <p className="pt-16 text-center text-xs text-slate-500">No NAAC-mapped evidence yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.naac_coverage}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="criterion" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Evidence" fill="#1e40af" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">NBA Criteria Coverage</h2>
          <div className="h-56">
            {(charts.nba_coverage || []).length === 0 ? (
              <p className="pt-16 text-center text-xs text-slate-500">No NBA-mapped evidence yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.nba_coverage}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="criterion" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Evidence" fill="#334e68" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">Approval Status</h2>
          <div className="h-56">
            {pieData.length === 0 ? (
              <p className="pt-16 text-center text-xs text-slate-500">No evidence records yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={2}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Tables Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recent Submissions</h2>
            <Link to="/evidence" className="text-xs font-medium text-blue-700 hover:underline">
              View all
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">ID</th>
                  <th className="table-header">Activity</th>
                  <th className="table-header">Dept</th>
                  <th className="table-header">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recent_submissions || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                      No submissions yet.
                    </td>
                  </tr>
                ) : (
                  (data?.recent_submissions || []).map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50">
                      <td className="table-cell whitespace-nowrap font-mono text-xs text-navy-800">
                        <Link to={`/evidence/${ev.id}`} className="hover:underline">
                          {ev.evidence_code}
                        </Link>
                      </td>
                      <td className="table-cell font-medium text-slate-900">{ev.activity_name}</td>
                      <td className="table-cell">{ev.department_code || '-'}</td>
                      <td className="table-cell">
                        <StatusBadge status={ev.approval_status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Pending Missing Documents</h2>
            <Link to="/missing-documents" className="text-xs font-medium text-blue-700 hover:underline">
              Manage
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-header">Activity</th>
                  <th className="table-header">Faculty</th>
                  <th className="table-header">Missing</th>
                  <th className="table-header">Follow-Up</th>
                </tr>
              </thead>
              <tbody>
                {(data?.missing_documents || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                      No missing document alerts.
                    </td>
                  </tr>
                ) : (
                  (data?.missing_documents || []).map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="table-cell font-medium text-slate-900">{m.activity_name}</td>
                      <td className="table-cell">{m.faculty_name || '-'}</td>
                      <td className="table-cell text-xs">
                        {(m.missing_document_types || []).length} doc(s)
                      </td>
                      <td className="table-cell">
                        <StatusBadge status={m.follow_up_status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Activity Feed */}
      <div className="panel overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Recent System Activity</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {(data?.recent_activities || []).length === 0 ? (
            <p className="px-5 py-6 text-center text-xs text-slate-500">No audit activity recorded yet.</p>
          ) : (
            (data?.recent_activities || []).map((act) => (
              <div key={act.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <div>
                  <span className="font-medium text-slate-800">{act.actor_name || 'System'}</span>{' '}
                  <span className="text-slate-600">
                    performed <span className="font-mono text-xs">{act.action}</span>
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  {act.created_at ? new Date(act.created_at).toLocaleString() : ''}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
