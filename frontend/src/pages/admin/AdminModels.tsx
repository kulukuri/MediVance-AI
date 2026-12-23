import React, { useCallback, useEffect, useState } from "react";
import { ConfirmDialog, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

export const AdminModels: React.FC = () => {
  const [models, setModels] = useState<any[]>([]);
  const [monitoring, setMonitoring] = useState<any>(null);
  const [selectedModel, setSelectedModel] = useState("MOSAIC_XGBoost_Regularized_ADT");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendingStage, setPendingStage] = useState<{ id: string; name: string; stage: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<any[]>("/api/v1/admin/models");
      setModels(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load registered models.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMonitoring = useCallback(async (mname: string) => {
    try {
      const res = await api.get<any>(`/api/v1/admin/monitoring?model_name=${encodeURIComponent(mname)}`);
      setMonitoring(res);
    } catch {
      // ignore monitoring transient failure
    }
  }, []);

  useEffect(() => {
    load();
    loadMonitoring(selectedModel);
  }, [load, loadMonitoring, selectedModel]);

  const confirmStageChange = async () => {
    if (!pendingStage) return;
    const target = pendingStage;
    setPendingStage(null);
    try {
      await api.post(`/api/v1/admin/models/${target.id}/stage?stage=${encodeURIComponent(target.stage)}`);
      setMsg(`Updated ${target.name} stage to ${target.stage}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update model stage.");
    }
  };

  const runDrift = async () => {
    try {
      const res = await api.post<any>(
        `/api/v1/admin/monitoring/run-drift-check?model_name=${encodeURIComponent(selectedModel)}`
      );
      setMonitoring(res);
      setMsg(`Drift check completed for ${selectedModel}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Drift check failed.");
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">Model Registry, Drift &amp; Fairness</h1>

      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}
      {error && <StatusBanner type="error" message={error} onRetry={load} />}

      <div className="space-y-4">
        {models.map((m) => (
          <div
            key={m.id}
            className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">
                  {m.model_name} (v{m.version})
                </h2>
                <p className="text-xs text-[#64748B]">
                  Stage:{" "}
                  <strong
                    className={
                      m.stage === "Production"
                        ? "text-[#16A34A]"
                        : m.stage === "Pending Review"
                        ? "text-[#F59E0B]"
                        : "text-[#64748B]"
                    }
                  >
                    {m.stage}
                  </strong>{" "}
                  · Run: {m.mlflow_run_id || "—"}
                </p>
              </div>
              <div className="flex gap-2">
                {m.stage !== "Production" && (
                  <button
                    type="button"
                    onClick={() => setPendingStage({ id: m.id, name: m.model_name, stage: "Production" })}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
                  >
                    Promote to Production
                  </button>
                )}
                {m.stage !== "Archived" && (
                  <button
                    type="button"
                    onClick={() => setPendingStage({ id: m.id, name: m.model_name, stage: "Archived" })}
                    className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-300"
                  >
                    Rollback / Archive
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {Object.entries(m.metrics || {}).map(([k, v]) => (
                <span key={k} className="rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-800">
                  {k.toUpperCase()}: <strong>{Number(v).toFixed(4)}</strong>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Evidently Drift & Fairlearn Monitoring Panel */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold">Drift &amp; Fairness Monitoring</h2>
          <div className="flex items-center gap-2">
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              aria-label="Select model for monitoring"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              {(models.length > 0
                ? Array.from(new Set(models.map((m) => String(m.model_name || "MOSAIC_XGBoost_Regularized_ADT"))))
                : [selectedModel]
              ).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={runDrift}
              className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              Run Drift Check
            </button>
          </div>
        </div>

        {monitoring && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800 space-y-1.5">
                <p className="font-bold">Data Drift Status ({monitoring.drift.engine})</p>
                <p>
                  Status: <strong className="capitalize">{monitoring.drift.status}</strong>
                </p>
                <p>
                  Drift Share: <strong>{Math.round((monitoring.drift.drift_share || 0) * 100)}%</strong>
                </p>
                <p>
                  Alert Triggered:{" "}
                  <strong className={monitoring.drift.alert_triggered ? "text-[#DC2626]" : "text-[#16A34A]"}>
                    {monitoring.drift.alert_triggered ? "Yes" : "No"}
                  </strong>
                </p>
                {monitoring.drift.drifted_features?.length > 0 && (
                  <p className="pt-1 text-[#64748B]">
                    Drifted: {monitoring.drift.drifted_features.map((df: any) => df.feature).join(", ")}
                  </p>
                )}
              </div>

              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800 space-y-1.5">
                <p className="font-bold">Fairlearn Subgroup Evaluation</p>
                {monitoring.fairness?.disparity_flags?.length === 0 ? (
                  <p className="text-[#16A34A]">No subgroup disparities above threshold (0.25).</p>
                ) : (
                  monitoring.fairness?.disparity_flags?.map((f: any, idx: number) => (
                    <p key={idx}>
                      <strong className="capitalize">{f.attribute}</strong>: EO diff {f.equalized_odds_difference}, DP diff{" "}
                      {f.demographic_parity_difference}
                    </p>
                  ))
                )}
                {monitoring.fairness?.subgroup_fairness && (
                  <div className="pt-2 space-y-1 border-t border-slate-200 dark:border-slate-700">
                    {Object.entries(monitoring.fairness.subgroup_fairness).map(([attr, info]: [string, any]) => (
                      <p key={attr} className="text-[11px] text-[#64748B]">
                        <span className="capitalize font-semibold">{attr}</span>: EO{" "}
                        {Number(info.equalized_odds_difference || 0).toFixed(3)} · DP{" "}
                        {Number(info.demographic_parity_difference || 0).toFixed(3)}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {Array.isArray(monitoring.mlflow_registry) && monitoring.mlflow_registry.length > 0 && (
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800 space-y-2">
                <p className="font-bold">MLflow Registry Snapshot</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {monitoring.mlflow_registry.map((rm: any, i: number) => (
                    <div key={i} className="rounded-lg bg-white p-2.5 dark:bg-slate-900 border border-slate-100 dark:border-slate-700">
                      <p className="font-semibold">{rm.name}</p>
                      <p className="text-[11px] text-[#64748B]">
                        Latest versions: {Array.isArray(rm.latest_versions) ? rm.latest_versions.map((v: any) => `v${v.version} (${v.current_stage})`).join(", ") : "—"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingStage)}
        title={`Change Model Stage to ${pendingStage?.stage || ""}?`}
        description={`Confirm moving ${pendingStage?.name || "model"} to "${pendingStage?.stage || ""}".`}
        confirmLabel="Confirm"
        variant={pendingStage?.stage === "Archived" ? "danger" : "primary"}
        onCancel={() => setPendingStage(null)}
        onConfirm={confirmStageChange}
      />
    </div>
  );
};
