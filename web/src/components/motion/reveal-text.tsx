import {
  Children,
  isValidElement,
  type CSSProperties,
  type ReactNode,
} from "react";
import { RevealViewWrapper, type RevealTag } from "./reveal-view";

const MAX_WORDS_MODE_CHARS = 120;
const WORD_DURATION_MS = 600;
const MAX_TOTAL_WORDS_MS = 900;

export interface RevealTextProps {
  as?: RevealTag;
  mode?: "words" | "block";
  trigger?: "intro" | "view";
  delay?: number;
  stagger?: number;
  className?: string;
  id?: string;
  children: ReactNode;
}

function extractPlainText(node: ReactNode): { text: string; hasInteractive: boolean } {
  let text = "";
  let hasInteractive = false;

  const walk = (n: ReactNode) => {
    if (typeof n === "string" || typeof n === "number") {
      text += String(n);
      return;
    }
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (isValidElement<{ children?: ReactNode }>(n)) {
      if (n.type === "a" || n.type === "button") {
        hasInteractive = true;
      }
      walk(n.props.children);
    }
  };

  walk(node);
  return { text: text.replace(/\s+/g, " ").trim(), hasInteractive };
}

interface WordUnit {
  node: ReactNode;
  leadingSpace: boolean;
  trailingSpace: boolean;
}

function collectWordUnits(children: ReactNode): WordUnit[] {
  const units: WordUnit[] = [];

  Children.forEach(children, (child) => {
    if (typeof child === "string" || typeof child === "number") {
      const str = String(child);
      const parts = str.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          if (units.length > 0) {
            units[units.length - 1].trailingSpace = true;
          }
        } else {
          units.push({
            node: part,
            leadingSpace: false,
            trailingSpace: false,
          });
        }
      }
    } else if (isValidElement(child)) {
      units.push({
        node: child,
        leadingSpace: false,
        trailingSpace: false,
      });
    }
  });

  return units;
}

/**
 * Server-compatible text reveal component.
 * - `mode="words"`: splits into word-clipped spans (auto-falls back to block > 120 chars).
 * - `mode="block"`: fades in and rises 12px over 500ms.
 * - `trigger="intro"`: CSS-only above-the-fold reveal synchronized with `data-intro="done"`.
 * - `trigger="view"`: uses the single shared IntersectionObserver via `RevealViewWrapper`.
 */
export function RevealText({
  as = "p",
  mode = "block",
  trigger = "view",
  delay = 0,
  stagger = 40,
  className,
  id,
  children,
}: RevealTextProps) {
  const { text: plainText, hasInteractive } = extractPlainText(children);
  const resolvedMode =
    mode === "words" && plainText.length <= MAX_WORDS_MODE_CHARS
      ? "words"
      : "block";

  if (resolvedMode === "words") {
    const units = collectWordUnits(children);
    const maxStaggerSpan = Math.max(0, MAX_TOTAL_WORDS_MS - WORD_DURATION_MS);
    const effectiveStagger =
      units.length > 1
        ? Math.min(stagger, Math.floor(maxStaggerSpan / (units.length - 1)))
        : 0;

    const useAriaSentence = !hasInteractive && plainText.length > 0;
    const classes = [
      "reveal-words",
      trigger === "intro" ? "reveal-intro" : "reveal-view",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    const renderedWords = units.map((unit, idx) => {
      const wordDelay = delay + idx * effectiveStagger;
      return (
        <span key={idx}>
          <span
            className="reveal-word-clip"
            aria-hidden={useAriaSentence ? "true" : undefined}
          >
            <span
              className="reveal-word-inner"
              style={{ "--reveal-delay": `${wordDelay}ms` } as CSSProperties}
            >
              {unit.node}
            </span>
          </span>
          {unit.trailingSpace || idx < units.length - 1 ? " " : null}
        </span>
      );
    });

    if (trigger === "view") {
      return (
        <RevealViewWrapper
          as={as}
          id={id}
          className={classes}
          ariaLabel={useAriaSentence ? plainText : undefined}
        >
          {renderedWords}
        </RevealViewWrapper>
      );
    }

    const Tag = as as React.ElementType;
    return (
      <Tag
        id={id}
        className={classes}
        aria-label={useAriaSentence ? plainText : undefined}
        data-reveal-trigger="intro"
      >
        {renderedWords}
      </Tag>
    );
  }

  // Block mode
  const classes = [
    "reveal-block",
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
