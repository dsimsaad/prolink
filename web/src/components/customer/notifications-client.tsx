"use client";

import { useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import { useCustomerViewer } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { NotificationRow } from "@/components/ui/notification-row";
import { useToast } from "@/components/ui/toast";

const PAGE_SIZE = 20;

export function NotificationsClient({
  initialItems,
  mode = "customer",
  viewerId,
  onUnreadChange,
}: {
  initialItems: CustomerNotificationItem[];
  mode?: "customer" | "professional";
  viewerId?: string;
  onUnreadChange?: () => void;
}) {
  const customerViewer = useCustomerViewer();
  const { toast } = useToast();
  const activeUserId = viewerId || customerViewer.customerId;
  const notifyHeader = onUnreadChange || customerViewer.refreshHeaderCounts;
  const [items, setItems] = useState<CustomerNotificationItem[]>(initialItems);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  const unreadCount = items.filter((i) => !i.read_at).length;
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = items.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  async function markOneAsRead(notificationId: string) {
    setBusyId(notificationId);
    const nowIso = new Date().toISOString();
    const supabase = createClient();

    const { error } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("id", notificationId)
      .eq("user_id", activeUserId);

    if (error) {
      toast({
        title: "Could not mark notification as read",
        description: error.message,
        tone: "error",
      });
    } else {
      setItems((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read_at: nowIso } : n))
      );
      notifyHeader();
    }
    setBusyId(null);
  }

  async function markAllAsRead() {
    if (unreadCount === 0) return;
    setBusyId("all");
    const nowIso = new Date().toISOString();
    const supabase = createClient();

    const { error } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("user_id", activeUserId)
      .is("read_at", null);

    if (error) {
      toast({
        title: "Could not mark all notifications as read",
        description: error.message,
        tone: "error",
      });
    } else {
      setItems((prev) =>
        prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso }))
      );
      notifyHeader();
      toast({ title: "All notifications marked as read", tone: "success" });
    }
    setBusyId(null);
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3.5">
        <span className="text-sm font-medium text-[var(--text-muted)]">
          {unreadCount === 0
            ? "All notifications read"
            : `${unreadCount} unread ${
                unreadCount === 1 ? "notification" : "notifications"
              }`}
        </span>

        <Button
          variant="secondary"
          size="sm"
          loading={busyId === "all"}
          disabled={unreadCount === 0 || (busyId !== null && busyId !== "all")}
          onClick={() => void markAllAsRead()}
          icon={<CheckCheck className="h-4 w-4" aria-hidden="true" />}
        >
          Mark all as read
        </Button>
      </Card>

      <Card padding="none">
        {pageItems.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-6 w-6" />}
            title="No notifications yet"
            description="Alerts appear here when offers arrive or when the status of a job changes."
          />
        ) : (
          <>
            <div className="divide-y divide-[var(--border)]">
              {pageItems.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  mode={mode}
                  busy={busyId === item.id}
                  onMarkRead={(id) => void markOneAsRead(id)}
                />
              ))}
            </div>

            {items.length > PAGE_SIZE && (
              <Pagination
                page={safePage}
                pageSize={PAGE_SIZE}
                totalCount={items.length}
                onPageChange={setPage}
                itemLabel="notifications"
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}
