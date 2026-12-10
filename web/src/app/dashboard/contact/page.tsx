import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { PortalContactView } from "@/components/portal-contact/portal-contact-view";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: `Contact Us | ${siteConfig.name}`,
};

export default async function CustomerContactPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/contact");
  }

  return <PortalContactView portal="customer" />;
}
