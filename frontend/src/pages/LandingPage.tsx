import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Cpu,
  HeartPulse,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
  User,
  UserCheck,
  X,
} from "lucide-react";
import doctorHeroImg from "../assets/doctor-hero.png";
import { Logo } from "../components/UIPrimitives";
import { usePreferences } from "../context/PreferencesContext";
import { Language, t } from "../utils/i18n";

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const prefersReduced = useReducedMotion();
  const { language, setLanguage, darkMode, toggleDarkMode } = usePreferences();
  const [infoModal, setInfoModal] = useState<"privacy" | "support" | "about" | null>(null);
  const [highlightFeatures, setHighlightFeatures] = useState(false);

  useEffect(() => {
    if (!infoModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInfoModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [infoModal]);

  const floatAnim = (delay = 0, yOffset = 6) =>
    prefersReduced
      ? {}
      : {
          animate: { y: [0, -yOffset, 0] },
          transition: { duration: 4.8, repeat: Infinity, ease: "easeInOut", delay },
        };

  return (
    <div
      className="relative w-full min-h-[100dvh] flex flex-col justify-between overflow-x-hidden text-white select-none"
      style={{
        background: darkMode
          ? "linear-gradient(135deg, #051124 0%, #0B2A57 48%, #103F7D 78%, #1560BD 100%)"
          : "linear-gradient(135deg, #081C35 0%, #103F7D 45%, #1560BD 75%, #60A5FA 100%)",
      }}
    >
      {/* Subtle Ambient Radial Blue Lighting & Minimal Clinical Background Pattern */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <motion.div
          animate={prefersReduced ? undefined : { scale: [1, 1.07, 1], opacity: [0.35, 0.5, 0.35] }}
          transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-32 right-[10%] h-[480px] w-[480px] rounded-full bg-[#60A5FA]/30 blur-[110px]"
        />
        <div className="absolute -bottom-32 -left-24 h-[420px] w-[420px] rounded-full bg-[#1560BD]/40 blur-[110px]" />
        <svg className="absolute inset-0 h-full w-full opacity-[0.07]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="mvGrid" width="44" height="44" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.2" fill="#FFFFFF" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#mvGrid)" />
        </svg>
      </div>

      {/* Floating Glassmorphism Navigation Header */}
      <header className="relative z-20 mx-auto w-full px-4 sm:px-8 lg:px-14 pt-4">
        <nav
          aria-label="Primary navigation"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/20 bg-white/10 px-4 sm:px-6 py-2.5 backdrop-blur-md shadow-lg"
        >
          <a href="#home" className="shrink-0">
            <Logo inverted />
          </a>

          <div className="hidden md:flex items-center gap-7 text-xs font-semibold text-blue-50/90">
            <a href="#home" className="hover:text-white transition">
              {t(language, "navHome")}
            </a>
            <button type="button" onClick={() => setInfoModal("about")} className="hover:text-white transition">
              {t(language, "navAbout")}
            </button>
            <button
              type="button"
              onClick={() => {
                setHighlightFeatures(true);
                setTimeout(() => setHighlightFeatures(false), 1400);
              }}
              className="hover:text-white transition"
            >
              {t(language, "navFeatures")}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl bg-white/10 p-0.5 border border-white/15">
              {(["en", "te", "hi"] as Language[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  aria-label={`Switch language to ${lang}`}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                    language === lang ? "bg-white text-[#103F7D] shadow-sm" : "text-blue-100 hover:text-white"
                  }`}
                >
                  {lang === "en" ? "EN" : lang === "te" ? "తెలుగు" : "हिन्दी"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate("/auth/patient")}
              className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-[#103F7D] hover:bg-blue-50 shadow-sm transition"
            >
              {t(language, "signIn")}
            </button>
          </div>
        </nav>
      </header>

      {/* Main Hero Grid: Left Typography + Actions | Right Doctor Portrait + Floating Glass Panels */}
      <main id="home" className="relative z-10 w-full flex-1 flex items-center px-4 sm:px-8 lg:px-14 py-4 lg:py-2">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-6 lg:gap-4">
          {/* Left Hero Copy */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="lg:col-span-6 space-y-5 lg:pr-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-semibold text-blue-100 backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-[#93C5FD]" />
              <span>MediVance AI · {t(language, "tagline")}</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.75rem] xl:text-[4.35rem] font-bold tracking-tight leading-[1.06] text-white">
              {t(language, "heroHeadlineLead")}
              <br />
              <span className="text-[#93C5FD]">{t(language, "heroHeadlineAccent")}</span>
            </h1>

            <p className="max-w-xl text-sm sm:text-base lg:text-[17px] text-blue-100/90 leading-relaxed line-clamp-3">
              {t(language, "heroDescription")}
            </p>

            {/* Primary Entry Buttons */}
            <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
              <button
                type="button"
                onClick={() => navigate("/auth/patient")}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-2xl bg-[#F8FAFC] px-6 py-3.5 text-sm font-bold text-[#103F7D] shadow-lg hover:bg-white hover:-translate-y-0.5 transition"
              >
                <UserCheck className="h-4 w-4 text-[#1560BD]" />
                <span>{t(language, "continuePatient")}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/auth/doctor")}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-2xl border border-white/40 bg-white/10 px-6 py-3.5 text-sm font-bold text-white backdrop-blur-md hover:bg-white/20 hover:-translate-y-0.5 transition"
              >
                <Stethoscope className="h-4 w-4 text-[#93C5FD]" />
                <span>{t(language, "continueDoctor")}</span>
              </button>
            </div>

            <div>
              <button
                type="button"
                onClick={() => navigate("/auth/admin")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-100/80 hover:text-white underline underline-offset-4 transition"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t(language, "adminLogin")}</span>
              </button>
            </div>
          </motion.div>

          {/* Right Portrait + 3 Floating Translucent Analytics Cards (Never Covering Face) */}
          <div className="lg:col-span-6 relative flex items-end justify-center min-h-[360px] sm:min-h-[440px] lg:min-h-[520px] xl:min-h-[580px]">
            {/* Soft backlit halo behind doctor silhouette */}
            <div
              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[320px] w-[320px] sm:h-[420px] sm:w-[420px] rounded-full bg-[#93C5FD]/25 blur-[70px]"
              aria-hidden="true"
            />

            {/* Waist-up Doctor Cutout Portrait */}
            <motion.img
              src={doctorHeroImg}
              alt="Indian female physician with stethoscope representing MediVance AI clinical care"
              initial={prefersReduced ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55 }}
              className="relative z-10 h-[350px] sm:h-[430px] lg:h-[500px] xl:h-[560px] w-auto object-contain object-bottom drop-shadow-[0_24px_45px_rgba(8,28,53,0.45)]"
            />

            {/* Floating Card 1: Top Right — Health Trends */}
            <motion.div
              {...floatAnim(0, 6)}
              className="hidden sm:block absolute top-4 right-0 xl:right-4 z-20 w-52 rounded-2xl border border-white/25 bg-white/15 p-3.5 backdrop-blur-xl shadow-2xl"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-bold text-white">Health Trends</span>
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-[9px] font-semibold text-blue-100">
                  Demo data
                </span>
              </div>
              <svg viewBox="0 0 180 54" className="w-full h-12" aria-hidden="true">
                <line x1="6" y1="44" x2="174" y2="44" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                <path
                  d="M8 38 C 36 32, 56 20, 84 26 C 110 31, 138 14, 172 16"
                  fill="none"
                  stroke="#93C5FD"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="M8 42 C 42 40, 74 34, 108 32 C 135 30, 155 24, 172 22"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.75"
                  strokeWidth="1.8"
                  strokeDasharray="3 3"
                />
                <circle cx="172" cy="16" r="3.5" fill="#FFFFFF" />
              </svg>
              <div className="flex justify-between text-[9px] text-blue-100/80 mt-0.5">
                <span>Jan</span>
                <span>Mar</span>
                <span>Jun · 122 mmHg</span>
              </div>
            </motion.div>

            {/* Floating Card 2: Bottom Right — Risk Assessment */}
            <motion.div
              {...floatAnim(0.8, 5)}
              className="hidden sm:flex items-center gap-3 absolute bottom-10 right-0 xl:right-4 z-20 rounded-2xl border border-white/25 bg-white/15 px-3.5 py-3 backdrop-blur-xl shadow-2xl"
            >
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                  <circle cx="24" cy="24" r="19" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="5" />
                  <circle
                    cx="24"
                    cy="24"
                    r="19"
                    fill="none"
                    stroke="#4ADE80"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray="119.4"
                    strokeDashoffset="90"
                  />
                </svg>
                <span className="absolute text-[11px] font-bold text-white">24</span>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[#93C5FD]" />
                  <span className="text-[11px] font-bold text-white">Risk Assessment</span>
                </div>
                <p className="text-[11px] font-semibold text-[#86EFAC]">Low Risk Screening</p>
                <p className="text-[9px] text-blue-100/80">Calibrated · Demo data</p>
              </div>
            </motion.div>

            {/* Floating Card 3: Lower Left of Portrait — Complete Health Profile */}
            <motion.div
              {...floatAnim(1.4, 5)}
              className="hidden sm:block absolute bottom-12 left-0 xl:left-2 z-20 w-52 rounded-2xl border border-white/25 bg-white/15 p-3.5 backdrop-blur-xl shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1560BD]/70 text-white ring-1 ring-white/30">
                    <User className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold text-white leading-tight">Complete Health Profile</p>
                    <p className="text-[9px] text-blue-100/80">Sample preview</p>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] text-blue-50 mb-1.5">
                <span>Data Availability</span>
                <span className="font-bold text-[#93C5FD]">92%</span>
              </div>
              <div className="flex items-center gap-1.5 text-[9px] font-semibold">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" /> Vitals
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#93C5FD]" /> Labs
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#93C5FD]" /> SDOH
                </span>
              </div>
            </motion.div>

            {/* Mobile-Simplified Compact Analytics Cards */}
            <div className="grid grid-cols-3 gap-2 w-full sm:hidden mt-2">
              <div className="rounded-xl border border-white/20 bg-white/15 p-2.5 backdrop-blur-md text-center">
                <p className="text-[10px] font-bold text-white">Health Trends</p>
                <p className="text-xs font-bold text-[#93C5FD] mt-0.5">122 mmHg</p>
                <p className="text-[9px] text-blue-100/80">Demo data</p>
              </div>
              <div className="rounded-xl border border-white/20 bg-white/15 p-2.5 backdrop-blur-md text-center">
                <p className="text-[10px] font-bold text-white">Risk Score</p>
                <p className="text-xs font-bold text-[#86EFAC] mt-0.5">24 · Low</p>
                <p className="text-[9px] text-blue-100/80">Demo data</p>
              </div>
              <div className="rounded-xl border border-white/20 bg-white/15 p-2.5 backdrop-blur-md text-center">
                <p className="text-[10px] font-bold text-white">Health Profile</p>
                <p className="text-xs font-bold text-[#93C5FD] mt-0.5">92% Ready</p>
                <p className="text-[9px] text-blue-100/80">Sample preview</p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Glass Feature Strip + Minimal Footer */}
      <footer className="relative z-20 w-full px-4 sm:px-8 lg:px-14 pb-4 space-y-2.5">
        <div
          className={`grid grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl border px-4 sm:px-6 py-3 backdrop-blur-md transition-all ${
            highlightFeatures ? "border-[#93C5FD] bg-white/20 shadow-lg" : "border-white/20 bg-white/10"
          }`}
        >
          {[
            { icon: ShieldCheck, label: t(language, "featureRisk") },
            { icon: Cpu, label: t(language, "featureTwin") },
            { icon: HeartPulse, label: t(language, "featureMonitor") },
            { icon: Sparkles, label: t(language, "featureXai") },
          ].map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center justify-center sm:justify-start gap-2.5 text-xs font-semibold text-white">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#93C5FD] ring-1 ring-white/20">
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate">{label}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-[11px] text-blue-100/80">
          <span>© {new Date().getFullYear()} MediVance AI</span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setInfoModal("privacy")} className="hover:text-white">
              Privacy &amp; Security
            </button>
            <button type="button" onClick={() => setInfoModal("support")} className="hover:text-white">
              Support &amp; FAQ
            </button>
          </div>
        </div>
      </footer>

      {infoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 text-ink shadow-2xl dark:bg-[#131E30] dark:text-white dark:border dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">
                {infoModal === "privacy"
                  ? "Privacy & Consent"
                  : infoModal === "about"
                  ? "About MediVance AI"
                  : "Support & FAQ"}
              </h2>
              <button type="button" onClick={() => setInfoModal(null)} aria-label="Close modal" className="text-muted hover:text-ink dark:hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            {infoModal === "about" ? (
              <p className="text-xs text-muted leading-relaxed">
                MediVance AI brings together your medical history, test results, and daily health measurements to give a clear risk picture and support early doctor review.
              </p>
            ) : infoModal === "privacy" ? (
              <div className="space-y-2.5 text-xs text-muted leading-relaxed">
                <p>
                  Health profiles are protected by encryption, role-based access control, and explicit patient consent management.
                </p>
                <p>You can update or revoke data-sharing consent anytime in your Patient Profile settings.</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-muted leading-relaxed">
                <div>
                  <p className="font-semibold text-ink dark:text-white">Is a risk score a diagnosis?</p>
                  <p className="mt-0.5">
                    No. MediVance AI provides clinical decision-support estimates based on recorded measurements. Always consult a qualified physician for medical diagnosis.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-ink dark:text-white">Need support?</p>
                  <p className="mt-0.5">Contact MediVance AI Support: support@medivance-aegis.example</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
