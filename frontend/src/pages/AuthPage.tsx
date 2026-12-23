import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { Logo } from "../components/UIPrimitives";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import {
  consumeSupabaseOAuthTokenFromHash,
  isSupabaseAuthConfigured,
  signInWithSupabasePassword,
  startSupabaseGoogleOAuth,
} from "../lib/supabase";
import { api, AuthSession } from "../services/api";
import { Language, t } from "../utils/i18n";

export type PortalRole = "patient" | "doctor" | "admin";

export const AuthPage: React.FC = () => {
  const { role = "patient" } = useParams<{ role: PortalRole }>();
  const resolvedRole: PortalRole = role === "doctor" || role === "admin" ? role : "patient";
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const { language, setLanguage, darkMode, toggleDarkMode } = usePreferences();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [fullName, setFullName] = useState("");
  const [regNumber, setRegNumber] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [hospital, setHospital] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  const allowsSelfRegister = resolvedRole === "doctor";

  useEffect(() => {
    setMode("login");
    setError(null);
    setNotice(null);
  }, [resolvedRole]);

  // Complete Supabase Google OAuth redirect by exchanging access_token with the backend
  useEffect(() => {
    const oauthToken = consumeSupabaseOAuthTokenFromHash();
    if (!oauthToken) return;
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.post<AuthSession>("/api/v1/auth/supabase/exchange", {
          access_token: oauthToken,
          role: resolvedRole,
        });
        if (!active) return;
        setSession(res, true);
        if (res.preferred_language === "en" || res.preferred_language === "te" || res.preferred_language === "hi") {
          setLanguage(res.preferred_language);
        }
        navigate(`/${res.role}`);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "OAuth sign-in failed.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate, resolvedRole, setLanguage, setSession]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === "register" && allowsSelfRegister) {
      const lower = password.toLowerCase();
      const weakList = ["password", "12345678", "qwerty", "letmein", "welcome", "admin123", "iloveyou", "password1"];
      if (password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
      if (!/[a-z]/.test(lower) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
        setError("Password must include an uppercase letter, a lowercase letter, and a number.");
        return;
      }
      if (weakList.some((w) => lower.includes(w))) {
        setError("This password is too common. Please choose a stronger one.");
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === "login" || !allowsSelfRegister) {
        const trimmedIdent = username.trim();
        if (!trimmedIdent || !password) {
          setError("Please enter both your identifier and password.");
          setLoading(false);
          return;
        }

        let res: AuthSession;
        try {
          res = await api.post<AuthSession>("/api/v1/auth/login", {
            username: trimmedIdent,
            email: trimmedIdent,
            password,
            role: resolvedRole,
          });
        } catch (primaryErr) {
          // If email sign-in failed against local hash and Supabase Auth is enabled, try Supabase Auth exchange
          const canTrySupabase =
            isSupabaseAuthConfigured &&
            trimmedIdent.includes("@") &&
            (primaryErr as { status?: number })?.status === 401;
          if (!canTrySupabase) throw primaryErr;
          const sbToken = await signInWithSupabasePassword(trimmedIdent, password);
          res = await api.post<AuthSession>("/api/v1/auth/supabase/exchange", {
            access_token: sbToken,
            role: resolvedRole,
          });
        }

        if (res.role !== resolvedRole) {
          throw new Error(`This account belongs to the ${res.role} portal.`);
        }
        setSession(res, rememberMe);
        if (res.preferred_language === "en" || res.preferred_language === "te" || res.preferred_language === "hi") {
          setLanguage(res.preferred_language);
        }
        navigate(`/${res.role}`);
      } else if (resolvedRole === "doctor") {
        const res = await api.post<{ message: string }>("/api/v1/auth/register/doctor", {
          username: username.trim(),
          email: username.trim().includes("@")
            ? username.trim().toLowerCase()
            : `${username.trim().replace(/[^a-z0-9._-]/gi, "").toLowerCase()}@users.medivance.local`,
          password,
          full_name: fullName.trim(),
          registration_number: regNumber.trim(),
          specialization: specialization.trim(),
          hospital_affiliation: hospital.trim() || null,
        });
        setNotice(res.message || "Doctor registration submitted.");
        setMode("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    setError(null);
    try {
      startSupabaseGoogleOAuth(resolvedRole);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in is not configured.");
    }
  };

  const roleTitles: Record<PortalRole, string> = {
    patient: "Patient Portal",
    doctor: "Doctor Portal",
    admin: "Administrator Portal",
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col lg:flex-row overflow-x-hidden bg-surface dark:bg-[#0B1220]">
      <section className="w-full lg:w-[55%] bg-gradient-to-br from-[#081C35] via-[#103F7D] to-[#1560BD] text-white px-6 py-8 sm:px-10 lg:px-14 lg:py-10 flex flex-col justify-between gap-6">
        <div className="flex items-center justify-between">
          <Link to="/" aria-label="MediVance AI Home">
            <Logo inverted />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-blue-100 ring-1 ring-white/15">
            <ShieldCheck className="h-3.5 w-3.5 text-[#93C5FD]" />
            <span>{t(language, "tagline")}</span>
          </span>
        </div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="my-auto space-y-5 max-w-lg">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
            {t(language, "landingHeadline")}
          </h1>
          <p className="text-sm sm:text-base text-blue-100/90 leading-relaxed">
            {t(language, "landingIntro")}
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2 text-xs">
            <div className="rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/15 backdrop-blur-sm">
              <p className="font-bold text-white">Full Health Picture</p>
              <p className="mt-0.5 text-[11px] text-blue-100/80">One complete record</p>
            </div>
            <div className="rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/15 backdrop-blur-sm">
              <p className="font-bold text-white">Clear Risk Explanations</p>
              <p className="mt-0.5 text-[11px] text-blue-100/80">Understand your score</p>
            </div>
            <div className="rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/15 backdrop-blur-sm">
              <p className="font-bold text-white">Private &amp; Secure</p>
              <p className="mt-0.5 text-[11px] text-blue-100/80">Strict role verification</p>
            </div>
          </div>
        </motion.div>

        <div className="flex items-center gap-3 text-[11px] text-blue-100/80">
          <Activity className="h-3.5 w-3.5 text-[#93C5FD]" />
          <span>MediVance AI · Clinical Decision Support</span>
        </div>
      </section>

      <section className="w-full lg:w-[45%] bg-white dark:bg-[#131E30] px-6 py-6 sm:px-10 lg:px-12 flex flex-col justify-between min-h-[540px] lg:min-h-[100dvh]">
        <header className="flex items-center justify-between gap-2">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-primary-accent transition">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
          <div className="flex items-center gap-2">
            {(["en", "te", "hi"] as Language[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  language === lang
                    ? "bg-primary text-white shadow-sm"
                    : "bg-canvas text-muted hover:bg-primary-soft hover:text-primary dark:bg-slate-800 dark:text-slate-300"
                }`}
                aria-label={`Switch language to ${lang}`}
              >
                {lang === "en" ? "EN" : lang === "te" ? "తెలుగు" : "हिन्दी"}
              </button>
            ))}
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-canvas text-muted hover:bg-primary-soft hover:text-primary dark:bg-slate-800 dark:text-slate-300 transition"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="my-auto w-full max-w-md mx-auto py-6 space-y-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold">
            {(["patient", "doctor", "admin"] as PortalRole[]).map((r) => (
              <Link
                key={r}
                to={`/auth/${r}`}
                className={`rounded-full px-3 py-1 capitalize transition ${
                  resolvedRole === r
                    ? "bg-primary-soft text-primary-accent"
                    : "text-muted hover:text-ink dark:hover:text-white"
                }`}
              >
                {r}
              </Link>
            ))}
          </div>

          <div>
            <h2 className="text-xl font-bold text-ink dark:text-white">{roleTitles[resolvedRole]}</h2>
            <p className="mt-0.5 text-xs text-muted">
              {resolvedRole === "admin"
                ? "Provisioned administrator sign-in only"
                : resolvedRole === "patient"
                ? "Sign in with your Hospital MRD No., name, or assigned email, and password set to your MRD No. (or clinician-assigned password)."
                : mode === "login"
                ? "Sign in with your verified clinician account"
                : "Register medical credentials (admin verification required before sign-in)"}
            </p>
          </div>

          {allowsSelfRegister && (
            <div className="grid grid-cols-2 rounded-xl bg-canvas p-1 dark:bg-[#0B1220]">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === "login" ? "bg-white text-primary-accent shadow-sm dark:bg-[#131E30]" : "text-muted"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === "register" ? "bg-white text-primary-accent shadow-sm dark:bg-[#131E30]" : "text-muted"
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-[#DC2626] dark:bg-red-950/50">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div role="status" className="flex items-start gap-2 rounded-xl bg-green-50 p-3 text-xs text-[#16A34A] dark:bg-green-950/50">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "register" && allowsSelfRegister && (
              <div>
                <label className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-line px-3.5 py-2 text-sm focus:border-primary dark:border-slate-700 dark:bg-[#0B1220]"
                  placeholder="Dr. Ravi Kumar"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1">
                {resolvedRole === "patient" ? "Patient Name, Email, or MRD No." : "Email or Username"}
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-line px-3.5 py-2 text-sm focus:border-primary dark:border-slate-700 dark:bg-[#0B1220]"
                placeholder={resolvedRole === "patient" ? "e.g. 383245 or assigned email" : "e.g. dr.rao@clinic.org"}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={mode === "register" && allowsSelfRegister ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-line pl-3.5 pr-10 py-2 text-sm focus:border-primary dark:border-slate-700 dark:bg-[#0B1220]"
                  placeholder={
                    resolvedRole === "patient"
                      ? "Your MRD No. or clinician-assigned password"
                      : "Enter password"
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-2.5 text-muted hover:text-ink dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === "login" && (
              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded accent-[#1560BD]"
                  />
                  <span>Remember Me</span>
                </label>
                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="font-semibold text-primary-accent hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
            )}

            {mode === "register" && allowsSelfRegister && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Medical Reg. No.</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={regNumber}
                      onChange={(e) => setRegNumber(e.target.value)}
                      className="w-full rounded-xl border border-line px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0B1220]"
                      placeholder="NMC-12345"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Specialization</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={specialization}
                      onChange={(e) => setSpecialization(e.target.value)}
                      className="w-full rounded-xl border border-line px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0B1220]"
                      placeholder="Cardiology"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Hospital / Clinic</label>
                  <input
                    type="text"
                    value={hospital}
                    onChange={(e) => setHospital(e.target.value)}
                    className="w-full rounded-xl border border-line px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0B1220]"
                    placeholder="City Heart Centre"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-primary py-3 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60 transition shadow-sm"
            >
              {loading ? "Please wait..." : mode === "login" || !allowsSelfRegister ? "Sign In" : "Create Account"}
            </button>
          </form>

          {mode === "login" && isSupabaseAuthConfigured && (
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center gap-2 text-[11px] text-muted">
                <div className="h-px flex-1 bg-line dark:bg-slate-700" />
                <span>or continue with Supabase OAuth</span>
                <div className="h-px flex-1 bg-line dark:bg-slate-700" />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full rounded-xl border border-line bg-white py-2.5 text-xs font-semibold text-ink hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B1220] dark:text-white transition"
              >
                Continue with Google
              </button>
            </div>
          )}
        </main>

        <footer className="pt-4 border-t border-line dark:border-slate-800 text-xs text-muted flex justify-between">
          <span>© {new Date().getFullYear()} MediVance AI</span>
          <span>Predict Early. Prevent Better.</span>
        </footer>
      </section>

      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-[#131E30] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-ink dark:text-white">Password Recovery</h2>
              <button type="button" onClick={() => setForgotOpen(false)} aria-label="Close modal" className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              For clinical account protection, password resets are verified through your clinic administrator or MediVance AI Support.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};