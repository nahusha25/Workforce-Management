import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth, getDefaultRoute } from '@/components/auth/AuthContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { FieldAttendancePage } from '@/pages/field/FieldAttendancePage';
import { FieldWorkLogPage } from '@/pages/field/FieldWorkLogPage';
import { SupervisorAttendancePage } from '@/pages/supervisor/SupervisorAttendancePage';
import { SupervisorVerificationQueuePage } from '@/pages/supervisor/SupervisorVerificationQueuePage';
import { EmployeeDayReviewPage } from '@/pages/supervisor/EmployeeDayReviewPage';
import { AdminOverviewPage } from '@/pages/admin/AdminOverviewPage';
import { ClientsPage } from '@/pages/admin/ClientsPage';
import { ProjectsPage } from '@/pages/admin/ProjectsPage';
import { SitesPage } from '@/pages/admin/SitesPage';
import { ActivitiesPage } from '@/pages/admin/ActivitiesPage';
import { WorkOrdersPage } from '@/pages/admin/WorkOrdersPage';
import { MaterialsPage } from '@/pages/admin/MaterialsPage';
import { EmployeesPage } from '@/pages/admin/EmployeesPage';
import { SubcontractorsPage } from '@/pages/admin/SubcontractorsPage';
import { InventoryPage } from '@/pages/inventory/InventoryPage';
import { AssetsPage } from '@/pages/assets/AssetsPage';
import { FieldAssetsPage } from '@/pages/field/FieldAssetsPage';
import { PayrollPage } from '@/pages/finance/PayrollPage';
import { BillingPage } from '@/pages/finance/BillingPage';
import { FieldPayslipsPage } from '@/pages/field/FieldPayslipsPage';

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <div className="h-5 w-5 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin" />
          Loading Workforce Command Center...
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const defaultRoute = getDefaultRoute(user.primary_role);

  return (
    <AppLayout>
      <Routes>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/field/attendance" element={<FieldAttendancePage />} />
        <Route path="/field/work-log" element={<FieldWorkLogPage />} />
        <Route path="/field/assets" element={<FieldAssetsPage />} />
        <Route path="/field/payslips" element={<FieldPayslipsPage />} />
        <Route path="/supervisor/attendance" element={<SupervisorAttendancePage />} />
        <Route path="/supervisor/verification" element={<SupervisorVerificationQueuePage />} />
        <Route path="/supervisor/verification/:employee/:date" element={<EmployeeDayReviewPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/payroll" element={<PayrollPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/admin" element={<AdminOverviewPage />} />
        <Route path="/admin/clients" element={<ClientsPage />} />
        <Route path="/admin/projects" element={<ProjectsPage />} />
        <Route path="/admin/sites" element={<SitesPage />} />
        <Route path="/admin/activities" element={<ActivitiesPage />} />
        <Route path="/admin/work-orders" element={<WorkOrdersPage />} />
        <Route path="/admin/materials" element={<MaterialsPage />} />
        <Route path="/admin/employees" element={<EmployeesPage />} />
        <Route path="/admin/subcontractors" element={<SubcontractorsPage />} />
        <Route path="/" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/workforce" element={<Navigate to={defaultRoute} replace />} />
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Routes>
    </AppLayout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster position="top-right" richColors closeButton />
        <Routes>
          <Route path="/workforce/login" element={<LoginPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/*" element={<ProtectedRoutes />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
