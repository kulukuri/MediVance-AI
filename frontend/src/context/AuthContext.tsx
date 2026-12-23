import React, { createContext, useContext, useState } from "react";
import { queryClient } from "../lib/queryClient";
import { getStoredSession, storeSession } from "../services/api";
import { AuthSession } from "../types/api";

interface AuthContextValue {
  session: AuthSession | null;
  setSession: (next: AuthSession | null, remember?: boolean) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSessionState] = useState<AuthSession | null>(() => getStoredSession());

  const setSession = (next: AuthSession | null, remember = true) => {
    if (!next || (session && next.user_id !== session.user_id)) {
      queryClient.clear();
    }
    storeSession(next, remember);
    setSessionState(next);
  };

  const logout = () => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        Object.keys(window.localStorage)
          .filter((k) => k.startsWith("riskwise_wizard_"))
          .forEach((k) => window.localStorage.removeItem(k));
      }
    } catch {
      // ignore storage errors
    }
    queryClient.clear();
    storeSession(null);
    setSessionState(null);
  };

  return (
    <AuthContext.Provider value={{ session, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
