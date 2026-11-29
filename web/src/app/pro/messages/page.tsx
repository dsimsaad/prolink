import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { ChatApp } from "@/components/chat/chat-app";

export default async function ProfessionalMessagesPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/messages");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, is_suspended")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.is_suspended) {
    await supabase.auth.signOut();
    redirect("/sign-in");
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
    />
  );
}
