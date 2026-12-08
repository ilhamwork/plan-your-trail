import { z } from "zod"

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3000),

  // Invoice Basic Auth (Node runtime Server Actions)
  INVOICE_ADMIN_USER: z.string().optional(),
  INVOICE_ADMIN_PASSWORD: z.string().optional(),

  // Tahap 1 upcoming vars (optional in E0 to keep preview & CI green before DB/Auth are wired up)
  DATABASE_URL: z.string().optional(),
  BETTER_AUTH_SECRET: z.string().optional(),
  BETTER_AUTH_URL: z.string().url().optional(),
  CRON_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  // Cloudflare R2 / Generic S3 (MinIO, AWS S3, etc.)
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),

  S3_ENDPOINT: z.string().optional(),
  S3_PUBLIC_URL: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET_NAME: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.string().optional(),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),

  // Payment Gateway (Tahap 3: Midtrans or Mayar)
  PAYMENT_PROVIDER: z.enum(["midtrans", "mayar"]).default("midtrans"),
  MIDTRANS_SERVER_KEY: z.string().optional(),
  MIDTRANS_CLIENT_KEY: z.string().optional(),
  MIDTRANS_IS_PRODUCTION: z.string().optional(),
  MAYAR_API_KEY: z.string().optional(),
  MAYAR_IS_PRODUCTION: z.string().optional(),
  MAYAR_WEBHOOK_TOKEN: z.string().optional(),

  // Logging & Error Tracking (Open source / Self-hosted)
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  GLITCHTIP_DSN: z.string().url().optional(),
  NEXT_PUBLIC_GLITCHTIP_DSN: z.string().url().optional(),
  GLITCHTIP_SECRET_KEY: z.string().optional(),
  GLITCHTIP_DATABASE_URL: z.string().optional(),

  // Web Analytics (Umami)
  NEXT_PUBLIC_UMAMI_SCRIPT_URL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().url().optional()
  ),
  NEXT_PUBLIC_UMAMI_WEBSITE_ID: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().optional()
  ),
})

export type Env = z.infer<typeof envSchema>
