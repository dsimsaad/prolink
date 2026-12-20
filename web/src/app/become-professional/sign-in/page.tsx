import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  getCachedProfessionalState,
  getCachedProfileRow,
  getCachedUser,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { ProfessionalSignInForm } from "@/components/prolink/professional-sign-in-form";
import { siteConfig } from "@/config/site";

const pageTitle = `Professional Sign In | ${siteConfig.name}`;
const pageDescription = `Sign in to your ${siteConfig.name} account to start or continue your application to offer trade services in ${siteConfig.city}.`;

export const metadata: Metadata = {
  title: pageTitle,
  description: pageDescription,
  openGraph: {
    title: pageTitle,
    description: pageDescription,
    siteName: siteConfig.name,
    locale: "en_PK",
  },
};

export default async function ProfessionalSignInPage() {
  const user = await getCachedUser();

  // If the user is already authenticated, avoid asking them to sign in again
  // and take them directly to the appropriate next step.
  if (user) {
    const [profile, proInfo] = await Promise.all([
      getCachedProfileRow(user.id),
      getCachedProfessionalState(),
    ]);

    if (profile?.is_suspended) {
      const supabase = await getServerSupabase();
      await supabase.auth.signOut();
      const msg = profile.suspended_reason
        ? `Your account has been suspended: ${profile.suspended_reason}`
        : "Your account has been suspended.";
      redirect(`/become-professional/sign-in?error=${encodeURIComponent(msg)}`);
    }

    if (profile?.role === "admin") {
      redirect("/admin");
    }

    if (
      proInfo.state === "approved" ||
      proInfo.state === "pending" ||
      proInfo.state === "rejected"
    ) {
      redirect("/pro");
    }

    redirect("/become-professional");
  }

  return (
    <Suspense fallback={null}>
      <ProfessionalSignInForm />
    </Suspense>
  );
}
