import axios, { AxiosError, AxiosRequestConfig } from "axios";
import { AuthSession } from "../types/api";

export type { AuthSession };

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export interface ApiError extends Error {
  status?: number;
}

export function getStoredSession(): AuthSession | null {
  try {
    if (typeof window === "undefined") return null;
    const raw =
      window.localStorage?.getItem("medivance_session") ||
      window.sessionStorage?.getItem("medivance_session") ||
      window.localStorage?.getItem("riskwise_session");
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export function storeSession(session: AuthSession | null, remember = true): void {
  try {
    if (typeof window === "undefined") return;
    if (!session) {
      window.localStorage?.removeItem("medivance_session");
      window.sessionStorage?.removeItem("medivance_session");
      window.localStorage?.removeItem("riskwise_session");
    } else if (remember) {
      window.sessionStorage?.removeItem("medivance_session");
      window.localStorage?.setItem("medivance_session", JSON.stringify(session));
    } else {
      window.localStorage?.removeItem("medivance_session");
      window.localStorage?.removeItem("riskwise_session");
      window.sessionStorage?.setItem("medivance_session", JSON.stringify(session));
    }
  } catch {
    // ignore storage restrictions
  }
}

export const httpClient = axios.create({
  baseURL: API_BASE,
  timeout: 25000,
});

httpClient.interceptors.request.use((config) => {
  const session = getStoredSession();
  if (session?.access_token) {
    config.headers.set("Authorization", `Bearer ${session.access_token}`);
  }
  if (session?.mrd_no) {
    config.headers.set("X-MRD-No", String(session.mrd_no));
  }
  return config;
});

let refreshPromise: Promise<AuthSession | null> | null = null;

async function refreshAccessToken(): Promise<AuthSession | null> {
  if (refreshPromise) return refreshPromise;
  const current = getStoredSession();
  if (!current?.refresh_token) return null;

  refreshPromise = (async () => {
    try {
      const res = await axios.post<AuthSession>(`${API_BASE}/api/v1/auth/refresh`, {
        refresh_token: current.refresh_token,
      });
      if (!res.data?.access_token || !res.data?.role) {
        storeSession(null);
        return null;
      }
      storeSession(res.data);
      return res.data;
    } catch {
      storeSession(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function makeApiError(err: unknown): ApiError {
  if (axios.isCancel(err)) {
    const e = new Error("Request cancelled.") as ApiError;
    return e;
  }
  const axErr = err as AxiosError<{ detail?: unknown }>;
  if (!axErr.response) {
    const e = new Error(
      `Cannot reach the MediVance AI backend server (${API_BASE || "http://127.0.0.1:8000"}). Start the backend server first.`
    ) as ApiError;
    return e;
  }
  const detail = axErr.response.data?.detail;
  let message: string;
  if (typeof detail === "string") {
    message = detail;
  } else if (Array.isArray(detail)) {
    message = detail.map((d: any) => d?.msg || JSON.stringify(d)).join("; ");
  } else if (detail) {
    message = JSON.stringify(detail);
  } else {
    message = `Request failed (${axErr.response.status})`;
  }
  const e = new Error(message) as ApiError;
  e.status = axErr.response.status;
  return e;
}

async function request<T>(config: AxiosRequestConfig, allowRefresh = true): Promise<T> {
  try {
    const res = await httpClient.request<T>(config);
    return res.data;
  } catch (err) {
    const axErr = err as AxiosError;
    if (
      axErr.response?.status === 401 &&
      allowRefresh &&
      typeof config.url === "string" &&
      !config.url.includes("/auth/")
    ) {
      const refreshed = await refreshAccessToken();
      if (refreshed?.access_token) {
        return request<T>(config, false);
      }
    }
    throw makeApiError(err);
  }
}

export const api = {
  get: <T>(url: string, config?: AxiosRequestConfig) => request<T>({ ...config, method: "GET", url }),
  post: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: "POST", url, data }),
  put: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: "PUT", url, data }),
  patch: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: "PATCH", url, data }),
  delete: <T>(url: string, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: "DELETE", url }),
  download: async (url: string, filename: string) => {
    const blob = await request<Blob>({ method: "GET", url, responseType: "blob" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(objectUrl);
  },
};
