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
  createPrivateInboxChannel,
  ensureRealtimeAuth,
  subscribeRealtimeAuthRefresh,
} from "@/lib/chat/realtime";
import type { PortalId } from "@/components/shell/portal-config";
import { useToast } from "@/components/ui/toast";
import { useJobCelebration } from "@/components/ui/job-completed-popup";
import { useLanguage } from "@/lib/i18n/LanguageContext";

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
  unreadNotifications: number;
  unreadMessages: number;
  setUnreadMessages: (next: number) => void;
  refreshUnreadMessages: () => void;
  recentNotifications: CustomerNotificationItem[];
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
  unreadNotifications: 0,
  unreadMessages: 0,
  setUnreadMessages: () => {},
  refreshUnreadMessages: () => {},
  recentNotifications: [],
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
  initialGender = null,
  initialCustomerProfile = null,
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
  initialGender?: GenderValue | null;
  initialCustomerProfile?: CustomerCompletenessProfile | null;
  initialAvailability?: ProfessionalAvailability;
  initialUnreadNotifications?: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useLanguage();
  const celebrateJobCompleted = useJobCelebration();

  const [name, setName] = useState(initialName);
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
  const [recentNotifications, setRecentNotifications] = useState<
    CustomerNotificationItem[]
  >([]);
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

    const loadUnread = async () => {
      const { data, error } = await supabase.rpc("unread_message_count");
      if (active && !error && data !== null && data !== undefined) {
        setUnreadMessages(Number(data) || 0);
      }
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
        .on("broadcast", { event: "inbox_message" }, () => {
          if (active) {
            void loadUnread();
          }
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && active) {
            void loadUnread();
          }
        });
    };

    void loadUnread();
    void connectInbox();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadUnread();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      stopAuth();
      document.removeEventListener("visibilitychange", handleVisibility);
      if (inboxChannel) {
        void supabase.removeChannel(inboxChannel);
      }
    };
  }, [portal, userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const supabase = createClient();

    const loadHeaderData = async () => {
      const [
        profileRes,
        genderRes,
        addressRes,
        contactRes,
        proAddressRes,
        sessionRes,
        unreadRes,
        recentRes,
        proRes,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("profiles")
          .select("gender")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("profiles")
          .select("address")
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
              .select("residential_address")
              .eq("profile_id", userId)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase.auth.getSession(),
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

      const meta =
        (sessionRes.data.session?.user?.user_metadata as
          | Record<string, unknown>
          | undefined) ?? {};
      const dbGender =
        !genderRes.error && genderRes.data
          ? normalizeGender(genderRes.data.gender)
          : null;
      const resolvedGender = dbGender ?? normalizeGender(meta.gender);
      if (resolvedGender) {
        setGender(resolvedGender);
      }

      if (portal !== "admin") {
        const dbPhone =
          !contactRes.error &&
          contactRes.data &&
          typeof contactRes.data.phone === "string"
            ? contactRes.data.phone.trim()
            : "";
        const metaPhone =
          typeof meta.phone === "string" ? meta.phone.trim() : "";

        const dbProfileAddress =
          !addressRes.error &&
          addressRes.data &&
          typeof addressRes.data.address === "string"
            ? addressRes.data.address.trim()
            : "";
        const dbProAddress =
          !proAddressRes.error &&
          proAddressRes.data &&
          typeof proAddressRes.data.residential_address === "string"
            ? proAddressRes.data.residential_address.trim()
            : "";
        const metaAddress =
          typeof meta.address === "string" ? meta.address.trim() : "";

        setCustomerProfile({
          gender: resolvedGender,
          phoneNumber: dbPhone || metaPhone || null,
          address: dbProfileAddress || dbProAddress || metaAddress || null,
        });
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
        (change) => {
          setNotificationsVersion((v) => v + 1);
          void loadHeaderData();
          if (portal !== "professional" || change.eventType !== "INSERT" || !change.new) {
            return;
          }
          const row = change.new as {
            id?: string;
            type?: string;
            payload?: Record<string, unknown>;
          };
          const p =
            row.payload && typeof row.payload === "object" ? row.payload : {};
          if (row.type === "job_status_changed" && p.status === "Completed") {
            const jobId = typeof p.job_id === "string" ? p.job_id : String(row.id ?? "");
            const jobTitle = typeof p.title === "string" ? p.title : undefined;
            if (jobId) {
              celebrateJobCompleted({ jobId, jobTitle, role: "professional" });
            }
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [portal, userId, refreshTick, celebrateJobCompleted]);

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
      router.refresh();
    },
    [availability, savingAvailability, userId, toast, router]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!userId || !id) return;
      const result = await markNotificationReadAction(userId, id);
      if (!result.ok) {
        toast({
          title: "Could not mark notification as read",
          description: result.error,
          tone: "error",
        });
        return;
      }

      const wasUnreadInRecent = recentNotifications.some(
        (n) => n.id === id && !n.read_at
      );
      setRecentNotifications((prev) =>
        prev.map((n) =>
          n.id === id && !n.read_at ? { ...n, read_at: result.readAt } : n
        )
      );
      setMarkedReadMap((prev) => ({ ...prev, [id]: result.readAt }));
      if (wasUnreadInRecent) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      refreshViewer();
      setNotificationsVersion((v) => v + 1);
      router.refresh();
    },
    [userId, recentNotifications, toast, refreshViewer, router]
  );

  const markAllNotificationsRead = useCallback(
    async (options?: { force?: boolean }) => {
      const hasUnread =
        Boolean(options?.force) ||
        unreadCount > 0 ||
        recentNotifications.some((n) => !n.read_at);
      if (!userId || !hasUnread || markingAllNotificationsRead) return;

    setMarkingAllNotificationsRead(true);
    const result = await markAllNotificationsReadAction(userId);
    setMarkingAllNotificationsRead(false);

    if (!result.ok) {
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
    setUnreadCount(0);
    setMarkedAllReadAt(result.readAt);
    setNotificationsVersion((v) => v + 1);
    toast({ title: "All notifications marked as read", tone: "success" });
    router.refresh();
    },
    [
      unreadCount,
      recentNotifications,
      userId,
      markingAllNotificationsRead,
      toast,
      router,
    ]
  );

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
        gender,
        setGenderState: setGender,
        customerProfile,
        setCustomerProfileState: setCustomerProfile,
        isCustomerProfileComplete: isCustomerProfileComplete(customerProfile),
        missingCustomerFields: getMissingCustomerProfileFields(customerProfile),
        updateGender,
        savingGender,
        genderModalOpen,
        setGenderModalOpen,
        availability,
        savingAvailability,
        setAvailabilityState: setAvailability,
        updateAvailability,
        unreadNotifications: unreadCount,
        unreadMessages,
        setUnreadMessages,
        refreshUnreadMessages,
        recentNotifications,
        markingAllNotificationsRead,
        notificationsVersion,
        markedAllReadAt,
        markedReadMap,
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
