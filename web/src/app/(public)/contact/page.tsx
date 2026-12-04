import "./contact.css";
import type { Metadata } from "next";
import { ContactPageView } from "@/components/prolink/public-pages-client";
import { siteConfig } from "@/config/site";

const pageTitle = `Contact Us | ${siteConfig.name} ${siteConfig.city}`;
const pageDescription = `Get in touch with the ${siteConfig.name} team in ${siteConfig.city} for questions about job requests, accounts, or professional applications.`;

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

export default function ContactPage() {
  return <ContactPageView />;
}
