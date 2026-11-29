import { Fragment, type ReactNode } from "react";

/**
 * Pure message body formatter returning React nodes with NO dangerouslySetInnerHTML.
 * Rules:
 * - Preserves line breaks via explicit <br /> elements.
 * - Auto-links only http:// and https:// URLs with target="_blank" and
 *   rel="noopener noreferrer", truncating long display labels cleanly.
 * - Supports lightweight inline *bold*, _italic_, and `code` spans.
 * - Escapes everything else automatically by rendering strings as React text nodes.
 */

const TOKEN_REGEX =
  /(https?:\/\/[^\s<>"'`]+|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;

const MAX_DISPLAY_URL_LEN = 48;

function trimTrailingPunctuation(rawUrl: string): {
  url: string;
  trailing: string;
} {
  let url = rawUrl;
  let trailing = "";
  while (url.length > 0 && /[.,!?;:)\]]$/.test(url)) {
    const last = url[url.length - 1];
    // Keep balanced closing parenthesis if an opening one exists inside the URL
    if (last === ")" && (url.match(/\(/g)?.length ?? 0) >= (url.match(/\)/g)?.length ?? 0)) {
      break;
    }
    trailing = last + trailing;
    url = url.slice(0, -1);
  }
  return { url, trailing };
}

function formatVisibleUrl(url: string): string {
  const withoutProtocol = url.replace(/^https?:\/\//i, "");
  if (withoutProtocol.length <= MAX_DISPLAY_URL_LEN) {
    return withoutProtocol;
  }
  return `${withoutProtocol.slice(0, MAX_DISPLAY_URL_LEN - 1)}…`;
}

function isSafeHttpUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function renderLine(line: string, lineIndex: number): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${lineIndex}-${tokenIdx++}`;

    if (token.startsWith("http://") || token.startsWith("https://")) {
      const { url, trailing } = trimTrailingPunctuation(token);
      if (isSafeHttpUrl(url)) {
        nodes.push(
          <a
            key={key}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-[var(--md-primary)]/60 underline-offset-2 text-[var(--md-primary)] hover:decoration-[var(--md-primary)] break-all"
          >
            {formatVisibleUrl(url)}
          </a>
        );
        if (trailing) {
          nodes.push(trailing);
        }
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      nodes.push(
        <code
          key={key}
          className="rounded-[4px] bg-[var(--md-surface-container-high)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--md-on-surface)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      nodes.push(
        <strong key={key} className="font-semibold">
          {token.slice(1, -1)}
        </strong>
      );
    } else if (token.startsWith("_") && token.endsWith("_") && token.length > 2) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes;
}

export function renderMessageText(body: string): ReactNode[] {
  if (!body) return [];
  const lines = body.split(/\r?\n/);
  const result: ReactNode[] = [];

  lines.forEach((line, idx) => {
    if (idx > 0) {
      result.push(<br key={`br-${idx}`} />);
    }
    result.push(<Fragment key={`line-${idx}`}>{renderLine(line, idx)}</Fragment>);
  });

  return result;
}
