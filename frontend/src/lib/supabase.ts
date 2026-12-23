const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export const isSupabaseAuthConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export async function signInWithSupabasePassword(email: string, password: string): Promise<string> {
  if (!isSupabaseAuthConfigured) {
    throw new Error("Supabase Auth is not configured (set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).");
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.msg || data?.message || "Supabase sign-in failed.");
  }
  return String(data.access_token);
}

export function startSupabaseGoogleOAuth(role: "patient" | "doctor" | "admin"): void {
  if (!isSupabaseAuthConfigured || typeof window === "undefined") {
    throw new Error("Google OAuth requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
  }
  const redirectTo = `${window.location.origin}/auth/${role}`;
  const url = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
  window.location.assign(url);
}

export function consumeSupabaseOAuthTokenFromHash(): string | null {
  if (typeof window === "undefined" || !window.location.hash) return null;
  const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
  const params = new URLSearchParams(hash);
  const accessToken = params.get("access_token");
  if (!accessToken) return null;
  // Clean hash from browser address bar so token is not left exposed
  try {
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  } catch {
    // ignore
  }
  return accessToken;
}
