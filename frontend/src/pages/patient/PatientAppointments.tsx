import React, { useCallback, useEffect, useState } from "react";
import { Calendar, Clock } from "lucide-react";
import { ConfirmDialog, EmptyState, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { usePreferences } from "../../context/PreferencesContext";
import { api } from "../../services/api";
import { t } from "../../utils/i18n";

interface DoctorOption {
  doctor_id: string;
  full_name: string;
  specialization: string;
  hospital_affiliation: string | null;
}

interface ApptItem {
  id: string;
  doctor_name: string;
  specialization: string;
  consultation_type: string;
  scheduled_at: string;
  status: string;
  reason?: string | null;
}

export const PatientAppointments: React.FC = () => {
  const { language } = usePreferences();
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [appts, setAppts] = useState<ApptItem[]>([]);
  const [doctorId, setDoctorId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [consultationType, setConsultationType] = useState("In-Person Consultation");
  const [reason, setReason] = useState("");
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [docList, apptList] = await Promise.all([
        api.get<DoctorOption[]>("/api/v1/patient/doctors"),
        api.get<ApptItem[]>("/api/v1/patient/appointments"),
      ]);
      setDoctors(docList);
      setDoctorId((prev) => prev || (docList.length > 0 ? docList[0].doctor_id : ""));
      setAppts(apptList);
      setErr(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not load appointments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const book = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorId || !scheduledAt) return;
    setMsg(null);
    setErr(null);
    try {
      await api.post("/api/v1/patient/appointments", {
        doctor_id: doctorId,
        scheduled_at: new Date(scheduledAt).toISOString(),
        consultation_type: consultationType,
        reason: reason.trim() || null,
      });
      setMsg("Appointment booked successfully.");
      setReason("");
      setScheduledAt("");
      await loadData();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not book appointment.");
    }
  };

  const rescheduleAppt = async (id: string) => {
    if (!rescheduleDate) return;
    try {
      await api.patch(`/api/v1/patient/appointments/${id}`, {
        scheduled_at: new Date(rescheduleDate).toISOString(),
      });
      setRescheduleId(null);
      setRescheduleDate("");
      setMsg("Appointment rescheduled.");
      await loadData();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not reschedule appointment.");
    }
  };

  const confirmCancel = async () => {
    if (!cancelTargetId) return;
    try {
      await api.patch(`/api/v1/patient/appointments/${cancelTargetId}`, { status: "cancelled" });
      setCancelTargetId(null);
      setMsg("Appointment cancelled.");
      await loadData();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not cancel appointment.");
    }
  };

  if (loading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">{t(language, "appointmentsTitle")}</h1>

      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <StatusBanner type="error" message={err} onDismiss={() => setErr(null)} onRetry={loadData} />}

      <form
        onSubmit={book}
        className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4"
      >
        <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">Book Consultation</h2>
        {doctors.length === 0 ? (
          <p className="text-xs text-[#64748B]">No verified doctors available yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              {doctors.map((d) => (
                <option key={d.doctor_id} value={d.doctor_id}>
                  {d.full_name} ({d.specialization})
                </option>
              ))}
            </select>
            <select
              value={consultationType}
              onChange={(e) => setConsultationType(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="In-Person Consultation">In-Person Consultation</option>
              <option value="Teleconsultation">Teleconsultation</option>
              <option value="Follow-up Review">Follow-up Review</option>
            </select>
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for visit (optional)"
            className="flex-1 min-w-[200px] rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            type="submit"
            disabled={doctors.length === 0}
            className="rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            Confirm Booking
          </button>
        </div>
      </form>

      {appts.length === 0 ? (
        <EmptyState title="No appointments scheduled" icon={<Calendar className="h-8 w-8" />} />
      ) : (
        <div className="space-y-3">
          {appts.map((a) => (
            <div
              key={a.id}
              className="rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                    {a.consultation_type} · {a.doctor_name}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {new Date(a.scheduled_at).toLocaleString()} · <span className="capitalize font-medium">{a.status}</span>
                  </p>
                </div>
                {a.status === "scheduled" && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleId(rescheduleId === a.id ? null : a.id);
                        setRescheduleDate("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Reschedule</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelTargetId(a.id)}
                      className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-100 dark:bg-red-950/40"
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
                    onClick={() => rescheduleAppt(a.id)}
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
        open={Boolean(cancelTargetId)}
        title="Cancel Appointment?"
        description="Are you sure you want to cancel this scheduled consultation? You can always book a new slot later."
        confirmLabel="Yes, Cancel"
        variant="danger"
        onCancel={() => setCancelTargetId(null)}
        onConfirm={confirmCancel}
      />
    </div>
  );
};
