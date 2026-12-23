import React, { useState } from "react";
import { ArrowDown, ArrowRight, Activity, Database, GitBranch, ShieldCheck, Stethoscope } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface CohortAnalyticsItem {
  key: string;
  label: string;
  source: string;
  rows: number;
  positive_count: number;
  positive_rate_pct: number;
  n_features: number;
  baseline_roc_auc: number;
  calibrated_roc_auc: number;
  pr_auc: number;
  brier_score: number;
  accuracy: number;
  recall: number;
  precision: number;
  top_features: Array<{ feature: string; label: string; mean_abs_shap: number }>;
  calibration_points: Array<{ predicted_pct: number; observed_pct: number }>;
}

export interface PipelineFlowStep {
  step: string;
  detail: string;
}

export interface DoctorDatasetAnalyticsData {
  cohorts: CohortAnalyticsItem[];
  pipeline_flow: PipelineFlowStep[];
}

const FLOW_ICONS = [Database, ShieldCheck, Activity, GitBranch, Stethoscope];

export const DoctorDatasetAnalytics: React.FC<{ data: DoctorDatasetAnalyticsData }> = ({ data }) => {
  const cohorts = data?.cohorts || [];
  const [selectedKey, setSelectedKey] = useState<string>(cohorts[0]?.key || "hdhi_in_hospital_mortality");
  const activeCohort = cohorts.find((c) => c.key === selectedKey) || cohorts[0];

  if (cohorts.length === 0) return null;

  const prevalenceChartData = cohorts.map((c) => ({
    name: c.label.replace("LASI ", "").replace("HDHI ", "HDHI "),
    prevalence: c.positive_rate_pct,
    rocAucPct: Math.round(c.calibrated_roc_auc * 1000) / 10,
    rows: c.rows,
  }));

  const shapChartData = (activeCohort?.top_features || []).map((f) => ({
    label: f.label.length > 26 ? `${f.label.slice(0, 24)}…` : f.label,
    impact: Number(f.mean_abs_shap.toFixed(4)),
  }));

  return (
    <div className="space-y-6 pt-2">
      {/* 1. Clinical Data & Decision Flow Chart */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
              Clinical Data &amp; Risk Assessment Flow
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              End-to-end decision support pipeline across verified LASI &amp; HDHI cohorts
            </p>
          </div>
          <span className="rounded-full bg-primary-soft px-3 py-1 text-[11px] font-semibold text-primary-accent">
            Strictly Isolated Research Cohorts
          </span>
        </div>

        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
          {data.pipeline_flow.map((node, idx) => {
            const Icon = FLOW_ICONS[idx % FLOW_ICONS.length];
            const isLast = idx === data.pipeline_flow.length - 1;
            return (
              <React.Fragment key={node.step}>
                <div className="flex-1 rounded-2xl border border-line bg-canvas p-3.5 dark:border-slate-800 dark:bg-[#0B1220]">
                  <div className="flex items-center gap-2 mb-1.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <p className="text-xs font-bold text-ink dark:text-white">{node.step}</p>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted">{node.detail}</p>
                </div>
                {!isLast && (
                  <div className="flex items-center justify-center text-primary-accent py-0.5 lg:py-0">
                    <ArrowRight className="hidden lg:block h-4 w-4 shrink-0" />
                    <ArrowDown className="lg:hidden h-4 w-4 shrink-0" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* 2. Cohort Prevalence & Discrimination Overview (Recharts) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl bg-surface p-6 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-3">
          <div>
            <h2 className="text-base font-bold text-ink dark:text-white">Dataset Outcome Prevalence (%)</h2>
            <p className="text-xs text-muted">Verified positive rate across real HDHI &amp; LASI cohorts</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={prevalenceChartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip
                  formatter={(value: number, name: string) =>
                    name === "prevalence" ? [`${value}%`, "Outcome Prevalence"] : [`${value}%`, "Test ROC-AUC"]
                  }
                />
                <Bar dataKey="prevalence" fill="#1560BD" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl bg-surface p-6 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-3">
          <div>
            <h2 className="text-base font-bold text-ink dark:text-white">Model Discrimination (ROC-AUC %)</h2>
            <p className="text-xs text-muted">Calibrated test discrimination per isolated dataset</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={prevalenceChartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis domain={[50, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(value: number) => [`${value}%`, "Calibrated ROC-AUC"]} />
                <Bar dataKey="rocAucPct" fill="#3B82F6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 3. Interactive Per-Dataset Drivers & Calibration Reliability Curve */}
      {activeCohort && (
        <div className="rounded-2xl bg-surface p-6 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink dark:text-white">
                Dataset Deep Dive: {activeCohort.label}
              </h2>
              <p className="text-xs text-muted">
                {activeCohort.source} · {activeCohort.rows.toLocaleString()} records · {activeCohort.n_features} features ·
                ROC-AUC <strong>{activeCohort.calibrated_roc_auc}</strong> · Brier{" "}
                <strong>{activeCohort.brier_score}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.cohorts.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setSelectedKey(c.key)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    selectedKey === c.key
                      ? "bg-primary text-white"
                      : "bg-canvas text-muted hover:text-ink dark:bg-[#0B1220] dark:text-slate-300"
                  }`}
                >
                  {c.label.replace("Screening", "").replace("Cardiac ", "").trim()}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                Top Contributing Health Factors
              </h3>
              {shapChartData.length === 0 ? (
                <p className="text-xs text-muted py-8">No feature contribution summary available.</p>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={shapChartData} margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                      <XAxis type="number" tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="label" width={155} tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(val: number) => [val, "Average impact on risk"]} />
                      <Bar dataKey="impact" fill="#1560BD" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                Probability Calibration Curve (Predicted vs Observed %)
              </h3>
              {activeCohort.calibration_points.length === 0 ? (
                <p className="text-xs text-muted py-8">No calibration curve points available.</p>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={activeCohort.calibration_points} margin={{ top: 4, right: 16, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                      <XAxis dataKey="predicted_pct" tick={{ fontSize: 10 }} unit="%" />
                      <YAxis tick={{ fontSize: 10 }} unit="%" />
                      <Tooltip formatter={(val: number) => [`${val}%`, "Observed Positive Rate"]} />
                      <Line
                        type="monotone"
                        dataKey="observed_pct"
                        name="Observed Positive %"
                        stroke="#1560BD"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
