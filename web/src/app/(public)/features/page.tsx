import "./features.css";
import type { Metadata } from "next";
import { FeaturesPageView } from "@/components/prolink/public-pages-client";
import { siteConfig } from "@/config/site";

const pageTitle = `Platform Features | ${siteConfig.name} ${siteConfig.city}`;
const pageDescription = `Explore how ${siteConfig.name} helps households in ${siteConfig.city} post repair jobs, compare itemised quotes, and keep phone numbers private until an offer is accepted.`;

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

export default function FeaturesPage() {
  return <FeaturesPageView />;
}
