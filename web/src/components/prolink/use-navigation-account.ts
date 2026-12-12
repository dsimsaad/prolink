"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { ProfessionalState } from "@/utils/professional";
import {
  clearClientAuthStorage,
  hasSupabaseAuthCookieClient,
} from "@/lib/preferences/cookies";
import {
  isSigningOutClient,
  performClientSignOut,
} from "@/lib/auth/client-sign-out";
import {
  finishOAuthNavigation,
  recoverOAuthCallback,
} from "@/utils/oauth-navigation";

function isSignedOutLanding(): boolean {
  if (typeof window === "undefined") return false;
  if (isSigningOutClient()) return true;
  try {
    return new URLSearchParams(window.location.search).get("signed_out") === "1";
  } catch {
    return false;
  }
}

interface Account {
  isLoggedIn: boolean;
  isChecking: boolean;
  isAdmin: boolean;
  proState: ProfessionalState;
  userName: string;
  reviewNote: string | null;
}

const signedOut: Account = {
  isLoggedIn: false,
  isChecking: false,
  isAdmin: false,
  proState: "logged_out",
  userName: "User",
  reviewNote: null,
};

const AccountContext = createContext<
  (Account & { handleSignOut: () => Promise<void>; refreshAccount: () => void }) | null
>(null);

const hasSupabaseConfig =
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
  Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

export function NavigationAccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account>(() => ({
    ...signedOut,
    isChecking:
      hasSupabaseConfig &&
      !isSignedOutLanding() &&
      hasSupabaseAuthCookieClient(),
  }));
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    if (isSignedOutLanding()) {
      clearClientAuthStorage();
      queueMicrotask(() => {
        setAccount((prev) =>
          prev.isLoggedIn || prev.isChecking ? signedOut : prev
        );
      });
      return;
    }

    if (recoverOAuthCallback()) return;

    let active = true;
    // Avoid pulling @supabase/supabase-js into anonymous public-page visits.
    if (!hasSupabaseConfig || !hasSupabaseAuthCookieClient()) {
      queueMicrotask(() => {
        if (active) setAccount((prev) => (prev.isLoggedIn || prev.isChecking ? signedOut : prev));
      });
      return () => {
        active = false;
      };
    }

    let revision = 0;
    let currentUserId: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscription: { unsubscribe: () => void } | null = null;

    void import("@/utils/supabase/client")
      .then(({ createClient }) => {
        if (!active) return;
        const supabase = createClient();

        const {
          data: { subscription: authSub },
        } = supabase.auth.onAuthStateChange((event, session) => {
          if (!active) return;
          const user = session?.user;
          if (
            user &&
            (event === "INITIAL_SESSION" || event === "SIGNED_IN") &&
            finishOAuthNavigation()
          ) {
            return;
          }
          if (user && user.id === currentUserId && event !== "USER_UPDATED") return;
          currentUserId = user?.id || null;
          const requestRevision = ++revision;
          clearTimeout(timer);
          if (!user) {
            setAccount(signedOut);
            return;
          }
          const userName =
            user.user_metadata?.full_name || user.email?.split("@")[0] || "User";

          // Leave the auth callback before making Supabase queries.
          timer = setTimeout(() => {
            void Promise.all([
              supabase
                .from("profiles")
                .select("full_name, role")
                .eq("id", user.id)
                .maybeSingle(),
              supabase
                .from("professional_profiles")
                .select("status, review_note")
                .eq("profile_id", user.id)
                .maybeSingle(),
            ])
              .then(([profile, professional]) => {
                if (!active || requestRevision !== revision) return;
                const status = professional.data?.status;
                const proState: ProfessionalState =
                  status === "pending" ||
                  status === "approved" ||
                  status === "rejected" ||
                  status === "suspended"
                    ? status
                    : "none";
                const isAdmin = profile.data?.role === "admin";
                setAccount({
                  isLoggedIn: true,
                  isChecking: false,
                  isAdmin,
                  proState,
                  userName: profile.data?.full_name || userName,
                  reviewNote: professional.data?.review_note || null,
                });
              })
              .catch(() => {
                if (!active || requestRevision !== revision) return;
                setAccount({
                  isLoggedIn: true,
                  isChecking: false,
                  isAdmin: false,
                  proState: "none",
                  userName,
                  reviewNote: null,
                });
              });
          }, 0);
        });

        subscription = authSub;
      })
      .catch(() => {
        if (active) setAccount(signedOut);
      });

    return () => {
      active = false;
      ++revision;
      clearTimeout(timer);
      subscription?.unsubscribe();
    };
  }, [refreshVersion]);

  const handleSignOut = useCallback(async () => {
    setAccount(signedOut);
    await performClientSignOut();
  }, []);

  const refreshAccount = useCallback(() => {
    setRefreshVersion((version) => version + 1);
  }, []);

  const contextValue = useMemo(
    () => ({ ...account, handleSignOut, refreshAccount }),
    [account, handleSignOut, refreshAccount]
  );

  return createElement(AccountContext.Provider, { value: contextValue }, children);
}

export function useNavigationAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("Navigation requires NavigationAccountProvider");
  return account;
}
