"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Sparkles, TrendingDown, X } from "lucide-react";
import {
  getProfessionalLevelInfo,
  type XpEventType,
} from "@/lib/levels/xp";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export interface XpStarAnimationPayload {
  /** Unique key to deduplicate replays (e.g. xpEventId or `job:<id>`) */
  eventKey: string;
  eventType: XpEventType;
  xpDelta: number;
  xpAfter?: number;
  levelBefore?: number;
  levelAfter?: number;
  rating?: number | null;
  jobTitle?: string | null;
  /** Optional callback fired when this popup starts displaying (e.g. to mark seen_at) */
  onShown?: () => void;
}

interface XpStarContextValue {
  triggerXpAnimation: (payload: XpStarAnimationPayload) => void;
}

const XpStarContext = createContext<XpStarContextValue>({
  triggerXpAnimation: () => {},
});

export function useXpStarAnimation() {
  return useContext(XpStarContext).triggerXpAnimation;
}

function StarSparkleCanvas({ isGain, isLevelUp }: { isGain: boolean; isLevelUp: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (
      !isGain ||
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palette = isLevelUp
      ? ["#F59E0B", "#FBBF24", "#FDE047", "#10B981", "#0F6B3E", "#FFFFFF"]
      : ["#F59E0B", "#FBBF24", "#FDE047", "#34D399", "#FFFFFF"];
    const count = isLevelUp ? 72 : 44;

    function resize() {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.45;
    const particles = Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = (isLevelUp ? 4.2 : 3.2) + Math.random() * 5.2;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        size: 4 + Math.random() * 5.5,
        color: palette[i % palette.length],
        isStar: i % 2 === 0,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.18,
      };
    });

    function drawMiniStar(
      c: CanvasRenderingContext2D,
      r: number
    ) {
      c.beginPath();
      for (let i = 0; i < 5; i++) {
        const outer = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        const inner = outer + Math.PI / 5;
        const ox = Math.cos(outer) * r;
        const oy = Math.sin(outer) * r;
        const ix = Math.cos(inner) * (r * 0.45);
        const iy = Math.sin(inner) * (r * 0.45);
        if (i === 0) c.moveTo(ox, oy);
        else c.lineTo(ox, oy);
        c.lineTo(ix, iy);
      }
      c.closePath();
      c.fill();
    }

    const start = performance.now();
    const duration = isLevelUp ? 2500 : 1900;
    let raf = 0;

    function frame(now: number) {
      if (!canvas || !ctx) return;
      const elapsed = now - start;
      if (elapsed >= duration) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const alpha = Math.max(0, 1 - Math.max(0, (elapsed - duration * 0.55) / (duration * 0.45)));

      for (const p of particles) {
        p.vx *= 0.975;
        p.vy = p.vy * 0.975 + 0.11;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.isStar) {
          drawMiniStar(ctx, p.size);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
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
  }, [isGain, isLevelUp]);

  if (!isGain) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[75]"
    />
  );
}

const AUTO_DISMISS_MS = 4400;

