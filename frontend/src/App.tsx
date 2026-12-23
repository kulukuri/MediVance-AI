import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { LoadingSkeleton } from "./components/UIPrimitives";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ModeProvider } from "./context/ModeContext";
import { PreferencesProvider } from "./context/PreferencesContext";
import { LandingPage } from "./pages/LandingPage";
import { AuthPage } from "./pages/AuthPage";

const PatientLayout = lazy(() => import("./layouts/PatientLayout").then((m) => ({ default: m.PatientLayout })));
const PatientHome = lazy(() => import("./pages/patient/PatientHome").then((m) => ({ default: m.PatientHome })));
const PatientRiskDetails = lazy(() =>
  import("./pages/patient/PatientRiskDetails").then((m) => ({ default: m.PatientRiskDetails }))
);
const PatientHealth = lazy(() => import("./pages/patient/PatientHealth").then((m) => ({ default: m.PatientHealth })));
const PatientHistory = lazy(() => import("./pages/patient/PatientHistory").then((m) => ({ default: m.PatientHistory })));
const PatientReports = lazy(() => import("./pages/patient/PatientReports").then((m) => ({ default: m.PatientReports })));
const PatientAppointments = lazy(() =>
  import("./pages/patient/PatientAppointments").then((m) => ({ default: m.PatientAppointments }))
);
const PatientMedications = lazy(() =>
  import("./pages/patient/PatientMedications").then((m) => ({ default: m.PatientMedications }))
);
const PatientProfile = lazy(() => import("./pages/patient/PatientProfile").then((m) => ({ default: m.PatientProfile })));
const PatientClaims = lazy(() => import("./pages/patient/PatientClaims").then((m) => ({ default: m.PatientClaims })));

const DoctorLayout = lazy(() => import("./layouts/DoctorLayout").then((m) => ({ default: m.DoctorLayout })));
const DoctorOverview = lazy(() => import("./pages/doctor/DoctorOverview").then((m) => ({ default: m.DoctorOverview })));
const DoctorPatients = lazy(() => import("./pages/doctor/DoctorPatients").then((m) => ({ default: m.DoctorPatients })));
const DoctorPatientDetail = lazy(() =>
  import("./pages/doctor/DoctorPatientDetail").then((m) => ({ default: m.DoctorPatientDetail }))
);
const DoctorAnalytics = lazy(() => import("./pages/doctor/DoctorAnalytics").then((m) => ({ default: m.DoctorAnalytics })));
const ClaimsAnalytics = lazy(() => import("./pages/doctor/ClaimsAnalytics").then((m) => ({ default: m.ClaimsAnalytics })));
const EhrAnalytics = lazy(() => import("./pages/doctor/EhrAnalytics").then((m) => ({ default: m.EhrAnalytics })));
const SdohAnalytics = lazy(() => import("./pages/doctor/SdohAnalytics").then((m) => ({ default: m.SdohAnalytics })));
const BehavioralAnalytics = lazy(() => import("./pages/doctor/BehavioralAnalytics").then((m) => ({ default: m.BehavioralAnalytics })));
const DoctorAlerts = lazy(() => import("./pages/doctor/DoctorAlerts").then((m) => ({ default: m.DoctorAlerts })));
const DoctorAppointments = lazy(() =>
  import("./pages/doctor/DoctorAppointments").then((m) => ({ default: m.DoctorAppointments }))
);
const DoctorReports = lazy(() => import("./pages/doctor/DoctorReports").then((m) => ({ default: m.DoctorReports })));
const DoctorMessages = lazy(() => import("./pages/doctor/DoctorMessages").then((m) => ({ default: m.DoctorMessages })));
const DoctorSettings = lazy(() => import("./pages/doctor/DoctorSettings").then((m) => ({ default: m.DoctorSettings })));

const AdminLayout = lazy(() => import("./layouts/AdminLayout").then((m) => ({ default: m.AdminLayout })));
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview").then((m) => ({ default: m.AdminOverview })));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers").then((m) => ({ default: m.AdminUsers })));
const AdminModels = lazy(() => import("./pages/admin/AdminModels").then((m) => ({ default: m.AdminModels })));
const AdminInfrastructure = lazy(() =>
  import("./pages/admin/AdminInfrastructure").then((m) => ({ default: m.AdminInfrastructure }))
);
const AdminAuditLogs = lazy(() => import("./pages/admin/AdminAuditLogs").then((m) => ({ default: m.AdminAuditLogs })));

const ProtectedRoute: React.FC<{ role: "patient" | "doctor" | "admin"; children: React.ReactNode }> = ({
  role,
  children,
}) => {
  const { session } = useAuth();
  if (!session) return <Navigate to={`/auth/${role}`} replace />;
  if (session.role !== role) return <Navigate to={`/${session.role}`} replace />;
  return <>{children}</>;
};

const PageFallback = (
  <div className="mx-auto max-w-6xl p-6">
    <LoadingSkeleton rows={4} />
  </div>
);

export const App: React.FC = () => (
  <PreferencesProvider>
    <ModeProvider>
      <AuthProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Suspense fallback={PageFallback}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth/:role" element={<AuthPage />} />

              <Route
                path="/patient"
                element={
                  <ProtectedRoute role="patient">
                    <PatientLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<PatientHome />} />
                <Route path="risk-details" element={<PatientRiskDetails />} />
                <Route path="health" element={<PatientHealth />} />
                <Route path="history" element={<PatientHistory />} />
                <Route path="reports" element={<PatientReports />} />
                <Route path="claims" element={<PatientClaims />} />
                <Route path="appointments" element={<PatientAppointments />} />
                <Route path="medications" element={<PatientMedications />} />
                <Route path="profile" element={<PatientProfile />} />
              </Route>

              <Route
                path="/doctor"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DoctorOverview />} />
                <Route path="patients" element={<DoctorPatients />} />
                <Route path="patients/:patientId" element={<DoctorPatientDetail />} />
                <Route path="digital-twin" element={<DoctorPatientDetail />} />
                <Route path="analytics" element={<DoctorAnalytics />} />
                <Route path="analytics/claims" element={<ClaimsAnalytics />} />
                <Route path="analytics/ehr" element={<EhrAnalytics />} />
                <Route path="analytics/sdoh" element={<SdohAnalytics />} />
                <Route path="analytics/behavioral" element={<BehavioralAnalytics />} />
                <Route path="alerts" element={<DoctorAlerts />} />
                <Route path="appointments" element={<DoctorAppointments />} />
                <Route path="reports" element={<DoctorReports />} />
                <Route path="messages" element={<DoctorMessages />} />
                <Route path="settings" element={<DoctorSettings />} />
              </Route>

              <Route
                path="/admin"
                element={
                  <ProtectedRoute role="admin">
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminOverview />} />
                <Route path="users" element={<AdminUsers />} />
                <Route path="models" element={<AdminModels />} />
                <Route path="infrastructure" element={<AdminInfrastructure />} />
                <Route path="audit" element={<AdminAuditLogs />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ModeProvider>
  </PreferencesProvider>
);

export default App;
