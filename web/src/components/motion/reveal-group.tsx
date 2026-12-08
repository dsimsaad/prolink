import { Children, type CSSProperties, type ReactNode } from "react";
import { RevealViewWrapper, type RevealTag } from "./reveal-view";

const MAX_STAGGERED_ITEMS = 6;

export interface RevealBlockProps {
  as?: RevealTag;
  trigger?: "intro" | "view";
  delay?: number;
  fadeOnly?: boolean;
  className?: string;
  id?: string;
  children: ReactNode;
}

/**
 * Single block reveal container (fade + 12px rise, or opacity-only when `fadeOnly` is true).
 */
export function RevealBlock({
  as = "div",
  trigger = "view",
  delay = 0,
  fadeOnly = false,
  className,
  id,
  children,
}: RevealBlockProps) {
  const classes = [
    fadeOnly ? "reveal-fade" : "reveal-block",
    trigger === "intro" ? "reveal-intro" : "reveal-view",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const style = { "--reveal-delay": `${delay}ms` } as CSSProperties;

  if (trigger === "view") {
    return (
      <RevealViewWrapper as={as} id={id} className={classes} style={style}>
        {children}
      </RevealViewWrapper>
    );
  }

  const Tag = as as React.ElementType;
  return (
    <Tag id={id} className={classes} style={style} data-reveal-trigger="intro">
      {children}
    </Tag>
  );
}

export interface RevealGroupProps {
  as?: RevealTag;
  trigger?: "intro" | "view";
  delay?: number;
  stagger?: number;
  className?: string;
  itemClassName?: string;
  children: ReactNode;
}

/**
 * Staggers direct children as block reveals (default 80ms, max 6 staggered items;
 * items beyond the 6th appear together with the 6th).
 */
export function RevealGroup({
  as = "div",
  trigger = "view",
  delay = 0,
  stagger = 80,
  className,
  itemClassName,
  children,
}: RevealGroupProps) {
  const Tag = as as React.ElementType;
  const items = Children.toArray(children);

  return (
    <Tag className={className}>
      {items.map((child, idx) => {
        const cappedIndex = Math.min(idx, MAX_STAGGERED_ITEMS - 1);
        const itemDelay = delay + cappedIndex * stagger;
        return (
          <RevealBlock
            key={idx}
            trigger={trigger}
            delay={itemDelay}
            className={itemClassName}
          >
            {child}
          </RevealBlock>
        );
      })}
    </Tag>
  );
}
