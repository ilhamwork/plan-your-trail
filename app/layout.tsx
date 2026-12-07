import type { Metadata } from "next"
import { Outfit } from "next/font/google"
import Script from "next/script"
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { env } from "@/lib/env"

import "./globals.css"
import ErrorBoundary from "@/components/Error/ErrorBoundary"
import { ThemeProvider } from "@/components/theme/ThemeProvider"
import { I18nProvider } from "@/lib/i18n/context"
import { getServerLocale } from "@/lib/i18n/server"

const fontSans = Outfit({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["300", "400", "500", "600", "700", "800", "900"],
  display: "swap",
})

export const metadata: Metadata = {
  title: "PlanYourTrail — GPX Trail Route Analyzer",
  description:
    "Upload your GPX file and instantly analyze route map, elevation profile, segment breakdown, and gradient distribution.",
  keywords: [
    "trail running",
    "gpx analyzer",
    "route planner",
    "elevation profile",
    "race strategy",
  ],
  authors: [{ name: "PlanYourTrail" }],
  metadataBase: new URL("https://planyourtrail.run"),
  openGraph: {
    title: "PlanYourTrail — GPX Trail Route Analyzer",
    description:
      "Upload your GPX file and instantly analyze route map, elevation profile, segment breakdown, and gradient distribution.",
    url: "https://planyourtrail.run",
    siteName: "PlanYourTrail",
    images: [
      {
        url: "/og",
        width: 1200,
        height: 630,
        alt: "PlanYourTrail — GPX Trail Route Analyzer",
      },
    ],
    locale: "en_EN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PlanYourTrail — GPX Trail Route Analyzer",
    description:
      "Upload your GPX file and instantly analyze route map, elevation profile, segment breakdown, and gradient distribution.",
    images: ["/og"],
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getServerLocale()
  const {
    NEXT_PUBLIC_UMAMI_SCRIPT_URL: umamiScriptUrl,
    NEXT_PUBLIC_UMAMI_WEBSITE_ID: umamiWebsiteId,
  } = env()

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${fontSans.variable} font-sans antialiased`}
    >
      <head />
      <body>
        <ThemeProvider>
          <I18nProvider initialLocale={locale}>
            <ErrorBoundary>{children}</ErrorBoundary>
          </I18nProvider>
        </ThemeProvider>
        <Analytics />
        <SpeedInsights />
        {umamiScriptUrl && umamiWebsiteId && (
          <Script
            src={umamiScriptUrl}
            data-website-id={umamiWebsiteId}
            strategy="afterInteractive"
          />
        )}
      </body>
    </html>
  )
}
