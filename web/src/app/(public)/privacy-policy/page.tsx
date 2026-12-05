import type { Metadata } from "next";
import { PrivacyPolicyClient } from "@/components/prolink/privacy-policy-client";
import { siteConfig } from "@/config/site";

const pageTitle = `Privacy Policy | ${siteConfig.name} ${siteConfig.city}`;
const pageDescription = `Learn how ${siteConfig.name} protects your phone number, location, messages, and personal data when hiring or offering home services in ${siteConfig.city}.`;

export const metadata: Metadata = {
  title: pageTitle,
  description: pageDescription,
  openGraph: {
    title: pageTitle,
    description: pageDescription,
    siteName: siteConfig.name,
    locale: "en_PK",
    type: "website",
  },
};

export default function PrivacyPolicyPage() {
  return <PrivacyPolicyClient />;
}
