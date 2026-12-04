import "./about.css";
import type { Metadata } from "next";
import { AboutPageView } from "@/components/prolink/public-pages-client";
import { siteConfig } from "@/config/site";

const pageTitle = `About Us | ${siteConfig.name} ${siteConfig.city}`;
const pageDescription = `Learn how ${siteConfig.name} connects households in ${siteConfig.city} with local tradespeople through itemised offers and private contact sharing.`;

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

export default function AboutPage() {
  return <AboutPageView />;
}
