import React, { useCallback, useEffect, useState } from "react";
import { MessageContact, MessagesPanel } from "../../components/MessagesPanel";
import { LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

export const DoctorMessages: React.FC = () => {
  const [contacts, setContacts] = useState<MessageContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const patients = await api.get<Array<{ user_id: string; full_name: string; patient_code: string }>>(
        "/api/v1/doctor/patients"
      );
      setContacts(
        patients
          .filter((p) => Boolean(p.user_id))
          .map((p) => ({
            user_id: p.user_id,
            label: p.full_name,
            sublabel: p.patient_code,
          }))
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load patient contacts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">Patient Messages</h1>
      {error && <StatusBanner type="error" message={error} onRetry={load} />}
      <MessagesPanel contacts={contacts} title="Conversation with Assigned Patients" />
    </div>
  );
};
