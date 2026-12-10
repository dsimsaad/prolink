import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/components/prolink/sign-in-form";
import { siteConfig } from "@/config/site";

const pageTitle = `Sign Up | ${siteConfig.name}`;
const pageDescription = `Create an account on ${siteConfig.name} to post household repair jobs and compare quotes in ${siteConfig.city}.`;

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

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm defaultMode="signup" />
    </Suspense>
  );
}
