import { notFound, redirect } from "next/navigation";
import {
  getCachedProfileRow,
  getCachedUser,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { ChatApp } from "@/components/chat/chat-app";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ProfessionalConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const [{ conversationId }, user] = await Promise.all([
    params,
    getCachedUser(),
  ]);

  if (!user) {
    redirect(
      `/sign-in?next=/pro/messages/${encodeURIComponent(conversationId)}`
    );
  }

  if (!UUID_REGEX.test(conversationId)) {
    notFound();
  }

  const supabase = await getServerSupabase();
  const [profile, { data: conv }] = await Promise.all([
    getCachedProfileRow(user.id),
    supabase
      .from("conversations")
      .select("id, customer_id, professional_id")
      .eq("id", conversationId)
      .maybeSingle(),
  ]);

  if (profile?.is_suspended) {
    await supabase.auth.signOut();
    redirect("/sign-in");
  }

  if (
    !conv ||
    (conv.customer_id !== user.id && conv.professional_id !== user.id)
  ) {
    notFound();
  }

  const fullName =
    profile?.full_name ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "") ||
    user.email ||
    "Professional";

  return (
    <ChatApp
      basePath="/pro/messages"
      portal="professional"
      userId={user.id}
      userName={fullName}
      initialConversationId={conv.id}
    />
  );
}
