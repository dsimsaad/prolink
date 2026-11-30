"use client";

import Image from "next/image";
import { cn } from "@/components/ui/cn";

export type MascotPose =
  | "waving"
  | "confident"
  | "sitting"
  | "thinking"
  | "laptop"
  | "celebrate"
  | "search"
  | "confused"
  | "pointing"
  | "checklist"
  | "grateful"
  | "sad"
  | "sleeping"
  | "running"
  | "peeking";

export type MascotAnimation =
  | "none"
  | "float"
  | "jump"
  | "run"
  | "pop"
  | "breathe"
  | "scan";

export type SpriteMode = "run" | "wave" | "jump";

const ANIMATION_CLASS: Record<MascotAnimation, string> = {
  none: "",
  float: "gecko-anim-float",
  jump: "gecko-anim-jump",
  run: "gecko-anim-run",
  pop: "gecko-anim-pop",
  breathe: "gecko-anim-breathe",
  scan: "gecko-anim-scan",
};

const SPRITE_META: Record<
  SpriteMode,
  { src: string; animClass: string; showDust?: boolean; showShadow?: boolean }
> = {
  run: {
    src: "/mascot/sprites/run-strip.png",
    animClass: "gecko-sprite-run",
    showDust: true,
    showShadow: true,
  },
  wave: {
    src: "/mascot/sprites/wave-strip.png",
    animClass: "gecko-sprite-wave",
    showShadow: true,
  },
  jump: {
    src: "/mascot/sprites/jump-strip.png",
    animClass: "gecko-sprite-jump",
    showShadow: true,
  },
};

/**
 * True multi-frame sprite-sheet animated gecko (zero runtime animation libraries).
 * Plays 4 baseline-aligned frames via GPU-only CSS step-end keyframes.
 */
export function GeckoSprite({
  mode,
  size = 140,
  showShadow = true,
  showDust,
  className,
}: {
  mode: SpriteMode;
  size?: number;
  showShadow?: boolean;
  showDust?: boolean;
  className?: string;
}) {
  const meta = SPRITE_META[mode];
  const dust = showDust ?? Boolean(meta.showDust);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 select-none flex-col items-center justify-end",
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* Trailing dust puffs behind running gecko feet */}
      {dust && (
        <span className="pointer-events-none absolute bottom-2 left-1 flex items-center gap-1">
          <span className="gecko-dust-1 h-2 w-2 rounded-full bg-[#0F6B3E]/25" />
          <span className="gecko-dust-2 h-1.5 w-1.5 rounded-full bg-[#2FAE60]/30" />
          <span className="gecko-dust-3 h-1 w-1 rounded-full bg-[#0F6B3E]/20" />
        </span>
      )}

      {/* Sprite frame viewport */}
      <span
        className={cn(
          "relative z-10 block h-full w-full bg-no-repeat drop-shadow-[0_6px_12px_rgba(12,42,27,0.14)]",
          meta.animClass
        )}
        style={{
          backgroundImage: `url("${meta.src}")`,
          backgroundSize: "400% 100%",
        }}
      />

      {/* Dynamic ground shadow */}
      {showShadow && meta.showShadow && (
        <span
          className={cn(
            "pointer-events-none -mt-2 h-2.5 w-[58%] rounded-full bg-black/15 blur-[3px]",
            mode === "jump" && "gecko-shadow-jump"
          )}
        />
      )}
    </span>
  );
}

/**
 * Sleeping gecko with gently rising animated Zzz letters.
 */
export function SleepingGecko({
  size = 44,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <GeckoMascot pose="sleeping" animation="breathe" size={size} />
      <span className="gecko-zzz-1 pointer-events-none absolute -top-1 right-0 text-[10px] font-bold text-[#0F6B3E]">
        z
      </span>
      <span className="gecko-zzz-2 pointer-events-none absolute -top-2 right-1.5 text-[12px] font-bold text-[#0F6B3E]">
        Z
      </span>
    </span>
  );
}

export interface GeckoMascotProps {
  pose: MascotPose;
  animation?: MascotAnimation;
  size?: number;
  alt?: string;
  priority?: boolean;
  className?: string;
}

export function GeckoMascot({
  pose,
  animation = "none",
  size = 120,
  alt = "",
  priority = false,
  className,
}: GeckoMascotProps) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center",
        ANIMATION_CLASS[animation],
        className
      )}
      style={{ width: size, height: size }}
    >
      <Image
        src={`/mascot/${pose}.png`}
        alt={alt}
        width={size}
        height={size}
        priority={priority}
        unoptimized
        className="h-full w-full object-contain drop-shadow-[0_8px_14px_rgba(12,42,27,0.14)]"
        aria-hidden={alt ? undefined : true}
      />
    </span>
  );
}
