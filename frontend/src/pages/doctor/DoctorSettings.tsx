import React from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, Moon, Sun } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePreferences } from "../../context/PreferencesContext";

export const DoctorSettings: React.FC = () => {
  const { session, logout } = useAuth();
  const { darkMode, toggleDarkMode } = usePreferences();
  const navigate = useNavigate();

  return (
    <div className="space-y-5 max-w-2xl">
      <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Doctor Settings</h1>
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4 text-xs">
        <div>
          <p className="text-sm font-bold text-[#0F172A] dark:text-white">{session?.full_name || "Doctor"}</p>
          <p className="text-[#64748B]">Verified Clinician Account</p>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
          <div>
            <p className="font-semibold">About This Preview</p>
            <p className="text-[#64748B]">This preview uses sample patient records for illustration. When the clinic server is connected, real patient records will appear instead.</p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="font-semibold">Theme Appearance</p>
          <button type="button" onClick={toggleDarkMode} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 font-semibold dark:bg-slate-800">
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? "Light Mode" : "Dark Mode"}</span>
          </button>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              logout();
              navigate("/");
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2 font-semibold text-[#DC2626]"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );
};
