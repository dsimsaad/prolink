"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GeckoMascot, GeckoSprite, type MascotPose } from "@/components/ui/gecko-mascot";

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

export function useJobCelebration() {
  return useContext(JobCelebrationContext).celebrateJobCompleted;
}

function MiniConfettiCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const palette = [
      "--brand",
      "--brand-highlight",
      "--accent",
      "--secondary",
      "--brand-soft",
      "--accent-soft",
      "--secondary-soft",
    ]
      .map((token) => styles.getPropertyValue(token).trim())
      .filter(Boolean);
    if (palette.length === 0) return;
    const count = window.innerWidth < 640 ? 45 : 75;

    function resize() {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.44;
    const particles = Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 3 + Math.random() * 6;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.2,
        size: 5 + Math.random() * 4.5,
        color: palette[i % palette.length],
        circle: i % 3 === 0,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.22,
      };
    });

    const start = performance.now();
    const duration = 2200;
    let raf = 0;

    function frame(now: number) {
      if (!canvas || !ctx) return;
      const elapsed = now - start;
      if (elapsed >= duration) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const alpha = Math.max(0, 1 - Math.max(0, (elapsed - 1200) / 1000));

      for (const p of particles) {
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.17;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.circle) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
        }
        ctx.restore();
      }
      raf = requestAnimationFrame(frame);
    }

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60]"
    />
  );
}

export function JobCelebrationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [active, setActive] = useState<JobCompletedPayload | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (active && !dialog.open) {
      dialog.showModal();
    } else if (!active && dialog.open) {
      dialog.close();
    }
  }, [active]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      close();
    };
    const onClick = (e: MouseEvent) => {
      if (e.target === dialog) close();
    };
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("click", onClick);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("click", onClick);
    };
  }, [close]);

  function handlePrimary() {
    const current = active;
    close();
    if (!current) return;
    if (current.onPrimaryAction) {
      current.onPrimaryAction();
      return;
    }
    if (current.role === "professional") {
      router.push(`/pro/jobs/${current.jobId}`);
    }
  }

  const kind = active?.kind ?? "job_completed";
  const mascotPose: MascotPose =
    kind === "review_submitted"
      ? "grateful"
      : kind === "work_done"
        ? "checklist"
        : "celebrate";
  const mascotAnim = kind === "job_completed" ? "jump" : "pop";
  const showConfetti = kind === "job_completed" || kind === "review_submitted";
  const starCount =
    kind === "review_submitted"
      ? Math.min(5, Math.max(1, Math.round(active?.rating ?? 5)))
      : kind === "job_completed"
        ? 3
        : 0;

  const headline =
    kind === "review_submitted"
      ? "Review Submitted"
      : kind === "work_done"
        ? "Work Marked as Done"
        : "Job Completed";

  const bodyCopy =
    kind === "review_submitted"
      ? "Thank you for sharing your feedback. It helps neighbours choose trusted local professionals."
      : kind === "work_done"
        ? "The customer has been notified to review and confirm completion."
        : active?.role === "customer"
          ? "Great work is done. Share a quick star rating to help your neighbours."
          : "The customer confirmed this job is complete.";

  return (
    <JobCelebrationContext.Provider value={{ celebrateJobCompleted }}>
      {children}
      {active && showConfetti && <MiniConfettiCanvas />}
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="prolink-celeb-dialog fixed inset-0 z-50 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 text-center text-[var(--text)] shadow-[var(--shadow-popover)]"
      >
        {active && (
          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-col items-center">
              {starCount > 0 && (
                <div className="mb-1 flex items-end gap-1.5" aria-hidden="true">
                  {Array.from({ length: starCount }).map((_, idx) => (
                    <Star
                      key={idx}
                      style={{ animationDelay: `${100 + idx * 70}ms` }}
                      className={`prolink-star-pop fill-[var(--accent)] text-[var(--accent)] ${
                        starCount === 3 && idx === 1 ? "h-7 w-7" : "h-5 w-5"
                      }`}
                    />
                  ))}
                </div>
              )}
              {kind === "job_completed" ? (
                <GeckoSprite mode="jump" size={144} showShadow />
              ) : (
                <GeckoMascot
                  pose={mascotPose}
                  animation={mascotAnim}
                  size={132}
                  priority
                />
              )}
            </div>

            <div className="space-y-1.5">
              <h2
                id={titleId}
                className="text-xl font-bold tracking-tight text-[var(--text)]"
              >
                {headline}
              </h2>
              {active.jobTitle && (
                <p className="text-sm font-semibold text-[var(--primary)]">
                  {active.jobTitle}
                </p>
              )}
              {active.professionalName && kind === "job_completed" && (
                <p className="text-sm text-[var(--text-muted)]">
                  Completed with {active.professionalName}
                </p>
              )}
              <p className="text-sm text-[var(--text-muted)]">{bodyCopy}</p>
            </div>

            <div className="mt-2 flex w-full flex-col-reverse justify-center gap-2 sm:flex-row">
              {kind === "job_completed" ? (
                <>
                  <Button variant="secondary" onClick={close}>
                    Close
                  </Button>
                  <Button variant="primary" onClick={handlePrimary}>
                    {active.role === "customer" ? "Leave a review" : "View job"}
                  </Button>
                </>
              ) : (
                <Button variant="primary" onClick={close}>
                  Done
                </Button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </JobCelebrationContext.Provider>
  );
}
