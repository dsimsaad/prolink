"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/notifications/actions";
import {
  isHiddenNotificationType,
  isMissingTargetRoleColumnError,
} from "@/lib/notifications/role-filter";
import { usePortalViewer } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { NotificationRow } from "@/components/ui/notification-row";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";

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
  const portalViewer = usePortalViewer();
  const { toast } = useToast();
  const { t, pick } = useLanguage();
  const activeUserId = viewerId || portalViewer.userId;
  const [rawItems, setRawItems] =
    useState<CustomerNotificationItem[]>(initialItems);
  const [localReadMap, setLocalReadMap] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!activeUserId || portalViewer.notificationsVersion === 0) return;
    let active = true;
    const supabase = createClient();

    const refreshNotifications = async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, user_id, type, target_role, payload, read_at, created_at")
        .eq("user_id", activeUserId)
        .neq("type", "review_received")
        .neq("type", "review")
        .order("created_at", { ascending: false })
        .limit(100);

      if (!active) return;

      if (!error && Array.isArray(data)) {
        setRawItems(
          data
            .map((n) => ({
              id: String(n.id),
              user_id: String(n.user_id),
              type: String(n.type),
              target_role:
                n.target_role === "customer" || n.target_role === "professional"
                  ? n.target_role
                  : null,
              payload:
                n.payload && typeof n.payload === "object"
                  ? (n.payload as Record<string, unknown>)
                  : {},
              read_at: n.read_at ? String(n.read_at) : null,
              created_at: String(n.created_at),
            }))
            .filter((n) => !isHiddenNotificationType(n.type))
        );
        return;
      }

      if (isMissingTargetRoleColumnError(error)) {
        const fallback = await supabase
          .from("notifications")
          .select("id, user_id, type, payload, read_at, created_at")
          .eq("user_id", activeUserId)
          .neq("type", "review_received")
          .neq("type", "review")
          .order("created_at", { ascending: false })
          .limit(100);

        if (!active || fallback.error || !Array.isArray(fallback.data)) return;
        setRawItems(
          fallback.data
            .map((n) => ({
              id: String(n.id),
              user_id: String(n.user_id),
              type: String(n.type),
              target_role: null,
              payload:
                n.payload && typeof n.payload === "object"
                  ? (n.payload as Record<string, unknown>)
                  : {},
              read_at: n.read_at ? String(n.read_at) : null,
              created_at: String(n.created_at),
            }))
            .filter((n) => !isHiddenNotificationType(n.type))
        );
      }
    };

    const timer = setTimeout(() => {
      void refreshNotifications();
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activeUserId, portalViewer.notificationsVersion]);

  const items = useMemo(() => {
    const markedAllMs = portalViewer.markedAllReadAt
      ? Date.parse(portalViewer.markedAllReadAt)
      : Number.NaN;

    return rawItems
      .filter((n) => !isHiddenNotificationType(n.type))
      .map((n) => {
      if (n.read_at) return n;
      const localAt = localReadMap[n.id];
      if (localAt) return { ...n, read_at: localAt };
      const ctxAt = portalViewer.markedReadMap[n.id];
      if (ctxAt) return { ...n, read_at: ctxAt };
      if (
        portalViewer.markedAllReadAt &&
        Number.isFinite(markedAllMs) &&
        Date.parse(n.created_at) <= markedAllMs
      ) {
        return { ...n, read_at: portalViewer.markedAllReadAt };
      }
      return n;
    });
  }, [
    rawItems,
    localReadMap,
    portalViewer.markedReadMap,
    portalViewer.markedAllReadAt,
  ]);

  const unreadCount = items.filter((i) => !i.read_at).length;
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = items.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  async function markOneAsRead(notificationId: string) {
    if (!activeUserId) return;

    if (!onUnreadChange && activeUserId === portalViewer.userId) {
      const nowIso = new Date().toISOString();
      const prevRaw = rawItems;
      const prevLocal = localReadMap;
      setRawItems((prev) =>
        prev.map((n) =>
          n.id === notificationId && !n.read_at ? { ...n, read_at: nowIso } : n
        )
      );
      setLocalReadMap((prev) => ({ ...prev, [notificationId]: nowIso }));
      try {
        await portalViewer.markNotificationRead(notificationId);
      } catch {
        setRawItems(prevRaw);
        setLocalReadMap(prevLocal);
      }
      return;
    }

    const nowIso = new Date().toISOString();
    const prevRaw = rawItems;
    const prevLocal = localReadMap;
    setBusyId(notificationId);
    setRawItems((prev) =>
      prev.map((n) =>
        n.id === notificationId && !n.read_at ? { ...n, read_at: nowIso } : n
      )
    );
    setLocalReadMap((prev) => ({ ...prev, [notificationId]: nowIso }));

    const result = await markNotificationReadAction(
      activeUserId,
      notificationId
    );

    if (!result.ok) {
      setRawItems(prevRaw);
      setLocalReadMap(prevLocal);
      toast({
        title: "Could not mark notification as read",
        description: result.error,
        tone: "error",
      });
    } else {
      setRawItems((prev) =>
        prev.map((n) =>
          n.id === notificationId ? { ...n, read_at: result.readAt } : n
        )
      );
      setLocalReadMap((prev) => ({ ...prev, [notificationId]: result.readAt }));
      if (onUnreadChange) {
        onUnreadChange();
      }
    }
    setBusyId(null);
  }

  async function markAllAsRead() {
    if (unreadCount === 0 || !activeUserId) return;
    setBusyId("all");

    if (!onUnreadChange && activeUserId === portalViewer.userId) {
      await portalViewer.markAllNotificationsRead({ force: true });
      setBusyId(null);
      return;
    }

    const nowIso = new Date().toISOString();
    const prevRaw = rawItems;
    setRawItems((prev) =>
      prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso }))
    );

    const result = await markAllNotificationsReadAction(activeUserId);

    if (!result.ok) {
      setRawItems(prevRaw);
      toast({
        title: "Could not mark all notifications as read",
        description: result.error,
        tone: "error",
      });
    } else {
      setRawItems((prev) =>
        prev.map((n) => (n.read_at ? n : { ...n, read_at: result.readAt }))
      );
      if (onUnreadChange) {
        onUnreadChange();
      }
      toast({ title: "All notifications marked as read", tone: "success" });
    }
    setBusyId(null);
  }

  const isMarkingAll =
    busyId === "all" || portalViewer.markingAllNotificationsRead;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3.5">
        <span className="text-sm font-medium text-[var(--text-muted)]">
          {unreadCount === 0
            ? pick("All notifications read", "تمام نوٹیفکیشنز پڑھے جا چکے ہیں")
            : pick(
                `${unreadCount} unread ${
                  unreadCount === 1 ? "notification" : "notifications"
                }`,
                `${unreadCount} غیر پڑھے نوٹیفکیشنز`
              )}
        </span>

        <Button
          variant="secondary"
          size="sm"
          loading={isMarkingAll}
          disabled={unreadCount === 0 || (busyId !== null && busyId !== "all")}
          onClick={() => void markAllAsRead()}
          icon={<CheckCheck className="h-4 w-4" aria-hidden="true" />}
        >
          {t("shell.markAllRead")}
        </Button>
      </Card>

      <Card padding="none">
        {pageItems.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-6 w-6" />}
            title={t("customer.notifications.emptyTitle")}
            description={t("customer.notifications.emptyDesc")}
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
                itemLabel={pick("notifications", "نوٹیفکیشنز")}
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}
