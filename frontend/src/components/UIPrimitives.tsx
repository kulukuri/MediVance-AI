import React, { useEffect } from "react";
import { AlertCircle, CheckCircle2, HeartPulse, X } from "lucide-react";

export const Logo: React.FC<{ compact?: boolean; inverted?: boolean }> = ({
  compact = false,
  inverted = false,
}) => (
  <div className="inline-flex items-center gap-2.5 select-none">
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm ${
        inverted ? "bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-sm" : "bg-primary text-white"
      }`}
    >
      <HeartPulse className="h-5 w-5" aria-hidden="true" />
    </div>
    {!compact && (
      <span
        className={`text-lg font-bold tracking-tight ${
          inverted ? "text-white" : "text-ink dark:text-white"
        }`}
      >
        MediVance <span className={inverted ? "text-[#93C5FD]" : "text-primary-accent"}>AI</span>
      </span>
    )}
  </div>
);

export const RiskBadge: React.FC<{ category: string }> = ({ category }) => {
  const styles: Record<string, string> = {
    Low: "bg-green-50 text-[#16A34A] border-green-200 dark:bg-green-950/50 dark:border-green-800",
    Medium: "bg-amber-50 text-[#F59E0B] border-amber-200 dark:bg-amber-950/50 dark:border-amber-800",
    Moderate: "bg-amber-50 text-[#F59E0B] border-amber-200 dark:bg-amber-950/50 dark:border-amber-800",
    High: "bg-red-50 text-[#DC2626] border-red-200 dark:bg-red-950/50 dark:border-red-800",
    Unavailable:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        styles[category] ?? styles.Unavailable
      }`}
    >
      {category === "Unavailable" ? "Assessment Unavailable" : `${category} Risk`}
    </span>
  );
};

export const RiskProgressRing: React.FC<{
  score: number | null;
  category: string;
  compact?: boolean;
}> = ({ score, category, compact = false }) => {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const pct = score !== null ? Math.min(100, Math.max(0, score)) : 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  const strokeColor =
    category === "High"
      ? "#DC2626"
      : category === "Medium" || category === "Moderate"
      ? "#F59E0B"
      : category === "Low"
      ? "#16A34A"
      : "#94A3B8";

  return (
    <div className={`relative flex shrink-0 items-center justify-center ${compact ? "h-14 w-14" : "h-24 w-24"}`}>
      <svg className={`${compact ? "h-14 w-14" : "h-24 w-24"} -rotate-90`} viewBox="0 0 96 96" aria-hidden="true">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={compact ? "10" : "8"}
          className="text-slate-100 dark:text-slate-800"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={compact ? "10" : "8"}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`${compact ? "text-sm" : "text-xl"} font-bold text-ink dark:text-white leading-none`}>
          {score !== null ? Math.round(score) : "—"}
        </span>
        {!compact && (
          <span className="text-[10px] font-medium text-muted">
            {score !== null ? "/ 100" : "N/A"}
          </span>
        )}
      </div>
    </div>
  );
};

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-16 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
    ))}
  </div>
);

export const EmptyState: React.FC<{ title: string; subtitle?: string; icon?: React.ReactNode }> = ({
  title,
  subtitle,
  icon,
}) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
    {icon && <div className="mb-3 text-slate-400">{icon}</div>}
    <p className="text-sm font-semibold text-[#0F172A] dark:text-white">{title}</p>
    {subtitle && <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">{subtitle}</p>}
  </div>
);

export const StatusBanner: React.FC<{
  type: "success" | "error";
  message: string;
  onDismiss?: () => void;
  onRetry?: () => void;
}> = ({ type, message, onDismiss, onRetry }) => (
  <div
    role={type === "error" ? "alert" : "status"}
    className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-medium ${
      type === "success"
        ? "bg-green-50 text-[#16A34A] border border-green-200 dark:bg-green-950/40 dark:border-green-900"
        : "bg-red-50 text-[#DC2626] border border-red-200 dark:bg-red-950/40 dark:border-red-900"
    }`}
  >
    <div className="flex items-center gap-2">
      {type === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
      <span>{message}</span>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-current px-2.5 py-1 text-[11px] font-semibold hover:opacity-80"
        >
          Retry
        </button>
      )}
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss message" className="hover:opacity-75">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  </div>
);

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-dialog-title" className="text-base font-bold text-[#0F172A] dark:text-white">
            {title}
          </h2>
          <button type="button" onClick={onCancel} aria-label="Close dialog" className="text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-[#64748B] dark:text-slate-300">{description}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-[#64748B] hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition ${
              variant === "danger" ? "bg-[#DC2626] hover:bg-red-700" : "bg-primary hover:bg-primary-hover"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
