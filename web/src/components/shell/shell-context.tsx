"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createClient } from "@/utils/supabase/client";
import type { ProfessionalState } from "@/utils/professional";
import { normalizeGender, type GenderValue } from "@/utils/gender";
import {
  getMissingCustomerProfileFields,
  isCustomerProfileComplete,
  type CustomerCompletenessProfile,
  type MissingCustomerProfileField,
} from "@/utils/customer-profile";
import { updateUserGender } from "@/lib/api/professional";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/notifications/actions";
import {
  isHiddenNotificationType,
  isMissingTargetRoleColumnError,
  mapNotificationRow,
  resolveNotificationTargetRole,
} from "@/lib/notifications/role-filter";
import {
  createPrivateInboxChannel,
  ensureRealtimeAuth,
  subscribeRealtimeAuthRefresh,
} from "@/lib/chat/realtime";
import {
  emitInboxMessage,
  emitInboxSubscribed,
  type InboxMessageBroadcastPayload,
} from "@/lib/chat/inbox-bus";
import { fetchAdminUnreadSupportCount } from "@/lib/support/queries";
import type { PortalId } from "@/components/shell/portal-config";
import { useToast } from "@/components/ui/toast";
import { useXpStarAnimation } from "@/components/ui/xp-star-popup";
import {
  calculateLevelFromXp,
  XP_REWARDS,
  type XpEventType,
} from "@/lib/levels/xp";
import {
  recordProfessionalLoginDayClient,
  syncProfessionalChallengesClient,
} from "@/lib/levels/challenges-client";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { isSigningOutClient } from "@/lib/auth/client-sign-out";

