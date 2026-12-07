// withSentryConfig lives in the /config subpath in @sentry/nextjs v11+
import sentryConfig from "@sentry/nextjs/config"
const { withSentryConfig } = sentryConfig

let umamiOrigin = ""
if (process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL) {
  try {
    umamiOrigin = new URL(process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL).origin
  } catch {
    // Ignore invalid URL during config load; validated by lib/env-schema.ts
  }
}

const scriptSrc = [
  "'self'",
  "'unsafe-inline'",
  "'unsafe-eval'",
  "https://app.midtrans.com",
  "https://app.sandbox.midtrans.com",
  "https://accounts.google.com",
  "https://va.vercel-scripts.com",
  "https://cloud.umami.is",
  ...(umamiOrigin ? [umamiOrigin] : []),
].join(" ")

const cspDirectives = [
  "default-src 'self'",
  `script-src ${scriptSrc}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "frame-src 'self' https://accounts.google.com https://app.midtrans.com https://app.sandbox.midtrans.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ")

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: cspDirectives,
  },
  ...(process.env.NODE_ENV === "production"
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ]
  },
}

export default withSentryConfig(nextConfig, {
  // No Sentry.io account — using GlitchTip. Disable all Sentry-cloud features.
  silent: true,
  sourcemaps: { disable: true },
  disableLogger: true,
  autoInstrumentServerFunctions: false,
  disableClientWebpackPlugin: true,
})

