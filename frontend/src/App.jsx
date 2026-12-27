import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import ApprovalsPage from './pages/ApprovalsPage';
import CriteriaPage from './pages/CriteriaPage';
import DashboardPage from './pages/DashboardPage';
import DepartmentsPage from './pages/DepartmentsPage';
import EvidenceDetailPage from './pages/EvidenceDetailPage';
import EvidencePage from './pages/EvidencePage';
import FacultyPage from './pages/FacultyPage';
import LoginPage from './pages/LoginPage';
import MissingDocumentsPage from './pages/MissingDocumentsPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

function WithLayout({ children, allowedRoles }) {
  return (
    <ProtectedRoute allowedRoles={allowedRoles}>
      <Layout>{children}</Layout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<WithLayout><DashboardPage /></WithLayout>} />
          <Route path="/evidence" element={<WithLayout><EvidencePage /></WithLayout>} />
          <Route path="/evidence/:id" element={<WithLayout><EvidenceDetailPage /></WithLayout>} />
          <Route path="/approvals" element={<WithLayout><ApprovalsPage /></WithLayout>} />
          <Route path="/missing-documents" element={<WithLayout><MissingDocumentsPage /></WithLayout>} />
          <Route path="/departments" element={<WithLayout><DepartmentsPage /></WithLayout>} />
          <Route path="/faculty" element={<WithLayout><FacultyPage /></WithLayout>} />
          <Route path="/criteria" element={<WithLayout><CriteriaPage /></WithLayout>} />
          <Route path="/reports" element={<WithLayout><ReportsPage /></WithLayout>} />
          <Route
            path="/settings"
            element={
              <WithLayout allowedRoles={['admin', 'iqac_coordinator']}>
                <SettingsPage />
              </WithLayout>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
