"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Layers,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ModelCardDto } from "@/lib/admin/types";
import { fetchWithColdStartHandling } from "@/lib/api/http-client";
import {
  ANALYTICS_COLORS,
  AnalyticsChartCard,
  AnalyticsChartFrame,
  AnalyticsKpiCard,
  AnalyticsSegmentedFilter,
  AnalyticsTooltip,
  WrappedYAxisTick,
  computeVerticalChartHeight,
} from "@/components/analytics/analytics-primitives";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { WakingServerAlert } from "@/components/ui/inline-alert";

type PerClassMetric = "f1" | "precision" | "recall";

const PER_CLASS_METRIC_OPTIONS: readonly {
  key: PerClassMetric;
  label: string;
}[] = [
  { key: "f1", label: "F1" },
  { key: "precision", label: "Precision" },
  { key: "recall", label: "Recall" },
];

const CATEGORY_TILE_BADGES = [
  "bg-[var(--tile-cobalt-bg)] text-[var(--tile-cobalt-fg)]",
  "bg-[var(--tile-sage-bg)] text-[var(--tile-sage-fg)]",
  "bg-[var(--tile-saffron-bg)] text-[var(--tile-saffron-fg)]",
  "bg-[var(--tile-coral-bg)] text-[var(--tile-coral-fg)]",
  "bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)]",
] as const;

const METRIC_GUIDE_ITEMS = [
  {
    term: "Accuracy",
    detail:
      "Share of held-out test jobs predicted with the exact right category.",
  },
  {
    term: "Macro Precision & Recall",
    detail:
      "Average precision (correct positive predictions) and recall (coverage of true positives) giving equal weight to all categories.",
  },
  {
    term: "Macro F1",
    detail:
      "Harmonic mean of precision and recall averaged equally across every category.",
  },
  {
    term: "5-fold CV Mean ± SD",
    detail:
      "Grouped cross-validation macro F1 computed strictly inside the training split to select the model without template leakage.",
  },
  {
    term: "Grouped split Macro F1",
    detail:
      "Evaluation where all jobs from the same phrasing template stay in either train or test; a drop reveals template overfitting.",
  },
] as const;

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatScore(value: number): string {
  return value.toFixed(4);
}

function confusionCellClass(norm: number, isDiagonal: boolean): string {
  if (norm <= 0) {
    return "bg-[var(--surface-muted)]/35 text-[var(--text-muted)]";
  }
  if (!isDiagonal) {
    if (norm >= 0.15) {
      return "bg-[var(--secondary-soft)] font-semibold text-[var(--secondary-ink)]";
    }
    return "bg-[var(--surface-blush)] text-[var(--secondary-ink)]";
  }
  if (norm >= 0.85) {
    return "bg-[var(--primary)] font-semibold text-[var(--on-primary)]";
  }
  if (norm >= 0.6) {
    return "bg-[var(--primary)]/80 font-semibold text-[var(--on-primary)]";
  }
  if (norm >= 0.35) {
    return "bg-[var(--primary)]/35 font-semibold text-[var(--text)]";
  }
  return "bg-[var(--primary)]/15 font-medium text-[var(--text)]";
}

function formatBaselineName(raw: string): string {
  switch (raw) {
    case "majority_class":
      return "Majority class";
    case "keyword_rules":
      return "Keyword rules";
    case "multinomial_nb":
      return "Multinomial NB";
    case "logistic_regression":
      return "Logistic Regression";
    case "linear_svm":
      return "Linear SVM";
    default:
      return raw.replace(/_/g, " ");
  }
}

