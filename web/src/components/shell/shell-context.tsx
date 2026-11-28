"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createClient } from "@/utils/supabase/client";
import type { ProfessionalState } from "@/utils/professional";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import type { PortalId } from "@/components/shell/portal-config";
import { useToast } from "@/components/ui/toast";

export interface PortalViewerContextValue {
  portal: PortalId;
  userId: string;
  name: string;
  email: string;
  role: "user" | "admin";
  professionalState: ProfessionalState;
  reviewNote: string | null;
  availability: ProfessionalAvailability;
  savingAvailability: boolean;
  setAvailabilityState: (next: ProfessionalAvailability) => void;
  updateAvailability: (next: ProfessionalAvailability) => Promise<void>;
  unreadNotifications: number;
  recentNotifications: CustomerNotificationItem[];
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  refreshViewer: () => void;
  mobileDrawerOpen: boolean;
  setMobileDrawerOpen: (next: boolean) => void;
}

const PortalViewerContext = createContext<PortalViewerContextValue>({
  portal: "customer",
  userId: "",
  name: "User",
  email: "",
  role: "user",
  professionalState: "none",
  reviewNote: null,
  availability: "available",
  savingAvailability: false,
  setAvailabilityState: () => {},
  updateAvailability: async () => {},
  unreadNotifications: 0,
  recentNotifications: [],
  markNotificationRead: async () => {},
  markAllNotificationsRead: async () => {},
  refreshViewer: () => {},
  mobileDrawerOpen: false,
  setMobileDrawerOpen: () => {},
});

export function usePortalViewer(): PortalViewerContextValue {
  return useContext(PortalViewerContext);
}

export function useCustomerViewer() {
  const ctx = usePortalViewer();
  return {
    customerId: ctx.userId,
    customerName: ctx.name,
    customerEmail: ctx.email,
    role: "user" as const,
    professionalState: ctx.professionalState,
    reviewNote: ctx.reviewNote,
    unreadNotifications: ctx.unreadNotifications,
    refreshHeaderCounts: ctx.refreshViewer,
  };
}

export function useProViewer() {
  const ctx = usePortalViewer();
  return {
    professionalId: ctx.userId,
    professionalName: ctx.name,
    professionalEmail: ctx.email,
    availability: ctx.availability,
    unreadNotifications: ctx.unreadNotifications,
    setAvailabilityState: ctx.setAvailabilityState,
    refreshHeaderCounts: ctx.refreshViewer,
  };
}

export function useAdminViewer() {
  const ctx = usePortalViewer();
  return {
    adminId: ctx.userId,
    adminName: ctx.name,
    adminEmail: ctx.email,
    refreshProfile: ctx.refreshViewer,
  };
}

export function PortalViewerProvider({
  portal,
  userId,
  initialName,
  email,
  role,
  professionalState = "none",
  reviewNote = null,
  initialAvailability = "available",
  initialUnreadNotifications = 0,
  children,
}: {
  portal: PortalId;
  userId: string;
  initialName: string;
  email: string;
  role: "user" | "admin";
  professionalState?: ProfessionalState;
  reviewNote?: string | null;
  initialAvailability?: ProfessionalAvailability;
  initialUnreadNotifications?: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [name, setName] = useState(initialName);
  const [availability, setAvailability] =
    useState<ProfessionalAvailability>(initialAvailability);
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadNotifications);
  const [recentNotifications, setRecentNotifications] = useState<
    CustomerNotificationItem[]
  >([]);
  const [refreshTick, setRefreshTick] = useState(0);

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const refreshViewer = useCallback(() => {
    setRefreshTick((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const supabase = createClient();

    const loadHeaderData = async () => {
      const [profileRes, unreadRes, recentRes, proRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("read_at", null),
        supabase
          .from("notifications")
          .select("id, user_id, type, payload, read_at, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(5),
        portal === "professional"
          ? supabase
              .from("professional_profiles")
              .select("availability")
              .eq("profile_id", userId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      if (!active) return;
      if (profileRes.data?.full_name) {
        setName(String(profileRes.data.full_name));
      }
      if (typeof unreadRes.count === "number") {
        setUnreadCount(unreadRes.count);
      }
      if (Array.isArray(recentRes.data)) {
        setRecentNotifications(
          recentRes.data.map((n) => ({
            id: String(n.id),
            user_id: String(n.user_id),
            type: String(n.type),
            payload:
              n.payload && typeof n.payload === "object"
                ? (n.payload as Record<string, unknown>)
                : {},
            read_at: n.read_at ? String(n.read_at) : null,
            created_at: String(n.created_at),
          }))
        );
      }
      if (proRes.data && typeof proRes.data === "object" && "availability" in proRes.data) {
        const raw = String(proRes.data.availability);
        if (raw === "available" || raw === "busy" || raw === "offline") {
          setAvailability(raw);
        }
      }
    };

    const timer = setTimeout(() => {
      void loadHeaderData();
    }, 0);

    const channel = supabase
      .channel(`portal-notifications-${portal}-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void loadHeaderData();
        }
      )
      .subscribe();

    return () => {
      active = false;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [portal, userId, refreshTick]);

  const updateAvailability = useCallback(
    async (next: ProfessionalAvailability) => {
      if (next === availability || savingAvailability) return;
      const prev = availability;
      setAvailability(next);
      setSavingAvailability(true);

      const supabase = createClient();
      const { error } = await supabase
        .from("professional_profiles")
        .update({ availability: next })
        .eq("profile_id", userId);

      setSavingAvailability(false);
      if (error) {
        setAvailability(prev);
        toast({
          title: "Could not update availability",
          description: error.message,
          tone: "error",
        });
        return;
      }
      toast({
        title: `Availability set to ${next}`,
        tone: "success",
      });
      router.refresh();
    },
    [availability, savingAvailability, userId, toast, router]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      const nowIso = new Date().toISOString();
      const supabase = createClient();
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: nowIso })
        .eq("id", id)
        .eq("user_id", userId);

      if (!error) {
        setRecentNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, read_at: nowIso } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    },
    [userId]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (unreadCount === 0) return;
    const nowIso = new Date().toISOString();
    const supabase = createClient();
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("user_id", userId)
      .is("read_at", null);

    if (!error) {
      setRecentNotifications((prev) =>
        prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso }))
      );
      setUnreadCount(0);
    }
  }, [unreadCount, userId]);

  return (
    <PortalViewerContext.Provider
      value={{
        portal,
        userId,
        name,
        email,
        role,
        professionalState,
        reviewNote,
        availability,
        savingAvailability,
        setAvailabilityState: setAvailability,
        updateAvailability,
        unreadNotifications: unreadCount,
        recentNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        refreshViewer,
        mobileDrawerOpen,
        setMobileDrawerOpen,
      }}
    >
      {children}
    </PortalViewerContext.Provider>
  );
}
