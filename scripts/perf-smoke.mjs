#!/usr/bin/env node
/**
 * Plain-Node HTTP/HTTPS smoke check for ProLink public and static routes.
 * Usage:
 *   node scripts/perf-smoke.mjs [baseUrl] [path1 path2 ...]
 * Example:
 *   node scripts/perf-smoke.mjs http://localhost:3000
 *   node scripts/perf-smoke.mjs https://prolink-hire.vercel.app / /services /sign-in
 */

import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";

const DEFAULT_BASE_URL = "http://localhost:3000";
const DEFAULT_PATHS = [
  "/",
  "/services",
  "/features",
  "/about",
  "/faqs",
  "/contact",
  "/privacy-policy",
  "/sign-in",
  "/sign-up",
];

const args = process.argv.slice(2);
const baseUrl = (args[0] || DEFAULT_BASE_URL).replace(/\/+$/, "");
const paths = args.length > 1 ? args.slice(1) : DEFAULT_PATHS;

function decompressBody(buffer, encoding) {
  if (!encoding) return buffer.toString("utf8");
  const enc = encoding.toLowerCase();
  if (enc.includes("br")) return zlib.brotliDecompressSync(buffer).toString("utf8");
  if (enc.includes("gzip")) return zlib.gunzipSync(buffer).toString("utf8");
  if (enc.includes("deflate")) return zlib.inflateSync(buffer).toString("utf8");
  return buffer.toString("utf8");
}

function measureRequest(targetUrl) {
  return new Promise((resolve) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === "https:" ? https : http;
    const startNs = process.hrtime.bigint();
    let ttfbMs = null;

    const req = client.request(
      parsed,
      {
        method: "GET",
        headers: {
          "Accept-Encoding": "br, gzip, deflate",
          "User-Agent": "ProLink-PerfSmoke/1.0",
        },
      },
      (res) => {
        ttfbMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const totalMs = Number(process.hrtime.bigint() - startNs) / 1e6;
          const wireBuf = Buffer.concat(chunks);
          const encoding = res.headers["content-encoding"] || "none";
          let html = "";
          try {
            html = decompressBody(wireBuf, encoding);
          } catch {
            html = wireBuf.toString("utf8");
          }

          const imgMatches = html.match(/<img\b/gi);
          const scriptMatches = html.match(/<script\b/gi);

          resolve({
            status: res.statusCode ?? 0,
            ttfbMs,
            totalMs,
            wireBytes: wireBuf.length,
            encoding,
            cacheControl: res.headers["cache-control"] || "-",
            vercelCache: res.headers["x-vercel-cache"] || "-",
            imgCount: imgMatches ? imgMatches.length : 0,
            scriptCount: scriptMatches ? scriptMatches.length : 0,
          });
        });
      }
    );

    req.setTimeout(15000, () => {
      req.destroy(new Error("Request timed out after 15s"));
    });

    req.on("error", (err) => {
      resolve({
        status: "ERR",
        ttfbMs: 0,
        totalMs: Number(process.hrtime.bigint() - startNs) / 1e6,
        wireBytes: 0,
        encoding: "-",
        cacheControl: err.message,
        vercelCache: "-",
        imgCount: 0,
        scriptCount: 0,
      });
    });

    req.end();
  });
}

function formatRow(cells, widths) {
  return "| " + cells.map((c, i) => String(c).padEnd(widths[i])).join(" | ") + " |";
}

async function main() {
  const results = [];
  // Warm up connection/server with a single throwaway check only? No: measure cold sequential requests directly.
  for (const p of paths) {
    const normalized = p.startsWith("/") ? p : `/${p}`;
    const res = await measureRequest(`${baseUrl}${normalized}`);
    results.push({ path: normalized, ...res });
  }

  const headers = [
    "Path",
    "Status",
    "TTFB (ms)",
    "Total (ms)",
    "Wire KB",
    "Enc",
    "Cache-Control",
    "x-vercel-cache",
    "Imgs",
    "Scripts",
  ];

  const rows = results.map((r) => [
    r.path,
    String(r.status),
    r.ttfbMs.toFixed(1),
    r.totalMs.toFixed(1),
    (r.wireBytes / 1024).toFixed(1),
    r.encoding,
    r.cacheControl,
    r.vercelCache,
    String(r.imgCount),
    String(r.scriptCount),
  ]);

  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i].length))
  );

  console.log(`\nProLink Perf Smoke — ${baseUrl}\n`);
  console.log(formatRow(headers, widths));
  console.log("| " + widths.map((w) => "-".repeat(w)).join(" | ") + " |");
  for (const row of rows) {
    console.log(formatRow(row, widths));
  }
  console.log("");
}

main();
