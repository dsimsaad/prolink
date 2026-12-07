"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Pause, Play, Volume2 } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { formatVoiceDuration } from "@/lib/chat/attachments";

interface VoiceMessagePlayerProps {
  src: string | null | undefined;
  durationSeconds?: number;
  isOwn?: boolean;
  compact?: boolean;
  className?: string;
}

const PLAYBACK_RATES = [1, 1.5, 2] as const;
const VOICE_PLAY_EVENT = "prolink:voice-play";

export function VoiceMessagePlayer({
  src,
  durationSeconds,
  isOwn = false,
  compact = false,
  className,
}: VoiceMessagePlayerProps) {
  const playerId = useId();
  const audioRef = useRef<HTMLAudioElement>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [metadataDuration, setMetadataDuration] = useState<number | null>(null);
  const [rateIndex, setRateIndex] = useState(0);

  const playbackRate = PLAYBACK_RATES[rateIndex] ?? 1;
  const effectiveDuration =
    metadataDuration && Number.isFinite(metadataDuration) && metadataDuration > 0
      ? metadataDuration
      : typeof durationSeconds === "number" && Number.isFinite(durationSeconds) && durationSeconds > 0
        ? durationSeconds
        : 0;

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = playbackRate;
    }
  }, [playbackRate, src]);

  useEffect(() => {
    function handleOtherPlay(ev: Event) {
      const custom = ev as CustomEvent<{ id?: string }>;
      if (custom.detail?.id !== playerId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setPlaying(false);
      }
    }

    window.addEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    return () => {
      window.removeEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    };
  }, [playerId]);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el || !src) return;

    if (!el.paused) {
      el.pause();
      setPlaying(false);
      return;
    }

    window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: { id: playerId } }));
    try {
      await el.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  }

  function handleSeek(nextTime: number) {
    const el = audioRef.current;
    setCurrentTime(nextTime);
    if (el && Number.isFinite(nextTime)) {
      el.currentTime = nextTime;
    }
  }

  function cycleRate() {
    setRateIndex((prev) => (prev + 1) % PLAYBACK_RATES.length);
  }

  const timeDisplay =
    playing || currentTime > 0
      ? formatVoiceDuration(currentTime)
      : formatVoiceDuration(effectiveDuration);

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-[16px] border border-[var(--md-outline-variant)]",
        compact ? "px-2.5 py-1.5" : "min-w-[230px] max-w-[300px] px-3 py-2",
        isOwn
          ? "bg-[var(--md-primary-container)] text-[var(--md-on-surface)]"
          : "bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]",
        className
      )}
    >
      <audio
        ref={audioRef}
        src={src ?? undefined}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMetadataDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />

      <button
        type="button"
        disabled={!src}
        onClick={() => void togglePlay()}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--md-primary)]",
          compact ? "h-8 w-8" : "h-9 w-9",
          src
            ? "bg-[var(--md-primary)] text-[var(--md-on-primary)] hover:opacity-90"
            : "cursor-wait bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]"
        )}
      >
        {playing ? (
          <Pause className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Play className="ms-0.5 h-4 w-4" aria-hidden="true" />
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <input
          type="range"
          min={0}
          max={effectiveDuration > 0 ? effectiveDuration : 1}
          step={0.1}
          value={Math.min(currentTime, effectiveDuration > 0 ? effectiveDuration : 1)}
          disabled={!src || effectiveDuration <= 0}
          onChange={(e) => handleSeek(Number(e.target.value))}
          aria-label="Seek voice message"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--md-surface)] accent-[var(--md-primary)] disabled:cursor-default disabled:opacity-60"
        />

        <div className="flex items-center justify-between gap-2 text-[11px] font-medium tabular-nums text-[var(--md-on-surface-variant)]">
          <span className="inline-flex items-center gap-1">
            <Volume2 className="h-3 w-3" aria-hidden="true" />
            <span>{src ? timeDisplay : "Loading..."}</span>
            {effectiveDuration > 0 && (playing || currentTime > 0) && (
              <span>/ {formatVoiceDuration(effectiveDuration)}</span>
            )}
          </span>

          <button
            type="button"
            onClick={cycleRate}
            aria-label={`Playback speed ${playbackRate}x`}
            className="rounded-full bg-[var(--md-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container)]"
          >
            {playbackRate}x
          </button>
        </div>
      </div>
    </div>
  );
}
