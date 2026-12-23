import React, { useCallback, useEffect, useState } from "react";
import { LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

export const AdminOverview: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<any>("/api/v1/admin/overview");
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load system overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingSkeleton rows={3} />;
  if (error || !data) {
    return (
      <StatusBanner
        type="error"
        message={error || "Unable to load overview."}
        onRetry={() => {
          setLoading(true);
          load();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">System Overview</h1>
        <p className="text-xs text-[#64748B] mt-1">Platform health, doctor verification, and governance</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
          <p className="text-xs font-semibold text-[#64748B]">Total Users</p>
          <p className="mt-2 text-3xl font-bold text-[#0F172A] dark:text-white">{data.total_users}</p>
        </div>
        <div className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800">
          <p className="text-xs font-semibold text-muted">Registered Patients</p>
          <p className="mt-2 text-3xl font-bold text-primary-accent">
            {data.registered_patients ?? "—"}
          </p>
          <p className="text-[11px] text-muted mt-1">
            {data.deleted_patients_count ?? 0} deleted / archived MRDs
          </p>
        </div>
        <div className="rounded-2xl bg-surface p-5 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800">
          <p className="text-xs font-semibold text-muted">Verified Doctors</p>
          <p className="mt-2 text-3xl font-bold text-primary-accent">{data.verified_doctors}</p>
          <p className="text-[11px] text-muted mt-1">{data.pending_doctors} pending</p>
        </div>
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
          <p className="text-xs font-semibold text-[#64748B]">System Status</p>
          <p className={`mt-2 text-lg font-bold capitalize ${data.system_status.database === "connected" ? "text-[#16A34A]" : "text-[#F59E0B]"}`}>
            {data.system_status.database.replace(/_/g, " ")}
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            Dataset: {data.system_status.parquet_loaded ? `${data.system_status.parquet_active_rows ?? 0} rows` : "Not loaded"}
          </p>
        </div>
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
          <p className="text-xs font-semibold text-[#64748B]">Model Status</p>
          <p className="mt-2 text-lg font-bold text-[#0F172A] dark:text-white">
            {data.model_status.registered_count} Registered
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            {data.model_status.production_count} Production · {data.model_status.pending_review_count ?? 0} Pending Review
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
        <h2 className="text-base font-bold text-[#0F172A] dark:text-white mb-3">Recent Important Activity</h2>
        {data.recent_activity.length === 0 ? (
          <p className="text-xs text-[#64748B]">No recent audit events.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data.recent_activity.map((a: any) => (
              <li key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                <span>
                  <strong className="text-[#0F172A] dark:text-white">{a.action}</strong> ({a.actor_role || "system"} ·{" "}
                  {a.resource_type})
                </span>
                <span className="text-[#64748B] shrink-0">{new Date(a.created_at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
