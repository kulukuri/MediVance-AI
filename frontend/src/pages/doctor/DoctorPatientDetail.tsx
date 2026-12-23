import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Download, Play, Trash2 } from "lucide-react";
import {
  Bar,
  Bar as RBarChartBar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MessageContact, MessagesPanel } from "../../components/MessagesPanel";
import {
  ConfirmDialog,
  EmptyState,
  LoadingSkeleton,
  RiskBadge,
  RiskProgressRing,
  StatusBanner,
} from "../../components/UIPrimitives";
import { queryClient } from "../../lib/queryClient";
import { api } from "../../services/api";
import { PatientDetailWorkspace } from "../../types/api";

type TwinTab =
  | "overview"
  | "claims"
  | "ehr"
  | "clinical"
  | "labs"
  | "respiratory"
  | "behavioral"
  | "sdoh"
  | "utilization"
  | "risk"
  | "risk-calc"
  | "xai"
  | "care";

const TABS: Array<{ key: TwinTab; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "claims", label: "Claims Data" },
  { key: "ehr", label: "EHR Records" },
  { key: "clinical", label: "Clinical Information" },
  { key: "labs", label: "Laboratory Results" },
  { key: "respiratory", label: "Respiratory Health" },
  { key: "behavioral", label: "Behavioral & Wearables" },
  { key: "sdoh", label: "Living Conditions" },
  { key: "utilization", label: "Healthcare Utilization" },
  { key: "risk", label: "Risk Assessment" },
  { key: "risk-calc", label: "Risk Score Calculation" },
  { key: "xai", label: "Why This Score" },
  { key: "care", label: "Care Plan" },
];

const FieldCard: React.FC<{ label: string; value: unknown; unit?: string; source?: string }> = ({
  label,
  value,
  unit,
  source,
}) => {
  const display =
    value === null || value === undefined || value === ""
      ? "N/A"
      : typeof value === "boolean"
      ? value
        ? "Yes"
        : "No"
      : `${value}${unit ? ` ${unit}` : ""}`;
  return (
    <div className="rounded-xl bg-canvas p-3 text-xs border border-line dark:bg-[#0B1220] dark:border-slate-700">
      <p className="text-muted">{label}</p>
      <p className="mt-0.5 font-semibold text-ink dark:text-white">{display}</p>
      {source && (
        <p className="mt-1 text-[10px] text-primary-accent font-medium capitalize">
          {source.replace(/_/g, " ")}
        </p>
      )}
    </div>
  );
};

