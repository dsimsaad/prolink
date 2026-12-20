"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Megaphone, Search, Users, X } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fetchAdminUsers, setUserSuspendedRpc } from "@/lib/admin/queries";
import { searchAdminUsers, suggestAdminUsers } from "@/lib/api/admin";
import type { AdminUserRow, UserSuggestionDto } from "@/lib/admin/types";
import { SendAnnouncementDialog } from "@/components/admin/announcement-dialog";
import { useAdminViewer } from "@/components/shell/shell-context";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  useDebouncedValue,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Textarea } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import type { MenuItem } from "@/components/ui/popover";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";

export default function AdminUsersPage() {
  const { adminId } = useAdminViewer();
  const { toast } = useToast();

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);

  const [suggestions, setSuggestions] = useState<UserSuggestionDto[]>([]);
  const [filterIds, setFilterIds] = useState<string[] | null>(null);
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogTarget, setDialogTarget] = useState<{
    user: AdminUserRow;
    suspend: boolean;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const skipNextSearchQueryRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const trimmed = debouncedQuery.trim();
    if (
      skipNextSearchQueryRef.current !== null &&
      trimmed === skipNextSearchQueryRef.current
    ) {
      skipNextSearchQueryRef.current = null;
      return;
    }
    const timer = setTimeout(() => {
      if (!trimmed) {
        if (!active) return;
        setSuggestions([]);
        setFilterIds(null);
        return;
      }

      void Promise.all([
        suggestAdminUsers(trimmed, 8),
        searchAdminUsers(trimmed),
      ])
        .then(([sugItems, searchItems]) => {
          if (!active) return;
          setSuggestions(sugItems);
          const ids = Array.from(
            new Set([
              ...searchItems.map((s) => s.id),
              ...sugItems.map((s) => s.id),
            ])
          );
          setFilterIds(ids);
          setPage(1);
        })
        .catch(() => {
          if (!active) return;
          setSuggestions([]);
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [debouncedQuery]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const result = await fetchAdminUsers(supabase, {
        page,
        pageSize: 20,
        filterIds,
      });
      setRows(result.rows);
      setTotalCount(result.totalCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load user profiles."
      );
    } finally {
      setLoading(false);
    }
  }, [page, filterIds]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  async function handleFullSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setFilterIds(null);
      setSuggestions([]);
      setPage(1);
      return;
    }
    try {
      const hits = await searchAdminUsers(trimmed);
      setFilterIds(hits.map((h) => h.id));
      setSuggestions([]);
      setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "User search failed.");
    }
  }

  function clearSearch() {
    setQuery("");
    setFilterIds(null);
    setSuggestions([]);
    setPage(1);
  }

  async function handleConfirmSuspension() {
    if (!dialogTarget) return;
    const trimmedReason = reason.trim();

    setSubmitting(true);
    setDialogError(null);
    try {
      const supabase = createClient();
      await setUserSuspendedRpc(
        supabase,
        dialogTarget.user.id,
        dialogTarget.suspend,
        trimmedReason ||
          (dialogTarget.suspend
            ? "Account suspended by administrator."
            : "Account unsuspended by administrator.")
      );
      toast({
        title: dialogTarget.suspend ? "User suspended" : "User unsuspended",
        description: dialogTarget.user.full_name,
        tone: "success",
      });
      setDialogTarget(null);
      await loadUsers();
    } catch (err) {
      setDialogError(
        err instanceof Error
          ? err.message
          : "Could not update user suspension state."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const columns: DataTableColumn<AdminUserRow>[] = [
    {
      key: "name",
      header: "Name",
      render: (user) => (
        <div className="min-w-0">
          <div className="font-medium text-[var(--text)]">{user.full_name}</div>
          <div className="text-xs text-[var(--text-muted)]">
            {user.email ?? "Email unavailable"}
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (user) => <StatusChip status={user.role} />,
    },
    {
      key: "status",
      header: "Status",
      render: (user) =>
        user.is_suspended ? (
          <div className="space-y-0.5">
            <StatusChip status="suspended" />
            {user.suspended_reason && (
              <p className="max-w-xs text-xs text-[var(--danger)]">
                {user.suspended_reason}
              </p>
            )}
          </div>
        ) : (
          <StatusChip status="active" />
        ),
    },
    {
      key: "joined",
      header: "Joined",
      render: (user) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {new Date(user.created_at).toLocaleDateString()}
        </span>
      ),
    },
  ];

  function rowActions(user: AdminUserRow): MenuItem[] {
    const isSelfOrAdmin = user.id === adminId || user.role === "admin";
    if (isSelfOrAdmin) return [];
    return [
      user.is_suspended
        ? {
            key: "unsuspend",
            label: "Unsuspend user",
            onClick: () => {
              setDialogTarget({ user, suspend: false });
              setReason("");
              setDialogError(null);
            },
          }
        : {
            key: "suspend",
            label: "Suspend user",
            tone: "destructive",
            onClick: () => {
              setDialogTarget({ user, suspend: true });
              setReason("");
              setDialogError(null);
            },
          },
    ];
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        titleKey="admin.users.title"
        primaryAction={{
          label: "Send announcement",
          labelKey: "admin.overview.sendAnnouncement",
          icon: <Megaphone className="h-4 w-4" aria-hidden="true" />,
          onClick: () => setAnnouncementOpen(true),
        }}
      />

      <DataTable
        dense
        columns={columns}
        rows={rows}
        getRowKey={(u) => u.id}
        loading={loading}
        error={error}
        onRetry={() => void loadUsers()}
        rowActions={rowActions}
        hasActiveFilters={Boolean(filterIds !== null || query.trim())}
        onClearFilters={clearSearch}
        emptyState={{
          icon: <Users className="h-6 w-6" />,
          title: "No users found",
          description: "Registered users will appear in this directory.",
        }}
        toolbar={
          <form
            onSubmit={handleFullSearchSubmit}
            className="space-y-2.5"
            role="search"
            aria-label="Search users"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 max-w-md">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <label htmlFor="admin-user-search" className="sr-only">
                  Search users by name
                </label>
                <Input
                  id="admin-user-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search users by name"
                  className="pl-9 pr-8"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={clearSearch}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <Button type="submit" variant="secondary" size="sm">
                Search
              </Button>
            </div>

            {suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="User prefix suggestions"
                className="flex flex-wrap items-center gap-1.5 text-xs"
              >
                <span className="text-[var(--text-muted)]">Suggestions:</span>
                {suggestions.map((sug) => (
                  <button
                    key={sug.id}
                    type="button"
                    onClick={() => {
                      skipNextSearchQueryRef.current = sug.displayName.trim();
                      setQuery(sug.displayName);
                      setFilterIds([sug.id]);
                      setSuggestions([]);
                      setPage(1);
                    }}
                    className="rounded-full border border-[var(--border)] bg-[var(--primary-soft)] px-3 py-1 font-medium text-[var(--primary)] hover:bg-[var(--surface-muted)]"
                  >
                    {sug.displayName}
                  </button>
                ))}
              </div>
            )}
          </form>
        }
        renderMobileCard={(user) => {
          const isSelfOrAdmin = user.id === adminId || user.role === "admin";
          return (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--text)]">
                  {user.full_name}
                </span>
                <div className="flex items-center gap-1.5">
                  <StatusChip status={user.role} />
                  <StatusChip
                    status={user.is_suspended ? "suspended" : "active"}
                  />
                </div>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {user.email ?? "Email unavailable"} · Joined{" "}
                {new Date(user.created_at).toLocaleDateString()}
              </p>
              {!isSelfOrAdmin && (
                <div>
                  <Button
                    variant={user.is_suspended ? "secondary" : "destructive"}
                    size="sm"
                    onClick={() => {
                      setDialogTarget({ user, suspend: !user.is_suspended });
                      setReason("");
                      setDialogError(null);
                    }}
                  >
                    {user.is_suspended ? "Unsuspend" : "Suspend"}
                  </Button>
                </div>
              )}
            </div>
          );
        }}
        pagination={{
          page,
          pageSize: 20,
          totalCount,
          onPageChange: setPage,
          itemLabel: "users",
        }}
      />

      <Dialog
        open={Boolean(dialogTarget)}
        title={
          dialogTarget
            ? `${dialogTarget.suspend ? "Suspend" : "Unsuspend"} ${
                dialogTarget.user.full_name
              }`
            : "Account suspension"
        }
        description={
          dialogTarget?.suspend
            ? "Suspending immediately blocks sign-in and hides approved professional privileges."
            : "Restore this user's normal access to the platform."
        }
        onClose={() => setDialogTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={dialogTarget?.suspend ? "destructive" : "primary"}
              loading={submitting}
              onClick={() => void handleConfirmSuspension()}
            >
              {submitting
                ? "Saving..."
                : dialogTarget?.suspend
                  ? "Confirm suspend"
                  : "Confirm unsuspend"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Reason">
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  dialogTarget?.suspend
                    ? "Add a suspension note"
                    : "Add a note for unsuspending"
                }
              />
            )}
          </FormField>

          {dialogError && <InlineAlert tone="danger">{dialogError}</InlineAlert>}
        </div>
      </Dialog>

      <SendAnnouncementDialog
        open={announcementOpen}
        onClose={() => setAnnouncementOpen(false)}
      />
    </div>
  );
}
