"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollText } from "lucide-react";
import { getAdminAuditLog, getAdminAuditSummary } from "@/lib/api/admin";
import type {
  AuditLogItemDto,
  DailyAuditCountDto,
} from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { BarChart } from "@/components/ui/bar-chart";
import { Card, CardHeader } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/form-controls";
import { StatusChip } from "@/components/ui/status-chip";

export default function AdminAuditPage() {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AuditLogItemDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [dailySummary, setDailySummary] = useState<DailyAuditCountDto[]>([]);
  const [totalInPeriod, setTotalInPeriod] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getAdminAuditSummary(14)
      .then((summaryRes) => {
        if (!active) return;
        setDailySummary(summaryRes.dailyCounts);
        setTotalInPeriod(summaryRes.totalInPeriod);
      })
      .catch(() => {
        // Summary chart falls back gracefully if Engine summary fails
      });
    return () => {
      active = false;
    };
  }, []);

  const loadAuditData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pageRes = await getAdminAuditLog({
        from: fromDate ? `${fromDate}T00:00:00Z` : undefined,
        to: toDate ? `${toDate}T23:59:59Z` : undefined,
        page,
        pageSize: 20,
      });
      setItems(pageRes.items);
      setTotalCount(pageRes.totalCount);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load audit log from the Engine API."
      );
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAuditData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAuditData]);

  const hasActiveFilters = Boolean(fromDate || toDate);

  function clearFilters() {
    setFromDate("");
    setToDate("");
    setPage(1);
  }

  const columns: DataTableColumn<AuditLogItemDto>[] = useMemo(
    () => [
    {
      key: "timestamp",
      header: "Timestamp",
      render: (item) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {new Date(item.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: "admin",
      header: "Administrator",
      render: (item) => (
        <span className="font-medium text-[var(--text)]">{item.adminName}</span>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (item) => <StatusChip status="admin" label={item.action} />,
    },
    {
      key: "target",
      header: "Target",
      render: (item) => (
        <span className="text-xs text-[var(--text)]">
          <strong className="font-medium">{item.targetType}</strong>:{" "}
          <span className="font-mono text-[var(--text-muted)]">
            {item.targetId}
          </span>
        </span>
      ),
    },
    {
      key: "details",
      header: "Details",
      render: (item) => (
        <span className="block max-w-md truncate font-mono text-xs text-[var(--text-muted)]">
          {item.details}
        </span>
      ),
    },
  ],
  []
);

  const chartData = useMemo(
    () =>
      dailySummary.map((d) => ({
        label: d.date.slice(5),
        fullLabel: d.date,
        value: d.count,
      })),
    [dailySummary]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        titleKey="admin.audit.title"
      />

      <Card className="space-y-4">
        <CardHeader
          title="14-day administrative activity"
          description={`${totalInPeriod} total actions recorded over the last 14 days`}
        />

        {chartData.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">
            No summary data available.
          </p>
        ) : (
          <BarChart
            data={chartData}
            ariaLabel="Administrative actions per day over the last 14 days"
            valueLabel="Actions"
          />
        )}
      </Card>

      <DataTable
        dense
        columns={columns}
        rows={items}
        getRowKey={(i) => i.id}
        loading={loading}
        error={error}
        onRetry={() => void loadAuditData()}
        showWakingHint
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
        emptyState={{
          icon: <ScrollText className="h-6 w-6" />,
          title: "No audit entries",
          description: "Administrative actions will appear here as they occur.",
        }}
        toolbar={
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="audit-from-date"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  From date (UTC)
                </label>
                <Input
                  id="audit-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="audit-to-date"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  To date (UTC)
                </label>
                <Input
                  id="audit-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-[13px] font-medium text-[var(--primary)] hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        }
        renderMobileCard={(item) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <StatusChip status="admin" label={item.action} />
              <span className="text-xs tabular-nums text-[var(--text-muted)]">
                {new Date(item.createdAt).toLocaleDateString()}
              </span>
            </div>
            <p className="text-sm font-medium text-[var(--text)]">
              {item.adminName}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {item.targetType}: {item.targetId}
            </p>
            <p className="truncate font-mono text-xs text-[var(--text-muted)]">
              {item.details}
            </p>
          </div>
        )}
        pagination={{
          page,
          pageSize: 20,
          totalCount,
          onPageChange: setPage,
          itemLabel: "entries",
        }}
      />
    </div>
  );
}
