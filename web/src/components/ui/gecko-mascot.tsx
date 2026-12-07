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

const SPRITE_TO_STATIC_POSE: Record<SpriteMode, MascotPose> = {
  run: "running",
  wave: "waving",
  jump: "celebrate",
};

/**
 * Renders the mascot as a crisp static illustration for the requested mode.
 */
export function GeckoSprite({
  mode,
  size = 140,
  fillContainer = false,
  className,
}: {
  mode: SpriteMode;
  size?: number;
  fillContainer?: boolean;
  showShadow?: boolean;
  showDust?: boolean;
  className?: string;
}) {
  return (
    <GeckoMascot
      pose={SPRITE_TO_STATIC_POSE[mode]}
      size={size}
      fillContainer={fillContainer}
      className={className}
    />
  );
}

/**
 * Static sleeping gecko illustration.
 */
export function SleepingGecko({
  size = 44,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return <GeckoMascot pose="sleeping" size={size} className={className} />;
}

export interface GeckoMascotProps {
  pose: MascotPose;
  animation?: MascotAnimation;
  size?: number;
  fillContainer?: boolean;
  alt?: string;
  priority?: boolean;
  className?: string;
}

export function GeckoMascot({
  pose,
  size = 120,
  fillContainer = false,
  alt = "",
  priority = false,
  className,
}: GeckoMascotProps) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center",
        fillContainer && "h-full w-full",
        className
      )}
      style={fillContainer ? undefined : { width: size, height: size }}
    >
      <Image
        src={`/mascot/${pose}.png?v=2`}
        alt={alt}
        width={size}
        height={size}
        priority={priority}
        unoptimized
        className="h-full w-full object-contain drop-shadow-[0_8px_14px_color-mix(in_srgb,_var(--ink)_14%,_transparent)]"
        aria-hidden={alt ? undefined : true}
      />
    </span>
  );
}
