"use client";

import { useState, type ReactNode } from "react";
import { Activity, CheckCircle2, Layers, ShieldAlert, SlidersHorizontal } from "lucide-react";
import type { ModelCardDto } from "@/lib/admin/types";
import { fetchWithColdStartHandling } from "@/lib/api/http-client";
import { ProvenanceBanner } from "@/components/admin/insights/provenance-banner";
import { HorizontalBarChart } from "@/components/ui/bar-chart";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { WakingServerAlert } from "@/components/ui/inline-alert";

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatScore(value: number): string {
  return value.toFixed(4);
}

function confusionTintClass(norm: number): string {
  if (norm <= 0) return "bg-[var(--surface)] text-[var(--text-muted)]";
  if (norm < 0.25) return "bg-[var(--primary)]/10 text-[var(--text)]";
  if (norm < 0.5) return "bg-[var(--primary)]/25 text-[var(--text)]";
  if (norm < 0.75) return "bg-[var(--primary)]/50 text-[var(--text)]";
  return "bg-[var(--primary)] text-[var(--on-primary)]";
}

function formatBaselineName(raw: string): string {
  switch (raw) {
    case "majority_class":
      return "Majority class baseline";
    case "keyword_rules":
      return "Keyword rules baseline";
    case "multinomial_nb":
      return "Multinomial Naive Bayes";
    case "logistic_regression":
      return "Logistic Regression";
    case "linear_svm":
      return "Linear SVM (calibrated)";
    default:
      return raw.replace(/_/g, " ");
  }
}

function MetricKpiCard({
  label,
  value,
  caption,
  icon,
}: {
  label: string;
  value: string;
  caption: string;
  icon: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_6px_20px_-8px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] sm:p-5">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <p
          className="min-w-0 truncate text-xs font-semibold text-[var(--text-muted)] sm:text-[13px]"
          title={label}
        >
          {label}
        </p>
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      <div className="min-w-0 space-y-1">
        <p className="whitespace-nowrap text-2xl font-bold leading-none tracking-tight tabular-nums text-[var(--text)] xl:text-3xl">
          {value}
        </p>
        <p
          className="min-w-0 truncate text-xs tabular-nums text-[var(--text-muted)]"
          title={caption}
        >
          {caption}
        </p>
      </div>
    </div>
  );
}

