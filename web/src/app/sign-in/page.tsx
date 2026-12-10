import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/components/prolink/sign-in-form";
import { siteConfig } from "@/config/site";

const pageTitle = `Sign In | ${siteConfig.name}`;
const pageDescription = `Sign in to your ${siteConfig.name} account to manage household repair jobs and offers in ${siteConfig.city}.`;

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

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  );
}
