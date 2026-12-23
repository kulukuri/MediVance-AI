import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { DEMO_PATIENTS } from "../../data/demoPatients";
import { api } from "../../services/api";

export const DoctorAlerts: React.FC = () => {
  const { isDemo } = useDataMode();
  const [severityFilter, setSeverityFilter] = useState("all");
  const [ackedDemoIds, setAckedDemoIds] = useState<Record<string, boolean>>({});

  const q = useQuery({
    queryKey: ["doctor", "alerts", isDemo],
    enabled: !isDemo,
    queryFn: () => api.get<any[]>("/api/v1/doctor/alerts"),
  });

  const alerts = useMemo(() => {
    const raw = isDemo
      ? DEMO_PATIENTS.flatMap((d) =>
          d.workspace.alerts.map((a) => ({
            ...a,
            patient_id: d.summary.patient_id,
            patient_name: d.summary.full_name,
            is_acknowledged: a.is_acknowledged || Boolean(ackedDemoIds[a.id]),
          }))
        )
      : q.data || [];
    return severityFilter === "all"
      ? raw
      : raw.filter((a) => String(a.severity).toLowerCase() === severityFilter);
  }, [isDemo, ackedDemoIds, q.data, severityFilter]);

  const ack = async (id: string) => {
    if (isDemo) {
      setAckedDemoIds((prev) => ({ ...prev, [id]: true }));
      return;
    }
    await api.post(`/api/v1/doctor/alerts/${id}/acknowledge`);
    q.refetch();
  };

  if (!isDemo && q.isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Clinical Alerts</h1>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          aria-label="Filter alerts by severity"
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">All Severities</option>
          <option value="high">High Severity</option>
          <option value="medium">Medium Severity</option>
          <option value="low">Low Severity</option>
        </select>
      </div>

      {!isDemo && q.isError && (
        <StatusBanner type="error" message="Could not load clinical alerts." onRetry={() => q.refetch()} />
      )}

      {alerts.length === 0 ? (
        <EmptyState title="No active alerts" subtitle="Warning signals for your patients will appear here." />
      ) : (
        <div className="space-y-2.5">
          {alerts.slice(0, 40).map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800"
            >
              <div>
                <div className="flex items-center gap-2">
                  <Link
                    to={`/doctor/patients/${a.patient_id}`}
                    className="text-sm font-bold text-ink hover:text-primary-accent dark:text-white"
                  >
                    {a.patient_name}
                  </Link>
                  <span className="rounded-full bg-canvas px-2 py-0.5 text-[10px] font-semibold uppercase text-muted dark:bg-slate-800">
                    {a.severity} · {a.rule_code}
                  </span>
                </div>
                <p className="text-xs text-muted mt-0.5">{a.message}</p>
              </div>
              {a.is_acknowledged ? (
                <span className="text-xs font-semibold text-[#16A34A]">Acknowledged</span>
              ) : (
                <button
                  type="button"
                  onClick={() => ack(a.id)}
                  className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Acknowledge</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
