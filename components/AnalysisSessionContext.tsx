"use client";

import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

export type AnalysisSession = {
  extractedText: string;
  jobDescription?: string;
  extractionWarnings?: string[];
};

type AnalysisSessionContextValue = {
  session: AnalysisSession | null;
  setSession: Dispatch<SetStateAction<AnalysisSession | null>>;
};

const AnalysisSessionContext = createContext<AnalysisSessionContextValue | null>(null);

export function AnalysisSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AnalysisSession | null>(null);

  useEffect(() => {
    // Remove résumé data left behind by older app versions that used sessionStorage.
    try {
      sessionStorage.removeItem("ats_result");
      sessionStorage.removeItem("analysis_job_id");
    } catch {
      // The current flow does not depend on browser storage.
    }
  }, []);

  return (
    <AnalysisSessionContext.Provider value={{ session, setSession }}>
      {children}
    </AnalysisSessionContext.Provider>
  );
}

export function useAnalysisSession() {
  const context = useContext(AnalysisSessionContext);
  if (!context) throw new Error("AnalysisSessionProvider is missing.");
  return context;
}
