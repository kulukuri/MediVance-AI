import React, { createContext, useContext } from "react";
import { DataMode } from "../types/api";

interface ModeContextValue {
  mode: DataMode;
  isDemo: boolean;
  setMode: (mode: DataMode) => void;
  toggleMode: () => void;
}

const ModeContext = createContext<ModeContextValue | undefined>(undefined);

export const ModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <ModeContext.Provider
      value={{
        mode: "live",
        isDemo: false,
        setMode: () => {},
        toggleMode: () => {},
      }}
    >
      {children}
    </ModeContext.Provider>
  );
};

export function useDataMode(): ModeContextValue {
  const ctx = useContext(ModeContext);
  if (!ctx) throw new Error("useDataMode must be used inside ModeProvider");
  return ctx;
}