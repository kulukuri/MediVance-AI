import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { DEMO_PATIENTS } from "../../data/demoPatients";
import { api } from "../../services/api";

export const PatientHistory: React.FC = () => {
  const { isDemo } = useDataMode();
  const q = useQuery({
    queryKey: ["patient", "timeline", isDemo],
    enabled: !isDemo,
    queryFn: () =>
      api.get<{
        vitals: Array<{ recorded_at: string; systolic_bp_mmhg: number | null; diastolic_bp_mmhg: number | null; heart_rate_bpm: number | null; weight_kg: number | null }>;
        labs: Array<{ id: string; test_name: string; value_numeric: number; unit: string; measured_at: string }>;
        risk_trends: Array<{ model_name: string; trend_status: string; risk_score?: number; summary: string; recorded_at: string }>;
        trace?: { direction: string; delta_total: number | null; total_encounters: number };
      }>("/api/v1/patient/timeline"),
  });

  const demo = DEMO_PATIENTS[0].workspace;
  const vitals = isDemo ? demo.vitals_history : q.data?.vitals || [];
  const labs = isDemo ? demo.labs : q.data?.labs || [];
  const trends = isDemo ? demo.risk_trends : q.data?.risk_trends || [];
  const trace = isDemo ? demo.trace : q.data?.trace;

  if (!isDemo && q.isLoading) return <LoadingSkeleton rows={4} />;
  if (!isDemo && q.isError) return <StatusBanner type="error" message="Could not load health history." onRetry={() => q.refetch()} />;

  const tracePoints = trends
    .map((t: any) => ({
      date: t.recorded_at,
      Score:
        typeof t.risk_score === "number"
          ? t.risk_score
          : Number(String(t.summary || "").match(/(\d+(?:\.\d+)?)\/100/)?.[1] ?? NaN),
    }))
    .filter((pt) => !Number.isNaN(pt.Score));

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Health History &amp; Longitudinal Trends</h1>

      <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
        <h2 className="text-sm font-bold mb-3">Recorded Vital Signs</h2>
        {vitals.length === 0 ? (
          <EmptyState title="No vitals history yet" subtitle="Only genuinely recorded observations appear here." />
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={vitals.map((v: any) => ({
                  date: new Date(v.recorded_at).toLocaleDateString(),
                  SBP: v.systolic_bp_mmhg,
                  DBP: v.diastolic_bp_mmhg,
                  HR: v.heart_rate_bpm,
                  Weight: v.weight_kg,
                }))}
              >
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="SBP" stroke="#1560BD" strokeWidth={2} />
                <Line type="monotone" dataKey="DBP" stroke="#64748B" strokeWidth={2} />
                <Line type="monotone" dataKey="HR" stroke="#3B82F6" strokeWidth={2} />
                <Line type="monotone" dataKey="Weight" stroke="#60A5FA" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-2.5">
          <h2 className="text-sm font-bold">Laboratory History</h2>
          {labs.length === 0 ? (
            <p className="text-xs text-muted">No laboratory records recorded.</p>
          ) : (
            labs.map((l: any) => (
              <div key={l.id} className="flex justify-between rounded-xl bg-canvas p-3 text-xs dark:bg-[#0B1220]">
                <span className="font-semibold uppercase">{l.test_name.replace(/_/g, " ")}</span>
                <span className="font-bold text-primary-accent">{l.value_numeric} {l.unit}</span>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">TRACE Risk Trajectory</h2>
            {trace && (
              <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[10px] font-bold text-primary-accent">
                {trace.direction}
                {trace.delta_total !== null && trace.delta_total !== undefined
                  ? ` (${trace.delta_total > 0 ? "+" : ""}${trace.delta_total})`
                  : ""}
              </span>
            )}
          </div>
          {tracePoints.length > 1 && (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={tracePoints}>
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="Score" stroke="#1560BD" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          {trends.length === 0 ? (
            <p className="text-xs text-[#64748B]">Insufficient longitudinal assessments.</p>
          ) : (
            trends.map((t: any, i: number) => (
              <div key={i} className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800">
                <p className="font-semibold capitalize">{t.trend_status}</p>
                <p className="text-[#64748B]">{t.summary}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
