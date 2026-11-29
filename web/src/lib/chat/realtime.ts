import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

/**
 * Ensures the Realtime WebSocket client holds the active user JWT before
 * joining private channels (required by realtime.messages RLS policies).
 */
export async function ensureRealtimeAuth(
  supabase: SupabaseClient
): Promise<string | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const token = session?.access_token ?? null;
  if (token) {
    await supabase.realtime.setAuth(token);
  } else {
    await supabase.realtime.setAuth();
  }
  return token;
}

export function subscribeRealtimeAuthRefresh(
  supabase: SupabaseClient,
  onSignOut?: () => void
): () => void {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      void supabase.realtime.setAuth(null);
      onSignOut?.();
      return;
    }
    if (session?.access_token) {
      void supabase.realtime.setAuth(session.access_token);
    }
  });

  return () => {
    subscription.unsubscribe();
  };
}

export function createPrivateConversationChannel(
  supabase: SupabaseClient,
  conversationId: string,
  userId: string
): RealtimeChannel {
  return supabase.channel(`chat:${conversationId}`, {
    config: {
      private: true,
      broadcast: { self: false, ack: false },
      presence: { key: userId, enabled: true },
    },
  });
}

export function createPrivateInboxChannel(
  supabase: SupabaseClient,
  userId: string
): RealtimeChannel {
  return supabase.channel(`inbox:${userId}`, {
    config: {
      private: true,
      broadcast: { self: false, ack: false },
    },
  });
}
