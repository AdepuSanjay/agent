import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Building2,
  CheckSquare,
  FileBarChart2,
  FileCheck2,
  FolderSearch,
  LayoutDashboard,
  ListChecks,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/evidence', label: 'Evidence Repository', icon: FolderSearch, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/missing-documents', label: 'Missing Documents', icon: FileCheck2, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/departments', label: 'Departments', icon: Building2, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/faculty', label: 'Faculty Registry', icon: Users, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/criteria', label: 'Accreditation Criteria', icon: ListChecks, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/reports', label: 'Reports & Exports', icon: FileBarChart2, roles: ['admin', 'principal', 'iqac_coordinator', 'department_coordinator'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['admin', 'iqac_coordinator'] },
];

export default function Sidebar({ open, onClose }) {
  const { user } = useAuth();
  const visibleItems = NAV_ITEMS.filter((item) => !user || item.roles.includes(user.role));

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-navy-900 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-navy-700 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-white">AccredAgent</div>
              <div className="text-[11px] text-slate-300">NAAC / NBA Evidence</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-300 hover:bg-navy-800 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-navy-700 text-white'
                      : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-navy-700 px-4 py-3 text-xs text-slate-400">
          Zero-Login WhatsApp Submission Enabled
        </div>
      </aside>
    </>
  );
}
