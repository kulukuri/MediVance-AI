import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

export const AdminAuditLogs: React.FC = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [roleFilter, setRoleFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<any[]>("/api/v1/admin/audit-logs?limit=100");
      setLogs(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load audit logs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = logs.filter((l) => {
    const matchRole = roleFilter === "all" || l.actor_role === roleFilter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      String(l.action || "").toLowerCase().includes(q) ||
      String(l.resource_type || "").toLowerCase().includes(q) ||
      String(l.resource_id || "").toLowerCase().includes(q) ||
      String(l.actor_email || "").toLowerCase().includes(q);
    return matchRole && matchQuery;
  });

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">Security Audit Logs</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter action, actor, or resource..."
              className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter logs by actor role"
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Roles</option>
            <option value="patient">Patient</option>
            <option value="doctor">Doctor</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && <StatusBanner type="error" message={error} onRetry={load} />}

      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[#64748B] dark:border-slate-800">
              <th className="pb-2">Time</th>
              <th className="pb-2">Actor</th>
              <th className="pb-2">Role</th>
              <th className="pb-2">Action</th>
              <th className="pb-2">Resource</th>
              <th className="pb-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-[#64748B]">
                  No matching audit log events.
                </td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="py-2">{l.actor_email || "—"}</td>
                  <td className="py-2 capitalize">{l.actor_role || "—"}</td>
                  <td className="py-2 font-semibold">{l.action}</td>
                  <td className="py-2">
                    {l.resource_type}
                    {l.resource_id ? <span className="ml-1 font-mono text-[#64748B]">({l.resource_id})</span> : null}
                  </td>
                  <td className="py-2">{l.status_code}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
