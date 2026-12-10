import { redirect } from "next/navigation";
import {
  getCachedProfileRow,
  getCachedUser,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { ChatApp } from "@/components/chat/chat-app";

export default async function CustomerMessagesPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/messages");
  }

  const profile = await getCachedProfileRow(user.id);

  if (profile?.is_suspended) {
    const supabase = await getServerSupabase();
    await supabase.auth.signOut();
    redirect("/sign-in");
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
    />
  );
}