export const DoctorPatientDetail: React.FC = () => {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();

  const [tab, setTab] = useState<TwinTab>("overview");
  const [detail, setDetail] = useState<PatientDetailWorkspace | null>(null);
  const [patientUserId, setPatientUserId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [verifySbp, setVerifySbp] = useState("");
  const [verifyDbp, setVerifyDbp] = useState("");
  const [verifyHr, setVerifyHr] = useState("");
  const [verifySpo2, setVerifySpo2] = useState("");
  const [verifyWeight, setVerifyWeight] = useState("");
  const [verifyHeight, setVerifyHeight] = useState("");

  // Full lab panel state for doctors adding labs
  const [labHb, setLabHb] = useState("");
  const [labGlucose, setLabGlucose] = useState("");
  const [labCreatinine, setLabCreatinine] = useState("");
  const [labUrea, setLabUrea] = useState("");
  const [labPlatelets, setLabPlatelets] = useState("");
  const [labTlc, setLabTlc] = useState("");
  const [labBnp, setLabBnp] = useState("");
  const [labEf, setLabEf] = useState("");
  const [savingLabs, setSavingLabs] = useState(false);

  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [requestedTests, setRequestedTests] = useState("");
  const [medName, setMedName] = useState("");
  const [medDose, setMedDose] = useState("");
  const [medTime, setMedTime] = useState("");
  const [priority, setPriority] = useState("Priority review");
  const [overrideReason, setOverrideReason] = useState("");
  const [confirmOverrideOpen, setConfirmOverrideOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [selectedRiskIdx, setSelectedRiskIdx] = useState(0);
  const [simModel, setSimModel] = useState("MOSAIC_XGBoost_Regularized_ADT");
  const [simAge, setSimAge] = useState("");
  const [simBmi, setSimBmi] = useState("");
  const [simSbp, setSimSbp] = useState("");
  const [simDbp, setSimDbp] = useState("");
  const [simSmoking, setSimSmoking] = useState("never");
  const [simActive, setSimActive] = useState(true);
  const [simResult, setSimResult] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setSelectedRiskIdx(0);
    setSimResult(null);

    if (!patientId) {
      try {
        const roster = await api.get<Array<{ patient_id: string }>>("/api/v1/doctor/patients");
        if (roster.length > 0) {
          navigate(`/doctor/patients/${roster[0].patient_id}`, { replace: true });
          return;
        }
        setDetail(null);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not fetch patients.");
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const [res, roster] = await Promise.all([
        api.get<PatientDetailWorkspace>(`/api/v1/doctor/patients/${patientId}`),
        api.get<Array<{ patient_id: string; user_id?: string }>>("/api/v1/doctor/patients").catch(() => []),
      ]);
      setDetail(res);
      const match = roster.find((r) => r.patient_id === patientId);
      if (match?.user_id) setPatientUserId(match.user_id);
      setPriority(res.triage?.priority_level || "Routine review");
      const pd = res.digital_twin?.profile_data || {};
      setVerifySbp(pd.systolic_bp_mmhg ? String(pd.systolic_bp_mmhg) : "");
      setVerifyDbp(pd.diastolic_bp_mmhg ? String(pd.diastolic_bp_mmhg) : "");
      setVerifyHr(pd.heart_rate_bpm ? String(pd.heart_rate_bpm) : "");
      setVerifySpo2(pd.spo2_pct ? String(pd.spo2_pct) : "");
      setVerifyWeight(pd.weight_kg ? String(pd.weight_kg) : "");
      setVerifyHeight(pd.height_cm ? String(pd.height_cm) : "");
      setSimAge(pd.age ? String(pd.age) : "55");
      setSimBmi(pd.bmi ? String(pd.bmi) : "25");
      setSimSbp(pd.systolic_bp_mmhg ? String(pd.systolic_bp_mmhg) : "");
      setSimDbp(pd.diastolic_bp_mmhg ? String(pd.diastolic_bp_mmhg) : "");
      setSimSmoking(pd.smoking_status ? String(pd.smoking_status) : "never");
      setSimActive(pd.physically_active_weekly !== undefined ? Boolean(pd.physically_active_weekly) : true);
      if (res.risk_assessments?.[0]?.model_name) setSimModel(res.risk_assessments[0].model_name);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load patient record.");
    } finally {
      setLoading(false);
    }
  }, [navigate, patientId]);

  useEffect(() => {
    load();
  }, [load]);

  const submitVerifyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return;
    try {
      await api.put(`/api/v1/doctor/patients/${patientId}/verify-profile`, {
        systolic_bp_mmhg: verifySbp ? Number(verifySbp) : null,
        diastolic_bp_mmhg: verifyDbp ? Number(verifyDbp) : null,
        heart_rate_bpm: verifyHr ? Number(verifyHr) : null,
        spo2_pct: verifySpo2 ? Number(verifySpo2) : null,
        weight_kg: verifyWeight ? Number(verifyWeight) : null,
        height_cm: verifyHeight ? Number(verifyHeight) : null,
        mark_doctor_verified: true,
      });
      await queryClient.invalidateQueries({ queryKey: ["doctor"] });
      setStatusMsg("Clinical measurements verified and risk assessments refreshed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify clinical profile.");
    }
  };

  const submitAllLabs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId || !detail) return;
    setSavingLabs(true);
    setError(null);
    try {
      const labsPayload = [
        { test_code: "HB", test_name: "Hemoglobin", value: labHb, unit: "g/dL" },
        { test_code: "GLUCOSE", test_name: "Blood Glucose", value: labGlucose, unit: "mg/dL" },
        { test_code: "CREATININE", test_name: "Serum Creatinine", value: labCreatinine, unit: "mg/dL" },
        { test_code: "UREA", test_name: "Blood Urea", value: labUrea, unit: "mg/dL" },
        { test_code: "PLATELETS", test_name: "Platelets", value: labPlatelets, unit: "k/uL" },
        { test_code: "TLC", test_name: "Total Leukocyte Count", value: labTlc, unit: "cells/uL" },
        { test_code: "BNP", test_name: "BNP", value: labBnp, unit: "pg/mL" },
        { test_code: "EF", test_name: "Ejection Fraction", value: labEf, unit: "%" },
      ].filter((row) => row.value.trim() !== "");

      await api.post(`/api/v1/patients/${patientId}/encounters-and-labs`, {
        outcome: "ACTIVE",
        age: detail.patient.age,
        sex: detail.patient.sex,
        residence_type: detail.patient.residence_type,
        systolic_bp_mmhg: verifySbp ? Number(verifySbp) : null,
        diastolic_bp_mmhg: verifyDbp ? Number(verifyDbp) : null,
        heart_rate_bpm: verifyHr ? Number(verifyHr) : null,
        spo2_pct: verifySpo2 ? Number(verifySpo2) : null,
        labs: labsPayload,
      });

      setLabHb("");
      setLabGlucose("");
      setLabCreatinine("");
      setLabUrea("");
      setLabPlatelets("");
      setLabTlc("");
      setLabBnp("");
      setLabEf("");
      await queryClient.invalidateQueries({ queryKey: ["doctor"] });
      setStatusMsg(`Saved ${labsPayload.length} lab result(s) and re-scored risk for ${detail.patient.full_name}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save lab results.");
    } finally {
      setSavingLabs(false);
    }
  };

  const runSimulation = async () => {
    if (!detail || !patientId) return;
    setError(null);
    try {
      const res = await api.post(`/api/v1/doctor/patients/${patientId}/what-if`, {
        model_name: simModel,
        overrides: {
          age: simAge ? Number(simAge) : undefined,
          bmi: simBmi ? Number(simBmi) : undefined,
          sbp_mmhg: simSbp ? Number(simSbp) : undefined,
          dbp_mmhg: simDbp ? Number(simDbp) : undefined,
          smoking_status: simSmoking,
          physically_active_weekly: simActive,
        },
      });
      setSimResult(res);
    } catch (err) {
      setSimResult(null);
      setError(err instanceof Error ? err.message : "What-if simulation failed.");
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;
  if (error && !detail) return <StatusBanner type="error" message={error} onRetry={load} />;
  if (!detail || !detail.digital_twin) {
    return (
      <EmptyState
        title="No active patient selected"
        subtitle="Select a patient from the Patients list to view their full record."
      />
    );
  }

  const pd = detail.digital_twin.profile_data || {};
  const pm = detail.digital_twin.provenance_map || {};
  const src = (k: string) => pm[k] || "HDHI encounter";
  const risks = detail.risk_assessments || [];
  const sortedScoredRisks = [...risks]
    .filter((r) => r.risk_score !== null && r.risk_score !== undefined)
    .sort((a, b) => new Date(b.assessed_at || 0).getTime() - new Date(a.assessed_at || 0).getTime());
  const headerRisk = sortedScoredRisks[0] || risks[0] || null;
  const headerScore =
    headerRisk?.risk_score !== null && headerRisk?.risk_score !== undefined
      ? Math.round(headerRisk.risk_score)
      : null;
  const headerCategory =
    headerScore !== null ? headerRisk?.risk_category || "Unavailable" : "Unavailable";
  const headerCategoryText =
    headerCategory === "Unavailable"
      ? "Unavailable"
      : headerCategory === "Medium"
      ? "Moderate Risk"
      : `${headerCategory} Risk`;
  const headerCategoryColor =
    headerCategory === "High"
      ? "text-[#DC2626]"
      : headerCategory === "Medium" || headerCategory === "Moderate"
      ? "text-[#F59E0B]"
      : headerCategory === "Low"
      ? "text-[#16A34A]"
      : "text-slate-500 dark:text-slate-400";
  const headerAssessmentType =
    headerRisk?.prediction_target ||
    headerRisk?.model_name?.replace(/_/g, " ") ||
    "No assessment available";

  const latestRisk = risks[selectedRiskIdx] || risks[0] || null;
  const contacts: MessageContact[] = patientUserId
    ? [{ user_id: patientUserId, label: detail.patient.full_name, sublabel: detail.patient.patient_code }]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/doctor/patients"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-primary-accent"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Patients</span>
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800">
        <div className="min-w-0 space-y-2">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold text-ink dark:text-white">{detail.patient.full_name}</h1>
              <RiskBadge category={headerCategory} />
            </div>
            <p className="mt-1 text-xs text-muted">
              {detail.patient.patient_code} · Age {detail.patient.age ?? "N/A"} · {detail.patient.sex ?? "N/A"} ·{" "}
              {detail.patient.residence_type ?? "N/A"} · Priority: <strong>{detail.triage.priority_level}</strong>
            </p>
          </div>

          {patientId && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  api.download(
                    `/api/v1/doctor/patients/${patientId}/report-pdf`,
                    `medivance_${detail.patient.patient_code}.pdf`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover transition"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF Report</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Patient</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setTab("risk")}
          aria-label="Open Risk Assessment tab"
          className="flex items-center gap-3 self-start sm:self-center shrink-0 rounded-2xl border border-line bg-canvas/70 px-3.5 py-2.5 text-left hover:border-primary/50 hover:bg-primary-soft/50 focus:outline-none focus:ring-2 focus:ring-primary/30 dark:border-slate-700 dark:bg-[#0B1220] transition"
        >
          <RiskProgressRing score={headerScore} category={headerCategory} compact />
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-ink dark:text-white">
              {headerScore !== null ? `${headerScore} / 100` : "N/A"}
            </p>
            <p className={`text-xs font-semibold ${headerCategoryColor}`}>{headerCategoryText}</p>
            <p className="text-[11px] text-muted truncate max-w-[190px]" title={headerAssessmentType}>
              {headerAssessmentType}
            </p>
          </div>
        </button>
      </div>

      {statusMsg && <StatusBanner type="success" message={statusMsg} onDismiss={() => setStatusMsg(null)} />}
      {error && <StatusBanner type="error" message={error} onDismiss={() => setError(null)} />}

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-line pb-2 dark:border-slate-800">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              tab === t.key ? "bg-primary text-white" : "text-muted hover:bg-white dark:hover:bg-[#131E30]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
              <h2 className="text-sm font-bold">Demographics &amp; Encounter Summary</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <FieldCard label="Age" value={pd.age ?? detail.patient.age} unit="years" source={src("age")} />
                <FieldCard label="Gender" value={pd.sex ?? detail.patient.sex} source={src("sex")} />
                <FieldCard
                  label="Residence"
                  value={pd.residence_type ?? detail.patient.residence_type}
                  source={src("residence_type")}
                />
                <FieldCard label="Latest Admission" value={pd.admission_date} source={src("admission_date")} />
                <FieldCard label="Latest Discharge" value={pd.discharge_date} source={src("discharge_date")} />
                <FieldCard label="Latest Outcome" value={pd.outcome} source={src("outcome")} />
                <FieldCard
                  label="Previous Admissions"
                  value={pd.previous_admissions}
                  source={src("previous_admissions")}
                />
                <FieldCard
                  label="Days Since Discharge"
                  value={pd.days_since_previous_discharge}
                  unit="days"
                  source={src("days_since_previous_discharge")}
                />
                <FieldCard
                  label="Prior Stay Days"
                  value={pd.previous_total_stay_days}
                  unit="days"
                  source={src("previous_total_stay_days")}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold">TRACE Risk Trajectory</h2>
                {detail.trace && (
                  <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[10px] font-bold text-primary-accent">
                    {detail.trace.direction}
                    {detail.trace.delta_total !== null && detail.trace.delta_total !== undefined
                      ? ` (${detail.trace.delta_total > 0 ? "+" : ""}${detail.trace.delta_total})`
                      : ""}
                    {" · "}
                    {detail.trace.total_encounters} {detail.trace.total_encounters === 1 ? "visit" : "visits"}
                  </span>
                )}
              </div>
              {detail.risk_trends.length === 0 ? (
                <p className="text-xs text-[#64748B]">Single encounter on record for this patient.</p>
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={detail.risk_trends.map((t) => ({
                        date: t.recorded_at,
                        Score:
                          typeof t.risk_score === "number"
                            ? t.risk_score
                            : Number(t.summary.match(/(\d+(?:\.\d+)?)\/100/)?.[1] ?? headerScore ?? 0),
                      }))}
                    >
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="Score" stroke="#1560BD" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {Array.isArray(pd.admission_history) && pd.admission_history.length > 0 && (
              <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
                <h2 className="text-sm font-bold">All Admission &amp; Discharge Dates</h2>
                <div className="space-y-2">
                  {pd.admission_history.map((item: any) => (
                    <div
                      key={`${item.encounter_id}-${item.admission_date}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas p-3 text-xs border border-line dark:bg-[#0B1220] dark:border-slate-700"
                    >
                      <div>
                        <p className="font-semibold text-ink dark:text-white">
                          Visit #{item.visit_number} · {item.encounter_id}
                        </p>
                        <p className="text-muted">
                          Admitted: <strong>{item.admission_date}</strong> · Discharged:{" "}
                          <strong>{item.discharge_date || "N/A"}</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[10px] font-bold text-primary-accent">
                          {item.outcome}
                        </span>
                        {item.risk_score !== null && item.risk_score !== undefined && (
                          <span className="text-xs font-bold text-ink dark:text-white">
                            {item.risk_score}/100
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={submitVerifyProfile}
              className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-3"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary-accent" />
                <h2 className="text-sm font-bold">Verify / Record Vitals &amp; Trigger Assessment</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <input
                  type="number"
                  placeholder="SBP"
                  value={verifySbp}
                  onChange={(e) => setVerifySbp(e.target.value)}
                  className="rounded-xl border border-line px-3 py-2 dark:border-slate-700 dark:bg-[#0B1220]"
                />
                <input
                  type="number"
                  placeholder="DBP"
                  value={verifyDbp}
                  onChange={(e) => setVerifyDbp(e.target.value)}
                  className="rounded-xl border border-line px-3 py-2 dark:border-slate-700 dark:bg-[#0B1220]"
                />
                <input
                  type="number"
                  placeholder="HR"
                  value={verifyHr}
                  onChange={(e) => setVerifyHr(e.target.value)}
                  className="rounded-xl border border-line px-3 py-2 dark:border-slate-700 dark:bg-[#0B1220]"
                />
                <input
                  type="number"
                  step="0.1"
                  placeholder="SpO2 %"
                  value={verifySpo2}
                  onChange={(e) => setVerifySpo2(e.target.value)}
                  className="rounded-xl border border-line px-3 py-2 dark:border-slate-700 dark:bg-[#0B1220]"
                />
                <input
                  type="number"
                  step="0.1"
                  placeholder="Weight kg"
                  value={verifyWeight}
                  onChange={(e) => setVerifyWeight(e.target.value)}
                  className="rounded-xl border border-line px-3 py-2 dark:border-slate-700 dark:bg-[#0B1220]"
                />
                <input
                  type="number"
                  step="0.1"
                  placeholder="Height cm"
                  value={verifyHeight}
                  onChange={(e) => setVerifyHeight(e.target.value)}
                  className="rounded-xl border border-line px-3 py-2 dark:border-slate-700 dark:bg-[#0B1220]"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                Save Doctor-Verified &amp; Assess
              </button>
            </form>

            <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
              <h2 className="text-sm font-bold">TRUST Data Quality, TRIAGE &amp; SHADOW Alerts</h2>
              <p className="text-xs">
                Quality tier: <strong className="capitalize">{detail.data_quality.tier}</strong> · Completeness:{" "}
                <strong>{detail.data_quality.completeness_pct}%</strong> · Confidence:{" "}
                <strong>{detail.data_quality.confidence_score ?? detail.data_quality.completeness_pct}%</strong>
              </p>
              <p className="text-xs">
                TRIAGE: <strong>{detail.triage.priority_level}</strong>
                {detail.triage.triage_score !== undefined ? ` (Score: ${detail.triage.triage_score})` : ""}
                {detail.triage.system_suggested && detail.triage.system_suggested !== detail.triage.priority_level
                  ? ` · System: ${detail.triage.system_suggested}`
                  : ""}
              </p>
              {Array.isArray(detail.triage.reasons) && detail.triage.reasons.length > 0 && (
                <ul className="list-disc pl-4 text-[11px] text-[#64748B] space-y-0.5">
                  {detail.triage.reasons.slice(0, 4).map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              )}
              {Array.isArray(detail.data_quality.missing_feature_names) &&
                detail.data_quality.missing_feature_names.length > 0 && (
                  <p className="text-[11px] text-[#64748B]">
                    Missing inputs to boost confidence:{" "}
                    <strong>{detail.data_quality.missing_feature_names.slice(0, 6).join(", ")}</strong>
                  </p>
                )}
              {detail.triage.override_reason && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Triage override: <strong>{detail.triage.priority_level}</strong> — {detail.triage.override_reason}
                </p>
              )}
              {detail.documents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTab("utilization")}
                  className="text-[11px] font-semibold text-primary-accent hover:underline"
                >
                  {detail.documents.length} medical report(s) / EHR record(s) attached — view &amp; download →
                </button>
              )}
              {detail.alerts.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {detail.alerts.slice(0, 4).map((a) => (
                    <div
                      key={a.id}
                      className="flex items-start justify-between gap-2 rounded-xl bg-red-50/70 p-2.5 text-xs text-[#DC2626] dark:bg-red-950/30"
                    >
                      <span>
                        <strong>{a.rule_code}:</strong> {a.message}
                      </span>
                      {!a.is_acknowledged ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/v1/doctor/alerts/${encodeURIComponent(a.id)}/acknowledge`);
                            load();
                          }}
                          className="shrink-0 rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-ink border border-red-200 hover:bg-red-100"
                        >
                          Ack
                        </button>
                      ) : (
                        <span className="shrink-0 text-[10px] font-semibold text-[#16A34A]">Acked</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {contacts.length > 0 && <MessagesPanel contacts={contacts} title="Message Patient" />}
          </div>
        </div>
      )}

      {tab === "clinical" && (
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-bold">Clinical Information &amp; ADT Profile</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <FieldCard label="MRD Number" value={pd.mrd_no ?? detail.patient.patient_code} source={src("mrd_no")} />
            <FieldCard label="Latest Admission" value={pd.admission_date} source={src("admission_date")} />
            <FieldCard label="Latest Discharge" value={pd.discharge_date} source={src("discharge_date")} />
            <FieldCard label="Encounter Outcome" value={pd.outcome} source={src("outcome")} />
            <FieldCard
              label="Previous Admissions"
              value={pd.previous_admissions}
              source={src("previous_admissions")}
            />
            <FieldCard
              label="Completed Prior Visits"
              value={pd.previous_completed_encounters}
              source={src("previous_completed_encounters")}
            />
            <FieldCard
              label="Admissions (Last 30d)"
              value={pd.admissions_last_30_days}
              source={src("admissions_last_30_days")}
            />
            <FieldCard
              label="Admissions (Last 90d)"
              value={pd.admissions_last_90_days}
              source={src("admissions_last_90_days")}
            />
          </div>
        </div>
      )}

      {tab === "labs" && (
        <div className="space-y-5">
          <form
            onSubmit={submitAllLabs}
            className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3"
          >
            <h2 className="text-sm font-bold">Add Encounter Lab Results</h2>
            <p className="text-xs text-[#64748B]">
              Enter any available lab values for this patient. Blank fields are skipped and never fabricated.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <input
                type="number"
                step="0.1"
                value={labHb}
                onChange={(e) => setLabHb(e.target.value)}
                placeholder="Hemoglobin (g/dL)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="0.1"
                value={labGlucose}
                onChange={(e) => setLabGlucose(e.target.value)}
                placeholder="Blood Glucose (mg/dL)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="0.01"
                value={labCreatinine}
                onChange={(e) => setLabCreatinine(e.target.value)}
                placeholder="Serum Creatinine (mg/dL)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="0.1"
                value={labUrea}
                onChange={(e) => setLabUrea(e.target.value)}
                placeholder="Blood Urea (mg/dL)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="0.1"
                value={labPlatelets}
                onChange={(e) => setLabPlatelets(e.target.value)}
                placeholder="Platelets (k/uL)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="1"
                value={labTlc}
                onChange={(e) => setLabTlc(e.target.value)}
                placeholder="TLC (cells/uL)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="0.1"
                value={labBnp}
                onChange={(e) => setLabBnp(e.target.value)}
                placeholder="BNP (pg/mL)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="0.1"
                value={labEf}
                onChange={(e) => setLabEf(e.target.value)}
                placeholder="Ejection Fraction (%)"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              disabled={savingLabs}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
            >
              {savingLabs ? "Saving Labs..." : "Save Lab Results"}
            </button>
          </form>

          <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold">Laboratory &amp; Biomarker Results</h2>
            {detail.labs.length === 0 ? (
              <EmptyState title="No laboratory measurements recorded" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {detail.labs.map((l) => (
                  <FieldCard
                    key={l.id}
                    label={l.test_name.toUpperCase().replace(/_/g, " ")}
                    value={l.value_numeric}
                    unit={l.unit}
                    source={
                      l.reference_range
                        ? `${l.provenance || "HDHI Lab"} · Ref: ${l.reference_range}`
                        : l.provenance
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "respiratory" && (() => {
        const findLabVal = (suffix: string, nameNeedle: string) => {
          const matches = detail.labs.filter(
            (l) => l.id.endsWith(suffix) || String(l.test_name || "").toLowerCase().includes(nameNeedle)
          );
          return matches.length > 0 ? matches[matches.length - 1].value_numeric : undefined;
        };
        return (
          <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold">Respiratory &amp; Cardiopulmonary Indicators</h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <FieldCard label="SpO2" value={pd.spo2_pct} unit="%" source={src("spo2_pct")} />
              <FieldCard label="Ejection Fraction (EF)" value={findLabVal("-EF", "ejection fraction")} unit="%" source="Latest Lab" />
              <FieldCard label="BNP" value={findLabVal("-BNP", "bnp")} unit="pg/mL" source="Latest Lab" />
              <FieldCard label="Hemoglobin (HB)" value={findLabVal("-HB", "hemoglobin")} unit="g/dL" source="Latest Lab" />
              <FieldCard label="Active Alerts" value={detail.alerts.length} source="SHADOW Guardrails" />
            </div>
          </div>
        );
      })()}

      {tab === "claims" && <ClaimsTab detail={detail} />}
      {tab === "ehr" && <EhrTab detail={detail} />}
      {tab === "behavioral" && <BehavioralTab detail={detail} />}
      {tab === "sdoh" && <SdohTab detail={detail} />}

      {tab === "utilization" && (
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold">Healthcare Utilization &amp; ADT History</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <FieldCard label="Total Prior Admissions" value={pd.previous_admissions} source="ADT History" />
            <FieldCard label="Prior Stay Days" value={pd.previous_total_stay_days} unit="days" source="ADT History" />
            <FieldCard
              label="Days Since Last Discharge"
              value={pd.days_since_previous_discharge}
              unit="days"
              source="ADT History"
            />
            <FieldCard label="Triage Rank" value={pd.triage_rank} source="MOSAIC Triage" />
          </div>
          {detail.documents.length > 0 && (
            <div className="pt-2 space-y-2">
              <h3 className="text-xs font-bold">Encounter Records &amp; Uploaded Medical Reports</h3>
              {detail.documents.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800"
                >
                  <div>
                    <span className="font-semibold">{d.file_name}</span>
                    <span className="ml-2 capitalize text-primary-accent">{d.document_type}</span>
                  </div>
                  {patientId && d.storage_provider !== "parquet_dataset" && (
                    <button
                      type="button"
                      onClick={() =>
                        api.download(
                          `/api/v1/doctor/patients/${patientId}/documents/${d.id}/download`,
                          d.file_name
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary-accent hover:bg-primary hover:text-white"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "risk" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold">Supported Outcome Assessments</h2>
            {risks.length === 0 ? (
              <EmptyState
                title="Assessment Unavailable"
                subtitle="Complete required clinical fields and verify vitals to trigger predictions."
              />
            ) : (
              risks.map((r, i) => (
                <div key={r.id || i} className="rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">{r.prediction_target}</span>
                    <RiskBadge category={r.risk_category} />
                  </div>
                  <p>
                    Score: <strong>{r.risk_score}/100</strong> · Model: <strong>{r.model_name}</strong>
                  </p>
                  <p className="text-[#64748B]">{r.disclaimer}</p>
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">What-If Preview</h2>
              <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[10px] font-semibold text-primary-accent">
                MOSAIC Simulator
              </span>
            </div>
            <p className="text-xs text-[#64748B]">
              Exploratory estimate only — does not alter records or establish causality.
            </p>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <input
                type="number"
                value={simAge}
                onChange={(e) => setSimAge(e.target.value)}
                placeholder="Age"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                step="0.1"
                value={simBmi}
                onChange={(e) => setSimBmi(e.target.value)}
                placeholder="BMI"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="number"
                value={simSbp}
                onChange={(e) => setSimSbp(e.target.value)}
                placeholder="SBP"
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                value={simSmoking}
                onChange={(e) => setSimSmoking(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="never">Never Smoked</option>
                <option value="former">Former Smoker</option>
                <option value="current">Current Smoker</option>
              </select>
            </div>
            <button
              type="button"
              onClick={runSimulation}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Simulation</span>
            </button>
            {simResult && (
              <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800 space-y-1">
                <p>
                  Original: <strong>{simResult.original_score}</strong> → Simulated:{" "}
                  <strong>{simResult.simulated_score}</strong> (Delta:{" "}
                  {simResult.delta_score > 0 ? "+" : ""}
                  {simResult.delta_score})
                </p>
                <p className="text-[#64748B]">{simResult.disclaimer}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "risk-calc" && <RiskScoreCalcTab detail={detail} />}

      {tab === "xai" && (
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">What Increased or Lowered the Risk</h2>
              <p className="text-[11px] text-muted mt-0.5">
                {latestRisk?.explanation_note || "Feature contributions explaining this risk score."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {latestRisk?.explanation_type && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    latestRisk.explanation_type === "local_shap"
                      ? "bg-emerald-50 text-[#059669]"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {latestRisk.explanation_type === "local_shap"
                    ? "Per-Patient SHAP"
                    : latestRisk.explanation_type === "global_importance"
                    ? "Global Model Importance"
                    : "Unavailable"}
                </span>
              )}
              {risks.length > 1 && (
                <select
                  value={selectedRiskIdx}
                  onChange={(e) => setSelectedRiskIdx(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 px-2.5 py-1 text-xs"
                >
                  {risks.map((r, i) => (
                    <option key={i} value={i}>
                      Assessment {i + 1}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          {!latestRisk || (latestRisk.top_factors || []).length === 0 ? (
            <EmptyState title="No risk explanations available" />
          ) : (
            <div className="space-y-3">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={(latestRisk.top_factors || []).slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis type="number" tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="label" width={190} tick={{ fontSize: 10 }} />
                    <ReferenceLine x={0} stroke="#94A3B8" strokeDasharray="3 3" />
                    <Tooltip />
                    <Bar dataKey="shap_value" radius={[0, 4, 4, 0]}>
                      {(latestRisk.top_factors || []).slice(0, 8).map((entry, idx) => (
                        <Cell
                          key={`xai-${idx}`}
                          fill={
                            entry.direction === "increases_risk"
                              ? "#DC2626"
                              : entry.direction === "decreases_risk"
                              ? "#059669"
                              : "#1560BD"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted">
                {latestRisk.explanation_type === "local_shap" ? (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" />
                      Increases risk (+)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#059669]" />
                      Decreases risk (−)
                    </span>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#1560BD]" />
                    Global feature importance (fallback — not directional for this patient)
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "care" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!patientId) return;
              await api.post(`/api/v1/doctor/patients/${patientId}/care-plans`, {
                clinical_notes: notes,
                follow_up_instructions: followUp || null,
                requested_tests: requestedTests
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              });
              setNotes("");
              setFollowUp("");
              setRequestedTests("");
              await queryClient.invalidateQueries({ queryKey: ["doctor"] });
              setStatusMsg("Care plan saved.");
              load();
            }}
            className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3"
          >
            <h2 className="text-sm font-bold">Add Care Plan &amp; Follow-up</h2>
            <textarea
              required
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Clinical notes..."
              className="w-full rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="text"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              placeholder="Follow-up instructions"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="text"
              value={requestedTests}
              onChange={(e) => setRequestedTests(e.target.value)}
              placeholder="Requested tests (comma-separated)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              Save Care Plan
            </button>
          </form>

          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setConfirmOverrideOpen(true);
              }}
              className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2.5"
            >
              <h2 className="text-sm font-bold">Priority Override</h2>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#0B1220]"
              >
                <option value="Routine review">Routine review</option>
                <option value="Follow-up recommended">Follow-up recommended</option>
                <option value="Priority review">Priority review</option>
                <option value="Urgent clinical review">Urgent clinical review</option>
              </select>
              <input
                type="text"
                required
                minLength={3}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Reason for priority change"
                className="w-full rounded-xl border border-line px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#0B1220]"
              />
              <button
                type="submit"
                className="rounded-xl border border-primary px-4 py-2 text-xs font-semibold text-primary-accent hover:bg-primary-soft"
              >
                Update Priority
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!patientId) return;
                await api.post(`/api/v1/doctor/patients/${patientId}/medications`, {
                  name: medName,
                  dosage: medDose,
                  schedule_time: medTime,
                });
                setMedName("");
                setMedDose("");
                setMedTime("");
                await queryClient.invalidateQueries({ queryKey: ["doctor"] });
                setStatusMsg("Medication schedule added.");
                load();
              }}
              className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2.5"
            >
              <h2 className="text-sm font-bold">Add Medication Schedule</h2>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={medName}
                  onChange={(e) => setMedName(e.target.value)}
                  placeholder="Name"
                  className="rounded-xl border border-line px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#0B1220]"
                />
                <input
                  type="text"
                  required
                  value={medDose}
                  onChange={(e) => setMedDose(e.target.value)}
                  placeholder="Dosage"
                  className="rounded-xl border border-line px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#0B1220]"
                />
                <input
                  type="text"
                  required
                  value={medTime}
                  onChange={(e) => setMedTime(e.target.value)}
                  placeholder="Schedule"
                  className="rounded-xl border border-line px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#0B1220]"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                Add Medication
              </button>
            </form>

            {detail.care_plans.length > 0 && (
              <div className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2">
                <h2 className="text-sm font-bold">Saved Care Plans</h2>
                {detail.care_plans.map((cp) => (
                  <div key={cp.id} className="rounded-xl bg-canvas p-2.5 text-xs dark:bg-[#0B1220]">
                    <p className="font-semibold text-ink dark:text-white">{cp.clinical_notes}</p>
                    {cp.follow_up_instructions && (
                      <p className="text-muted mt-0.5">{cp.follow_up_instructions}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(detail.medications) && detail.medications.length > 0 && (
              <div className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2">
                <h2 className="text-sm font-bold">Scheduled Medications</h2>
                {detail.medications.map((m) => (
                  <div key={m.id} className="rounded-xl bg-canvas p-2.5 text-xs dark:bg-[#0B1220] flex justify-between">
                    <span className="font-semibold">{m.name} ({m.dosage})</span>
                    <span className="text-muted">{m.schedule_time}</span>
                  </div>
                ))}
              </div>
            )}

            {detail.care_support.length > 0 && (
              <div className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2">
                <h2 className="text-sm font-bold">CAREBRIDGE Support Recommendations</h2>
                {detail.care_support.map((c, i) => (
                  <div key={i} className="rounded-xl bg-primary-soft/65 p-2.5 text-xs">
                    <p className="font-semibold">
                      {c.barrier_type ? `[${c.barrier_type}] ` : ""}
                      {c.resource_title}
                    </p>
                    <p className="text-[#64748B]">{c.resource_details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOverrideOpen}
        title="Confirm Priority Override?"
        description={`Update priority to "${priority}" with reason: "${overrideReason}"?`}
        confirmLabel="Confirm"
        onCancel={() => setConfirmOverrideOpen(false)}
        onConfirm={async () => {
          setConfirmOverrideOpen(false);
          if (patientId) {
            await api.post(`/api/v1/doctor/patients/${patientId}/triage-override`, {
              priority_level: priority,
              override_reason: overrideReason,
            });
            await queryClient.invalidateQueries({ queryKey: ["doctor"] });
            load();
          }
          setOverrideReason("");
          setStatusMsg("Priority updated.");
        }}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete Patient Record?"
        description={`Remove ${detail.patient.full_name} (${detail.patient.patient_code}) from rosters and overview counts? They will be archived in deleted_patients and can be restored by an administrator.`}
        confirmLabel="Delete Patient"
        variant="danger"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          setConfirmDeleteOpen(false);
          if (!patientId) return;
          try {
            await api.delete(`/api/v1/doctor/patients/${encodeURIComponent(patientId)}`);
            await queryClient.invalidateQueries({ queryKey: ["doctor"] });
            navigate("/doctor/patients", { replace: true });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not delete patient.");
          }
        }}
      />
    </div>
  );
};

const ClaimsTab: React.FC<{ detail: PatientDetailWorkspace }> = ({ detail }) => {
  const pd = detail.digital_twin?.profile_data || {};
  const stayDays = pd.previous_total_stay_days ?? "N/A";
  const serviceDate = pd.admission_date || new Date().toISOString();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <FieldCard label="Patient ID" value={detail.patient.patient_id} source="HDHI Encounter" />
        <FieldCard label="Total Billed" value="N/A" source="Not in HDHI Dataset" />
        <FieldCard label="Insurance Covered" value="N/A" source="Not in HDHI Dataset" />
        <FieldCard label="Outcome Status" value={pd.outcome || "N/A"} source="HDHI ADT" />
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
        <h2 className="text-sm font-bold">Encounter &amp; Outcome Details</h2>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800">
          <div>
            <p className="font-semibold">
              MRD {detail.patient.patient_code} · Visits: {pd.total_visits ?? 1}
            </p>
            <p className="text-[#64748B]">
              {new Date(serviceDate).toLocaleDateString()} · Outcome: {pd.outcome || "N/A"} · Prior Stay:{" "}
              {stayDays} {stayDays !== "N/A" ? "days" : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[10px] font-bold text-primary-accent">
              {detail.triage.priority_level}
            </span>
            <span className="font-semibold">Billing: N/A</span>
          </div>
        </div>
      </div>
    </div>
  );
};

const EhrTab: React.FC<{ detail: PatientDetailWorkspace }> = ({ detail }) => {
  const pd = detail.digital_twin?.profile_data || {};
  const encounterDate = pd.admission_date || new Date().toISOString();
  const labSummaries = detail.labs.map((l) => `${l.test_name}: ${l.value_numeric} ${l.unit}`);
  const vitals = detail.vitals_history[0];

  const vitalsTrendData = detail.vitals_history.map((v) => ({
    date: new Date(v.recorded_at).toLocaleDateString(),
    Glucose: v.blood_glucose_mgdl ?? null,
    HR: v.heart_rate_bpm ?? null,
  }));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <FieldCard label="Total Visits" value={pd.total_visits ?? detail.vitals_history.length} source="HDHI EHR" />
        <FieldCard label="Latest Admission" value={new Date(encounterDate).toLocaleDateString()} source="HDHI EHR" />
        <FieldCard label="Latest Discharge" value={pd.discharge_date || "N/A"} source="HDHI EHR" />
        <FieldCard label="Latest Outcome" value={pd.outcome || "N/A"} source="HDHI EHR" />
      </div>

      {vitalsTrendData.some((d) => d.Glucose !== null || d.HR !== null) && (
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold">Recorded Encounter Vitals &amp; Glucose</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={vitalsTrendData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Line type="monotone" dataKey="Glucose" stroke="#1560BD" strokeWidth={2} connectNulls />
                <Line type="monotone" dataKey="HR" stroke="#16A34A" strokeWidth={2} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-100 text-xs dark:bg-slate-900 dark:border-slate-800 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">
            MRD {detail.patient.patient_code} · Latest Encounter {pd.latest_encounter_id || detail.patient.patient_id}
          </p>
          <span className="text-[#64748B]">{new Date(encounterDate).toLocaleDateString()}</span>
        </div>
        <p>
          <strong>Demographics:</strong> Age {detail.patient.age ?? "N/A"} · {detail.patient.sex ?? "N/A"} ·{" "}
          {detail.patient.residence_type ?? "N/A"}
        </p>
        <p>
          <strong>Outcome &amp; Triage:</strong> {pd.outcome || "N/A"} · {detail.triage.priority_level}
        </p>
        <p>
          <strong>Recorded Labs:</strong>{" "}
          {labSummaries.length > 0 ? labSummaries.join(" · ") : "No lab values recorded for this encounter"}
        </p>
        <p className="text-[#64748B]">
          BP:{" "}
          {vitals?.systolic_bp_mmhg && vitals?.diastolic_bp_mmhg
            ? `${vitals.systolic_bp_mmhg}/${vitals.diastolic_bp_mmhg} mmHg`
            : "N/A"}{" "}
          · HR: {vitals?.heart_rate_bpm ? `${vitals.heart_rate_bpm} bpm` : "N/A"}
        </p>
      </div>
    </div>
  );
};

const BehavioralTab: React.FC<{ detail: PatientDetailWorkspace }> = ({ detail }) => {
  const pd = detail.digital_twin?.profile_data || {};
  const prevAdmissions = Number(pd.previous_admissions) || 0;
  const last30d = Number(pd.admissions_last_30_days) || 0;
  const last90d = Number(pd.admissions_last_90_days) || 0;
  const completeness = Math.round(detail.data_quality?.completeness_pct ?? 0);

  const adtChartData = [
    { metric: "Prior Admissions", count: prevAdmissions },
    { metric: "Last 90 Days", count: last90d },
    { metric: "Last 30 Days", count: last30d },
    { metric: "Data Completeness %", count: completeness },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <FieldCard label="Previous Admissions" value={prevAdmissions} source="ADT History" />
        <FieldCard label="Admissions (Last 90d)" value={last90d} source="ADT History" />
        <FieldCard label="Admissions (Last 30d)" value={last30d} source="ADT History" />
        <FieldCard label="Record Completeness" value={completeness} unit="%" source="TRUST Score" />
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
        <h2 className="text-sm font-bold">ADT Readmission &amp; Completeness Indicators</h2>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={adtChartData}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
              <XAxis dataKey="metric" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip />
              <RBarChartBar dataKey="count" fill="#1560BD" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

const SdohTab: React.FC<{ detail: PatientDetailWorkspace }> = ({ detail }) => {
  const pd = detail.digital_twin?.profile_data || {};
  const barrierData = [
    { name: "Prior Admissions", value: Number(pd.previous_admissions) || 0 },
    { name: "Prior 90d Visits", value: Number(pd.admissions_last_90_days) || 0 },
    { name: "Prior 30d Visits", value: Number(pd.admissions_last_30_days) || 0 },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold">Living Conditions, SDOH &amp; Continuity Profile</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <FieldCard label="Residence Type" value={detail.patient.residence_type} source="Profile / Encounter" />
            <FieldCard label="Income Quintile" value={pd.mpce_quintile ? `Level ${pd.mpce_quintile} of 5` : null} source="SDOH Profile" />
            <FieldCard label="Education Level" value={pd.education_level} source="SDOH Profile" />
            <FieldCard label="Health Insurance" value={pd.has_health_insurance} source="SDOH Profile" />
            <FieldCard label="Solid Cooking Fuel" value={pd.solid_cooking_fuel} source="SDOH Profile" />
            <FieldCard label="Currently Working" value={pd.currently_working} source="SDOH Profile" />
            <FieldCard label="Cost Barrier" value={pd.barrier_cost} source="CAREBRIDGE" />
            <FieldCard label="Transport Barrier" value={pd.barrier_transport} source="CAREBRIDGE" />
            <FieldCard label="Facility Barrier" value={pd.barrier_facility_access} source="CAREBRIDGE" />
            <FieldCard label="Smoking Status" value={pd.smoking_status} source="Lifestyle" />
            <FieldCard label="Alcohol Use" value={pd.alcohol_use} source="Lifestyle" />
            <FieldCard label="Physically Active" value={pd.physically_active_weekly} source="Lifestyle" />
            <FieldCard label="Previous Admissions" value={pd.previous_admissions ?? 0} source="ADT History" />
            <FieldCard label="Days Since Discharge" value={pd.days_since_previous_discharge} unit="days" source="ADT History" />
            <FieldCard label="Trust Level" value={detail.data_quality?.tier || "Medium"} source="TRUST Score" />
          </div>
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
          <h2 className="text-sm font-bold">Encounter Continuity Counts</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={barrierData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10 }} />
                <Tooltip />
                <RBarChartBar dataKey="value" fill="#1560BD" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold">CAREBRIDGE Support Recommendations</h2>
        {detail.care_support.length === 0 ? (
          <EmptyState title="No active CAREBRIDGE recommendations" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {detail.care_support.map((c, idx) => (
              <div key={idx} className="rounded-xl bg-primary-soft/60 p-3.5 text-xs dark:bg-blue-950/30 space-y-1">
                <p className="font-semibold text-ink dark:text-white">
                  {c.barrier_type ? `[${c.barrier_type}] ` : ""}
                  {c.resource_title}
                </p>
                <p className="text-muted">{c.resource_details}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const RiskScoreCalcTab: React.FC<{ detail: PatientDetailWorkspace }> = ({ detail }) => {
  const ra = detail.risk_assessments[0];
  const score = ra?.risk_score ?? 0;
  const cat = ra?.risk_category || "Low";
  const catColor = cat === "High" ? "#DC2626" : cat === "Medium" ? "#F59E0B" : "#16A34A";
  const factors = ra?.top_factors || [];
  const isLocal = ra?.explanation_type === "local_shap";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold">MOSAIC Risk Score</h2>
          <div className="flex items-center gap-4">
            <RiskProgressRing score={Math.round(score)} category={cat} />
            <div>
              <p className="text-sm font-bold" style={{ color: catColor }}>
                {cat} Risk ({score}/100)
              </p>
              <p className="text-xs text-[#64748B]">{ra?.model_name || "MOSAIC_XGBoost_Regularized_ADT"}</p>
              <p className="text-xs text-[#64748B]">
                TRUST: {detail.data_quality?.tier || "Medium"} ({detail.data_quality?.confidence_score ?? detail.data_quality?.completeness_pct ?? 0}%)
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">Feature Contribution Drivers</h2>
            {ra?.explanation_type && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  isLocal ? "bg-emerald-50 text-[#059669]" : "bg-amber-50 text-amber-700"
                }`}
              >
                {isLocal
                  ? "Per-Patient SHAP"
                  : ra.explanation_type === "global_importance"
                  ? "Global Model Importance (Fallback)"
                  : "Unavailable"}
              </span>
            )}
          </div>
          {factors.length === 0 ? (
            <EmptyState title="No feature importance entries available" />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart layout="vertical" data={factors.slice(0, 6)}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="label" width={180} tick={{ fontSize: 10 }} />
                  <ReferenceLine x={0} stroke="#94A3B8" strokeDasharray="3 3" />
                  <Tooltip />
                  <Bar dataKey="shap_value" radius={[0, 4, 4, 0]}>
                    {factors.slice(0, 6).map((entry, idx) => (
                      <Cell
                        key={`calc-${idx}`}
                        fill={
                          entry.direction === "increases_risk"
                            ? "#DC2626"
                            : entry.direction === "decreases_risk"
                            ? "#059669"
                            : "#1560BD"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {factors.length > 0 && (
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">Feature Contribution Breakdown</h2>
            {ra?.explanation_note && <p className="text-[11px] text-muted">{ra.explanation_note}</p>}
          </div>
          {factors.map((f, i) => {
            const badgeClass =
              f.direction === "increases_risk"
                ? "bg-red-50 text-[#DC2626]"
                : f.direction === "decreases_risk"
                ? "bg-emerald-50 text-[#059669]"
                : "bg-primary-soft text-primary-accent";
            const dirLabel =
              f.direction === "increases_risk"
                ? "Increases risk"
                : f.direction === "decreases_risk"
                ? "Decreases risk"
                : "Global weight";
            return (
              <div
                key={i}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800"
              >
                <p className="font-semibold">{f.label}</p>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass}`}>
                  {dirLabel}: {f.shap_value}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};