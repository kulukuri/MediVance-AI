import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pill } from "lucide-react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { DEMO_PATIENTS } from "../../data/demoPatients";
import { api } from "../../services/api";

export const PatientMedications: React.FC = () => {
  const { isDemo } = useDataMode();
  const [msg, setMsg] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["patient", "medications", isDemo],
    enabled: !isDemo,
    queryFn: () =>
      api.get<
        Array<{
          id: string;
          name: string;
          dosage: string;
          schedule_time: string;
          recent_logs?: Array<{ status: string; logged_at: string }>;
        }>
      >("/api/v1/patient/medications"),
  });

  const meds = isDemo ? DEMO_PATIENTS[0].workspace.medications || [] : q.data || [];

  const logMed = async (medId: string, status: "taken" | "missed") => {
    if (isDemo) {
      setMsg(`Demo log: marked ${status}.`);
      return;
    }
    await api.post(`/api/v1/patient/medications/${medId}/log`, { status });
    setMsg(`Medication marked as ${status}.`);
    q.refetch();
  };

  if (!isDemo && q.isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Medications &amp; Adherence</h1>
        <p className="text-xs text-[#64748B]">Only medications scheduled by authorized clinicians appear here.</p>
      </div>
      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}
      {meds.length === 0 ? (
        <EmptyState title="No active medication schedules" icon={<Pill className="h-8 w-8" />} />
      ) : (
        <div className="space-y-3">
          {meds.map((m: any) => (
            <div key={m.id} className="rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#0F172A] dark:text-white">{m.name} ({m.dosage})</p>
                  <p className="text-xs text-[#64748B]">Schedule: {m.schedule_time}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => logMed(m.id, "taken")} className="rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white">Taken</button>
                  <button type="button" onClick={() => logMed(m.id, "missed")} className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">Missed</button>
                </div>
              </div>
              {Array.isArray(m.recent_logs) && m.recent_logs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {m.recent_logs.slice(0, 5).map((l: any, idx: number) => (
                    <span key={idx} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${l.status === "taken" ? "bg-green-100 text-[#16A34A]" : "bg-amber-100 text-[#F59E0B]"}`}>
                      {l.status} · {new Date(l.logged_at).toLocaleDateString()}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