export function XpStarProvider({ children }: { children: ReactNode }) {
  const { t, lang } = useLanguage();
  const [queue, setQueue] = useState<XpStarAnimationPayload[]>([]);
  const [active, setActive] = useState<XpStarAnimationPayload | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());

  const triggerXpAnimation = useCallback((payload: XpStarAnimationPayload) => {
    if (!payload.eventKey || payload.xpDelta === 0) return;

    const storageKey = `prolink:xp_star:${payload.eventKey}`;
    if (seenKeysRef.current.has(storageKey)) return;
    try {
      if (window.localStorage.getItem(storageKey) === "1") {
        seenKeysRef.current.add(storageKey);
        return;
      }
      window.localStorage.setItem(storageKey, "1");
    } catch {
      // Ignore storage errors
    }
    seenKeysRef.current.add(storageKey);

    setQueue((prev) => [...prev, payload]);
  }, []);

  // Promote next item from queue when nothing is active
  useEffect(() => {
    if (active || queue.length === 0) return;
    const [next, ...rest] = queue;
    const timer = window.setTimeout(() => {
      setActive(next);
      setQueue(rest);
      next.onShown?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [active, queue]);

  // Auto-dismiss active overlay after AUTO_DISMISS_MS
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      setActive(null);
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [active]);

  // Escape key closes overlay
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  const isGain = (active?.xpDelta ?? 0) > 0;
  const isLevelUp =
    Boolean(active) &&
    typeof active?.levelBefore === "number" &&
    typeof active?.levelAfter === "number" &&
    active.levelAfter > active.levelBefore;

  const levelInfo =
    active && typeof active.xpAfter === "number"
      ? getProfessionalLevelInfo(active.xpAfter)
      : null;

  const formattedDelta = active
    ? `${active.xpDelta > 0 ? "+" : ""}${active.xpDelta} XP`
    : "";

  const reasonTitle = !active
    ? ""
    : active.eventType === "job_completed"
      ? t("levels.anim.jobCompleted")
      : active.eventType === "challenge_completed"
        ? t("levels.anim.challengeCompleted")
        : active.eventType === "review_good"
          ? t("levels.anim.goodReview", { rating: active.rating ?? 5 })
          : t("levels.anim.badReview", { rating: active.rating ?? 1 });

  const reasonSubtitle = !active
    ? ""
    : isLevelUp && active.levelAfter
      ? t("levels.anim.levelUpDesc", { level: active.levelAfter })
      : isGain
        ? t("levels.anim.gainDesc")
        : t("levels.anim.lossDesc");

  return (
    <XpStarContext.Provider value={{ triggerXpAnimation }}>
      {children}

      {active && (
        <>
          <StarSparkleCanvas isGain={isGain} isLevelUp={isLevelUp} />
          <div
            role="status"
            aria-live="polite"
            onClick={() => setActive(null)}
            className="prolink-xp-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#091A12]/40 p-4 backdrop-blur-[3px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative flex w-full max-w-sm flex-col items-center rounded-3xl border px-6 pb-6 pt-8 text-center shadow-[0_28px_64px_-16px_rgba(9,26,18,0.45)] ${
                isGain
                  ? "prolink-xp-card border-[#FCD34D]/80 bg-gradient-to-b from-[#FFFDF5] via-[#FFFFFF] to-[#F4FBF7]"
                  : "prolink-xp-card-shake border-[#FECDD3] bg-gradient-to-b from-[#FFF5F6] via-[#FFFFFF] to-[#FFFBFB]"
              }`}
            >
              <button
                type="button"
                onClick={() => setActive(null)}
                aria-label={t("common.close")}
                className="absolute end-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              {isLevelUp && active.levelAfter && (
                <span className="prolink-celeb-badge mb-2 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#D97706] via-[#F59E0B] to-[#D97706] px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#FFFFFF] shadow-sm">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("levels.anim.levelUpBadge", { level: active.levelAfter })}</span>
                </span>
              )}

              {/* Center Animated Star with XP value inside */}
              <div className="relative my-1 flex h-40 w-40 items-center justify-center">
                {/* Glow aura */}
                <div
                  aria-hidden="true"
                  className={`prolink-xp-glow absolute inset-3 rounded-full blur-2xl ${
                    isGain ? "bg-[#F59E0B]/45" : "bg-[#E11D48]/25"
                  }`}
                />

                {/* Rotating rays behind positive star */}
                {isGain && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 200 200"
                    className="prolink-xp-rays absolute inset-0 h-full w-full text-[#F59E0B]/30"
                  >
                    {Array.from({ length: 12 }).map((_, i) => (
                      <polygon
                        key={i}
                        points="100,100 94,8 106,8"
                        fill="currentColor"
                        transform={`rotate(${i * 30} 100 100)`}
                      />
                    ))}
                  </svg>
                )}

                {/* Main Star Emblem */}
                <div
                  className={`relative flex h-36 w-36 items-center justify-center ${
                    isGain ? "prolink-xp-star-burst" : "prolink-xp-star-drop"
                  }`}
                >
                  <svg
                    viewBox="0 0 120 120"
                    className="h-full w-full drop-shadow-[0_12px_20px_rgba(217,119,6,0.35)]"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="xpStarGainGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FDE047" />
                        <stop offset="50%" stopColor="#F59E0B" />
                        <stop offset="100%" stopColor="#D97706" />
                      </linearGradient>
                      <linearGradient id="xpStarLossGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FDA4AF" />
                        <stop offset="55%" stopColor="#F43F5E" />
                        <stop offset="100%" stopColor="#BE123C" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M60 6 L75.2 38.6 L111 43.2 L84.8 68 L91.4 103.6 L60 86.3 L28.6 103.6 L35.2 68 L9 43.2 L44.8 38.6 Z"
                      fill={isGain ? "url(#xpStarGainGrad)" : "url(#xpStarLossGrad)"}
                      stroke={isGain ? "#FFFBEB" : "#FFE4E6"}
                      strokeWidth="3.5"
                      strokeLinejoin="round"
                    />
                  </svg>

                  {/* XP Number centered on the star */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-1.5">
                    <span
                      className="text-xl font-extrabold leading-none tracking-tight text-[#FFFFFF] drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)] tabular-nums"
                    >
                      {formattedDelta}
                    </span>
                  </div>
                </div>
              </div>

              {/* Reason & Title */}
              <div className="mt-1 space-y-1">
                <h2 className="flex items-center justify-center gap-1.5 text-lg font-bold tracking-tight text-[var(--text)]">
                  {!isGain && (
                    <TrendingDown className="h-4 w-4 text-[#E11D48]" aria-hidden="true" />
                  )}
                  <span>{reasonTitle}</span>
                </h2>
                {active.jobTitle && (
                  <p className="line-clamp-1 text-sm font-semibold text-[var(--primary)]">
                    {active.jobTitle}
                  </p>
                )}
                <p className="text-xs text-[var(--text-muted)]">{reasonSubtitle}</p>
              </div>

              {/* Level Progress Bar if xpAfter is known */}
              {levelInfo && (
                <div className="mt-4 w-full space-y-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/90 px-4 py-3 text-start">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[var(--text)]">
                      {t("levels.levelNumber", { level: levelInfo.level })} ·{" "}
                      {lang === "ur" ? levelInfo.tier.labelUr : levelInfo.tier.labelEn}
                    </span>
                    <span className="tabular-nums text-[var(--text-muted)]">
                      {levelInfo.xp} / {levelInfo.nextLevelXp} XP
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r transition-all duration-700 ${levelInfo.tier.barGradient}`}
                      style={{ width: `${Math.max(4, levelInfo.progressPercent)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Auto-dismiss subtle bar */}
              <div className="mt-4 h-1 w-24 overflow-hidden rounded-full bg-[var(--border)]">
                <div
                  key={active.eventKey}
                  className={`prolink-xp-timer h-full rounded-full ${
                    isGain ? "bg-[#F59E0B]" : "bg-[#F43F5E]"
                  }`}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </XpStarContext.Provider>
  );
}
