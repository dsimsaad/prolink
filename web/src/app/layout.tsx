import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import "./globals.css";
import { SiteShell } from "@/components/prolink/site-shell";
import { INTRO_HEAD_SCRIPT } from "@/components/intro/intro-script";
import { IntroController } from "@/components/intro/intro-controller";
import { siteConfig } from "@/config/site";
import {
  LANG_COOKIE_NAME,
  parseLanguageCookie,
} from "@/lib/preferences/cookies";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
  fallback: [
    "-apple-system",
    "BlinkMacSystemFont",
    "Segoe UI",
    "Roboto",
    "Helvetica",
    "Arial",
    "sans-serif",
  ],
});

const ibmPlexSansArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-urdu",
  display: "swap",
  fallback: [
    "Noto Sans Arabic",
    "Tahoma",
    "Segoe UI",
    "Arial",
    "sans-serif",
  ],
});

const defaultTitle = `${siteConfig.name} | Hire local professionals in ${siteConfig.city}`;
const defaultDescription = `Post a household job in ${siteConfig.city}, compare itemised offers from local electricians, plumbers, AC technicians, and painters, and keep your phone number private until you accept an offer.`;

export const viewport: Viewport = {
  themeColor: "#2043C4",
};

export const metadata: Metadata = {
  title: defaultTitle,
  description: defaultDescription,
  openGraph: {
    title: defaultTitle,
    description: defaultDescription,
    siteName: siteConfig.name,
    locale: "en_PK",
    type: "website",
  },
  icons: {
    icon: [
      { url: "/icon.png?v=6", type: "image/png", sizes: "512x512" },
      { url: "/favicon.png?v=6", type: "image/png" },
      { url: "/favicon.ico?v=6", sizes: "any" },
    ],
    apple: [{ url: "/apple-icon.png?v=6", sizes: "180x180", type: "image/png" }],
    shortcut: "/icon.png?v=6",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies();
  const initialLang = parseLanguageCookie(
    cookieStore.get(LANG_COOKIE_NAME)?.value
  );
  const initialDir = initialLang === "ur" ? "rtl" : "ltr";

  return (
    <html
      lang={initialLang}
      dir={initialDir}
      data-lang={initialLang}
      suppressHydrationWarning
      className={`${inter.variable} ${ibmPlexSansArabic.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: INTRO_HEAD_SCRIPT }} />
        <noscript>
          <style>{".intro-overlay{display:none!important}"}</style>
        </noscript>
        <link rel="icon" href="/icon.png?v=6" type="image/png" sizes="any" />
        <link rel="icon" href="/favicon.ico?v=6" sizes="any" />
        <link rel="shortcut icon" href="/icon.png?v=6" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-icon.png?v=6" />
      </head>
      <body>
        <IntroController />
        <SiteShell initialLang={initialLang}>{children}</SiteShell>
      </body>
    </html>
  );
}
