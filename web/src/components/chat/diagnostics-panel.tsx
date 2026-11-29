"use client";

import { Download, Radio, RefreshCw, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { CHAT_DIAGNOSTICS_POLL_INTERVAL_MS } from "@/lib/chat/config";
import type { ChatDiagnosticsState } from "@/lib/chat/types";

interface DiagnosticsPanelProps {
  diagnostics: ChatDiagnosticsState;
  onTogglePolling: (next: boolean) => void;
  onClose: () => void;
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx]);
}

function summarize(values: Array<number | null>): {
  median: number | null;
  p95: number | null;
} {
  const valid = values
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);
  return {
    median: percentile(valid, 50),
    p95: percentile(valid, 95),
  };
}

export function DiagnosticsPanel({
  diagnostics,
  onTogglePolling,
  onClose,
}: DiagnosticsPanelProps) {
  const rttStats = summarize(diagnostics.samples.map((s) => s.sendRttMs));
  const echoStats = summarize(diagnostics.samples.map((s) => s.echoLatencyMs));

  const avgDeliveryDelay = (() => {
    const echoes = diagnostics.samples
      .map((s) => s.echoLatencyMs)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (echoes.length === 0) return null;
    return Math.round(echoes.reduce((a, b) => a + b, 0) / echoes.length);
  })();

  const messagesPerMinute = (() => {
    if (diagnostics.samples.length < 2) return diagnostics.samples.length;
    const first = new Date(diagnostics.samples[0].timestamp).getTime();
    const last = new Date(
      diagnostics.samples[diagnostics.samples.length - 1].timestamp
    ).getTime();
    const mins = Math.max(1 / 60, (last - first) / 60_000);
    return Number((diagnostics.samples.length / mins).toFixed(1));
  })();

  function handleExportCsv() {
    // Timings and byte sizes only — never export message text
    const header = [
      "timestamp",
      "client_id",
      "mode",
      "send_rtt_ms",
      "echo_or_delivery_ms",
      "bytes",
    ].join(",");
    const rows = diagnostics.samples.map((s) =>
      [
        s.timestamp,
        s.client_id,
        s.mode,
        s.sendRttMs ?? "",
        s.echoLatencyMs ?? "",
        s.bytes,
      ].join(",")
    );
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prolink-chat-diagnostics-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="shrink-0 border-b border-[var(--md-outline-variant)] bg-[var(--md-surface-container)] px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-[var(--md-on-surface)]">
          <Radio className="h-4 w-4 text-[var(--md-primary)]" aria-hidden="true" />
          <span>Network diagnostics (last {diagnostics.samples.length}/50 messages)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface)] px-3 py-1 text-xs font-medium text-[var(--md-on-surface)]">
            <input
              type="checkbox"
              checked={diagnostics.pollingMode}
              onChange={(e) => onTogglePolling(e.target.checked)}
              className="accent-[var(--md-primary)]"
            />
            <span>
              Polling comparison ({CHAT_DIAGNOSTICS_POLL_INTERVAL_MS / 1000}s)
            </span>
          </label>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Export CSV
          </Button>

          <IconButton label="Close diagnostics" tooltip={false} onClick={onClose}>
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      <div className="mt-2.5 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-[8px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-2">
          <p className="text-[var(--md-on-surface-variant)]">Connection</p>
          <p className="font-semibold text-[var(--md-on-surface)]">
            {diagnostics.connectionState} ({diagnostics.channelStatus})
          </p>
        </div>
        <div className="rounded-[8px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-2">
          <p className="text-[var(--md-on-surface-variant)]">Reconnects</p>
          <p className="font-semibold tabular-nums text-[var(--md-on-surface)]">
            {diagnostics.reconnectCount}
          </p>
        </div>
        <div className="rounded-[8px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-2">
          <p className="text-[var(--md-on-surface-variant)]">send_message RTT</p>
          <p className="font-semibold tabular-nums text-[var(--md-on-surface)]">
            {rttStats.median !== null ? `${rttStats.median}ms` : "—"} med ·{" "}
            {rttStats.p95 !== null ? `${rttStats.p95}ms` : "—"} p95
          </p>
        </div>
        <div className="rounded-[8px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-2">
          <p className="text-[var(--md-on-surface-variant)]">Send-to-echo</p>
          <p className="font-semibold tabular-nums text-[var(--md-on-surface)]">
            {echoStats.median !== null ? `${echoStats.median}ms` : "—"} med ·{" "}
            {echoStats.p95 !== null ? `${echoStats.p95}ms` : "—"} p95
          </p>
        </div>
        <div className="rounded-[8px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-2">
          <p className="text-[var(--md-on-surface-variant)]">Poll requests / bytes</p>
          <p className="font-semibold tabular-nums text-[var(--md-on-surface)]">
            {diagnostics.pollRequestCount} req · {diagnostics.pollBytesTotal} B
          </p>
        </div>
        <div className="rounded-[8px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-2">
          <p className="text-[var(--md-on-surface-variant)]">Rate / avg delay</p>
          <p className="font-semibold tabular-nums text-[var(--md-on-surface)]">
            {messagesPerMinute}/min ·{" "}
            {avgDeliveryDelay !== null ? `${avgDeliveryDelay}ms` : "—"}
          </p>
        </div>
      </div>

      {diagnostics.pollingMode && (
        <p className="mt-2 inline-flex items-center gap-1.5 text-[var(--md-on-surface-variant)]">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            WebSocket unsubscribed; polling every 3 seconds for new messages.
          </span>
        </p>
      )}
    </div>
  );
}
