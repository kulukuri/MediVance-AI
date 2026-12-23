import React, { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileBarChart2,
  FileText,
  FolderOpen,
  Globe,
  HeartPulse,
  Calendar,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Search,
  Settings,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Logo } from "../components/UIPrimitives";
import { useAuth } from "../context/AuthContext";
import { useDataMode } from "../context/ModeContext";
import { usePreferences } from "../context/PreferencesContext";
import { DEMO_PATIENTS } from "../data/demoPatients";
import { useDashboardSocket } from "../hooks/useDashboardSocket";
import { api } from "../services/api";
import { PatientSummaryRow } from "../types/api";

const DOCTOR_NAV = [
  { to: "/doctor", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/doctor/patients", label: "Patients", icon: Users, end: false },
  { to: "/doctor/analytics", label: "Risk Analytics", icon: BarChart3, end: false },
  { to: "/doctor/analytics/claims", label: "Claims Analytics", icon: FileText, end: false },
  { to: "/doctor/analytics/ehr", label: "EHR Analytics", icon: FolderOpen, end: false },
  { to: "/doctor/analytics/sdoh", label: "SDOH Analytics", icon: Globe, end: false },
  { to: "/doctor/analytics/behavioral", label: "Behavioral Analytics", icon: HeartPulse, end: false },
  { to: "/doctor/alerts", label: "Clinical Alerts", icon: AlertTriangle, end: false },
  { to: "/doctor/appointments", label: "Appointments", icon: Calendar, end: false },
  { to: "/doctor/reports", label: "Reports", icon: FileBarChart2, end: false },
  { to: "/doctor/settings", label: "Settings", icon: Settings, end: false },
];

export const DoctorLayout: React.FC = () => {
  const { session, logout } = useAuth();
  const { darkMode, toggleDarkMode } = usePreferences();
  const { isDemo, toggleMode } = useDataMode();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [patientSearch, setPatientSearch] = useState("");
  const [livePatients, setLivePatients] = useState<PatientSummaryRow[]>([]);

  const loadHeaderData = useCallback(async () => {
    if (isDemo) {
      setUnreadAlerts(
        DEMO_PATIENTS.reduce(
          (acc, r) => acc + r.workspace.alerts.filter((a) => !a.is_acknowledged).length,
          0
        )
      );
      return;
    }
    try {
      const [alerts, roster] = await Promise.all([
        api.get<Array<{ is_acknowledged: boolean }>>("/api/v1/doctor/alerts"),
        api.get<PatientSummaryRow[]>("/api/v1/doctor/patients"),
      ]);
      setUnreadAlerts(alerts.filter((a) => !a.is_acknowledged).length);
      setLivePatients(roster);
    } catch {
      // silent
    }
  }, [isDemo]);

  useEffect(() => {
    loadHeaderData();
  }, [loadHeaderData]);

  useDashboardSocket(
    useCallback(() => {
      loadHeaderData();
    }, [loadHeaderData])
  );

  const selectablePatients = isDemo ? DEMO_PATIENTS.map((d) => d.summary) : livePatients;
  const filteredSelect = patientSearch.trim()
    ? selectablePatients.filter(
        (p) =>
          p.full_name.toLowerCase().includes(patientSearch.toLowerCase()) ||
          p.patient_code.toLowerCase().includes(patientSearch.toLowerCase())
      )
    : selectablePatients;

  return (
    <div className="min-h-screen flex bg-canvas dark:bg-[#0B1220]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-line bg-white p-3.5 transition-all dark:border-slate-800 dark:bg-[#131E30] lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "lg:w-20" : "w-60"}`}
      >
        <div className="flex items-center justify-between mb-6 px-1 pt-1">
          <Logo compact={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-accent"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-slate-600"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Doctor sidebar" className="space-y-1 flex-1">
          {DOCTOR_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={label}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                  isActive
                    ? "bg-primary-soft text-primary-accent border-l-[3px] border-primary"
                    : "text-muted hover:bg-canvas hover:text-ink dark:hover:bg-slate-800 dark:hover:text-white"
                } ${collapsed ? "justify-center px-2" : ""}`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-[#131E30]/95">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden rounded-lg p-2 text-ink dark:text-white"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="hidden xl:block">
                <p className="text-xs font-bold text-ink dark:text-white">
                  Good morning, {session?.full_name || "Doctor"}
                </p>
                <p className="text-[11px] text-muted">Clinician Portal</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              <div className="hidden md:flex items-center gap-1.5">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-muted absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Filter patient..."
                    className="w-36 rounded-xl border border-line bg-canvas pl-8 pr-2.5 py-1.5 text-xs focus:border-primary focus:outline-none dark:border-slate-700 dark:bg-[#0B1220]"
                  />
                </div>
                <select
                  aria-label="Select Patient"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      navigate(`/doctor/patients/${e.target.value}`);
                    }
                  }}
                  className="max-w-[190px] rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-[#0B1220]"
                >
                  <option value="">Select Patient ({filteredSelect.length})</option>
                  {filteredSelect.slice(0, 40).map((p) => (
                    <option key={p.patient_id} value={p.patient_id}>
                      {p.full_name} ({p.patient_code})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => navigate("/doctor/patients?add=1")}
                className="hidden sm:inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover transition"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add Patient</span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/doctor/alerts")}
                aria-label="Clinical alerts"
                className="relative flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink hover:bg-primary-soft hover:text-primary-accent dark:bg-[#0B1220] dark:text-slate-200"
              >
                <Bell className="h-4 w-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">
                    {unreadAlerts > 99 ? "99+" : unreadAlerts}
                  </span>
                )}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDropdownOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1.5 pr-2.5 text-xs font-semibold text-ink hover:border-primary/40 dark:border-slate-700 dark:bg-[#0B1220] dark:text-white"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-soft text-primary-accent">
                    <UserCheck className="h-4 w-4" />
                  </span>
                  <span className="hidden sm:inline">{session?.full_name || "Doctor"}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                </button>

                {dropdownOpen && (
                  <div className="absolute right-0 top-11 w-48 rounded-2xl border border-slate-100 bg-white p-2 shadow-lg dark:border-slate-800 dark:bg-slate-900 z-40">
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownOpen(false);
                        navigate("/doctor/messages");
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>Messages</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleDarkMode}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                      <span>{darkMode ? "Light Mode" : "Dark Mode"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        navigate("/");
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
