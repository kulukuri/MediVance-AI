import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

export const AdminInfrastructure: React.FC = () => {
  const [kafka, setKafka] = useState<any>(null);
  const [datasets, setDatasets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [k, d] = await Promise.all([
        api.get<any>("/api/v1/admin/kafka-status"),
        api.get<any[]>("/api/v1/admin/datasets"),
      ]);
      setKafka(k);
      setDatasets(d);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load infrastructure telemetry.");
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
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">Database, Storage &amp; Dataset Registry</h1>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {error && <StatusBanner type="error" message={error} onRetry={load} />}

      {kafka && (
        <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2 text-xs">
          <h2 className="text-sm font-bold">Backend Infrastructure Status</h2>
          <p>
            Supabase PostgreSQL:{" "}
            <strong className={kafka.supabase_connected ? "text-[#16A34A]" : "text-[#F59E0B]"}>
              {kafka.supabase_connected ? "Connected" : "Offline Fallback"}
            </strong>{" "}
            · Storage Bucket: <strong>{kafka.storage_bucket || "medical-reports"}</strong>
          </p>
          <p>
            Parquet Dataset:{" "}
            <strong>{kafka.parquet_loaded ? "Loaded" : "Missing"}</strong> · MOSAIC Model:{" "}
            <strong>{kafka.model_loaded ? "Loaded" : "Missing"}</strong> · Audit Events:{" "}
            <strong>{kafka.processed_events_total}</strong>
          </p>
          <p className="text-[#64748B]">Event Mode: {kafka.broker_status}</p>
          {kafka.error && <p className="text-[#F59E0B]">Detail: {kafka.error}</p>}
        </div>
      )}

      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold">Registered Research Cohorts (Strictly Isolated)</h2>
        {datasets.length === 0 ? (
          <p className="text-xs text-[#64748B]">No registered datasets found.</p>
        ) : (
          datasets.map((d) => (
            <div key={d.id} className="rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-800 space-y-1">
              <div className="flex flex-wrap justify-between gap-2">
                <span>
                  <strong>{d.dataset_name}</strong> ({d.source_group})
                </span>
                <span>
                  {d.row_count.toLocaleString()} rows · {d.column_count} cols
                </span>
              </div>
              {d.schema_summary?.target && (
                <p className="text-[11px] text-[#64748B]">Target: {d.schema_summary.target}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
