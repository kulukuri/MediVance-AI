import React, { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { ConfirmDialog, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

export const AdminUsers: React.FC = () => {
  const [doctors, setDoctors] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [deletedPatients, setDeletedPatients] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<
    | { kind: "doctor"; id: string; approve: boolean; label: string }
    | { kind: "user"; id: string; isActive: boolean; label: string }
    | { kind: "restore"; id: string; label: string }
    | null
  >(null);

  const load = useCallback(async () => {
    try {
      const [d, u, del] = await Promise.all([
        api.get<any[]>("/api/v1/admin/doctors/pending"),
        api.get<any[]>("/api/v1/admin/users"),
        api.get<any[]>("/api/v1/admin/deleted-patients").catch(() => []),
      ]);
      setDoctors(d);
      setUsers(u);
      setDeletedPatients(del);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const executeConfirm = async () => {
    if (!confirmState) return;
    const action = confirmState;
    setConfirmState(null);
    try {
      if (action.kind === "doctor") {
        await api.post(`/api/v1/admin/doctors/${action.id}/verify?approve=${action.approve}`);
        setMsg(`Doctor ${action.label} ${action.approve ? "verified" : "rejected"}.`);
      } else if (action.kind === "restore") {
        await api.post(`/api/v1/admin/deleted-patients/${encodeURIComponent(action.id)}/restore`);
        setMsg(`Restored archived patient MRD ${action.id}.`);
      } else {
        await api.patch(`/api/v1/admin/users/${action.id}/status?is_active=${action.isActive}`);
        setMsg(`User account ${action.label} ${action.isActive ? "activated" : "disabled"}.`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchesRole = roleFilter === "all" || u.role === roleFilter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      String(u.full_name || "").toLowerCase().includes(q) ||
      String(u.email || "").toLowerCase().includes(q) ||
      String(u.username || "").toLowerCase().includes(q) ||
      String(u.mrd_no || "").toLowerCase().includes(q);
    return matchesRole && matchesQuery;
  });

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">Users &amp; Doctor Verification</h1>

      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}
      {error && <StatusBanner type="error" message={error} onRetry={load} />}

      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold">Doctor Registrations</h2>
        {doctors.length === 0 ? (
          <p className="text-xs text-[#64748B]">No doctor registrations found.</p>
        ) : (
          doctors.map((d) => (
            <div
              key={d.doctor_id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-800"
            >
              <div>
                <p className="font-bold">
                  {d.full_name} ({d.registration_number})
                </p>
                <p className="text-[#64748B]">
                  {d.specialization} {d.hospital_affiliation ? `· ${d.hospital_affiliation}` : ""} · Status:{" "}
                  <strong className="capitalize">{d.verification_status}</strong>
                </p>
              </div>
              {d.verification_status === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({ kind: "doctor", id: d.doctor_id, approve: true, label: d.full_name })
                    }
                    className="rounded-lg bg-[#16A34A] px-3 py-1.5 font-semibold text-white hover:bg-green-700"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({ kind: "doctor", id: d.doctor_id, approve: false, label: d.full_name })
                    }
                    className="rounded-lg bg-[#DC2626] px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold">All Registered Accounts</h2>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email..."
                className="rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter accounts by role"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="all">All Roles</option>
              <option value="patient">Patient</option>
              <option value="doctor">Doctor</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>

        <div className="space-y-2 text-xs">
          {filteredUsers.map((u) => (
            <div
              key={u.user_id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800"
            >
              <div>
                <p>
                  <strong>{u.full_name}</strong> ({u.email})
                  {u.mrd_no ? <span className="ml-1.5 font-mono text-[11px] text-[#64748B]">· MRD {u.mrd_no}</span> : null}
                </p>
                <p className="capitalize text-[#64748B]">
                  {u.role} · {u.is_active ? "Active" : "Disabled"} · {u.is_verified ? "Verified" : "Unverified"}
                  {u.auth_provider ? ` · ${String(u.auth_provider).replace(/_/g, " ")}` : ""}
                </p>
              </div>
              {u.role !== "admin" && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      kind: "user",
                      id: u.user_id,
                      isActive: !u.is_active,
                      label: u.full_name,
                    })
                  }
                  className={`rounded-lg px-3 py-1 font-semibold ${
                    u.is_active
                      ? "bg-red-50 text-[#DC2626] hover:bg-red-100"
                      : "bg-primary-soft text-primary-accent hover:bg-primary hover:text-white"
                  }`}
                >
                  {u.is_active ? "Disable" : "Activate"}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold">Deleted / Archived Patient MRDs ({deletedPatients.length})</h2>
        {deletedPatients.length === 0 ? (
          <p className="text-xs text-[#64748B]">No deleted or archived patient MRDs.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {deletedPatients.map((p) => (
              <div
                key={p.mrd_no}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800"
              >
                <div>
                  <p className="font-bold">
                    {p.patient_name || `MRD ${p.mrd_no}`} <span className="font-mono text-[#64748B]">({p.mrd_no})</span>
                  </p>
                  <p className="text-[#64748B]">
                    Reason: {p.reason || "Removed"} · By: {p.deleted_by || "clinician"} ·{" "}
                    {p.deleted_at ? new Date(p.deleted_at).toLocaleString() : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      kind: "restore",
                      id: p.mrd_no,
                      label: p.patient_name || `MRD ${p.mrd_no}`,
                    })
                  }
                  className="rounded-lg bg-primary-soft px-3 py-1 font-semibold text-primary-accent hover:bg-primary hover:text-white"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.kind === "doctor"
            ? `${confirmState.approve ? "Approve" : "Reject"} Doctor Registration?`
            : confirmState?.kind === "restore"
            ? `Restore Archived Patient ${confirmState.id}?`
            : `${confirmState?.isActive ? "Activate" : "Disable"} User Account?`
        }
        description={
          confirmState?.kind === "doctor"
            ? `Confirm ${confirmState.approve ? "granting verified clinical portal access" : "rejecting verification"} for ${confirmState.label}.`
            : confirmState?.kind === "restore"
            ? `This will remove ${confirmState.label} (${confirmState.id}) from the deleted_patients exclusion list so they reappear in rosters and overview counts.`
            : `Confirm ${confirmState?.isActive ? "enabling" : "disabling"} account access for ${confirmState?.label}.`
        }
        confirmLabel="Confirm"
        variant={
          (confirmState?.kind === "doctor" && !confirmState.approve) ||
          (confirmState?.kind === "user" && !confirmState.isActive)
            ? "danger"
            : "primary"
        }
        onCancel={() => setConfirmState(null)}
        onConfirm={executeConfirm}
      />
    </div>
  );
};
