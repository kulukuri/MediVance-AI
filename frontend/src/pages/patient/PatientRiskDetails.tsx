import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, AlertTriangle, Info, ShieldCheck } from "lucide-react";
import { EmptyState, LoadingSkeleton, RiskBadge, RiskProgressRing, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { DEMO_PATIENTS } from "../../data/demoPatients";
import { api } from "../../services/api";

interface RiskDetailItem {
  id: string;
  model_name?: string;
  model_version?: string;
  prediction_target: string;
  prediction_timeframe: string;
  risk_score: number | null;
  risk_category: string;
  confidence_score?: number;
  assessed_at: string;
  limitations: string[];
  top_factors: Array<{ label: string; direction: string; shap_value: number; scope?: string }>;
  explanation_type?: string;
  explanation_note?: string;
  explanation_summary: string;
  disclaimer: string;
}

export const PatientRiskDetails: React.FC = () => {
  const { isDemo } = useDataMode();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    available: boolean;
    message?: string;
    assessments: RiskDetailItem[];
    data_quality: {
      tier: string;
      completeness_pct: number;
      confidence_score?: number;
      missing_feature_names?: string[];
      issues: string[];
    };
    trace?: { direction: string; delta_total: number | null; total_encounters: number };
    triage?: { priority_level: string; triage_score?: number; reasons: string[] };
    alerts?: Array<{ id: string; rule_code: string; severity: string; message: string }>;
    care_support?: Array<{ barrier_type?: string; resource_title: string; resource_details: string }>;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    if (isDemo) {
      const demo = DEMO_PATIENTS[0].workspace;
      setData({
        available: demo.risk_assessments.length > 0,
        assessments: demo.risk_assessments.map((a) => ({
          id: a.id,
          model_name: a.model_name,
          model_version: a.model_version,
          prediction_target: a.prediction_target,
          prediction_timeframe: a.prediction_timeframe || "Cross-sectional screening",
          risk_score: a.risk_score,
          risk_category: a.risk_category,
          assessed_at: a.assessed_at,
          limitations: a.limitations || ["Sample profile shown for illustration."],
          top_factors: (a.top_factors || []).map((f) => ({
            label: f.label,
            direction: f.direction || "increases_risk",
            shap_value: f.shap_value,
          })),
          explanation_summary:
            a.explanation_summary || `Estimated ${a.risk_category.toLowerCase()} risk in ${a.prediction_target}.`,
          disclaimer: a.disclaimer || "Decision-support prototype output; not a clinical diagnosis.",
        })),
        data_quality: demo.data_quality,
      });
      setError(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<any>("/api/v1/patient/risk-assessment");
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load risk assessment details.");
    } finally {
      setLoading(false);
    }
  }, [isDemo]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="space-y-6">
      <Link to="/patient" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-primary-accent">
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Overview</span>
      </Link>

      {error && <StatusBanner type="error" message={error} onRetry={load} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink dark:text-white">Assessment Details</h1>
          <p className="text-xs text-muted mt-0.5">
            Plain-language explanation with TRUST confidence, TRACE trajectory, TRIAGE, SHADOW alerts &amp; CAREBRIDGE support
          </p>
        </div>
        {data && (
          <div className="inline-flex items-center gap-2 rounded-xl bg-surface px-3.5 py-2 text-xs border border-line dark:bg-[#131E30] dark:border-slate-800">
            <ShieldCheck className="h-4 w-4 text-primary-accent" />
            <span>
              TRUST Quality: <strong className="capitalize">{data.data_quality.tier}</strong> ({data.data_quality.completeness_pct}% complete · Confidence{" "}
              <strong>{data.data_quality.confidence_score ?? data.data_quality.completeness_pct}%</strong>)
            </span>
          </div>
        )}
      </div>

      {data && (data.data_quality.issues?.length > 0 || (data.data_quality.missing_feature_names?.length ?? 0) > 0) && (
        <div className="rounded-2xl bg-white p-4 border border-slate-100 dark:bg-slate-900 dark:border-slate-800 text-xs space-y-1.5">
          <p className="font-semibold text-[#0F172A] dark:text-white">Missing Information That Improves Confidence</p>
          {data.data_quality.missing_feature_names && data.data_quality.missing_feature_names.length > 0 && (
            <p className="text-[#64748B] dark:text-slate-300">
              Add in My Health: <strong>{data.data_quality.missing_feature_names.slice(0, 6).join(", ")}</strong>
            </p>
          )}
          {data.data_quality.issues?.length > 0 && (
            <ul className="list-disc pl-4 text-[#64748B] dark:text-slate-300 space-y-0.5">
              {data.data_quality.issues.map((issue, idx) => (
                <li key={idx}>{issue}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!data?.available || data.assessments.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            title="Assessment Unavailable"
            subtitle={data?.message || "Please enter your measurements in My Health to receive an assessment."}
            icon={<Info className="h-8 w-8" />}
          />
          <div className="flex justify-center">
            <Link
              to="/patient/health"
              className="rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              Update My Health Details
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {data.assessments.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-5"
            >
              <div className="flex flex-wrap items-center gap-5">
                <RiskProgressRing score={item.risk_score} category={item.risk_category} />
                <div className="flex-1 min-w-[200px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
                      {item.prediction_target}
                    </h2>
                    <RiskBadge category={item.risk_category} />
                    {item.explanation_type && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          item.explanation_type === "local_shap"
                            ? "bg-emerald-50 text-[#059669]"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {item.explanation_type === "local_shap"
                          ? "Per-Patient SHAP"
                          : item.explanation_type === "global_importance"
                          ? "Global Model Importance"
                          : "Unavailable"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Timeframe: {item.prediction_timeframe} · Assessed:{" "}
                    {new Date(item.assessed_at).toLocaleString()}
                  </p>
                  <p className="mt-2 text-sm text-[#0F172A] dark:text-slate-200">{item.explanation_summary}</p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B] mb-1">
                  Why This Score? — Contributing Factors
                </h3>
                <p className="text-xs text-[#64748B] mb-2.5">
                  {item.explanation_note || "Each factor below contributes to your risk assessment."}
                </p>
                {item.top_factors.length === 0 ? (
                  <p className="text-xs text-[#64748B]">Factor details not available for this assessment.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {item.top_factors.slice(0, 8).map((f, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-slate-800"
                      >
                        <span className="font-medium text-[#0F172A] dark:text-slate-100">{f.label}</span>
                        <span
                          className={`font-semibold shrink-0 ml-2 ${
                            f.direction === "increases_risk"
                              ? "text-[#DC2626]"
                              : f.direction === "decreases_risk"
                              ? "text-[#16A34A]"
                              : "text-primary-accent"
                          }`}
                        >
                          {f.direction === "increases_risk"
                            ? "Raises risk"
                            : f.direction === "decreases_risk"
                            ? "Lowers risk"
                            : "Global weight"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {(data.trace || data.triage) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {data.trace && (
                    <div className="rounded-xl bg-canvas p-3.5 dark:bg-[#0B1220]">
                      <p className="font-bold text-ink dark:text-white">TRACE Trajectory</p>
                      <p className="text-muted mt-0.5">
                        Trend: <strong>{data.trace.direction}</strong> · Encounters: <strong>{data.trace.total_encounters}</strong>
                        {data.trace.delta_total !== null && ` · Delta: ${data.trace.delta_total > 0 ? "+" : ""}${data.trace.delta_total}`}
                      </p>
                    </div>
                  )}
                  {data.triage && (
                    <div className="rounded-xl bg-canvas p-3.5 dark:bg-[#0B1220]">
                      <p className="font-bold text-ink dark:text-white">TRIAGE Priority</p>
                      <p className="text-muted mt-0.5">
                        Priority: <strong>{data.triage.priority_level}</strong>
                        {data.triage.triage_score !== undefined && ` · Score: ${data.triage.triage_score}`}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {Array.isArray(data.alerts) && data.alerts.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <p className="font-bold text-ink dark:text-white">SHADOW Safety &amp; Missing-Info Alerts</p>
                  {data.alerts.slice(0, 4).map((a) => (
                    <div key={a.id} className="rounded-xl bg-red-50/70 p-2.5 text-[#DC2626] dark:bg-red-950/30">
                      <strong>{a.rule_code}:</strong> {a.message}
                    </div>
                  ))}
                </div>
              )}

              {Array.isArray(data.care_support) && data.care_support.length > 0 && (
                <div className="space-y-2 text-xs">
                  <p className="font-bold text-ink dark:text-white">CAREBRIDGE Actionable Support</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.care_support.map((c, i) => (
                      <div key={i} className="rounded-xl bg-primary-soft/60 p-3 dark:bg-blue-950/30">
                        <p className="font-semibold text-ink dark:text-white">
                          {c.barrier_type ? `[${c.barrier_type}] ` : ""}
                          {c.resource_title}
                        </p>
                        <p className="text-muted mt-0.5">{c.resource_details}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-amber-50/70 p-3.5 text-xs text-slate-700 dark:bg-amber-950/30 dark:text-amber-200">
                <div className="flex items-center gap-1.5 font-semibold mb-1">
                  <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
                  <span>Important Notice &amp; Limitations</span>
                </div>
                <p>{item.disclaimer}</p>
                {item.limitations?.length > 0 && (
                  <ul className="mt-1.5 list-disc pl-4 space-y-0.5">
                    {item.limitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
