"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { FolderTree, Plus, Search } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  createCategoryRpc,
  fetchAdminCategories,
  updateCategoryRpc,
} from "@/lib/admin/queries";
import type { AdminCategoryRow } from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import type { MenuItem } from "@/components/ui/popover";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";

export default function AdminCategoriesPage() {
  const { toast } = useToast();
  const [categories, setCategories] = useState<AdminCategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const [newName, setNewName] = useState("");
  const [newParentId, setNewParentId] = useState<string>("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [renameTarget, setRenameTarget] = useState<AdminCategoryRow | null>(
    null
  );
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingRename, setSavingRename] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const rows = await fetchAdminCategories(supabase);
      setCategories(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load categories."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCategories();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCategories]);

  async function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setCreateError("Category name must be between 2 and 60 characters.");
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const supabase = createClient();
      const parentId = newParentId ? Number(newParentId) : null;
      await createCategoryRpc(supabase, trimmed, parentId);
      setNewName("");
      setNewParentId("");
      setCreateOpen(false);
      toast({ title: `Created category "${trimmed}"`, tone: "success" });
      await loadCategories();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Failed to create category."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(category: AdminCategoryRow) {
    try {
      const supabase = createClient();
      const nextActive = !category.is_active;
      await updateCategoryRpc(supabase, category.id, category.name, nextActive);
      toast({
        title: `${nextActive ? "Activated" : "Deactivated"} "${category.name}"`,
        tone: "success",
      });
      await loadCategories();
    } catch (err) {
      toast({
        title: "Could not update category",
        description:
          err instanceof Error
            ? err.message
            : "Failed to update category state.",
        tone: "error",
      });
    }
  }

  async function handleConfirmRename() {
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setRenameError("Category name must be between 2 and 60 characters.");
      return;
    }

    setSavingRename(true);
    setRenameError(null);
    try {
      const supabase = createClient();
      await updateCategoryRpc(
        supabase,
        renameTarget.id,
        trimmed,
        renameTarget.is_active
      );
      toast({ title: `Renamed category to "${trimmed}"`, tone: "success" });
      setRenameTarget(null);
      await loadCategories();
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : "Could not rename category."
      );
    } finally {
      setSavingRename(false);
    }
  }

  const parentNameMap = new Map<number, string>();
  for (const c of categories) {
    parentNameMap.set(c.id, c.name);
  }
  const filteredCategories = categories.filter((category) =>
    category.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  );

  const columns: DataTableColumn<AdminCategoryRow>[] = [
    {
      key: "id",
      header: "ID",
      render: (cat) => (
        <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
          #{cat.id}
        </span>
      ),
    },
    {
      key: "name",
      header: "Category name",
      sortable: true,
      sortValue: (c) => c.name,
      render: (cat) => (
        <span className="font-medium text-[var(--text)]">{cat.name}</span>
      ),
    },
    {
      key: "parent",
      header: "Parent",
      render: (cat) => (
        <span className="text-[var(--text-muted)]">
          {cat.parent_id
            ? parentNameMap.get(cat.parent_id) ?? `#${cat.parent_id}`
            : "—"}
        </span>
      ),
    },
    {
      key: "jobs",
      header: "Jobs",
      align: "right",
      sortable: true,
      sortValue: (c) => c.job_count,
      render: (cat) => (
        <span className="font-medium tabular-nums">{cat.job_count}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (cat) => (
        <StatusChip status={cat.is_active ? "active" : "inactive"} />
      ),
    },
  ];

  function rowActions(cat: AdminCategoryRow): MenuItem[] {
    return [
      {
        key: "rename",
        label: "Rename",
        onClick: () => {
          setRenameTarget(cat);
          setRenameValue(cat.name);
          setRenameError(null);
        },
      },
      {
        key: "toggle",
        label: cat.is_active ? "Deactivate" : "Activate",
        onClick: () => void handleToggleActive(cat),
      },
    ];
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        titleKey="admin.categories.title"
        description="Create, rename, activate, and deactivate marketplace service categories."
        descriptionKey="admin.categories.description"
        primaryAction={{
          label: "Create category",
          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
          onClick: () => {
            setCreateError(null);
            setNewName("");
            setNewParentId("");
            setCreateOpen(true);
          },
        }}
      />

      <DataTable
        dense
        columns={columns}
        rows={filteredCategories}
        getRowKey={(c) => String(c.id)}
        loading={loading}
        error={error}
        onRetry={() => void loadCategories()}
        rowActions={rowActions}
        hasActiveFilters={search.trim().length > 0}
        onClearFilters={() => setSearch("")}
        emptyState={{
          icon: <FolderTree className="h-6 w-6" />,
          title: "No categories found",
          description: "Create a service category to organize marketplace jobs.",
        }}
        toolbar={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <label htmlFor="category-search" className="sr-only">
                Search categories
              </label>
              <Input
                id="category-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search categories..."
                className="pl-9"
              />
            </div>

            <span className="text-[13px] tabular-nums text-[var(--text-muted)]">
              {filteredCategories.length}{" "}
              {filteredCategories.length === 1 ? "category" : "categories"}
            </span>
          </div>
        }
        renderMobileCard={(cat) => (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text)]">
                {cat.name}
              </span>
              <StatusChip status={cat.is_active ? "active" : "inactive"} />
            </div>
            <p className="text-xs tabular-nums text-[var(--text-muted)]">
              #{cat.id} · {cat.job_count} jobs
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRenameTarget(cat);
                  setRenameValue(cat.name);
                  setRenameError(null);
                }}
              >
                Rename
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleToggleActive(cat)}
              >
                {cat.is_active ? "Deactivate" : "Activate"}
              </Button>
            </div>
          </div>
        )}
      />

      <Dialog
        open={createOpen}
        title="Create category"
        description="Category names must be 2 to 60 characters."
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-category-form"
              loading={creating}
            >
              {creating ? "Creating..." : "Create category"}
            </Button>
          </>
        }
      >
        <form
          id="create-category-form"
          onSubmit={handleCreateCategory}
          className="space-y-4"
        >
          <FormField label="Category name" required>
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="text"
                minLength={2}
                maxLength={60}
                required
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Solar Panel Maintenance"
              />
            )}
          </FormField>

          <FormField label="Parent category">
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
              >
                <option value="">None (top-level)</option>
                {categories.map((category) => (
                  <option key={category.id} value={String(category.id)}>
                    {category.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>

          {createError && <InlineAlert tone="danger">{createError}</InlineAlert>}
        </form>
      </Dialog>

      <Dialog
        open={Boolean(renameTarget)}
        title={renameTarget ? `Rename "${renameTarget.name}"` : "Rename category"}
        description="Category names must be 2 to 60 characters and unique ignoring case."
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button loading={savingRename} onClick={() => void handleConfirmRename()}>
              {savingRename ? "Saving..." : "Save name"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Category name" required>
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="text"
                minLength={2}
                maxLength={60}
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
              />
            )}
          </FormField>

          {renameError && <InlineAlert tone="danger">{renameError}</InlineAlert>}
        </div>
      </Dialog>
    </div>
  );
}
