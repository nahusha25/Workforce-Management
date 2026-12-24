import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth, getDefaultRoute } from '@/components/auth/AuthContext';
import { BrandMark } from '@/components/BrandMark';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button, CardListSkeleton, Skeleton } from '@/components/ui';
import { LoginPage } from '@/pages/LoginPage';

const page = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })));

const ProfilePage = page(() => import('@/pages/ProfilePage'), 'ProfilePage');
const FieldAttendancePage = page(() => import('@/pages/field/FieldAttendancePage'), 'FieldAttendancePage');
const FieldWorkLogPage = page(() => import('@/pages/field/FieldWorkLogPage'), 'FieldWorkLogPage');
const FieldAssetsPage = page(() => import('@/pages/field/FieldAssetsPage'), 'FieldAssetsPage');
const FieldPayslipsPage = page(() => import('@/pages/field/FieldPayslipsPage'), 'FieldPayslipsPage');
const SupervisorAttendancePage = page(
  () => import('@/pages/supervisor/SupervisorAttendancePage'),
  'SupervisorAttendancePage'
);
const SupervisorVerificationQueuePage = page(
  () => import('@/pages/supervisor/SupervisorVerificationQueuePage'),
  'SupervisorVerificationQueuePage'
);
const EmployeeDayReviewPage = page(
  () => import('@/pages/supervisor/EmployeeDayReviewPage'),
  'EmployeeDayReviewPage'
);
const InventoryPage = page(() => import('@/pages/inventory/InventoryPage'), 'InventoryPage');
const AssetsPage = page(() => import('@/pages/assets/AssetsPage'), 'AssetsPage');
const PayrollPage = page(() => import('@/pages/finance/PayrollPage'), 'PayrollPage');
const BillingPage = page(() => import('@/pages/finance/BillingPage'), 'BillingPage');
const AdminOverviewPage = page(() => import('@/pages/admin/AdminOverviewPage'), 'AdminOverviewPage');
const ClientsPage = page(() => import('@/pages/admin/ClientsPage'), 'ClientsPage');
const ProjectsPage = page(() => import('@/pages/admin/ProjectsPage'), 'ProjectsPage');
const SitesPage = page(() => import('@/pages/admin/SitesPage'), 'SitesPage');
const ActivitiesPage = page(() => import('@/pages/admin/ActivitiesPage'), 'ActivitiesPage');
const WorkOrdersPage = page(() => import('@/pages/admin/WorkOrdersPage'), 'WorkOrdersPage');
const MaterialsPage = page(() => import('@/pages/admin/MaterialsPage'), 'MaterialsPage');
const EmployeesPage = page(() => import('@/pages/admin/EmployeesPage'), 'EmployeesPage');
const SubcontractorsPage = page(() => import('@/pages/admin/SubcontractorsPage'), 'SubcontractorsPage');

const OFFICE = ['Administrator', 'Director'];
const SITE_LEADS = ['Supervisor', ...OFFICE];

/** The API enforces access too; this only keeps people off pages that would show them errors. */
function RequireRole({ roles }) {
  const { user } = useAuth();
  if (!roles.includes(user.primary_role)) return <Navigate to={getDefaultRoute(user.primary_role)} replace />;
  return <Outlet />;
}

function FullScreen({ children }) {
  return (
    <div className="min-h-screen blueprint text-white flex flex-col items-center justify-center gap-5 p-6 text-center">
      <BrandMark className="h-14 w-14" />
      {children}
    </div>
  );
}

function PageFallback() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-56" />
      <CardListSkeleton items={3} />
    </div>
  );
}

function ProtectedRoutes() {
  const { user, loading, connectionError, refreshUser } = useAuth();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <FullScreen>
        <p className="text-sm text-white/70" role="status">
          Opening your workspace…
        </p>
      </FullScreen>
    );
  }

  if (!user && connectionError) {
    return (
      <FullScreen>
        <div>
          <p className="text-lg font-bold">No connection</p>
          <p className="text-sm text-white/70 mt-1 max-w-xs">{connectionError} You are still signed in.</p>
        </div>
        <Button onClick={refreshUser}>Try again</Button>
      </FullScreen>
    );
  }

  if (!user) {
    return <Navigate to="/workforce-login" replace />;
  }

  const home = <Navigate to={getDefaultRoute(user.primary_role)} replace />;

  return (
    <AppLayout>
      <ErrorBoundary key={pathname}>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/my-profile" element={<ProfilePage />} />
            <Route path="/profile" element={<Navigate to="/my-profile" replace />} />

            <Route path="/field/attendance" element={<FieldAttendancePage />} />
            <Route path="/field/work-log" element={<FieldWorkLogPage />} />
            <Route path="/field/assets" element={<FieldAssetsPage />} />
            <Route path="/field/payslips" element={<FieldPayslipsPage />} />

            <Route element={<RequireRole roles={SITE_LEADS} />}>
              <Route path="/supervisor/attendance" element={<SupervisorAttendancePage />} />
              <Route path="/supervisor/verification" element={<SupervisorVerificationQueuePage />} />
              <Route path="/supervisor/verification/:employee/:date" element={<EmployeeDayReviewPage />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/tools" element={<AssetsPage />} />
              {/* Old address: production web servers reserve /assets for static files */}
              <Route path="/assets" element={<Navigate to="/tools" replace />} />
            </Route>

            <Route element={<RequireRole roles={OFFICE} />}>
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
            </Route>

            <Route path="*" element={home} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </AppLayout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster position="top-center" richColors closeButton />
        <Routes>
          <Route path="/workforce-login" element={<LoginPage />} />
          <Route path="/*" element={<ProtectedRoutes />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
