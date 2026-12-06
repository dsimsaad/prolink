"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, MoreHorizontal } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button } from "@/components/ui/button";
import { ActionMenu, type MenuItem } from "@/components/ui/popover";
import { SkeletonTableRows } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export function Pagination({
  page,
  pageSize,
  totalCount,
  onPageChange,
  itemLabel,
  className,
}: {
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
  className?: string;
}) {
  const { pick } = useLanguage();
  const resolvedLabel = itemLabel ?? pick("results", "نتائج");
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const startItem = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(totalCount, page * pageSize);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3 text-[13px] text-[var(--text-muted)]",
        className
      )}
    >
      <span className="tabular-nums">
        {pick("Showing", "دکھائے جا رہے ہیں")}{" "}
        <strong className="font-medium text-[var(--text)]">{startItem}</strong>
        {"–"}
        <strong className="font-medium text-[var(--text)]">{endItem}</strong>{" "}
        {pick("of", "از")}{" "}
        <strong className="font-medium text-[var(--text)]">{totalCount}</strong>{" "}
        {resolvedLabel}
      </span>

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {pick("Previous", "پچھلا")}
        </Button>
        <span className="px-2 text-[13px] font-medium tabular-nums text-[var(--text)]">
          {pick(`Page ${page} of ${totalPages}`, `صفحہ ${page} از ${totalPages}`)}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          {pick("Next", "اگلا")}
        </Button>
      </div>
    </div>
  );
}

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  dense = false,
  loading = false,
  error = null,
  onRetry,
  showWakingHint = false,
  emptyState,
  hasActiveFilters = false,
  onClearFilters,
  toolbar,
  rowActions,
  onRowClick,
  renderMobileCard,
  pagination,
  className,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  dense?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  showWakingHint?: boolean;
  emptyState: {
    icon?: ReactNode;
    title: string;
    description: string;
    action?: ReactNode;
  };
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  toolbar?: ReactNode;
  rowActions?: (row: T) => MenuItem[];
  onRowClick?: (row: T) => void;
  renderMobileCard?: (row: T) => ReactNode;
  pagination?: {
    page: number;
    pageSize: number;
    totalCount: number;
    onPageChange: (nextPage: number) => void;
    itemLabel?: string;
  };
  className?: string;
}) {
  const { pick } = useLanguage();
  const [sortState, setSortState] = useState<{
    key: string;
    dir: "asc" | "desc";
  } | null>(null);

  const sortedRows = useMemo(() => {
    if (!sortState) return rows;
    const col = columns.find((c) => c.key === sortState.key);
    if (!col?.sortValue) return rows;
    const getVal = col.sortValue;
    return [...rows].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      let cmp = 0;
      if (typeof av === "number" && typeof bv === "number") {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv));
      }
      return sortState.dir === "asc" ? cmp : -cmp;
    });
  }, [rows, columns, sortState]);

  function toggleSort(key: string) {
    setSortState((prev) => {
      if (!prev || prev.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  }

  const rowHeightClass = dense ? "h-11" : "h-[52px]";
  const hasActionsCol = Boolean(rowActions);

  return (
    <div
      className={cn(
        "overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[0_6px_22px_-10px_color-mix(in_srgb,_var(--ink)_8%,_transparent)]",
        className
      )}
    >
      {toolbar && (
        <div className="border-b border-[var(--border)] p-4">{toolbar}</div>
      )}

      {error ? (
        <ErrorState
          message={error}
          onRetry={onRetry}
          showWakingHint={showWakingHint}
          className="border-0 rounded-none"
        />
      ) : loading ? (
        <SkeletonTableRows
          rows={5}
          columns={Math.min(6, columns.length + (hasActionsCol ? 1 : 0))}
        />
      ) : sortedRows.length === 0 ? (
        hasActiveFilters && onClearFilters ? (
          <EmptyState
            icon={emptyState.icon}
            title={pick("No matching results", "کوئی متعلقہ نتیجہ نہیں ملا")}
            description={pick(
              "No items match the current search or filters.",
              "موجودہ تلاش یا فلٹرز سے کوئی آئٹم مطابقت نہیں رکھتا۔"
            )}
            action={
              <Button variant="secondary" size="sm" onClick={onClearFilters}>
                {pick("Clear filters", "فلٹرز صاف کریں")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={emptyState.icon}
            title={emptyState.title}
            description={emptyState.description}
            action={emptyState.action}
          />
        )
      ) : (
        <>
          {/* Mobile stacked cards */}
          {renderMobileCard && (
            <div className="divide-y divide-[var(--border)] sm:hidden">
              {sortedRows.map((row) => (
                <div
                  key={getRowKey(row)}
                  onClick={
                    onRowClick
                      ? (e) => {
                          const target = e.target as HTMLElement | null;
                          if (
                            target?.closest(
                              "a, button, input, select, textarea, [role='menu'], [role='menuitem']"
                            )
                          ) {
                            return;
                          }
                          onRowClick(row);
                        }
                      : undefined
                  }
                  className={cn(
                    "p-4",
                    onRowClick && "cursor-pointer hover:bg-[var(--surface-tint)]"
                  )}
                >
                  {renderMobileCard(row)}
                </div>
              ))}
            </div>
          )}

          {/* Desktop / tablet table */}
          <div
            className={cn(
              "overflow-x-auto",
              renderMobileCard ? "hidden sm:block" : "block"
            )}
          >
            <table className="w-full border-collapse text-start text-sm">
              <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--surface-muted)]">
                <tr>
                  {columns.map((col) => {
                    const isSorted = sortState?.key === col.key;
                    const ariaSort = col.sortable
                      ? isSorted
                        ? sortState.dir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                      : undefined;

                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={ariaSort}
                        className={cn(
                          "px-4 py-2.5 text-[13px] font-medium text-[var(--text-muted)] whitespace-nowrap",
                          col.align === "right" ? "text-end" : "text-start",
                          col.className
                        )}
                      >
                        {col.sortable && col.sortValue ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(col.key)}
                            className={cn(
                              "inline-flex items-center gap-1 font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
                              isSorted
                                ? "font-semibold text-[var(--primary)]"
                                : "text-[var(--text-muted)] hover:text-[var(--text)]",
                              col.align === "right" && "flex-row-reverse"
                            )}
                          >
                            <span>{col.header}</span>
                            {isSorted ? (
                              sortState.dir === "asc" ? (
                                <ArrowUp className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                              ) : (
                                <ArrowDown className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                              )
                            ) : (
                              <ArrowUpDown
                                className="h-3.5 w-3.5 opacity-60"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                  {hasActionsCol && (
                    <th
                      scope="col"
                      className="w-12 px-4 py-2.5 text-end text-[13px] font-medium text-[var(--text-muted)]"
                    >
                      <span className="sr-only">{pick("Actions", "کارروائیاں")}</span>
                    </th>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--border)]">
                {sortedRows.map((row) => {
                  const actions = rowActions ? rowActions(row) : [];
                  return (
                    <tr
                      key={getRowKey(row)}
                      onClick={
                        onRowClick
                          ? (e) => {
                              const target = e.target as HTMLElement | null;
                              if (
                                target?.closest(
                                  "a, button, input, select, textarea, [role='menu'], [role='menuitem']"
                                )
                              ) {
                                return;
                              }
                              onRowClick(row);
                            }
                          : undefined
                      }
                      className={cn(
                        rowHeightClass,
                        "transition-colors duration-150 hover:bg-[var(--surface-tint)]",
                        onRowClick && "cursor-pointer"
                      )}
                    >
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={cn(
                            "px-4 py-2.5 text-sm text-[var(--text)]",
                            col.align === "right"
                              ? "text-end tabular-nums"
                              : "text-start",
                            col.className
                          )}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                      {hasActionsCol && (
                        <td className="px-4 py-2.5 text-end">
                          {actions.length > 0 && (
                            <ActionMenu
                              ariaLabel={pick("Row actions", "قطار کی کارروائیاں")}
                              items={actions}
                              trigger={(props) => (
                                <button
                                  type="button"
                                  aria-label={pick("Open row actions", "کارروائیاں کھولیں")}
                                  {...props}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                                >
                                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                                </button>
                              )}
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination && pagination.totalCount > pagination.pageSize && (
            <Pagination
              page={pagination.page}
              pageSize={pagination.pageSize}
              totalCount={pagination.totalCount}
              onPageChange={pagination.onPageChange}
              itemLabel={pagination.itemLabel}
            />
          )}
        </>
      )}
    </div>
  );
}
