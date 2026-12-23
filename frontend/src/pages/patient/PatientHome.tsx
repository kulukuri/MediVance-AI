import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ArrowRight,
  Calendar,
  Droplets,
  FileText,
  Heart,
  Scale,
  Upload,
  Volume2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SparklineCard } from "../../components/charts/SparklineCard";
import { LoadingSkeleton, RiskBadge, RiskProgressRing, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { usePreferences } from "../../context/PreferencesContext";
import { DEMO_PATIENTS } from "../../data/demoPatients";
import { api } from "../../services/api";

interface PatientDashboardData {
  patient_name: string;
  risk_assessment: {
    id: string;
    risk_score: number;
    risk_category: string;
    confidence_score?: number;
    prediction_target: string;
    assessed_at: string;
    follow_up_message: string;
  } | null;
  blood_pressure: { systolic: number | null; diastolic: number | null; unit: string };
  heart_rate: { bpm: number | null; unit: string };
  next_appointment: {
    id: string;
    consultation_type: string;
    scheduled_at: string;
    doctor_name: string;
  } | null;
  data_quality?: { tier: string; completeness_pct: number; confidence_score?: number };
  triage?: { priority_level: string; triage_score?: number };
}

export const PatientHome: React.FC = () => {
  const navigate = useNavigate();
  const { isDemo } = useDataMode();
  const { speakText } = usePreferences();
  const { t } = useTranslation();

  const [metricFilter, setMetricFilter] = useState<"sbp" | "hr" | "glucose" | "bmi">("sbp");
  const [rangeFilter, setRangeFilter] = useState<"weekly" | "monthly" | "yearly">("monthly");

  const dashQuery = useQuery({
    queryKey: ["patient", "dashboard", isDemo],
    enabled: !isDemo,
    queryFn: () => api.get<PatientDashboardData>("/api/v1/patient/dashboard"),
  });

  const timelineQuery = useQuery({
    queryKey: ["patient", "timeline", isDemo],
    enabled: !isDemo,
    queryFn: () =>
      api.get<{
        vitals: Array<{
          recorded_at: string;
          systolic_bp_mmhg: number | null;
          diastolic_bp_mmhg?: number | null;
          heart_rate_bpm: number | null;
          bmi?: number | null;
        }>;
        labs: Array<{ id: string; test_name: string; value_numeric: number; unit: string; measured_at: string }>;
        risk_trends: Array<{ summary: string; trend_status: string; recorded_at: string }>;
      }>("/api/v1/patient/timeline"),
  });

  const docsQuery = useQuery({
    queryKey: ["patient", "documents", isDemo],
    enabled: !isDemo,
    queryFn: () =>
      api.get<Array<{ id: string; file_name: string; document_type: string; uploaded_at: string }>>(
        "/api/v1/patient/documents"
      ),
  });

  const demoRecord = DEMO_PATIENTS[0].workspace;

  const data = useMemo(() => {
    if (isDemo) {
      const lastV = demoRecord.vitals_history[demoRecord.vitals_history.length - 1];
      const pred = demoRecord.risk_assessments[0] || null;
      return {
        patient_name: demoRecord.patient.full_name,
        risk_assessment: pred
          ? {
              id: pred.id,
              risk_score: pred.risk_score ?? 0,
              risk_category: pred.risk_category,
              prediction_target: pred.prediction_target,
              assessed_at: pred.assessed_at,
              follow_up_message: pred.explanation_summary || "",
            }
          : null,
        blood_pressure: {
          systolic: lastV?.systolic_bp_mmhg ?? null,
          diastolic: lastV?.diastolic_bp_mmhg ?? null,
          unit: "mmHg",
        },
        heart_rate: { bpm: lastV?.heart_rate_bpm ?? null, unit: "bpm" },
        next_appointment: {
          id: "demo-appt",
          consultation_type: "Follow-up Review (Demo)",
          scheduled_at: new Date(Date.now() + 5 * 86400000).toISOString(),
          doctor_name: "Dr. Ravi Kumar",
        },
        vitals: demoRecord.vitals_history,
        labs: demoRecord.labs,
        docs: demoRecord.documents,
        updates: demoRecord.risk_trends,
      };
    }

    return {
      patient_name: dashQuery.data?.patient_name || "Patient",
      risk_assessment: dashQuery.data?.risk_assessment || null,
      blood_pressure: dashQuery.data?.blood_pressure || { systolic: null, diastolic: null, unit: "mmHg" },
      heart_rate: dashQuery.data?.heart_rate || { bpm: null, unit: "bpm" },
      next_appointment: dashQuery.data?.next_appointment || null,
      vitals: timelineQuery.data?.vitals || [],
      labs: timelineQuery.data?.labs || [],
      docs: docsQuery.data || [],
      updates: timelineQuery.data?.risk_trends || [],
    };
  }, [isDemo, demoRecord, dashQuery.data, timelineQuery.data, docsQuery.data]);

  if (!isDemo && dashQuery.isLoading) return <LoadingSkeleton rows={4} />;
  if (!isDemo && dashQuery.isError) {
    return (
      <StatusBanner
        type="error"
        message={dashQuery.error instanceof Error ? dashQuery.error.message : "Could not load overview."}
        onRetry={() => dashQuery.refetch()}
      />
    );
  }

  const latestGlucose = data.labs.find((l) => l.test_name === "blood_glucose_mgdl");
  const latestHba1c = data.labs.find((l) => l.test_name === "hba1c_pct");
  const latestBmi = [...data.vitals].reverse().find((v) => v.bmi)?.bmi ?? null;

  const hrSeries = data.vitals.filter((v) => v.heart_rate_bpm).map((v) => ({ v: Number(v.heart_rate_bpm) }));
  const bpSeries = data.vitals.filter((v) => v.systolic_bp_mmhg).map((v) => ({ v: Number(v.systolic_bp_mmhg) }));
  const bmiSeries = data.vitals.filter((v) => v.bmi).map((v) => ({ v: Number(v.bmi) }));
  const glucSeries = data.labs
    .filter((l) => l.test_name === "blood_glucose_mgdl")
    .map((l) => ({ v: Number(l.value_numeric) }));

  const bpText =
    data.blood_pressure.systolic && data.blood_pressure.diastolic
      ? `${Math.round(data.blood_pressure.systolic)}/${Math.round(data.blood_pressure.diastolic)}`
      : "—";
  const hrText = data.heart_rate.bpm ? `${Math.round(data.heart_rate.bpm)}` : "—";
  const glucoseText = latestGlucose ? `${latestGlucose.value_numeric}` : latestHba1c ? `${latestHba1c.value_numeric}` : "—";
  const glucoseUnit = latestGlucose ? "mg/dL" : latestHba1c ? "% HbA1c" : "mg/dL";
  const bmiText = latestBmi ? `${Number(latestBmi).toFixed(1)}` : "—";

  const chartSliceCount = rangeFilter === "weekly" ? 4 : rangeFilter === "monthly" ? 6 : 12;
  const trendData = data.vitals.slice(-chartSliceCount).map((v: any) => ({
    date: new Date(v.recorded_at).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    value:
      metricFilter === "sbp"
        ? v.systolic_bp_mmhg
        : metricFilter === "hr"
        ? v.heart_rate_bpm
        : metricFilter === "bmi"
        ? v.bmi
        : v.blood_glucose_mgdl ?? latestGlucose?.value_numeric ?? null,
  })).filter((p) => p.value !== null && p.value !== undefined);

  const risk = data.risk_assessment;
  const spokenSummary = `${t("greetingPrefix")} ${data.patient_name}. ${
    risk
      ? `${t("healthRiskTitle")}: ${Math.round(risk.risk_score)} out of 100, ${risk.risk_category} Risk.`
      : t("assessmentUnavailable")
  }`;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink dark:text-white">
            {t("greetingPrefix")}, {data.patient_name}
          </h1>
          <p className="text-xs text-muted">{t("overviewSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => speakText(spokenSummary)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:border-primary hover:text-primary-accent dark:border-slate-800 dark:bg-[#131E30]"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>{t("speakSummary")}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/patient/health")}
            className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover transition"
          >
            {t("updateHealth")}
          </button>
          <button
            type="button"
            onClick={() => navigate("/patient/reports")}
            className="inline-flex items-center gap-1 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-primary hover:text-primary-accent dark:border-slate-800 dark:bg-[#131E30] dark:text-white"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{t("uploadReport")}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/patient/appointments")}
            className="rounded-xl border border-primary px-3 py-1.5 text-xs font-semibold text-primary-accent hover:bg-primary-soft transition"
          >
            {t("bookAppointment")}
          </button>
        </div>
      </div>

      {/* First Row: 4 Compact Vital Summary Cards with Blue Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SparklineCard
          title={t("heartRate")}
          value={hrText}
          unit="bpm"
          trend={hrSeries.length > 1 ? "Recorded trend" : "Latest reading"}
          color="#1560BD"
          icon={<Activity className="h-4 w-4 text-primary-accent" />}
          series={hrSeries}
        />
        <SparklineCard
          title={t("bloodPressure")}
          value={bpText}
          unit="mmHg"
          trend={bpSeries.length > 1 ? "Systolic trend" : "Latest reading"}
          color="#3B82F6"
          icon={<Heart className="h-4 w-4 text-primary-accent" />}
          series={bpSeries}
        />
        <SparklineCard
          title={t("bloodGlucose")}
          value={glucoseText}
          unit={glucoseUnit}
          trend={latestGlucose || latestHba1c ? "Latest lab" : "No lab recorded"}
          color="#1D4ED8"
          icon={<Droplets className="h-4 w-4 text-primary-accent" />}
          series={glucSeries}
        />
        <SparklineCard
          title={t("bmiLabel")}
          value={bmiText}
          unit="kg/m²"
          trend={bmiSeries.length > 1 ? "Weight/BMI trend" : "Height & weight"}
          color="#60A5FA"
          icon={<Scale className="h-4 w-4 text-primary-accent" />}
          series={bmiSeries}
        />
      </div>

      {/* Second Row: Interactive Health Trends (Left) + Latest Risk Assessment (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink dark:text-white">{t("healthTrends")}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={metricFilter}
                onChange={(e) => setMetricFilter(e.target.value as any)}
                aria-label="Select measurement"
                className="rounded-xl border border-line px-2.5 py-1 text-xs focus:border-primary dark:border-slate-700 dark:bg-[#0B1220]"
              >
                <option value="sbp">Systolic BP (mmHg)</option>
                <option value="hr">Heart Rate (bpm)</option>
                <option value="bmi">BMI (kg/m²)</option>
                <option value="glucose">Blood Glucose (mg/dL)</option>
              </select>
              <div className="flex rounded-xl bg-canvas p-0.5 text-[11px] dark:bg-[#0B1220]">
                {(["weekly", "monthly", "yearly"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRangeFilter(r)}
                    className={`rounded-lg px-2.5 py-1 font-semibold capitalize ${
                      rangeFilter === r ? "bg-white text-primary-accent shadow-xs dark:bg-[#131E30]" : "text-muted"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl bg-canvas/60 text-xs text-muted dark:bg-[#0B1220]/50">
              No historical measurements recorded for this metric yet.
            </div>
          ) : trendData.length === 1 ? (
            <div className="flex h-48 flex-col items-center justify-center rounded-xl bg-primary-soft/45 p-4 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-accent">
                Single Recorded Measurement
              </p>
              <p className="mt-1 text-3xl font-bold text-ink dark:text-white">
                {trendData[0].value}{" "}
                <span className="text-xs font-medium text-muted">
                  {metricFilter === "sbp"
                    ? "mmHg"
                    : metricFilter === "hr"
                    ? "bpm"
                    : metricFilter === "bmi"
                    ? "kg/m²"
                    : "mg/dL"}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-muted">Recorded on {trendData[0].date}</p>
              <p className="mt-2 max-w-sm text-[11px] text-muted">
                Insufficient history for a trend chart — add at least 2 measurements over time in My Health.
              </p>
            </div>
          ) : (
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="mvTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1560BD" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#E8F0FC" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="#1560BD"
                    fill="url(#mvTrendFill)"
                    strokeWidth={2.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink dark:text-white">{t("healthRiskTitle")}</h2>
            <RiskBadge category={risk ? risk.risk_category : "Unavailable"} />
          </div>

          <div className="flex items-center gap-4">
            <RiskProgressRing score={risk ? risk.risk_score : null} category={risk ? risk.risk_category : "Unavailable"} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-semibold text-ink dark:text-white">
                {risk ? risk.prediction_target : t("assessmentUnavailable")}
              </p>
              <p className="text-[11px] text-muted">
                {risk ? `Assessed: ${new Date(risk.assessed_at).toLocaleDateString()}` : t("assessmentUnavailableSub")}
              </p>
              {risk?.follow_up_message && (
                <p className="text-xs text-muted line-clamp-2">{risk.follow_up_message}</p>
              )}
              {(dashQuery.data?.data_quality || dashQuery.data?.triage || isDemo) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="rounded-full bg-canvas px-2 py-0.5 text-[10px] font-semibold text-muted dark:bg-[#0B1220]">
                    TRUST:{" "}
                    {isDemo
                      ? `${demoRecord.data_quality.completeness_pct}%`
                      : `${dashQuery.data?.data_quality?.confidence_score ?? dashQuery.data?.data_quality?.completeness_pct ?? 0}%`}
                  </span>
                  <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary-accent">
                    TRIAGE: {isDemo ? demoRecord.triage.priority_level : dashQuery.data?.triage?.priority_level || "Routine review"}
                  </span>
                </div>
              )}
            </div>
          </div>

          <Link
            to="/patient/risk-details"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary-soft py-2 text-xs font-semibold text-primary-accent hover:bg-primary hover:text-white transition"
          >
            <span>{t("viewDetails")}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Third Row: Recent Reports, Upcoming Appointment, Important Health Updates */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-surface p-4 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-ink dark:text-white">Recent Medical Reports</h3>
            <Link to="/patient/reports" className="text-[11px] font-semibold text-primary-accent hover:underline">
              All
            </Link>
          </div>
          {data.docs.length === 0 ? (
            <p className="text-xs text-muted">No uploaded documents yet.</p>
          ) : (
            data.docs.slice(0, 2).map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2 text-xs dark:bg-[#0B1220]">
                <span className="flex items-center gap-1.5 truncate font-medium">
                  <FileText className="h-3.5 w-3.5 text-primary-accent shrink-0" />
                  <span className="truncate">{d.file_name}</span>
                </span>
                <span className="text-[10px] text-muted capitalize shrink-0">{d.document_type}</span>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl bg-surface p-4 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-ink dark:text-white">{t("nextAppointment")}</h3>
            <Link to="/patient/appointments" className="text-[11px] font-semibold text-primary-accent hover:underline">
              Manage
            </Link>
          </div>
          {data.next_appointment ? (
            <div className="rounded-xl bg-primary-soft/65 p-3 text-xs">
              <p className="font-semibold text-ink dark:text-white">{data.next_appointment.consultation_type}</p>
              <p className="text-[11px] text-muted mt-0.5 flex items-center gap-1">
                <Calendar className="h-3 w-3 text-primary-accent" />
                {new Date(data.next_appointment.scheduled_at).toLocaleString()} · {data.next_appointment.doctor_name}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted">{t("noAppointment")}</p>
          )}
        </div>

        <div className="rounded-2xl bg-surface p-4 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-ink dark:text-white">Important Health Updates</h3>
            <Link to="/patient/history" className="text-[11px] font-semibold text-primary-accent hover:underline">
              History
            </Link>
          </div>
          {data.updates.length === 0 ? (
            <p className="text-xs text-muted">Updates appear as you record readings over time.</p>
          ) : (
            data.updates.slice(0, 2).map((u, idx) => (
              <div key={idx} className="rounded-xl bg-canvas px-3 py-2 text-xs dark:bg-[#0B1220]">
                <p className="font-semibold capitalize">{u.trend_status}</p>
                <p className="text-[11px] text-muted truncate">{u.summary}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </motion.div>
  );
};