export interface PortalViewerContextValue {
  portal: PortalId;
  userId: string;
  name: string;
  email: string;
  role: "user" | "admin";
  professionalState: ProfessionalState;
  reviewNote: string | null;
  gender: GenderValue | null;
  setGenderState: (next: GenderValue | null) => void;
  customerProfile: CustomerCompletenessProfile | null;
  setCustomerProfileState: (next: CustomerCompletenessProfile | null) => void;
  isCustomerProfileComplete: boolean;
  missingCustomerFields: MissingCustomerProfileField[];
  updateGender: (next: GenderValue) => Promise<boolean>;
  savingGender: boolean;
  genderModalOpen: boolean;
  setGenderModalOpen: (next: boolean) => void;
  availability: ProfessionalAvailability;
  savingAvailability: boolean;
  setAvailabilityState: (next: ProfessionalAvailability) => void;
  updateAvailability: (next: ProfessionalAvailability) => Promise<void>;
  xp: number;
  level: number;
  syncXpLevel: (nextXp: number, nextLevel?: number) => void;
  unreadNotifications: number;
  unreadMessages: number;
  setUnreadMessages: (next: number) => void;
  refreshUnreadMessages: () => void;
  unreadSupport: number;
  refreshUnreadSupport: () => void;
  openDisputes: number;
  refreshOpenDisputes: () => void;
  recentNotifications: CustomerNotificationItem[];
  ensureRecentNotificationsLoaded: () => void;
  markingAllNotificationsRead: boolean;
  notificationsVersion: number;
  markedAllReadAt: string | null;
  markedReadMap: Record<string, string>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: (options?: { force?: boolean }) => Promise<void>;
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
  gender: null,
  setGenderState: () => {},
  customerProfile: null,
  setCustomerProfileState: () => {},
  isCustomerProfileComplete: false,
  missingCustomerFields: ["gender", "phoneNumber", "address"],
  updateGender: async () => false,
  savingGender: false,
  genderModalOpen: false,
  setGenderModalOpen: () => {},
  availability: "available",
  savingAvailability: false,
  setAvailabilityState: () => {},
  updateAvailability: async () => {},
  xp: 0,
  level: 1,
  syncXpLevel: () => {},
  unreadNotifications: 0,
  unreadMessages: 0,
  setUnreadMessages: () => {},
  refreshUnreadMessages: () => {},
  unreadSupport: 0,
  refreshUnreadSupport: () => {},
  openDisputes: 0,
  refreshOpenDisputes: () => {},
  recentNotifications: [],
  ensureRecentNotificationsLoaded: () => {},
  markingAllNotificationsRead: false,
  notificationsVersion: 0,
  markedAllReadAt: null,
  markedReadMap: {},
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
    gender: ctx.gender,
    setGenderState: ctx.setGenderState,
    customerProfile: ctx.customerProfile,
    setCustomerProfileState: ctx.setCustomerProfileState,
    isCustomerProfileComplete: ctx.isCustomerProfileComplete,
    missingCustomerFields: ctx.missingCustomerFields,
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
    gender: ctx.gender,
    setGenderState: ctx.setGenderState,
    setCustomerProfileState: ctx.setCustomerProfileState,
    openGenderModal: () => ctx.setGenderModalOpen(true),
    availability: ctx.availability,
    xp: ctx.xp,
    level: ctx.level,
    syncXpLevel: ctx.syncXpLevel,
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
    openDisputes: ctx.openDisputes,
    refreshOpenDisputes: ctx.refreshOpenDisputes,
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
  initialGender = null,
  initialCustomerProfile = null,
  initialAvailability = "available",
  initialXp = 0,
  initialLevel = 1,
  initialUnreadNotifications = 0,
  initialOpenDisputes = 0,
  children,
}: {
  portal: PortalId;
  userId: string;
  initialName: string;
  email: string;
  role: "user" | "admin";
  professionalState?: ProfessionalState;
  reviewNote?: string | null;
  initialGender?: GenderValue | null;
  initialCustomerProfile?: CustomerCompletenessProfile | null;
  initialAvailability?: ProfessionalAvailability;
  initialXp?: number;
  initialLevel?: number;
  initialUnreadNotifications?: number;
  initialOpenDisputes?: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useLanguage();
  const triggerXpAnimation = useXpStarAnimation();

  const [name, setName] = useState(initialName);
  const [xpState, setXpState] = useState(() => {
    const safeXp = Math.max(
      0,
      Math.floor(Number.isFinite(initialXp) ? initialXp : 0)
    );
    const safeLevel =
      safeXp > 0
        ? calculateLevelFromXp(safeXp)
        : Math.max(
            1,
            Math.floor(
              Number.isFinite(initialLevel) && initialLevel > 0
                ? initialLevel
                : 1
            )
          );
    return { xp: safeXp, level: safeLevel };
  });
  const xp = xpState.xp;
  const level = xpState.level;
  const initialXpRef = useRef(initialXp);
  useEffect(() => {
    initialXpRef.current = initialXp;
  }, [initialXp]);
  const [prevInitialXpState, setPrevInitialXpState] = useState({
    xp: initialXp,
    level: initialLevel,
  });
  if (
    prevInitialXpState.xp !== initialXp ||
    prevInitialXpState.level !== initialLevel
  ) {
    setPrevInitialXpState({ xp: initialXp, level: initialLevel });
    const safeXp = Math.max(
      0,
      Math.floor(Number.isFinite(initialXp) ? initialXp : 0)
    );
    const safeLevel =
      safeXp > 0
        ? calculateLevelFromXp(safeXp)
        : Math.max(
            1,
            Math.floor(
              Number.isFinite(initialLevel) && initialLevel > 0
                ? initialLevel
                : 1
            )
          );
    setXpState({ xp: safeXp, level: safeLevel });
  }

  const syncXpLevel = useCallback((nextXp: number, nextLevel?: number) => {
    const safeXp = Math.max(0, Math.floor(Number.isFinite(nextXp) ? nextXp : 0));
    const safeLevel =
      safeXp > 0
        ? calculateLevelFromXp(safeXp)
        : Math.max(
            1,
            Math.floor(
              typeof nextLevel === "number" &&
                Number.isFinite(nextLevel) &&
                nextLevel > 0
                ? nextLevel
                : 1
            )
          );
    setXpState((prev) =>
      prev.xp === safeXp && prev.level === safeLevel
        ? prev
        : { xp: safeXp, level: safeLevel }
    );
  }, []);
  const [gender, setGender] = useState<GenderValue | null>(initialGender);
  const [customerProfile, setCustomerProfile] =
    useState<CustomerCompletenessProfile | null>(initialCustomerProfile);
  const [savingGender, setSavingGender] = useState(false);
  const [genderModalOpen, setGenderModalOpen] = useState(false);
  const [availability, setAvailability] =
    useState<ProfessionalAvailability>(initialAvailability);
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadNotifications);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadSupport, setUnreadSupport] = useState(0);
  const [openDisputes, setOpenDisputes] = useState(initialOpenDisputes);
  const [recentNotifications, setRecentNotifications] = useState<
    CustomerNotificationItem[]
  >([]);
  const recentLoadedRef = useRef(false);
  const recentLoadingRef = useRef(false);
  const [markingAllNotificationsRead, setMarkingAllNotificationsRead] =
    useState(false);
  const [notificationsVersion, setNotificationsVersion] = useState(0);
  const [markedAllReadAt, setMarkedAllReadAt] = useState<string | null>(null);
  const [markedReadMap, setMarkedReadMap] = useState<Record<string, string>>(
    {}
  );
  const [refreshTick, setRefreshTick] = useState(0);

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const refreshViewer = useCallback(() => {
    setRefreshTick((v) => v + 1);
  }, []);

  const refreshUnreadMessages = useCallback(() => {
    if (!userId || portal === "admin") return;
    void (async () => {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("unread_message_count");
      if (!error && data !== null && data !== undefined) {
        setUnreadMessages(Number(data) || 0);
      }
    })();
  }, [userId, portal]);

  const refreshUnreadSupport = useCallback(() => {
    if (!userId || portal !== "admin") return;
    void (async () => {
      const supabase = createClient();
      const count = await fetchAdminUnreadSupportCount(supabase);
      setUnreadSupport(count);
    })();
  }, [userId, portal]);

  const refreshOpenDisputes = useCallback(() => {
    if (!userId || portal !== "admin") return;
    void (async () => {
      const supabase = createClient();
      const { count, error } = await supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("status", "Disputed");
      if (!error && typeof count === "number") {
        setOpenDisputes(count);
      }
    })();
  }, [userId, portal]);

  useEffect(() => {
    if (portal === "admin" || typeof document === "undefined") return;
    const cleanTitle = document.title.replace(/^\(\d+\)\s+/, "");
    const nextTitle =
      unreadMessages > 0 ? `(${unreadMessages}) ${cleanTitle}` : cleanTitle;
    if (document.title !== nextTitle) {
      document.title = nextTitle;
    }
  }, [portal, unreadMessages]);

  useEffect(() => {
    if (!userId || portal === "admin") return;
    let active = true;
    const supabase = createClient();
    let inboxChannel: ReturnType<typeof createPrivateInboxChannel> | null = null;
    let unreadDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    const loadUnread = async () => {
      if (!active || (typeof document !== "undefined" && document.visibilityState === "hidden")) {
        return;
      }
      const { data, error } = await supabase.rpc("unread_message_count");
      if (active && !error && data !== null && data !== undefined) {
        setUnreadMessages(Number(data) || 0);
      }
    };

    const scheduleLoadUnread = () => {
      if (unreadDebounceTimer) clearTimeout(unreadDebounceTimer);
      unreadDebounceTimer = setTimeout(() => {
        void loadUnread();
      }, 300);
    };

    const stopAuth = subscribeRealtimeAuthRefresh(supabase, () => {
      if (inboxChannel) {
        void supabase.removeChannel(inboxChannel);
        inboxChannel = null;
      }
    });

    const connectInbox = async () => {
      await ensureRealtimeAuth(supabase);
      if (!active) return;
      inboxChannel = createPrivateInboxChannel(supabase, userId);
      inboxChannel
        .on("broadcast", { event: "inbox_message" }, (msg) => {
          if (!active) return;
          const payload = (msg?.payload ?? msg ?? {}) as InboxMessageBroadcastPayload;
          emitInboxMessage(payload);
          scheduleLoadUnread();
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && active) {
            emitInboxSubscribed();
          }
        });
    };

    void loadUnread();
    void connectInbox();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        scheduleLoadUnread();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      stopAuth();
      if (unreadDebounceTimer) clearTimeout(unreadDebounceTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (inboxChannel) {
        void supabase.removeChannel(inboxChannel);
      }
    };
  }, [portal, userId]);

  useEffect(() => {
    if (!userId || portal !== "admin") return;
    let active = true;
    const supabase = createClient();
    let supportChannel: ReturnType<typeof supabase.channel> | null = null;
    let supportDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    let disputesDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    const loadSupportUnread = async () => {
      if (
        !active ||
        (typeof document !== "undefined" &&
          document.visibilityState === "hidden")
      ) {
        return;
      }
      const count = await fetchAdminUnreadSupportCount(supabase);
      if (active) {
        setUnreadSupport(count);
      }
    };

    const loadOpenDisputes = async () => {
      if (
        !active ||
        (typeof document !== "undefined" &&
          document.visibilityState === "hidden")
      ) {
        return;
      }
      const { count, error } = await supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("status", "Disputed");
      if (active && !error && typeof count === "number") {
        setOpenDisputes(count);
      }
    };

    const scheduleLoadSupport = () => {
      if (supportDebounceTimer) clearTimeout(supportDebounceTimer);
      supportDebounceTimer = setTimeout(() => {
        void loadSupportUnread();
      }, 250);
    };

    const scheduleLoadDisputes = () => {
      if (disputesDebounceTimer) clearTimeout(disputesDebounceTimer);
      disputesDebounceTimer = setTimeout(() => {
        void loadOpenDisputes();
      }, 250);
    };

    const stopAuth = subscribeRealtimeAuthRefresh(supabase, () => {
      if (supportChannel) {
        void supabase.removeChannel(supportChannel);
        supportChannel = null;
      }
    });

    const connectSupport = async () => {
      await ensureRealtimeAuth(supabase);
      if (!active) return;
      supportChannel = supabase
        .channel(`admin-support-badge-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "support_messages",
          },
          () => {
            if (active) scheduleLoadSupport();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "support_threads",
          },
          () => {
            if (active) scheduleLoadSupport();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "jobs",
          },
          () => {
            if (active) scheduleLoadDisputes();
          }
        )
        .subscribe();
    };

    void loadSupportUnread();
    void loadOpenDisputes();
    void connectSupport();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        scheduleLoadSupport();
        scheduleLoadDisputes();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      stopAuth();
      if (supportDebounceTimer) clearTimeout(supportDebounceTimer);
      if (disputesDebounceTimer) clearTimeout(disputesDebounceTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (supportChannel) {
        void supabase.removeChannel(supportChannel);
      }
    };
  }, [portal, userId]);

  const ensureRecentNotificationsLoaded = useCallback(() => {
    if (!userId || recentLoadedRef.current || recentLoadingRef.current) return;
    recentLoadingRef.current = true;
    const supabase = createClient();
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("notifications")
          .select("id, user_id, type, target_role, payload, read_at, created_at")
          .eq("user_id", userId)
          .neq("type", "review_received")
          .neq("type", "review")
          .order("created_at", { ascending: false })
          .limit(5);

        if (!error && Array.isArray(data)) {
          recentLoadedRef.current = true;
          setRecentNotifications(
            data
              .map((n) => mapNotificationRow(n, true))
              .filter((n) => !isHiddenNotificationType(n.type))
          );
        } else if (isMissingTargetRoleColumnError(error)) {
          const fallback = await supabase
            .from("notifications")
            .select("id, user_id, type, payload, read_at, created_at")
            .eq("user_id", userId)
            .neq("type", "review_received")
            .neq("type", "review")
            .order("created_at", { ascending: false })
            .limit(5);
          if (!fallback.error && Array.isArray(fallback.data)) {
            recentLoadedRef.current = true;
            setRecentNotifications(
              fallback.data
                .map((n) => mapNotificationRow(n, false))
                .filter((n) => !isHiddenNotificationType(n.type))
            );
          }
        }
      } finally {
        recentLoadingRef.current = false;
      }
    })();
  }, [userId]);

  const [prevPortal, setPrevPortal] = useState<PortalId>(portal);
  if (prevPortal !== portal) {
    setPrevPortal(portal);
    setRecentNotifications([]);
    setUnreadCount(initialUnreadNotifications);
    setMarkedAllReadAt(null);
    setMarkedReadMap({});
  }

  // Reset loaded refs whenever workspace mode (portal) changes
  useEffect(() => {
    recentLoadedRef.current = false;
    recentLoadingRef.current = false;
  }, [portal]);

  // Consolidated manual refresh (only runs when refreshViewer() is explicitly called)
  useEffect(() => {
    if (!userId || refreshTick === 0) return;
    let active = true;
    const supabase = createClient();

    const refreshData = async () => {
      const [profileRes, contactRes, proRes, unreadRes, recentRes] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("full_name, gender, address")
            .eq("id", userId)
            .maybeSingle(),
          portal !== "admin"
            ? supabase
                .from("contact_details")
                .select("phone")
                .eq("profile_id", userId)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          portal !== "admin"
            ? supabase
                .from("professional_profiles")
                .select("residential_address, availability")
                .eq("profile_id", userId)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          supabase
            .from("notifications")
            .select("id", { count: "estimated", head: true })
            .eq("user_id", userId)
            .is("read_at", null)
            .neq("type", "review_received")
            .neq("type", "review"),
          recentLoadedRef.current
            ? supabase
                .from("notifications")
                .select(
                  "id, user_id, type, target_role, payload, read_at, created_at"
                )
                .eq("user_id", userId)
                .neq("type", "review_received")
                .neq("type", "review")
                .order("created_at", { ascending: false })
                .limit(5)
            : Promise.resolve({ data: null, error: null }),
        ]);

      if (!active) return;

      if (profileRes.data) {
        const p = profileRes.data as Record<string, unknown>;
        if (p.full_name) setName(String(p.full_name));
        const dbGender = normalizeGender(p.gender);
        if (dbGender) setGender(dbGender);

        if (portal !== "admin") {
          const dbPhone =
            contactRes.data && typeof contactRes.data.phone === "string"
              ? contactRes.data.phone.trim()
              : "";
          const dbProfileAddress =
            typeof p.address === "string" ? p.address.trim() : "";
          const proObj = proRes.data as Record<string, unknown> | null;
          const dbProAddress =
            proObj && typeof proObj.residential_address === "string"
              ? proObj.residential_address.trim()
              : "";

          setCustomerProfile((prev) => ({
            gender: dbGender ?? prev?.gender ?? null,
            phoneNumber: dbPhone || prev?.phoneNumber || null,
            address: dbProfileAddress || dbProAddress || prev?.address || null,
          }));
        }
      }

      if (typeof unreadRes.count === "number") {
        setUnreadCount(unreadRes.count);
      }
      if (Array.isArray(recentRes.data)) {
        setRecentNotifications(
          recentRes.data
            .map((n) => mapNotificationRow(n, true))
            .filter((n) => !isHiddenNotificationType(n.type))
        );
      } else if (
        recentLoadedRef.current &&
        recentRes.error &&
        isMissingTargetRoleColumnError(recentRes.error)
      ) {
        const fallbackRecent = await supabase
          .from("notifications")
          .select("id, user_id, type, payload, read_at, created_at")
          .eq("user_id", userId)
          .neq("type", "review_received")
          .neq("type", "review")
          .order("created_at", { ascending: false })
          .limit(5);
        if (active && !fallbackRecent.error && Array.isArray(fallbackRecent.data)) {
          setRecentNotifications(
            fallbackRecent.data
              .map((n) => mapNotificationRow(n, false))
              .filter((n) => !isHiddenNotificationType(n.type))
          );
        }
      }
      if (
        proRes.data &&
        typeof proRes.data === "object" &&
        "availability" in proRes.data
      ) {
        const raw = String(
          (proRes.data as { availability?: unknown }).availability
        );
        if (raw === "available" || raw === "busy" || raw === "offline") {
          setAvailability(raw);
        }
      }
    };

    void refreshData();
    return () => {
      active = false;
    };
  }, [portal, userId, refreshTick]);

  // Persistent notifications Realtime subscription (never torn down on refreshTick)
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const supabase = createClient();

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
        (change) => {
          if (!active) return;

          const eventRow = (change.new ?? change.old ?? {}) as Record<
            string,
            unknown
          >;
          const changedType = String(eventRow.type ?? "");
          const changedTargetRole =
            typeof eventRow.target_role === "string"
              ? eventRow.target_role
              : null;
          const changedPayload =
            eventRow.payload && typeof eventRow.payload === "object"
              ? (eventRow.payload as Record<string, unknown>)
              : {};

          if (isHiddenNotificationType(changedType)) {
            return;
          }

          setNotificationsVersion((v) => v + 1);

          if (change.eventType === "INSERT" && change.new) {
            const raw = change.new as Record<string, unknown>;
            const nextItem: CustomerNotificationItem = {
              id: String(raw.id),
              user_id: String(raw.user_id ?? userId),
              type: String(raw.type ?? ""),
              target_role:
                changedTargetRole === "customer" ||
                changedTargetRole === "professional"
                  ? changedTargetRole
                  : null,
              payload:
                raw.payload && typeof raw.payload === "object"
                  ? (raw.payload as Record<string, unknown>)
                  : {},
              read_at: raw.read_at ? String(raw.read_at) : null,
              created_at: String(raw.created_at ?? new Date().toISOString()),
            };
            if (!nextItem.read_at) {
              setUnreadCount((c) => c + 1);
            }
            setRecentNotifications((prev) =>
              [nextItem, ...prev.filter((n) => n.id !== nextItem.id)].slice(0, 5)
            );
          } else if (change.eventType === "UPDATE" && change.new) {
            const raw = change.new as Record<string, unknown>;
            const oldRaw = (change.old ?? {}) as Record<string, unknown>;
            const id = String(raw.id);
            const newReadAt = raw.read_at ? String(raw.read_at) : null;
            const oldHadReadAt =
              "read_at" in oldRaw ? Boolean(oldRaw.read_at) : undefined;
            if (oldHadReadAt === false && newReadAt) {
              setUnreadCount((c) => Math.max(0, c - 1));
            }
            setRecentNotifications((prev) =>
              prev.map((n) => (n.id === id ? { ...n, read_at: newReadAt } : n))
            );
          } else if (change.eventType === "DELETE" && change.old) {
            const oldRaw = change.old as Record<string, unknown>;
            const id = String(oldRaw.id);
            if (!oldRaw.read_at) {
              setUnreadCount((c) => Math.max(0, c - 1));
            }
            setRecentNotifications((prev) => prev.filter((n) => n.id !== id));
          }

          if (
            portal !== "professional" ||
            professionalState !== "approved" ||
            change.eventType !== "INSERT" ||
            !change.new
          ) {
            return;
          }
          const row = change.new as {
            id?: string;
            type?: string;
            payload?: Record<string, unknown>;
          };
          const p =
            row.payload && typeof row.payload === "object" ? row.payload : {};
          if (
            row.type === "job_status_changed" &&
            p.status === "Completed" &&
            resolveNotificationTargetRole({
              type: changedType,
              target_role: changedTargetRole,
              payload: changedPayload,
            }) === "professional"
          ) {
            const jobId = typeof p.job_id === "string" ? p.job_id : String(row.id ?? "");
            const jobTitle = typeof p.title === "string" ? p.title : null;
            if (jobId) {
              triggerXpAnimation({
                eventKey: `job_completed:${jobId}`,
                eventType: "job_completed",
                xpDelta: XP_REWARDS.JOB_COMPLETED,
                jobTitle,
              });
              if (!isSigningOutClient()) router.refresh();
            }
          }
        }
      )
      .subscribe();

    const stopAuth = subscribeRealtimeAuthRefresh(supabase, () => {
      void supabase.removeChannel(channel);
    });

    return () => {
      active = false;
      stopAuth();
      void supabase.removeChannel(channel);
    };
  }, [
    portal,
    professionalState,
    userId,
    triggerXpAnimation,
    router,
  ]);

  // Professional XP & Level live listener + unseen celebration queue
  useEffect(() => {
    if (!userId || portal !== "professional" || professionalState !== "approved") return;
    let active = true;
    const supabase = createClient();

    const markEventSeen = (eventId: string) => {
      void supabase
        .from("professional_xp_events")
        .update({ seen_at: new Date().toISOString() })
        .eq("id", eventId)
        .eq("professional_id", userId);
    };

    const dispatchXpEventRow = (
      row: Record<string, unknown>,
      updateLiveXp: boolean
    ) => {
      const eventId = typeof row.id === "string" ? row.id : "";
      const rawType = String(row.event_type ?? "");
      if (
        rawType !== "job_completed" &&
        rawType !== "review_good" &&
        rawType !== "review_bad" &&
        rawType !== "challenge_completed"
      ) {
        return;
      }
      const eventType = rawType as XpEventType;
      const xpDelta = Number(row.xp_delta ?? 0);
      const xpAfter = Number(row.xp_after ?? 0);
      const levelBefore = Number(row.level_before ?? 1);
      const levelAfter = Number(row.level_after ?? calculateLevelFromXp(xpAfter));
      const rating =
        row.rating !== null && row.rating !== undefined ? Number(row.rating) : null;
      const jobTitle = typeof row.job_title === "string" ? row.job_title : null;
      const jobId = typeof row.job_id === "string" ? row.job_id : null;
      const reviewId = typeof row.review_id === "string" ? row.review_id : null;

      if (updateLiveXp && Number.isFinite(xpAfter)) {
        const safeXp = Math.max(0, xpAfter);
        setXpState({ xp: safeXp, level: calculateLevelFromXp(safeXp) });
      }

      if (xpDelta === 0) {
        if (eventId) markEventSeen(eventId);
        return;
      }

      const eventKey =
        eventType === "job_completed" && jobId
          ? `job_completed:${jobId}`
          : reviewId
            ? `review:${reviewId}`
            : jobId && (eventType === "review_good" || eventType === "review_bad")
              ? `review_job:${jobId}`
              : eventId || `${eventType}:${Date.now()}`;

      triggerXpAnimation({
        eventKey,
        eventType,
        xpDelta,
        xpAfter: Number.isFinite(xpAfter) ? xpAfter : undefined,
        levelBefore: Number.isFinite(levelBefore) ? levelBefore : undefined,
        levelAfter: Number.isFinite(levelAfter) ? levelAfter : undefined,
        rating,
        jobTitle,
        onShown: eventId ? () => markEventSeen(eventId) : undefined,
      });
    };

    const loadXpStateAndUnseen = async () => {
      await recordProfessionalLoginDayClient(userId);
      const syncRes = await syncProfessionalChallengesClient({
        userId,
        currentXp: initialXpRef.current,
      });

      if (!active) return;

      if (syncRes.persistedInDb) {
        const safeXp = Math.max(0, syncRes.xp);
        const safeLevel =
          safeXp > 0
            ? calculateLevelFromXp(safeXp)
            : Math.max(
                1,
                Math.floor(
                  Number.isFinite(syncRes.level) && syncRes.level > 0
                    ? syncRes.level
                    : 1
                )
              );
        setXpState({ xp: safeXp, level: safeLevel });
        for (const item of syncRes.awarded) {
          triggerXpAnimation({
            eventKey: `challenge:${item.challengeKey}:${userId}`,
            eventType: "challenge_completed",
            xpDelta: item.xpDelta,
            xpAfter: item.xpAfter,
            levelBefore: item.levelBefore,
            levelAfter: item.levelAfter,
            jobTitle: item.title,
          });
        }
        if (syncRes.awarded.length > 0 && !isSigningOutClient()) {
          router.refresh();
        }
      }

      const [proXpRes, unseenRes] = await Promise.all([
        syncRes.persistedInDb
          ? Promise.resolve({ data: null, error: null })
          : supabase
              .from("professional_profiles")
              .select("xp, level")
              .eq("profile_id", userId)
              .maybeSingle(),
        supabase
          .from("professional_xp_events")
          .select(
            "id, event_type, xp_delta, xp_after, level_before, level_after, job_id, review_id, rating, job_title, created_at"
          )
          .eq("professional_id", userId)
          .is("seen_at", null)
          .order("created_at", { ascending: true })
          .limit(5),
      ]);

      if (!active) return;

      if (!syncRes.persistedInDb && !proXpRes.error && proXpRes.data) {
        const dbXp = Math.max(0, Number(proXpRes.data.xp ?? 0));
        setXpState((prev) => {
          const nextXp = Math.max(prev.xp, dbXp);
          return { xp: nextXp, level: calculateLevelFromXp(nextXp) };
        });
      }

      if (!unseenRes.error && Array.isArray(unseenRes.data)) {
        for (const ev of unseenRes.data) {
          dispatchXpEventRow(ev as Record<string, unknown>, false);
        }
      }
    };

    const timer = window.setTimeout(() => {
      void loadXpStateAndUnseen();
    }, 150);

    const xpChannel = supabase
      .channel(`pro-xp-events-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "professional_xp_events",
          filter: `professional_id=eq.${userId}`,
        },
        (change) => {
          if (!active || !change.new) return;
          dispatchXpEventRow(change.new as Record<string, unknown>, true);
          router.refresh();
        }
      )
      .subscribe();

    const stopAuth = subscribeRealtimeAuthRefresh(supabase, () => {
      void supabase.removeChannel(xpChannel);
    });

    return () => {
      active = false;
      stopAuth();
      window.clearTimeout(timer);
      void supabase.removeChannel(xpChannel);
    };
  }, [
    portal,
    professionalState,
    userId,
    triggerXpAnimation,
    router,
  ]);

  const updateGender = useCallback(
    async (next: GenderValue): Promise<boolean> => {
      if (savingGender) return false;
      setSavingGender(true);
      try {
        const res = await updateUserGender(next);
        setGender(res.gender);
        setCustomerProfile((prev) =>
          prev
            ? { ...prev, gender: res.gender }
            : { gender: res.gender, phoneNumber: null, address: null }
        );
        toast({
          title: t("gender.savedToast"),
          tone: "success",
        });
        router.refresh();
        return true;
      } catch (err) {
        toast({
          title: t("gender.saveFailed"),
          description:
            err instanceof Error ? err.message : undefined,
          tone: "error",
        });
        return false;
      } finally {
        setSavingGender(false);
      }
    },
    [savingGender, toast, router, t]
  );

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
    },
    [availability, savingAvailability, userId, toast]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!userId || !id) return;
      const nowIso = new Date().toISOString();
      const prevRecent = recentNotifications;
      const prevUnread = unreadCount;
      const prevMarkedMap = markedReadMap;
      const wasUnread = prevRecent.some((n) => n.id === id && !n.read_at);

      // Optimistic update before server round-trip
      setRecentNotifications((prev) =>
        prev.map((n) => (n.id === id && !n.read_at ? { ...n, read_at: nowIso } : n))
      );
      setMarkedReadMap((prev) => ({ ...prev, [id]: nowIso }));
      if (wasUnread || (!recentLoadedRef.current && prevUnread > 0)) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }

      const result = await markNotificationReadAction(userId, id);
      if (!result.ok) {
        // Rollback on failure
        setRecentNotifications(prevRecent);
        setUnreadCount(prevUnread);
        setMarkedReadMap(prevMarkedMap);
        toast({
          title: "Could not mark notification as read",
          description: result.error,
          tone: "error",
        });
        return;
      }

      setRecentNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: result.readAt } : n))
      );
      setMarkedReadMap((prev) => ({ ...prev, [id]: result.readAt }));
      setNotificationsVersion((v) => v + 1);
    },
    [
      userId,
      recentNotifications,
      unreadCount,
      markedReadMap,
      toast,
    ]
  );

  const markAllNotificationsRead = useCallback(
    async (options?: { force?: boolean }) => {
      const hasUnread =
        Boolean(options?.force) ||
        unreadCount > 0 ||
        recentNotifications.some((n) => !n.read_at);
      if (!userId || !hasUnread || markingAllNotificationsRead) return;

      const nowIso = new Date().toISOString();
      const prevRecent = recentNotifications;
      const prevUnread = unreadCount;
      const prevMarkedAllAt = markedAllReadAt;

      setMarkingAllNotificationsRead(true);
      // Optimistic update before server round-trip
      setRecentNotifications((prev) =>
        prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso }))
      );
      setUnreadCount(0);
      setMarkedAllReadAt(nowIso);

      const result = await markAllNotificationsReadAction(userId);
      setMarkingAllNotificationsRead(false);

      if (!result.ok) {
        // Rollback on failure
        setRecentNotifications(prevRecent);
        setUnreadCount(prevUnread);
        setMarkedAllReadAt(prevMarkedAllAt);
        toast({
          title: "Could not mark all notifications as read",
          description: result.error,
          tone: "error",
        });
        return;
      }

      setRecentNotifications((prev) =>
        prev.map((n) => (n.read_at ? n : { ...n, read_at: result.readAt }))
      );
      setMarkedAllReadAt(result.readAt);
      setNotificationsVersion((v) => v + 1);
      toast({ title: "All notifications marked as read", tone: "success" });
    },
    [
      unreadCount,
      recentNotifications,
      userId,
      markingAllNotificationsRead,
      markedAllReadAt,
      toast,
    ]
  );

  const customerProfileComplete = useMemo(
    () => isCustomerProfileComplete(customerProfile),
    [customerProfile]
  );
  const missingCustomerFields = useMemo(
    () => getMissingCustomerProfileFields(customerProfile),
    [customerProfile]
  );

  const contextValue = useMemo<PortalViewerContextValue>(
    () => ({
      portal,
      userId,
      name,
      email,
      role,
      professionalState,
      reviewNote,
      gender,
      setGenderState: setGender,
      customerProfile,
      setCustomerProfileState: setCustomerProfile,
      isCustomerProfileComplete: customerProfileComplete,
      missingCustomerFields,
      updateGender,
      savingGender,
      genderModalOpen,
      setGenderModalOpen,
      availability,
      savingAvailability,
      setAvailabilityState: setAvailability,
      updateAvailability,
      xp,
      level,
      syncXpLevel,
      unreadNotifications: unreadCount,
      unreadMessages,
      setUnreadMessages,
      refreshUnreadMessages,
      unreadSupport,
      refreshUnreadSupport,
      openDisputes,
      refreshOpenDisputes,
      recentNotifications,
      ensureRecentNotificationsLoaded,
      markingAllNotificationsRead,
      notificationsVersion,
      markedAllReadAt,
      markedReadMap,
      markNotificationRead,
      markAllNotificationsRead,
      refreshViewer,
      mobileDrawerOpen,
      setMobileDrawerOpen,
    }),
    [
      portal,
      userId,
      name,
      email,
      role,
      professionalState,
      reviewNote,
      gender,
      customerProfile,
      customerProfileComplete,
      missingCustomerFields,
      updateGender,
      savingGender,
      genderModalOpen,
      availability,
      savingAvailability,
      updateAvailability,
      xp,
      level,
      syncXpLevel,
      unreadCount,
      unreadMessages,
      refreshUnreadMessages,
      unreadSupport,
      refreshUnreadSupport,
      openDisputes,
      refreshOpenDisputes,
      recentNotifications,
      ensureRecentNotificationsLoaded,
      markingAllNotificationsRead,
      notificationsVersion,
      markedAllReadAt,
      markedReadMap,
      markNotificationRead,
      markAllNotificationsRead,
      refreshViewer,
      mobileDrawerOpen,
    ]
  );

  return (
    <PortalViewerContext.Provider value={contextValue}>
      {children}
    </PortalViewerContext.Provider>
  );
}