export function ModelTabClient({
  initialCard,
  initialError,
  insightUrl,
}: {
  initialCard: ModelCardDto | null;
  initialError: string | null;
  insightUrl: string;
}) {
  const [card, setCard] = useState<ModelCardDto | null>(initialCard);
  const [error, setError] = useState<string | null>(initialError);
  const [retrying, setRetrying] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);

  async function handleRetry() {
    if (!insightUrl) {
      setError("NEXT_PUBLIC_INSIGHT_URL is not configured.");
      return;
    }
    setRetrying(true);
    setError(null);
    try {
      const res = await fetchWithColdStartHandling(
        `${insightUrl.replace(/\/+$/, "")}/model-info`,
        { method: "GET" },
        { onWakingUp: setWakingUp, timeoutMs: 25_000 }
      );
      if (res.status === 404) {
        setCard(null);
        setError("Model card has not been generated yet.");
        return;
      }
      if (!res.ok) {
        setError(`Insight service returned status ${res.status}.`);
        return;
      }
      const next = (await res.json()) as ModelCardDto;
      setCard(next);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reach the Insight service."
      );
    } finally {
      setRetrying(false);
    }
  }

  if (!card) {
    return (
      <div className="space-y-4">
        <WakingServerAlert visible={wakingUp} />
        {error === "Model card has not been generated yet." ? (
          <Card>
            <EmptyState
              icon={<Layers className="h-6 w-6" />}
              title="No model card available"
              description="Run the offline classifier training script in insight/ to generate model_card.json."
            />
          </Card>
        ) : (
          <ErrorState
            title="Could not load classifier model card"
            message={error ?? "The Insight service did not return a model card."}
            showWakingHint
            onRetry={retrying ? undefined : () => void handleRetry()}
          />
        )}
      </div>
    );
  }

  const maxTermWeight = Math.max(
    0.0001,
    ...Object.values(card.top_features).flatMap((terms) =>
      terms.map((t) => Math.abs(t.weight))
    )
  );

  return (
    <div className="space-y-6">
      <WakingServerAlert visible={wakingUp} />

      <ProvenanceBanner
        source={card.dataset.source}
        synthetic={card.dataset.synthetic}
        detail={`Evaluated on ${card.dataset.n_test} held-out rows (${card.dataset.n_train} training rows, ${card.dataset.duplicates_removed} duplicates removed).`}
      />

      {/* Header Facts */}
      <Card className="space-y-4">
        <CardHeader
          title={card.model_name}
          description={`Version ${card.version} · Trained ${new Date(card.trained_at).toLocaleString()}`}
          action={
            <span className="inline-flex h-7 items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs font-semibold text-[var(--text)]">
              Source: {card.dataset.source}
            </span>
          }
        />
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
          <div className="min-w-0">
            <dt className="text-xs text-[var(--text-muted)]">Split strategy</dt>
            <dd
              className="truncate font-medium text-[var(--text)]"
              title={card.dataset.split}
            >
              {card.dataset.split}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Train / Test rows</dt>
            <dd className="font-medium tabular-nums text-[var(--text)]">
              {card.dataset.n_train} / {card.dataset.n_test}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Duplicates removed</dt>
            <dd className="font-medium tabular-nums text-[var(--text)]">
              {card.dataset.duplicates_removed}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Grouped split F1</dt>
            <dd className="font-medium tabular-nums text-[var(--text)]">
              {card.grouped_split_macro_f1 !== null
                ? formatScore(card.grouped_split_macro_f1)
                : "Not available"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">scikit-learn</dt>
            <dd className="font-medium tabular-nums text-[var(--text)]">
              {card.library_versions.scikit_learn}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-muted)]">Random seed</dt>
            <dd className="font-medium tabular-nums text-[var(--text)]">
              {card.dataset.random_state}
            </dd>
          </div>
        </dl>
      </Card>

      {/* Metric Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
        <MetricKpiCard
          label="Macro F1 (test)"
          value={formatPct(card.metrics.macro_f1)}
          caption={`Score ${formatScore(card.metrics.macro_f1)}`}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="Macro precision"
          value={formatPct(card.metrics.macro_precision)}
          caption={`Score ${formatScore(card.metrics.macro_precision)}`}
          icon={<SlidersHorizontal className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="Macro recall"
          value={formatPct(card.metrics.macro_recall)}
          caption={`Score ${formatScore(card.metrics.macro_recall)}`}
          icon={<Activity className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="Accuracy (test)"
          value={formatPct(card.metrics.accuracy)}
          caption={`n_test = ${card.dataset.n_test}`}
          icon={<Layers className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="5-fold CV Macro F1"
          value={formatPct(card.metrics.cv_macro_f1_mean)}
          caption={`± ${formatScore(card.metrics.cv_macro_f1_std)} std (grouped folds)`}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      {/* Baseline comparison & Per-class F1 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <CardHeader
            title="Baseline comparison"
            description="All candidates evaluated on the exact same held-out test split."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-semibold">Model</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Accuracy</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Macro F1</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Delta vs selected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {card.baselines.map((row) => {
                  const delta = card.metrics.macro_f1 - row.macro_f1;
                  const deltaLabel =
                    Math.abs(delta) < 0.0005
                      ? "0.000"
                      : `${delta > 0 ? "+" : ""}${delta.toFixed(3)}`;
                  return (
                    <tr key={row.name}>
                      <td className="px-3 py-2.5 font-medium text-[var(--text)]">
                        {formatBaselineName(row.name)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text)]">
                        {formatPct(row.accuracy)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--text)]">
                        {formatPct(row.macro_f1)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                        {deltaLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="space-y-4">
          <CardHeader
            title="Per-class F1 score"
            description="Held-out test F1 across the 8 service categories."
          />
          <HorizontalBarChart
            unitLabel="%"
            items={card.metrics.per_class.map((cls) => ({
              id: cls.label,
              label: cls.label,
              value: Number((cls.f1 * 100).toFixed(1)),
            }))}
          />
        </Card>
      </div>

      {/* Per-class Precision / Recall / F1 / Support table */}
      <Card className="space-y-4">
        <CardHeader
          title="Per-class test breakdown"
          description="Precision, recall, F1, and held-out support count per category."
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-semibold">Category</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Precision</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Recall</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">F1</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Support</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {card.metrics.per_class.map((cls) => (
                <tr key={cls.label}>
                  <td className="px-3 py-2.5 font-medium text-[var(--text)]">{cls.label}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatPct(cls.precision)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatPct(cls.recall)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatPct(cls.f1)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-muted)]">{cls.support}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Accessible Confusion Matrix Heatmap */}
      <Card className="space-y-4">
        <CardHeader
          title="Confusion matrix"
          description="Rows show the true category; columns show the predicted category (count and row percentage)."
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <th scope="col" className="px-2.5 py-2 text-left font-semibold">
                  True \ Pred
                </th>
                {card.confusion_matrix.labels.map((lbl) => (
                  <th key={lbl} scope="col" className="px-2 py-2 text-center font-semibold">
                    {lbl.replace(" and installation", "")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {card.confusion_matrix.labels.map((rowLbl, rIdx) => (
                <tr key={rowLbl}>
                  <th
                    scope="row"
                    className="whitespace-nowrap bg-[var(--surface-muted)]/60 px-2.5 py-2 text-left font-semibold text-[var(--text)]"
                  >
                    {rowLbl.replace(" and installation", "")}
                  </th>
                  {card.confusion_matrix.labels.map((colLbl, cIdx) => {
                    const count = card.confusion_matrix.counts[rIdx]?.[cIdx] ?? 0;
                    const norm = card.confusion_matrix.normalized[rIdx]?.[cIdx] ?? 0;
                    const isDiagonal = rIdx === cIdx;
                    return (
                      <td
                        key={`${rowLbl}-${colLbl}`}
                        title={`True: ${rowLbl} | Predicted: ${colLbl} | Count: ${count} (${(norm * 100).toFixed(1)}%)`}
                        className={cn(
                          "border border-[var(--border)] px-2 py-2 text-center tabular-nums",
                          confusionTintClass(norm),
                          isDiagonal && "ring-1 ring-inset ring-[var(--primary)] font-semibold"
                        )}
                      >
                        <div>{count}</div>
                        <div className="text-[10px] opacity-85">
                          {(norm * 100).toFixed(0)}%
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Top TF-IDF Terms per Class */}
      <Card className="space-y-4">
        <CardHeader
          title="Top TF-IDF terms per category"
          description="Highest-weighted unigrams and bigrams from the fitted linear/Naive Bayes coefficients."
        />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Object.entries(card.top_features).map(([category, terms]) => (
            <div
              key={category}
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3.5 space-y-2.5"
            >
              <h3 className="text-sm font-semibold text-[var(--text)]">{category}</h3>
              <div className="flex flex-wrap gap-2">
                {terms.slice(0, 10).map((termItem) => {
                  const pct = Math.max(
                    8,
                    Math.round((Math.abs(termItem.weight) / maxTermWeight) * 100)
                  );
                  return (
                    <span
                      key={termItem.term}
                      title={`Weight: ${termItem.weight.toFixed(4)}`}
                      className="inline-flex flex-col gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
                    >
                      <span className="flex items-center gap-1.5 font-medium text-[var(--text)]">
                        <span>{termItem.term}</span>
                        <span className="tabular-nums text-[10px] text-[var(--text-muted)]">
                          {termItem.weight.toFixed(2)}
                        </span>
                      </span>
                      <span className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                        <span
                          className="block h-full rounded-full bg-[var(--primary)]"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Limitations + Metric Explanations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <CardHeader title="Limitations" />
          <ul className="list-disc space-y-2 ps-5 text-sm text-[var(--text-muted)]">
            {card.limitations.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </Card>

        <Card className="space-y-3">
          <CardHeader title="Metric guide" />
          <details className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3.5 text-sm">
            <summary className="cursor-pointer font-medium text-[var(--primary)] hover:underline">
              How to read these evaluation metrics
            </summary>
            <dl className="mt-3 space-y-2.5 text-xs text-[var(--text-muted)]">
              <div>
                <dt className="font-semibold text-[var(--text)]">Accuracy</dt>
                <dd>Share of held-out test jobs predicted with the exact right category.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text)]">Macro Precision &amp; Macro Recall</dt>
                <dd>Average precision (correct positive predictions) and recall (coverage of true positives) giving equal weight to all 8 categories.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text)]">Macro F1</dt>
                <dd>Harmonic mean of precision and recall averaged equally across every category.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text)]">5-fold CV Mean ± SD</dt>
                <dd>Grouped cross-validation macro F1 computed strictly inside the training split (grouped by template_id) to select the model without template leakage or touching the test set.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text)]">Grouped split Macro F1</dt>
                <dd>Evaluation where all jobs from the same phrasing template are kept in either train or test; a drop reveals template overfitting.</dd>
              </div>
            </dl>
          </details>
        </Card>
      </div>
    </div>
  );
}
