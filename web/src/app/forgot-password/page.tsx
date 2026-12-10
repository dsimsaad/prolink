import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/components/prolink/sign-in-form";
import { siteConfig } from "@/config/site";

const pageTitle = `Reset Password | ${siteConfig.name}`;
const pageDescription = `Reset your ${siteConfig.name} account password.`;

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

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm defaultMode="forgot" />
    </Suspense>
  );
}
