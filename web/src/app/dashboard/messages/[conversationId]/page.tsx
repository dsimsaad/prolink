import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { ChatApp } from "@/components/chat/chat-app";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CustomerConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(
      `/sign-in?next=/dashboard/messages/${encodeURIComponent(conversationId)}`
    );
  }

  if (!UUID_REGEX.test(conversationId)) {
    notFound();
  }

  const [{ data: profile }, { data: conv }] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, is_suspended")
      .eq("id", user.id)
      .maybeSingle(),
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
    "Customer";

  return (
    <ChatApp
      basePath="/dashboard/messages"
      portal="customer"
      userId={user.id}
      userName={fullName}
      initialConversationId={conv.id}
    />
  );
}
