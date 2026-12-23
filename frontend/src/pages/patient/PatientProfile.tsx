import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LogOut, Moon, ShieldCheck, Sun } from "lucide-react";
import { ConfirmDialog, RiskBadge, StatusBanner } from "../../components/UIPrimitives";
import { useAuth } from "../../context/AuthContext";
import { usePreferences } from "../../context/PreferencesContext";
import { api } from "../../services/api";
import { t } from "../../utils/i18n";

interface ConsentItem {
  id: string;
  consent_type: string;
  granted: boolean;
  recorded_at: string;
}

interface HealthProfileResponse {
  profile_data: Record<string, any>;
  provenance_map: Record<string, string>;
}

interface RiskAssessmentResponse {
  available: boolean;
  assessments?: Array<{
    risk_score?: number | null;
    risk_category?: string;
  }>;
}

interface BackendClaimItem {
  id: string;
  billed_amount_inr?: number | null;
  paid_amount_inr?: number | null;
}

const formatAmount = (n: number | null | undefined) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `Rs ${n.toLocaleString("en-IN")}`;
};

export const PatientProfile: React.FC = () => {
  const { session, logout } = useAuth();
  const { language, darkMode, toggleDarkMode } = usePreferences();
  const navigate = useNavigate();

  const [consents, setConsents] = useState<ConsentItem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const loadConsents = useCallback(async () => {
    const con = await api.get<ConsentItem[]>("/api/v1/patient/consent").catch(() => []);
    setConsents(con);
  }, []);

  useEffect(() => {
    loadConsents();
  }, [loadConsents]);

  const profileQuery = useQuery({
    queryKey: ["patient", "health-profile", session?.mrd_no || session?.user_id],
    queryFn: () => api.get<HealthProfileResponse>("/api/v1/patient/health-profile"),
  });

  const riskQuery = useQuery({
    queryKey: ["patient", "risk-assessment", session?.mrd_no || session?.user_id],
    queryFn: () => api.get<RiskAssessmentResponse>("/api/v1/patient/risk-assessment"),
  });

  const claimsQuery = useQuery({
    queryKey: ["patient", "claims", session?.mrd_no || session?.user_id],
    queryFn: () => api.get<BackendClaimItem[]>("/api/v1/patient/claims").catch(() => []),
  });

  const toggleMonitoringConsent = async (granted: boolean) => {
    try {
      await api.post("/api/v1/patient/consent", {
        consent_type: "clinical_monitoring",
        granted,
      });
      setMsg(granted ? "Health monitoring consent enabled." : "Health monitoring consent revoked.");
      await loadConsents();
    } catch {
      // ignore
    }
  };

  const latestConsent = consents.find((c) => c.consent_type === "clinical_monitoring");
  const isMonitoringGranted = latestConsent ? latestConsent.granted : true;

  const d = profileQuery.data?.profile_data || {};
  const latestAssessment = riskQuery.data?.assessments?.[0];
  const riskScore =
    typeof latestAssessment?.risk_score === "number" && !Number.isNaN(latestAssessment.risk_score)
      ? latestAssessment.risk_score
      : null;
  const riskCategory = latestAssessment?.risk_category || "Unavailable";

  const claims = claimsQuery.data || [];
  const hasBilling = claims.some(
    (c) =>
      (typeof c.billed_amount_inr === "number" && c.billed_amount_inr > 0) ||
      (typeof c.paid_amount_inr === "number" && c.paid_amount_inr > 0)
  );
  const totalBilled = claims.reduce(
    (s, c) =>
      s +
      (typeof c.billed_amount_inr === "number" && !Number.isNaN(c.billed_amount_inr)
        ? c.billed_amount_inr
        : 0),
    0
  );
  const totalCovered = claims.reduce(
    (s, c) =>
      s +
      (typeof c.paid_amount_inr === "number" && !Number.isNaN(c.paid_amount_inr)
        ? c.paid_amount_inr
        : 0),
    0
  );

  const livingConditions = useMemo(
    () => [
      {
        label: "Income Quintile",
        value: d.mpce_quintile !== null && d.mpce_quintile !== undefined ? `Level ${d.mpce_quintile} of 5` : "N/A",
      },
      {
        label: "Education Level",
        value: d.education_level !== null && d.education_level !== undefined ? String(d.education_level) : "N/A",
      },
      {
        label: "Employment",
        value:
          d.currently_working !== null && d.currently_working !== undefined
            ? d.currently_working
              ? "Working"
              : "Not Working"
            : "N/A",
      },
      {
        label: "Health Insurance",
        value:
          d.has_health_insurance !== null && d.has_health_insurance !== undefined
            ? d.has_health_insurance
              ? "Yes"
              : "No"
            : "N/A",
      },
      {
        label: "Solid Cooking Fuel",
        value:
          d.solid_cooking_fuel !== null && d.solid_cooking_fuel !== undefined
            ? d.solid_cooking_fuel
              ? "Yes"
              : "No"
            : "N/A",
      },
      {
        label: "Visits Recorded",
        value: d.total_visits !== null && d.total_visits !== undefined ? String(d.total_visits) : "N/A",
      },
      {
        label: "Latest Encounter",
        value: d.latest_encounter_id ? String(d.latest_encounter_id) : "N/A",
      },
    ],
    [d]
  );

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">{t(language, "navProfile")}</h1>

      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}

      {/* Personal & Risk Summary */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0">
            <p className="text-base font-bold text-[#0F172A] dark:text-white">
              {session?.full_name || (d.mrd_no ? `MRD ${d.mrd_no}` : "Patient")}
            </p>
            {session?.username && <p className="text-xs text-[#64748B]">@{session.username}</p>}
          </div>
          <RiskBadge category={riskCategory} />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <p className="text-[#64748B]">Age</p>
            <p className="font-bold text-ink dark:text-white">{d.age ?? "N/A"}</p>
          </div>
          <div>
            <p className="text-[#64748B]">Gender</p>
            <p className="font-bold text-ink dark:text-white">{d.sex ?? "N/A"}</p>
          </div>
          <div>
            <p className="text-[#64748B]">Area</p>
            <p className="font-bold text-ink dark:text-white">{d.residence_type ?? "N/A"}</p>
          </div>
          <div>
            <p className="text-[#64748B]">Risk Score</p>
            <p className="font-bold text-ink dark:text-white">
              {riskScore !== null ? `${riskScore}/100` : "N/A"}
            </p>
          </div>
        </div>

        <Link
          to="/patient/risk-details"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-accent hover:underline"
        >
          See why this score
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* My Claims Summary */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold text-ink dark:text-white">My Claims</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-[#64748B]">Claims Submitted</p>
            <p className="font-bold text-ink dark:text-white">
              {claimsQuery.isLoading ? "..." : String(claims.length)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-[#64748B]">Total Billed</p>
            <p className="font-bold text-ink dark:text-white">
              {hasBilling ? formatAmount(totalBilled) : "N/A"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-[#64748B]">Insurance Covered</p>
            <p className="font-bold text-ink dark:text-white">
              {hasBilling ? formatAmount(totalCovered) : "N/A"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-[#64748B]">Your Share</p>
            <p className="font-bold text-ink dark:text-white">
              {hasBilling ? formatAmount(totalBilled - totalCovered) : "N/A"}
            </p>
          </div>
        </div>
        <Link
          to="/patient/claims"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-accent hover:underline"
        >
          View all claim statements
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Living Conditions */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold text-ink dark:text-white">Living Conditions &amp; Encounter Profile</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {livingConditions.map((item) => (
            <div key={item.label}>
              <p className="text-[#64748B]">{item.label}</p>
              <p className="font-bold text-ink dark:text-white capitalize">{item.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Daily Habits & Recorded Vitals */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold text-ink dark:text-white">Recorded Vitals &amp; Habits</h2>
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-[#64748B]">Blood Pressure</p>
            <p className="font-bold text-ink dark:text-white">
              {d.systolic_bp_mmhg && d.diastolic_bp_mmhg
                ? `${d.systolic_bp_mmhg}/${d.diastolic_bp_mmhg} mmHg`
                : "N/A"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-[#64748B]">Heart Rate</p>
            <p className="font-bold text-ink dark:text-white">
              {d.heart_rate_bpm ? `${d.heart_rate_bpm} bpm` : "N/A"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-[#64748B]">Blood Glucose</p>
            <p className="font-bold text-ink dark:text-white">
              {d.lab_glucose_mgdl ? `${d.lab_glucose_mgdl} mg/dL` : "N/A"}
            </p>
          </div>
        </div>
      </div>

      {/* Health Monitoring Consent */}
      <div className="rounded-2xl bg-surface p-6 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary-accent" />
          <h2 className="text-sm font-bold text-ink dark:text-white">Health Monitoring Consent</h2>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas p-4 text-xs dark:bg-[#0B1220]">
          <div>
            <p className="font-semibold text-ink dark:text-white">Health Monitoring &amp; Risk Support</p>
            <p className="text-muted mt-0.5">
              Status:{" "}
              <strong className={isMonitoringGranted ? "text-[#16A34A]" : "text-[#DC2626]"}>
                {isMonitoringGranted ? "Granted" : "Revoked"}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => toggleMonitoringConsent(!isMonitoringGranted)}
            className={`rounded-xl px-4 py-2 font-semibold text-white ${
              isMonitoringGranted ? "bg-slate-600 hover:bg-slate-700" : "bg-primary hover:bg-primary-hover"
            }`}
          >
            {isMonitoringGranted ? "Revoke Consent" : "Grant Consent"}
          </button>
        </div>
      </div>

      {/* Appearance */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
        <button
          type="button"
          onClick={toggleDarkMode}
          className="inline-flex items-center gap-2 rounded-lg bg-canvas px-4 py-1.5 text-xs font-semibold text-ink dark:bg-[#0B1220] dark:text-white"
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          <span>{darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => setLogoutOpen(true)}
        className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-red-200 bg-surface py-3.5 text-sm font-semibold text-[#DC2626] hover:bg-red-50 dark:border-red-900/50 dark:bg-[#131E30]"
      >
        <LogOut className="h-4 w-4" />
        <span>{t(language, "logout")}</span>
      </button>

      <ConfirmDialog
        open={logoutOpen}
        title="Sign Out?"
        description="Are you sure you want to log out of your MediVance AI patient session?"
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