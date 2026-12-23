import React, { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Activity, ChevronLeft, ChevronRight, Cpu, FileCheck, LayoutDashboard, LogOut, Menu, Moon, Sun, Users, X } from "lucide-react";
import { ConfirmDialog, Logo } from "../components/UIPrimitives";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";

const ADMIN_NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/users", label: "Users & Verification", icon: Users, end: false },
  { to: "/admin/models", label: "Models & Fairness", icon: Cpu, end: false },
  { to: "/admin/infrastructure", label: "Kafka & Datasets", icon: Activity, end: false },
  { to: "/admin/audit", label: "Audit Logs", icon: FileCheck, end: false },
];

export const AdminLayout: React.FC = () => {
  const { logout } = useAuth();
  const { darkMode, toggleDarkMode } = usePreferences();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-canvas dark:bg-[#0B1220]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-line bg-white p-4 transition-all dark:border-slate-800 dark:bg-[#131E30] md:static md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "md:w-20" : "w-60"}`}
      >
        <div className="mb-8 flex items-center justify-between gap-2">
          <div>
            <Logo compact={collapsed} />
            {!collapsed && <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Administration</p>}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-accent"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="md:hidden text-slate-400 hover:text-slate-600"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Admin navigation" className="space-y-1.5 flex-1">
          {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={label}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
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

        <div className="space-y-1 pt-4 border-t border-line dark:border-slate-800">
          <button
            type="button"
            onClick={toggleDarkMode}
            className={`flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-muted hover:bg-canvas dark:text-slate-300 dark:hover:bg-slate-800 ${
              collapsed ? "justify-center px-2" : ""
            }`}
          >
            {darkMode ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
            {!collapsed && <span>{darkMode ? "Light Mode" : "Dark Mode"}</span>}
          </button>
          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            className={`flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 ${
              collapsed ? "justify-center px-2" : ""
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden flex items-center justify-between border-b border-line bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#131E30]">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            className="rounded-lg p-1.5 text-ink dark:text-white"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Logo />
          <button type="button" onClick={() => setLogoutOpen(true)} className="text-xs font-semibold text-[#DC2626]">
            Logout
          </button>
        </header>
        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        open={logoutOpen}
        title="Sign Out?"
        description="Sign out of the MediVance AI Administrator session?"
        confirmLabel="Logout"
        variant="danger"
        onCancel={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          logout();
          navigate("/");
        }}
      />
    </div>
  );
};
