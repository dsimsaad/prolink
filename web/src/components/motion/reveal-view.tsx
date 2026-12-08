"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { observeRevealElement } from "./reveal-observer";

export type RevealTag = "h1" | "h2" | "h3" | "h4" | "p" | "span" | "div" | "li";

interface RevealViewWrapperProps {
  as?: RevealTag;
  className?: string;
  style?: CSSProperties;
  id?: string;
  ariaLabel?: string;
  children: ReactNode;
}

/**
 * Tiny client wrapper used ONLY when `trigger="view"`.
 * Registers its DOM node with the single shared IntersectionObserver.
 */
export function RevealViewWrapper({
  as = "div",
  className,
  style,
  id,
  ariaLabel,
  children,
}: RevealViewWrapperProps) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return observeRevealElement(el);
  }, []);

  const Tag = as as React.ElementType;
  return (
    <Tag
      ref={ref}
      id={id}
      className={className}
      style={style}
      aria-label={ariaLabel}
      data-reveal-trigger="view"
    >
      {children}
    </Tag>
  );
}
