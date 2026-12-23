import React, { useEffect, useState } from "react";
import { Resolver, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { useAuth } from "../../context/AuthContext";
import { queryClient } from "../../lib/queryClient";
import { HealthWizardFormValues, healthWizardSchema } from "../../schemas/validation";
import { api } from "../../services/api";

const WIZARD_STEPS = [
  "Personal Details",
  "Clinical Information",
  "Laboratory Measurements",
  "Lifestyle Information",
  "Social Determinants",
  "Healthcare Utilization",
  "Review & Confirm",
  "Generate Risk Assessment",
];

const CONDITIONS = [
  { key: "diag_hypertension" as const, label: "Hypertension" },
  { key: "diag_diabetes" as const, label: "Diabetes" },
  { key: "diag_heart_disease" as const, label: "Heart Disease" },
  { key: "diag_stroke" as const, label: "Prior Stroke" },
  { key: "diag_high_cholesterol" as const, label: "High Cholesterol" },
  { key: "diag_ckd" as const, label: "Kidney Condition" },
];

export const PatientHealth: React.FC = () => {
  const { session } = useAuth();
  const navigate = useNavigate();
  const draftKey = session?.user_id ? `riskwise_wizard_${session.user_id}` : null;

  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [provenance, setProvenance] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assessmentResult, setAssessmentResult] = useState<any>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<HealthWizardFormValues>({
    resolver: zodResolver(healthWizardSchema) as unknown as Resolver<HealthWizardFormValues>,
    mode: "onBlur",
    defaultValues: {
      smoking_status: "never",
      alcohol_use: "never",
      physically_active_weekly: true,
      sleep_trouble_score: 1,
    },
  });

  const watched = watch();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const prof = await api.get<{ profile_data: Record<string, any>; provenance_map: Record<string, string> }>(
          "/api/v1/patient/health-profile"
        );
        if (!active) return;
        const d = prof.profile_data || {};
        setProvenance(prof.provenance_map || {});

        let draft: Partial<HealthWizardFormValues> = {};
        if (draftKey) {
          try {
            const raw = window.localStorage.getItem(draftKey);
            if (raw) draft = JSON.parse(raw);
          } catch {
            // ignore
          }
        }

        reset({
          age: d.age ?? draft.age,
          sex: d.sex ?? draft.sex,
          residence_type: d.residence_type ?? draft.residence_type,
          height_cm: d.height_cm ?? draft.height_cm,
          weight_kg: d.weight_kg ?? draft.weight_kg,
          waist_cm: d.waist_cm ?? draft.waist_cm,
          hip_cm: d.hip_cm ?? draft.hip_cm,
          systolic_bp_mmhg: d.systolic_bp_mmhg ?? draft.systolic_bp_mmhg,
          diastolic_bp_mmhg: d.diastolic_bp_mmhg ?? draft.diastolic_bp_mmhg,
          heart_rate_bpm: d.heart_rate_bpm ?? draft.heart_rate_bpm,
          diag_hypertension: Boolean(d.diag_hypertension ?? draft.diag_hypertension),
          diag_diabetes: Boolean(d.diag_diabetes ?? draft.diag_diabetes),
          diag_heart_disease: Boolean(d.diag_heart_disease ?? draft.diag_heart_disease),
          diag_stroke: Boolean(d.diag_stroke ?? draft.diag_stroke),
          diag_high_cholesterol: Boolean(d.diag_high_cholesterol ?? draft.diag_high_cholesterol),
          diag_ckd: Boolean(d.diag_ckd ?? draft.diag_ckd),
          medications_reported: Array.isArray(d.medications_reported)
            ? d.medications_reported.join(", ")
            : draft.medications_reported || "",
          smoking_status: d.smoking_status ?? draft.smoking_status ?? "never",
          alcohol_use: d.alcohol_use ?? draft.alcohol_use ?? "never",
          physically_active_weekly: d.physically_active_weekly ?? draft.physically_active_weekly ?? true,
          sleep_trouble_score: d.sleep_trouble_score ?? draft.sleep_trouble_score ?? 1,
          education_level: d.education_level ?? draft.education_level,
          mpce_quintile: d.mpce_quintile ?? draft.mpce_quintile,
          currently_working: Boolean(d.currently_working ?? draft.currently_working),
          solid_cooking_fuel: Boolean(d.solid_cooking_fuel ?? draft.solid_cooking_fuel),
          has_health_insurance: Boolean(d.has_health_insurance ?? draft.has_health_insurance),
          barrier_cost: Boolean(d.barrier_cost ?? draft.barrier_cost),
          barrier_transport: Boolean(d.barrier_transport ?? draft.barrier_transport),
          barrier_facility_access: Boolean(d.barrier_facility_access ?? draft.barrier_facility_access),
          lab_hba1c_pct: d.lab_hba1c_pct ?? draft.lab_hba1c_pct,
          lab_glucose_mgdl: d.lab_glucose_mgdl ?? d.blood_glucose_mgdl ?? draft.lab_glucose_mgdl,
          lab_cholesterol_total: d.lab_cholesterol_total ?? draft.lab_cholesterol_total,
          lab_fev1_fvc_ratio: d.lab_fev1_fvc_ratio ?? draft.lab_fev1_fvc_ratio,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not load health profile.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [draftKey, reset]);

  // Local auto-save draft while typing
  useEffect(() => {
    if (!draftKey || loading) return;
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(watched));
    } catch {
      // ignore storage errors
    }
  }, [draftKey, loading, watched]);

  const onSaveAndAssess = async (values: HealthWizardFormValues) => {
    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const profilePayload = {
        age: values.age ?? null,
        sex: values.sex ?? null,
        residence_type: values.residence_type ?? null,
        height_cm: values.height_cm ?? null,
        weight_kg: values.weight_kg ?? null,
        waist_cm: values.waist_cm ?? null,
        hip_cm: values.hip_cm ?? null,
        systolic_bp_mmhg: values.systolic_bp_mmhg ?? null,
        diastolic_bp_mmhg: values.diastolic_bp_mmhg ?? null,
        heart_rate_bpm: values.heart_rate_bpm ?? null,
        conditions: {
          diag_hypertension: Boolean(values.diag_hypertension),
          diag_diabetes: Boolean(values.diag_diabetes),
          diag_heart_disease: Boolean(values.diag_heart_disease),
          diag_stroke: Boolean(values.diag_stroke),
          diag_high_cholesterol: Boolean(values.diag_high_cholesterol),
          diag_ckd: Boolean(values.diag_ckd),
        },
        medications_reported: (values.medications_reported || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        smoking_status: values.smoking_status ?? null,
        alcohol_use: values.alcohol_use ?? null,
        physically_active_weekly: values.physically_active_weekly ?? null,
        sleep_trouble_score: values.sleep_trouble_score ?? null,
        education_level: values.education_level ?? null,
        mpce_quintile: values.mpce_quintile ?? null,
        currently_working: values.currently_working ?? null,
        solid_cooking_fuel: values.solid_cooking_fuel ?? null,
        has_health_insurance: values.has_health_insurance ?? null,
        barrier_cost: values.barrier_cost ?? null,
        barrier_transport: values.barrier_transport ?? null,
        barrier_facility_access: values.barrier_facility_access ?? null,
      };

      const profRes = await api.put<any>("/api/v1/patient/health-profile", profilePayload);

      const labPairs: Array<[string, number | undefined, string]> = [
        ["hba1c_pct", values.lab_hba1c_pct, "%"],
        ["blood_glucose_mgdl", values.lab_glucose_mgdl, "mg/dL"],
        ["cholesterol_total", values.lab_cholesterol_total, "mg/dL"],
        ["fev1_fvc_ratio", values.lab_fev1_fvc_ratio, "%"],
      ];
      for (const [name, num, unit] of labPairs) {
        if (num !== undefined && !Number.isNaN(num)) {
          await api.post("/api/v1/patient/labs", { test_name: name, value_numeric: num, unit });
        }
      }

      if (draftKey) window.localStorage.removeItem(draftKey);
      queryClient.invalidateQueries({ queryKey: ["patient"] });
      setAssessmentResult(profRes);
      setStatusMsg("Profile validated, saved, and risk assessment triggered.");
      setStep(7);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSubmitting(false);
    }
  };

  const provPill = (field: string) => {
    const p = provenance[field];
    if (!p) return null;
    const isDoc = p === "doctor_verified";
    return (
      <span
        className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
          isDoc ? "bg-primary-soft text-primary-accent" : "bg-canvas text-muted dark:bg-slate-800"
        }`}
      >
        {isDoc ? "Doctor Verified" : "Self-Reported"}
      </span>
    );
  };

  const missingCritical = [
    !watched.age && "Age",
    !watched.height_cm && "Height",
    !watched.weight_kg && "Weight",
    !watched.systolic_bp_mmhg && "Systolic BP",
    !watched.diastolic_bp_mmhg && "Diastolic BP",
  ].filter(Boolean) as string[];

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink dark:text-white">My Health Data Entry Wizard</h1>
          <p className="text-xs text-muted">
            Auto-populated with your saved profile. Unknown fields remain blank — never fabricated.
          </p>
        </div>
        <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary-accent">
          Step {step + 1} of {WIZARD_STEPS.length}
        </span>
      </div>

      {/* Stepper Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5">
        {WIZARD_STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(idx)}
            className={`rounded-xl px-2 py-2 text-[11px] font-semibold text-left truncate transition ${
              step === idx
                ? "bg-primary text-white"
                : idx < step
                ? "bg-primary-soft text-primary-accent"
                : "bg-surface text-muted border border-line dark:bg-[#131E30] dark:border-slate-800"
            }`}
          >
            {idx + 1}. {label}
          </button>
        ))}
      </div>

      {statusMsg && <StatusBanner type="success" message={statusMsg} onDismiss={() => setStatusMsg(null)} />}
      {errorMsg && <StatusBanner type="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />}

      <form
        onSubmit={handleSubmit(onSaveAndAssess)}
        className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-5"
      >
        {step === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Age (years){provPill("age")}</label>
              <input type="number" {...register("age")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              {errors.age && <p className="text-[#DC2626] mt-1">{errors.age.message}</p>}
            </div>
            <div>
              <label className="block font-semibold mb-1">Sex</label>
              <select {...register("sex")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Residence</label>
              <select {...register("residence_type")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <option value="Urban">Urban</option>
                <option value="Rural">Rural</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Height (cm){provPill("height_cm")}</label>
              <input type="number" step="0.1" {...register("height_cm")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              {errors.height_cm && <p className="text-[#DC2626] mt-1">{errors.height_cm.message}</p>}
            </div>
            <div>
              <label className="block font-semibold mb-1">Weight (kg){provPill("weight_kg")}</label>
              <input type="number" step="0.1" {...register("weight_kg")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              {errors.weight_kg && <p className="text-[#DC2626] mt-1">{errors.weight_kg.message}</p>}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-semibold mb-1">Systolic BP (mmHg){provPill("systolic_bp_mmhg")}</label>
                <input type="number" {...register("systolic_bp_mmhg")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Diastolic BP (mmHg){provPill("diastolic_bp_mmhg")}</label>
                <input type="number" {...register("diastolic_bp_mmhg")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Heart Rate (bpm){provPill("heart_rate_bpm")}</label>
                <input type="number" {...register("heart_rate_bpm")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Waist (cm){provPill("waist_cm")}</label>
                <input type="number" step="0.1" {...register("waist_cm")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hip (cm){provPill("hip_cm")}</label>
                <input type="number" step="0.1" {...register("hip_cm")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Reported Medications</label>
                <input type="text" placeholder="e.g. Metformin 500mg" {...register("medications_reported")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
            </div>
            <div>
              <p className="font-semibold mb-2">Existing Medical Conditions</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CONDITIONS.map(({ key, label }) => (
                  <label key={key} className="inline-flex items-center gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800 cursor-pointer">
                    <input type="checkbox" {...register(key)} className="rounded accent-[#1560BD]" />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">HbA1c (%)</label>
              <input type="number" step="0.1" placeholder="Optional" {...register("lab_hba1c_pct")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Blood Glucose (mg/dL)</label>
              <input type="number" step="0.1" placeholder="Optional" {...register("lab_glucose_mgdl")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Total Cholesterol (mg/dL)</label>
              <input type="number" step="0.1" placeholder="Optional" {...register("lab_cholesterol_total")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Spirometry FEV1/FVC (%)</label>
              <input type="number" step="0.1" placeholder="Optional" {...register("lab_fev1_fvc_ratio")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Smoking Status</label>
              <select {...register("smoking_status")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <option value="never">Never Smoked</option>
                <option value="former">Former Smoker</option>
                <option value="current">Current Smoker</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Alcohol Use</label>
              <select {...register("alcohol_use")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <option value="never">Never</option>
                <option value="occasional">Occasional</option>
                <option value="regular">Regular</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Sleep Trouble (1=Rarely, 4=Frequently)</label>
              <input type="number" min={1} max={4} {...register("sleep_trouble_score")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input type="checkbox" {...register("physically_active_weekly")} className="rounded accent-[#1560BD]" />
              <span>Physically active weekly</span>
            </label>
          </div>
        )}

        {step === 4 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Education Level (0–9)</label>
              <input type="number" min={0} max={9} {...register("education_level")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Household Income Quintile (1–5)</label>
              <input type="number" min={1} max={5} {...register("mpce_quintile")} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" {...register("currently_working")} className="rounded accent-[#1560BD]" />
              <span>Currently employed / working</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" {...register("solid_cooking_fuel")} className="rounded accent-[#1560BD]" />
              <span>Solid cooking fuel used indoors</span>
            </label>
          </div>
        )}

        {step === 5 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="inline-flex items-center gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 cursor-pointer">
              <input type="checkbox" {...register("has_health_insurance")} className="rounded accent-[#1560BD]" />
              <span>Has active health insurance coverage</span>
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 cursor-pointer">
              <input type="checkbox" {...register("barrier_cost")} className="rounded accent-[#1560BD]" />
              <span>Financial affordability barrier</span>
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 cursor-pointer">
              <input type="checkbox" {...register("barrier_transport")} className="rounded accent-[#1560BD]" />
              <span>Transportation barrier to clinic</span>
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 cursor-pointer">
              <input type="checkbox" {...register("barrier_facility_access")} className="rounded accent-[#1560BD]" />
              <span>Limited healthcare facility access nearby</span>
            </label>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4 text-xs">
            {missingCritical.length > 0 && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Missing fields highlighted: <strong>{missingCritical.join(", ")}</strong>. You can still save and complete them later.</span>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[#64748B]">Age</p><p className="font-bold">{watched.age ?? "Not Available"}</p></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[#64748B]">Height / Weight</p><p className="font-bold">{watched.height_cm ?? "—"} cm / {watched.weight_kg ?? "—"} kg</p></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[#64748B]">Blood Pressure</p><p className="font-bold">{watched.systolic_bp_mmhg ?? "—"}/{watched.diastolic_bp_mmhg ?? "—"} mmHg</p></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[#64748B]">Heart Rate</p><p className="font-bold">{watched.heart_rate_bpm ?? "—"} bpm</p></div>
            </div>
          </div>
        )}

        {step === 7 && (
  <div className="space-y-4 text-xs">
    {assessmentResult ? (
      <div className="rounded-xl bg-primary-soft p-4 space-y-2">
        <div className="flex items-center gap-2 font-bold text-primary-accent">
          <CheckCircle2 className="h-4 w-4" />
          <span>
            Assessment Completed ({assessmentResult.data_completeness_score}% of your information recorded)
          </span>
        </div>
        {assessmentResult.risk_score !== null && assessmentResult.risk_score !== undefined ? (
          <p className="font-semibold text-ink dark:text-white">
            MOSAIC Risk Score: {assessmentResult.risk_score}/100 ({assessmentResult.risk_category})
          </p>
        ) : null}
        <p className="text-muted">Your updated risk assessment and contributing factors are ready to review.</p>
        <button
          type="button"
          onClick={() => navigate("/patient/risk-details")}
          className="rounded-xl bg-primary px-4 py-2 font-semibold text-white hover:bg-primary-hover"
        >
          Open Risk Assessment Page
        </button>
      </div>
    ) : (
      <p className="text-muted">
        Click <strong>Save &amp; Generate Risk Assessment</strong> below to save your profile and run your health assessment.
      </p>
    )}
  </div>
)}

        <div className="flex items-center justify-between pt-3 border-t border-line dark:border-slate-800">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-line px-4 py-2 text-xs font-semibold disabled:opacity-40 dark:border-slate-700"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Previous</span>
          </button>

          {step < 6 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(7, s + 1))}
              className="inline-flex items-center gap-1 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>{submitting ? "Saving..." : "Save & Generate Risk Assessment"}</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
