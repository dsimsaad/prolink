"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type CelebrationKind = "job_completed" | "review_submitted" | "work_done";

export interface JobCompletedPayload {
  kind?: CelebrationKind;
  jobId: string;
  jobTitle?: string;
  professionalName?: string;
  rating?: number;
  role: "customer" | "professional";
  onPrimaryAction?: () => void;
}

interface JobCelebrationContextValue {
  celebrateJobCompleted: (payload: JobCompletedPayload) => void;
}

const JobCelebrationContext = createContext<JobCelebrationContextValue>({
  celebrateJobCompleted: () => {},
});

const JobCompletedOverlay = dynamic(
  () => import("./job-completed-overlay").then((m) => m.JobCompletedOverlay),
  { ssr: false }
);

export function useJobCelebration() {
  return useContext(JobCelebrationContext).celebrateJobCompleted;
}

export function JobCelebrationProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<JobCompletedPayload | null>(null);

  const celebrateJobCompleted = useCallback((payload: JobCompletedPayload) => {
    const kind = payload.kind ?? "job_completed";
    const key = `prolink:celeb_popup:${kind}:${payload.role}:${payload.jobId}`;
    try {
      if (window.localStorage.getItem(key) === "1") return;
      window.localStorage.setItem(key, "1");
    } catch {
      // ignore storage errors
    }
    setActive({ ...payload, kind });
  }, []);

  const close = useCallback(() => {
    setActive(null);
  }, []);

  const contextValue = useMemo(
    () => ({ celebrateJobCompleted }),
    [celebrateJobCompleted]
  );

  return (
    <JobCelebrationContext.Provider value={contextValue}>
      {children}
      {active && <JobCompletedOverlay active={active} onClose={close} />}
    </JobCelebrationContext.Provider>
  );
}
