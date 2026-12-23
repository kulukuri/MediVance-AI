import React, { createContext, useContext, useEffect, useState } from "react";
import i18n, { Language } from "../locales/i18n";

export type FontSizeScale = "normal" | "large" | "xlarge";

function safeGet(key: string): string | null {
  try {
    return typeof window !== "undefined" && window.localStorage?.getItem
      ? window.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, val: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage?.setItem) {
      window.localStorage.setItem(key, val);
    }
  } catch {
    // ignore storage restrictions
  }
}

interface PreferencesContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  fontSize: FontSizeScale;
  setFontSize: (size: FontSizeScale) => void;
  speakText: (text: string) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined);

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguage] = useState<Language>(
    () => (safeGet("riskwise_lang") as Language) || "en"
  );
  const [darkMode, setDarkMode] = useState<boolean>(
    () => safeGet("riskwise_dark") === "true"
  );
  const [fontSize, setFontSize] = useState<FontSizeScale>(
    () => (safeGet("riskwise_font") as FontSizeScale) || "normal"
  );

  useEffect(() => {
    safeSet("riskwise_lang", language);
    i18n.changeLanguage(language).catch(() => {});
  }, [language]);

  useEffect(() => {
    safeSet("riskwise_dark", String(darkMode));
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    safeSet("riskwise_font", fontSize);
    const px = fontSize === "xlarge" ? "18px" : fontSize === "large" ? "16.5px" : "15px";
    document.documentElement.style.fontSize = px;
  }, [fontSize]);

  const toggleDarkMode = () => setDarkMode((prev) => !prev);

  const speakText = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = language === "te" ? "te-IN" : language === "hi" ? "hi-IN" : "en-IN";
      window.speechSynthesis.speak(utter);
    }
  };

  return (
    <PreferencesContext.Provider
      value={{ language, setLanguage, darkMode, toggleDarkMode, fontSize, setFontSize, speakText }}
    >
      {children}
    </PreferencesContext.Provider>
  );
};

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used inside PreferencesProvider");
  return ctx;
}
