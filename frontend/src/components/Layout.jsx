import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

const TITLES = {
  '/': 'Accreditation Overview',
  '/evidence': 'Evidence Repository',
  '/approvals': 'Approval Management',
  '/missing-documents': 'Missing Documents',
  '/departments': 'Department Management',
  '/faculty': 'Faculty Registry',
  '/criteria': 'Accreditation Criteria',
  '/reports': 'Reports & Analytics',
  '/settings': 'System & Integration Settings',
};

export default function Layout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const basePath = '/' + (location.pathname.split('/')[1] || '');
  const pageTitle = location.pathname.startsWith('/evidence/')
    ? 'Evidence Details'
    : TITLES[basePath] || 'Dashboard';

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenuClick={() => setSidebarOpen(true)} pageTitle={pageTitle} />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
