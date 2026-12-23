import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock } from "lucide-react";
import { ConfirmDialog, EmptyState, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

export const DoctorAppointments: React.FC = () => {
  const [appts, setAppts] = useState<any[]>([]);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [confirmAction, setConfirmAction] = useState<{ id: string; status: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<any[]>("/api/v1/doctor/appointments");
      setAppts(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load appointments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/api/v1/doctor/appointments/${id}`, { status });
      setMsg(`Appointment marked as ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update appointment.");
    }
  };

  const reschedule = async (id: string) => {
    if (!rescheduleDate) return;
    try {
      await api.patch(`/api/v1/doctor/appointments/${id}`, {
        scheduled_at: new Date(rescheduleDate).toISOString(),
      });
      setRescheduleId(null);
      setRescheduleDate("");
      setMsg("Appointment rescheduled.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reschedule.");
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">Appointments</h1>

      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}
      {error && <StatusBanner type="error" message={error} onRetry={load} />}

      {appts.length === 0 ? (
        <EmptyState title="No scheduled appointments" />
      ) : (
        <div className="space-y-3">
          {appts.map((a) => (
            <div
              key={a.id}
              className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-ink dark:text-white">
                    <Link to={`/doctor/patients/${a.patient_id}`} className="hover:text-primary-accent">
                      {a.patient_name}
                    </Link>{" "}
                    · {a.consultation_type}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {new Date(a.scheduled_at).toLocaleString()} · <span className="capitalize font-semibold">{a.status}</span>
                  </p>
                </div>
                {a.status === "scheduled" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, "completed")}
                      className="rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700"
                    >
                      Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleId(rescheduleId === a.id ? null : a.id);
                        setRescheduleDate("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:text-slate-200"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Reschedule</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ id: a.id, status: "missed" })}
                      className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800"
                    >
                      Missed
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ id: a.id, status: "cancelled" })}
                      className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#DC2626]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {rescheduleId === a.id && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <input
                    type="datetime-local"
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    disabled={!rescheduleDate}
                    onClick={() => reschedule(a.id)}
                    className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
                  >
                    Save New Time
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={`Mark appointment as ${confirmAction?.status || ""}?`}
        description="Are you sure you want to change the status of this appointment?"
        confirmLabel="Confirm"
        variant="danger"
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction) {
            updateStatus(confirmAction.id, confirmAction.status);
          }
          setConfirmAction(null);
        }}
      />
    </div>
  );
};
