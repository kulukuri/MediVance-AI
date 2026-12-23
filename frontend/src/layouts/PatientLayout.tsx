import React, { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Bell,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  HeartPulse,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Pill,
  ReceiptText,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  User,
  X,
} from "lucide-react";
import { Logo, RiskBadge } from "../components/UIPrimitives";
import { useAuth } from "../context/AuthContext";
import { useDataMode } from "../context/ModeContext";
import { usePreferences } from "../context/PreferencesContext";
import { useDashboardSocket } from "../hooks/useDashboardSocket";
import { DEMO_PATIENTS } from "../data/demoPatients";
import { Language } from "../locales/i18n";
import { api } from "../services/api";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  is_read: boolean;
}

export const PatientLayout: React.FC = () => {
  const { session, logout } = useAuth();
  const { language, setLanguage, darkMode, toggleDarkMode } = usePreferences();
  const { isDemo } = useDataMode();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const samplePatient = DEMO_PATIENTS[0];
  const profileDetails = isDemo
    ? {
        age: samplePatient.summary.age,
        sex: samplePatient.summary.sex,
        area: samplePatient.summary.residence_type,
        riskScore: samplePatient.summary.risk_score,
        riskCategory: samplePatient.summary.risk_category,
      }
    : null;

  const loadNotifications = useCallback(async () => {
    if (isDemo) return;
    try {
      const list = await api.get<NotificationItem[]>("/api/v1/notifications");
      setNotifications(list);
    } catch {
      // silent fallback
    }
  }, [isDemo]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useDashboardSocket(
    useCallback(() => {
      loadNotifications();
    }, [loadNotifications])
  );

  const markRead = async (id: string) => {
    try {
      await api.post(`/api/v1/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {
      // ignore
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const navItems = [
    { to: "/patient", label: t("navOverview"), icon: LayoutDashboard, end: true },
    { to: "/patient/health", label: t("navMyHealth"), icon: HeartPulse, end: false },
    { to: "/patient/risk-details", label: t("navRiskAssessment"), icon: ShieldAlert, end: false },
    { to: "/patient/history", label: t("navHealthHistory"), icon: History, end: false },
    { to: "/patient/reports", label: t("navReports"), icon: FileText, end: false },
    { to: "/patient/claims", label: "My Claims", icon: ReceiptText, end: false },
    { to: "/patient/appointments", label: t("navAppointments"), icon: Calendar, end: false },
    { to: "/patient/medications", label: t("navMedications"), icon: Pill, end: false },
    { to: "/patient/profile", label: t("navSettings"), icon: Settings, end: false },
  ];

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.toLowerCase();
    if (q.includes("report") || q.includes("lab")) navigate("/patient/reports");
    else if (q.includes("claim") || q.includes("insurance")) navigate("/patient/claims");
    else if (q.includes("appoint")) navigate("/patient/appointments");
    else if (q.includes("med")) navigate("/patient/medications");
    else if (q.includes("risk")) navigate("/patient/risk-details");
    else if (q.includes("hist")) navigate("/patient/history");
    else navigate("/patient/health");
  };

  return (
    <div className="min-h-screen flex bg-canvas dark:bg-[#0B1220]">
      {/* Fixed/Collapsible Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-line bg-white p-3.5 transition-all dark:border-slate-800 dark:bg-[#131E30] lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "lg:w-20" : "w-60"}`}
      >
        <div className="flex items-center justify-between mb-6 px-1.5 pt-1">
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

        <nav aria-label="Patient sidebar" className="space-y-1 flex-1">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={label}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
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

        <button
          type="button"
          onClick={() => {
            logout();
            navigate("/");
          }}
          className={`mt-4 flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 ${
            collapsed ? "justify-center px-2" : ""
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>{t("logout")}</span>}
        </button>
      </aside>

      {/* Main Content Shell */}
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
              <div className="hidden sm:block">
                <p className="text-xs font-bold text-ink dark:text-white">
                  {session?.full_name || "Patient Portal"}
                </p>
                <p className="text-[11px] text-muted">
                  {new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <form onSubmit={handleQuickSearch} className="hidden md:block relative">
                <Search className="h-3.5 w-3.5 text-muted absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to labs, meds, reports..."
                  className="w-52 rounded-xl border border-line bg-canvas pl-8 pr-3 py-1.5 text-xs focus:border-primary focus:outline-none dark:border-slate-700 dark:bg-[#0B1220]"
                />
              </form>

              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                aria-label="Language selector"
                className="rounded-xl border border-line bg-white px-2 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-[#0B1220]"
              >
                <option value="en">EN</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिन्दी</option>
              </select>

              <button
                type="button"
                onClick={toggleDarkMode}
                aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-muted hover:bg-primary-soft hover:text-primary-accent dark:bg-[#0B1220] dark:text-slate-200 transition"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    loadNotifications();
                  }}
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink hover:bg-primary-soft hover:text-primary-accent dark:bg-[#0B1220] dark:text-slate-200"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-11 w-72 rounded-2xl border border-line bg-white p-3.5 shadow-lg dark:border-slate-800 dark:bg-[#131E30] z-40">
                    <p className="text-xs font-bold mb-2">Notifications</p>
                    {notifications.length === 0 ? (
                      <p className="text-xs text-muted">No notifications.</p>
                    ) : (
                      <ul className="space-y-2 max-h-60 overflow-y-auto">
                        {notifications.slice(0, 6).map((n) => (
                          <li key={n.id} className="rounded-xl bg-canvas p-2 text-xs dark:bg-[#0B1220]">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold">{n.title}</p>
                              {!n.is_read && (
                                <button type="button" onClick={() => markRead(n.id)} aria-label="Mark read" className="text-primary-accent">
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-muted mt-0.5">{n.body}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((o) => !o)}
                  aria-label="Patient Profile"
                  className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1.5 pr-2.5 text-xs font-semibold text-ink hover:border-primary/40 dark:border-slate-700 dark:bg-[#0B1220] dark:text-white"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-soft text-primary-accent">
                    <User className="h-4 w-4" />
                  </span>
                  <span className="hidden sm:inline max-w-[120px] truncate">{session?.full_name || "Patient"}</span>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 top-11 w-72 rounded-2xl border border-line bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-[#131E30] z-40">
                    <div className="flex items-center gap-3 pb-3 border-b border-line dark:border-slate-800">
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary-accent">
                        <User className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-ink dark:text-white truncate">{session?.full_name || "Patient"}</p>
                        {session?.username && <p className="text-[11px] text-muted truncate">@{session.username}</p>}
                      </div>
                    </div>

                    <div className="py-3 space-y-1.5 text-xs border-b border-line dark:border-slate-800">
                      <p className="font-semibold text-ink dark:text-white">Personal Details</p>
                      {profileDetails ? (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                          <span className="text-muted">Age</span>
                          <span className="font-semibold text-ink dark:text-white">{profileDetails.age ?? "—"}</span>
                          <span className="text-muted">Gender</span>
                          <span className="font-semibold text-ink dark:text-white">{profileDetails.sex ?? "—"}</span>
                          <span className="text-muted">Area</span>
                          <span className="font-semibold text-ink dark:text-white">{profileDetails.area ?? "—"}</span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted">Your details will appear here once the clinic server is connected.</p>
                      )}
                    </div>

                    {profileDetails && (
                      <div className="py-3 space-y-2 border-b border-line dark:border-slate-800">
                        <p className="text-xs font-semibold text-ink dark:text-white">Health Risk Level</p>
                        <div className="flex items-center justify-between gap-2">
                          <RiskBadge category={profileDetails.riskCategory} />
                          <span className="text-[11px] font-semibold text-muted">
                            Score: {profileDetails.riskScore !== null ? `${profileDetails.riskScore}/100` : "—"}
                          </span>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate("/patient/profile");
                      }}
                      className="mt-3 w-full rounded-xl bg-primary-soft px-3 py-2 text-xs font-semibold text-primary-accent hover:bg-primary hover:text-white transition"
                    >
                      View Full Profile
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {isDemo && (
            <div className="bg-amber-50 border-t border-amber-200 px-4 py-1.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-900">
              Sample health information is shown for illustration.
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
