#!/usr/bin/env node
/**
 * WCAG 2.1 contrast checker for ProLink's Lahore Blue theme tokens.
 * Reads :root custom properties directly from web/src/app/globals.css.
 *
 * Usage: node web/scripts/check-contrast.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cssPath = path.resolve(__dirname, "../src/app/globals.css");
const css = fs.readFileSync(cssPath, "utf8");

// Parse :root custom properties
const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
if (!rootMatch) {
  console.error("Could not find :root block in globals.css");
  process.exit(1);
}

const rawTokens = new Map();
for (const line of rootMatch[1].split("\n")) {
  const m = line.match(/^\s*(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/);
  if (m) rawTokens.set(m[1], m[2].trim());
}

function resolveToken(name, depth = 0) {
  if (depth > 8) throw new Error(`Circular token: ${name}`);
  const val = rawTokens.get(name);
  if (!val) throw new Error(`Missing token: ${name}`);
  const ref = val.match(/^var\((--[a-zA-Z0-9_-]+)\)$/);
  if (ref) return resolveToken(ref[1], depth + 1);
  return val;
}

function parseHex(hex) {
  const clean = hex.replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
  ];
}

function relLuminance(hex) {
  const [r, g, b] = parseHex(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relLuminance(fgHex);
  const l2 = relLuminance(bgHex);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

const pairs = [
  // Core text on public surfaces & tints
  ["ink on white", "--ink", "--surface-white", 4.5],
  ["ink on surface-tint", "--ink", "--surface-tint", 4.5],
  ["ink on surface-cream", "--ink", "--surface-cream", 4.5],
  ["ink on surface-blush", "--ink", "--surface-blush", 4.5],
  ["body on white", "--body", "--surface-white", 4.5],
  ["body on surface-tint", "--body", "--surface-tint", 4.5],
  ["body on surface-cream", "--body", "--surface-cream", 4.5],
  ["body on surface-blush", "--body", "--surface-blush", 4.5],
  ["muted on white", "--muted", "--surface-white", 4.5],
  ["muted on surface-tint", "--muted", "--surface-tint", 4.5],
  ["muted on surface-cream", "--muted", "--surface-cream", 4.5],
  ["muted on surface-blush", "--muted", "--surface-blush", 4.5],

  // Dashboard text & placeholder on dashboard surfaces
  ["text on surface", "--text", "--surface", 4.5],
  ["text on bg", "--text", "--bg", 4.5],
  ["text on surface-muted", "--text", "--surface-muted", 4.5],
  ["text-muted on surface", "--text-muted", "--surface", 4.5],
  ["text-muted on bg", "--text-muted", "--bg", 4.5],
  ["text-muted on surface-muted", "--text-muted", "--surface-muted", 4.5],
  ["text-placeholder on surface", "--text-placeholder", "--surface", 4.5],
  ["text-placeholder on bg", "--text-placeholder", "--bg", 4.5],

  // White on brand fills & landing gradient ends
  ["white on brand", "--on-dark", "--brand", 4.5],
  ["white on brand-hover", "--on-dark", "--brand-hover", 4.5],
  ["white on brand-deep", "--on-dark", "--brand-deep", 4.5],
  ["white on brand-active", "--on-dark", "--brand-active", 4.5],
  ["on-dark-muted on brand (gradient end)", "--on-dark-muted", "--brand", 4.5],
  ["on-dark-muted on brand-deep (gradient start)", "--on-dark-muted", "--brand-deep", 4.5],

  // Brand on light surfaces & tile tints
  ["brand on white", "--brand", "--surface-white", 4.5],
  ["brand on brand-soft", "--brand", "--brand-soft", 4.5],
  ["brand on tile-cobalt-bg", "--brand", "--tile-cobalt-bg", 4.5],
  ["brand on tile-saffron-bg", "--brand", "--tile-saffron-bg", 4.5],
  ["brand on tile-coral-bg", "--brand", "--tile-coral-bg", 4.5],
  ["brand on tile-sky-bg", "--brand", "--tile-sky-bg", 4.5],
  ["brand on tile-sage-bg", "--brand", "--tile-sage-bg", 4.5],

  // Category tile ink on its own tile tint
  ["tile-cobalt-fg on tile-cobalt-bg", "--tile-cobalt-fg", "--tile-cobalt-bg", 4.5],
  ["tile-saffron-fg on tile-saffron-bg", "--tile-saffron-fg", "--tile-saffron-bg", 4.5],
  ["tile-coral-fg on tile-coral-bg", "--tile-coral-fg", "--tile-coral-bg", 4.5],
  ["tile-sky-fg on tile-sky-bg", "--tile-sky-fg", "--tile-sky-bg", 4.5],
  ["tile-sage-fg on tile-sage-bg", "--tile-sage-fg", "--tile-sage-bg", 4.5],

  // Accent & secondary text pairs
  ["accent-ink on white", "--accent-ink", "--surface-white", 4.5],
  ["accent-ink on accent-soft", "--accent-ink", "--accent-soft", 4.5],
  ["accent-badge-fg on accent-soft", "--accent-badge-fg", "--accent-soft", 4.5],
  ["accent-text on white", "--accent-text", "--surface-white", 4.5],
  ["accent-text on accent-soft-dash", "--accent-text", "--accent-soft-dash", 4.5],
  ["secondary-ink on white", "--secondary-ink", "--surface-white", 4.5],
  ["secondary-ink on secondary-soft", "--secondary-ink", "--secondary-soft", 4.5],

  // Navy ink on saffron & coral fills
  ["ink on accent (saffron fill)", "--ink", "--accent", 4.5],
  ["ink on secondary (coral fill)", "--ink", "--secondary", 4.5],

  // Footer & dark surface text + focus highlight
  ["on-dark on ink (footer)", "--on-dark", "--ink", 4.5],
  ["on-dark-muted on ink (footer)", "--on-dark-muted", "--ink", 4.5],
  ["footer-fg on ink (footer)", "--footer-fg", "--ink", 4.5],
  ["brand-highlight on ink (dark focus/icon)", "--brand-highlight", "--ink", 3.0],

  // Status colors on soft fills and on white
  ["success on success-soft", "--success", "--success-soft", 4.5],
  ["success on white", "--success", "--surface-white", 4.5],
  ["warning on warning-soft", "--warning", "--warning-soft", 4.5],
  ["warning on white", "--warning", "--surface-white", 4.5],
  ["danger on danger-soft", "--danger", "--danger-soft", 4.5],
  ["danger on white", "--danger", "--surface-white", 4.5],
  ["info on info-soft", "--info", "--info-soft", 4.5],
  ["info on white", "--info", "--surface-white", 4.5],
  ["neutral on neutral-soft", "--neutral", "--neutral-soft", 4.5],
  ["neutral on white", "--neutral", "--surface-white", 4.5],

  // UI control borders (3:1 minimum)
  ["border-strong on white (UI border)", "--border-strong", "--surface-white", 3.0],
  ["border-strong on bg (UI border)", "--border-strong", "--bg", 3.0],
];

let failures = 0;
console.log(
  "Pair".padEnd(46) +
    "FG".padEnd(10) +
    "BG".padEnd(10) +
    "Ratio".padEnd(9) +
    "Min".padEnd(6) +
    "Status"
);
console.log("-".repeat(88));

for (const [label, fgTok, bgTok, min] of pairs) {
  const fg = resolveToken(fgTok).toUpperCase();
  const bg = resolveToken(bgTok).toUpperCase();
  const ratio = contrastRatio(fg, bg);
  const ok = ratio >= min;
  if (!ok) failures++;
  console.log(
    label.padEnd(46) +
      fg.padEnd(10) +
      bg.padEnd(10) +
      `${ratio.toFixed(2)}:1`.padEnd(9) +
      `${min.toFixed(1)}:1`.padEnd(6) +
      (ok ? "PASS" : "FAIL")
  );
}

console.log("-".repeat(88));
console.log(`Checked ${pairs.length} pairs: ${pairs.length - failures} PASS, ${failures} FAIL.`);
if (failures > 0) process.exit(1);