export function ModelTabClient({
  initialCard,
  initialError,
}: {
  initialCard: ModelCardDto | null;
  initialError: string | null;
}) {
  const [card, setCard] = useState<ModelCardDto | null>(initialCard);
  const [error, setError] = useState<string | null>(initialError);
  const [retrying, setRetrying] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [perClassMetric, setPerClassMetric] = useState<PerClassMetric>("f1");
  const [selectedFeatureCategory, setSelectedFeatureCategory] =
    useState<string>("all");

  async function handleRetry() {
    setRetrying(true);
    setError(null);
    try {
      const res = await fetchWithColdStartHandling(
        "/api/admin/insights/model",
        { method: "GET" },
        { onWakingUp: setWakingUp, timeoutMs: 25_000 }
      );
      if (res.status === 404) {
        setCard(null);
        setError("Model card has not been generated yet.");
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { message?: string }
          | null;
        setError(
          body?.message ?? `Insight service returned status ${res.status}.`
        );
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

  const featureEntries = useMemo(
    () => (card ? Object.entries(card.top_features) : []),
    [card]
  );

  const visibleFeatureEntries = useMemo(() => {
    if (selectedFeatureCategory === "all") return featureEntries;
    return featureEntries.filter(([cat]) => cat === selectedFeatureCategory);
  }, [featureEntries, selectedFeatureCategory]);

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

  const baselineChartData = card.baselines.map((row) => {
    const isSelected = Math.abs(card.metrics.macro_f1 - row.macro_f1) < 0.0005;
    return {
      name: formatBaselineName(row.name),
      macroF1Pct: Number((row.macro_f1 * 100).toFixed(1)),
      accuracyPct: Number((row.accuracy * 100).toFixed(1)),
      isSelected,
    };
  });

  const perClassChartData = card.metrics.per_class.map((cls) => ({
    label: cls.label,
    scorePct: Number((cls[perClassMetric] * 100).toFixed(1)),
    support: cls.support,
  }));

  const perClassMetricLabel =
    perClassMetric === "f1"
      ? "F1 score"
      : perClassMetric === "precision"
        ? "Precision"
        : "Recall";

  return (
    <div className="space-y-6">
      <WakingServerAlert visible={wakingUp} />

      {/* Model Overview Hero Card */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-tint)]/65 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
            >
              <Cpu className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold tracking-tight text-[var(--text)]">
                {card.model_name}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Trained {new Date(card.trained_at).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 items-center rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 text-xs font-semibold tabular-nums text-[var(--brand)]">
              v{card.version}
            </span>
            <span className="inline-flex h-7 items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium tabular-nums text-[var(--text-muted)]">
              {card.dataset.n_train + card.dataset.n_test} samples
            </span>
          </div>
        </div>

        <div className="p-5">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="min-w-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Split strategy
              </dt>
              <dd
                className="mt-1 truncate text-sm font-semibold text-[var(--text)]"
                title={card.dataset.split}
              >
                {card.dataset.split}
              </dd>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Train / Test
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--text)]">
                {card.dataset.n_train} / {card.dataset.n_test}
              </dd>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Duplicates removed
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--text)]">
                {card.dataset.duplicates_removed}
              </dd>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Grouped split F1
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--text)]">
                {card.grouped_split_macro_f1 !== null
                  ? formatScore(card.grouped_split_macro_f1)
                  : "N/A"}
              </dd>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                scikit-learn
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--text)]">
                {card.library_versions.scikit_learn}
              </dd>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Random seed
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--text)]">
                {card.dataset.random_state}
              </dd>
            </div>
          </dl>
        </div>
      </Card>

      {/* 5-Card KPI Strip using ProLink AnalyticsKpiCard */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <AnalyticsKpiCard
          label="Macro F1 (test)"
          value={formatPct(card.metrics.macro_f1)}
          subtitle={`Score ${formatScore(card.metrics.macro_f1)}`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <AnalyticsKpiCard
          label="Macro precision"
          value={formatPct(card.metrics.macro_precision)}
          subtitle={`Score ${formatScore(card.metrics.macro_precision)}`}
          icon={<SlidersHorizontal className="h-5 w-5" />}
          accent="teal"
        />
        <AnalyticsKpiCard
          label="Macro recall"
          value={formatPct(card.metrics.macro_recall)}
          subtitle={`Score ${formatScore(card.metrics.macro_recall)}`}
          icon={<Activity className="h-5 w-5" />}
          accent="sky"
        />
        <AnalyticsKpiCard
          label="Accuracy (test)"
          value={formatPct(card.metrics.accuracy)}
          subtitle={`${card.dataset.n_test} test rows`}
          icon={<Layers className="h-5 w-5" />}
          accent="violet"
        />
        <AnalyticsKpiCard
          label="5-fold CV Macro F1"
          value={formatPct(card.metrics.cv_macro_f1_mean)}
          subtitle={`± ${formatScore(card.metrics.cv_macro_f1_std)} std`}
          icon={<ShieldAlert className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      {/* Baseline Comparison & Per-Class Performance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AnalyticsChartCard
          title="Baseline comparison"
          subtitle="All candidates evaluated on the same held-out split."
          className="lg:col-span-6"
        >
          <div className="space-y-5">
            <AnalyticsChartFrame
              height={computeVerticalChartHeight(
                baselineChartData.length,
                210,
                40
              )}
            >
              <BarChart
                data={baselineChartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke={ANALYTICS_COLORS.grid}
                />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={136}
                  tick={<WrappedYAxisTick maxCharsPerLine={16} />}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                  content={
                    <AnalyticsTooltip
                      valueFormatter={(val) => `${val.toFixed(1)}%`}
                    />
                  }
                />
                <Bar
                  dataKey="macroF1Pct"
                  name="Macro F1"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={24}
                >
                  {baselineChartData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={
                        entry.isSelected
                          ? ANALYTICS_COLORS.primary
                          : ANALYTICS_COLORS.sky
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </AnalyticsChartFrame>

            <div className="overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-[var(--text-muted)]">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Candidate
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Accuracy
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Macro F1
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Delta
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {card.baselines.map((row) => {
                    const delta = card.metrics.macro_f1 - row.macro_f1;
                    const isSelected = Math.abs(delta) < 0.0005;
                    const deltaLabel = isSelected
                      ? "0.000"
                      : `${delta > 0 ? "+" : ""}${delta.toFixed(3)}`;
                    return (
                      <tr
                        key={row.name}
                        className={cn(
                          "transition-colors hover:bg-[var(--surface-tint)]/50",
                          isSelected && "bg-[var(--brand-soft)]/45"
                        )}
                      >
                        <td className="px-3 py-2 font-medium text-[var(--text)]">
                          <span className="inline-flex items-center gap-2">
                            <span>{formatBaselineName(row.name)}</span>
                            {isSelected && (
                              <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--brand)]">
                                Selected
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-[var(--text)]">
                          {formatPct(row.accuracy)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-[var(--text)]">
                          {formatPct(row.macro_f1)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {isSelected ? (
                            <span className="text-[var(--text-muted)]">
                              —
                            </span>
                          ) : (
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                delta > 0
                                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                                  : "bg-[var(--danger-soft)] text-[var(--danger)]"
                              )}
                            >
                              {deltaLabel}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </AnalyticsChartCard>

        <AnalyticsChartCard
          title={`Per-class ${perClassMetricLabel.toLowerCase()}`}
          subtitle="Performance across service categories."
          className="lg:col-span-6"
          headerRight={
            <AnalyticsSegmentedFilter
              ariaLabel="Per-class metric"
              options={PER_CLASS_METRIC_OPTIONS}
              value={perClassMetric}
              onChange={setPerClassMetric}
            />
          }
        >
          <AnalyticsChartFrame
            height={computeVerticalChartHeight(
              perClassChartData.length,
              320,
              40
            )}
          >
            <BarChart
              data={perClassChartData}
              layout="vertical"
              margin={{ top: 6, right: 18, left: 8, bottom: 6 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                horizontal={false}
                stroke={ANALYTICS_COLORS.grid}
              />
              <XAxis
                type="number"
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={148}
                tick={<WrappedYAxisTick maxCharsPerLine={18} />}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                content={
                  <AnalyticsTooltip
                    valueFormatter={(val) => `${val.toFixed(1)}%`}
                  />
                }
              />
              <Bar
                dataKey="scorePct"
                name={perClassMetricLabel}
                fill={
                  perClassMetric === "f1"
                    ? ANALYTICS_COLORS.primary
                    : perClassMetric === "precision"
                      ? ANALYTICS_COLORS.teal
                      : ANALYTICS_COLORS.sky
                }
                radius={[0, 6, 6, 0]}
                maxBarSize={24}
              />
            </BarChart>
          </AnalyticsChartFrame>
        </AnalyticsChartCard>
      </div>

      {/* Per-class Precision / Recall / F1 / Support table */}
      <AnalyticsChartCard
        title="Per-class test breakdown"
        subtitle="Precision, recall, F1 score, and held-out support per category."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-3.5 py-2.5 font-semibold">
                  Category
                </th>
                <th
                  scope="col"
                  className="px-3.5 py-2.5 text-right font-semibold"
                >
                  Precision
                </th>
                <th
                  scope="col"
                  className="px-3.5 py-2.5 text-right font-semibold"
                >
                  Recall
                </th>
                <th
                  scope="col"
                  className="px-3.5 py-2.5 text-right font-semibold"
                >
                  F1 score
                </th>
                <th
                  scope="col"
                  className="px-3.5 py-2.5 text-right font-semibold"
                >
                  Support
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {card.metrics.per_class.map((cls) => (
                <tr
                  key={cls.label}
                  className="transition-colors hover:bg-[var(--surface-tint)]/50"
                >
                  <td className="px-3.5 py-3 font-medium text-[var(--text)]">
                    {cls.label}
                  </td>
                  <td className="px-3.5 py-3 text-right tabular-nums text-[var(--text)]">
                    {formatPct(cls.precision)}
                  </td>
                  <td className="px-3.5 py-3 text-right tabular-nums text-[var(--text)]">
                    {formatPct(cls.recall)}
                  </td>
                  <td className="px-3.5 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-2.5">
                      <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-muted)] sm:block">
                        <span
                          className="block h-full rounded-full bg-[var(--primary)]"
                          style={{
                            width: `${Math.min(100, Math.round(cls.f1 * 100))}%`,
                          }}
                        />
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--text)]">
                        {formatPct(cls.f1)}
                      </span>
                    </div>
                  </td>
                  <td className="px-3.5 py-3 text-right tabular-nums">
                    <span className="inline-flex rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]">
                      {cls.support}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AnalyticsChartCard>

      {/* Confusion Matrix Heatmap */}
      <AnalyticsChartCard
        title="Confusion matrix"
        subtitle="Rows show the true category; columns show the predicted category."
        headerRight={
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-[3px] bg-[var(--primary)]"
              />
              <span>Correct match</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-[3px] border border-[var(--secondary-border)] bg-[var(--secondary-soft)]"
              />
              <span>Misclassified</span>
            </span>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead>
              <tr className="text-[var(--text-muted)]">
                <th
                  scope="col"
                  className="px-2.5 py-2 text-left text-[11px] font-semibold uppercase tracking-wide"
                >
                  True \ Pred
                </th>
                {card.confusion_matrix.labels.map((lbl) => (
                  <th
                    key={lbl}
                    scope="col"
                    className="min-w-[74px] px-2 py-2 text-center font-semibold text-[var(--text)]"
                  >
                    {lbl.replace(" and installation", "")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {card.confusion_matrix.labels.map((rowLbl, rIdx) => (
                <tr key={rowLbl}>
                  <th
                    scope="row"
                    className="whitespace-nowrap rounded-[6px] bg-[var(--surface-muted)]/60 px-2.5 py-2 text-left font-semibold text-[var(--text)]"
                  >
                    {rowLbl.replace(" and installation", "")}
                  </th>
                  {card.confusion_matrix.labels.map((colLbl, cIdx) => {
                    const count =
                      card.confusion_matrix.counts[rIdx]?.[cIdx] ?? 0;
                    const norm =
                      card.confusion_matrix.normalized[rIdx]?.[cIdx] ?? 0;
                    const isDiagonal = rIdx === cIdx;
                    return (
                      <td
                        key={`${rowLbl}-${colLbl}`}
                        title={`True: ${rowLbl} | Predicted: ${colLbl} | Count: ${count} (${(norm * 100).toFixed(1)}%)`}
                        className={cn(
                          "rounded-[6px] border border-[var(--border)]/60 px-2 py-2 text-center tabular-nums transition-transform duration-150",
                          confusionCellClass(norm, isDiagonal),
                          isDiagonal &&
                            "ring-1 ring-inset ring-[var(--primary)]/50"
                        )}
                      >
                        <div className="text-xs leading-tight">{count}</div>
                        <div className="text-[10px] opacity-80">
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
      </AnalyticsChartCard>

      {/* Top TF-IDF Terms per Class */}
      <AnalyticsChartCard
        title="Top TF-IDF terms per category"
        subtitle="Highest-weighted unigrams and bigrams learned for each service category."
      >
        <div className="space-y-4">
          {featureEntries.length > 1 && (
            <div
              role="group"
              aria-label="Filter TF-IDF terms by category"
              className="flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                aria-pressed={selectedFeatureCategory === "all"}
                onClick={() => setSelectedFeatureCategory("all")}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  selectedFeatureCategory === "all"
                    ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] font-semibold text-[var(--brand)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                )}
              >
                All categories
              </button>
              {featureEntries.map(([category]) => {
                const active = selectedFeatureCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedFeatureCategory(category)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] font-semibold text-[var(--brand)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
          )}

          <div
            className={cn(
              "grid grid-cols-1 gap-4",
              visibleFeatureEntries.length > 1 && "md:grid-cols-2"
            )}
          >
            {visibleFeatureEntries.map(([category, terms], idx) => {
              const badgeClass =
                CATEGORY_TILE_BADGES[idx % CATEGORY_TILE_BADGES.length];
              return (
                <div
                  key={category}
                  className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/30 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        badgeClass
                      )}
                    >
                      {category}
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                      Top {Math.min(10, terms.length)} terms
                    </span>
                  </div>

                  <div className="space-y-2">
                    {terms.slice(0, 10).map((termItem) => {
                      const pct = Math.max(
                        8,
                        Math.round(
                          (Math.abs(termItem.weight) / maxTermWeight) * 100
                        )
                      );
                      return (
                        <div
                          key={termItem.term}
                          title={`Weight: ${termItem.weight.toFixed(4)}`}
                          className="grid grid-cols-[minmax(0,1fr)_88px_46px] items-center gap-2.5 text-xs"
                        >
                          <span className="truncate font-medium text-[var(--text)]">
                            {termItem.term}
                          </span>
                          <span className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                            <span
                              className="block h-full rounded-full bg-[var(--primary)]"
                              style={{ width: `${pct}%` }}
                            />
                          </span>
                          <span className="text-right font-semibold tabular-nums text-[var(--text-muted)]">
                            {termItem.weight.toFixed(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </AnalyticsChartCard>

      {/* Limitations + Metric Guide */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AnalyticsChartCard title="Model limitations">
          <ul className="space-y-2.5">
            {card.limitations.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-sm text-[var(--text)]"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                </span>
                <span className="leading-relaxed text-[var(--text-muted)]">
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </AnalyticsChartCard>

        <AnalyticsChartCard title="Metric guide">
          <dl className="space-y-2.5">
            {METRIC_GUIDE_ITEMS.map((item) => (
              <div
                key={item.term}
                className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-tint)]/45 p-3"
              >
                <dt className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]"
                  />
                  <span>{item.term}</span>
                </dt>
                <dd className="mt-1 ps-3.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </AnalyticsChartCard>
      </div>
    </div>
  );
}
