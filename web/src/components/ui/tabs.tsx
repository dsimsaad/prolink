"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { cn } from "@/components/ui/cn";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export interface TabItem<T extends string> {
  key: T;
  label: string;
  count?: number;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  accent = "coral",
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (key: T) => void;
  ariaLabel: string;
  accent?: "primary" | "coral";
  className?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const isCoral = accent === "coral";

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const nextIdx =
      e.key === "ArrowRight"
        ? (idx + 1) % items.length
        : (idx - 1 + items.length) % items.length;
    const next = items[nextIdx];
    if (next) {
      onChange(next.key);
      refs.current[nextIdx]?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]",
        className
      )}
    >
      {items.map((item, idx) => {
        const selected = value === item.key;
        return (
          <button
            key={item.key}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "relative inline-flex min-h-[44px] sm:min-h-[40px] shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2",
              isCoral
                ? "focus-visible:outline-[var(--secondary)]"
                : "focus-visible:outline-[var(--primary)]",
              selected
                ? isCoral
                  ? "border-[var(--secondary)] font-semibold text-[var(--primary)]"
                  : "border-[var(--primary)] font-semibold text-[var(--primary)]"
                : isCoral
                  ? "border-transparent font-medium text-[var(--text-muted)] hover:border-[var(--secondary)] hover:text-[var(--text)]"
                  : "border-transparent font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            <span>{item.label}</span>
            {typeof item.count === "number" && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums transition-colors duration-200",
                  selected
                    ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                    : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  key: T;
  label: string;
  href?: string;
  active?: boolean;
  onClick?: () => void;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: SegmentedOption<T>[];
  value?: T;
  onChange?: (key: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const router = useRouter();
  const { isRtl } = useLanguage();
  const [pendingKey, setPendingKey] = useState<T | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (options.length === 0) return null;

  const activeOption = options.find(
    (opt) => opt.active ?? (value !== undefined && value === opt.key)
  );
  const currentActiveKey = activeOption?.key ?? options[0].key;
  const displayKey = pendingKey ?? currentActiveKey;
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.key === displayKey)
  );

  function handleLinkClick(
    e: MouseEvent<HTMLAnchorElement>,
    opt: SegmentedOption<T>,
    isActive: boolean
  ) {
    if (!opt.href) return;
    opt.onClick?.();
    if (
      isActive ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }

    e.preventDefault();
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setPendingKey(opt.key);

    const href = opt.href;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion) {
      router.push(href);
      return;
    }

    timerRef.current = window.setTimeout(() => {
      router.push(href);
    }, 220);
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
      className={cn(
        "relative inline-grid items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1 start-1 top-1 rounded-full bg-[var(--surface)] ring-1 ring-[var(--border)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          width: `calc((100% - 8px) / ${options.length})`,
          transform: `translateX(${(isRtl ? -activeIndex : activeIndex) * 100}%)`,
        }}
      />

      {options.map((opt) => {
        const isActive = opt.key === displayKey;
        const itemClass = cn(
          "relative z-10 inline-flex min-h-[30px] sm:min-h-[32px] items-center justify-center rounded-full px-2.5 text-xs sm:px-4 sm:text-[13px] whitespace-nowrap transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
          isActive
            ? "font-semibold text-[var(--text)]"
            : "font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
        );

        if (opt.href) {
          return (
            <Link
              key={opt.key}
              href={opt.href}
              aria-current={isActive ? "page" : undefined}
              onClick={(e) => handleLinkClick(e, opt, opt.key === currentActiveKey)}
              className={itemClass}
            >
              {opt.label}
            </Link>
          );
        }

        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange?.(opt.key)}
            className={itemClass}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
