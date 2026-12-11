/**
 * Entitlements & limits configuration.
 * Values from PRD v2.6 / AGENTS.md Section 3, 5, 7, 8 & 9.6.
 */

const MB = 1024 * 1024

export const PRO_LAUNCHED = true // Activated at Tahap 3 Pro launch (P8-T1)

export const TIER_LIMITS = {
  anonymous: { maxUploadBytes: 5 * MB, maxSavedRoutes: 0, maxCustomWaypoints: 0 },
  free: { maxUploadBytes: 10 * MB, maxSavedRoutes: 3, maxCustomWaypoints: 3 },
  pro: { maxUploadBytes: 50 * MB, maxSavedRoutes: null, maxCustomWaypoints: null }, // fair-use cap TBD (PRD 11.2)
} as const

/**
 * Centralized rate limit thresholds (AGENTS.md Section 3: never hardcode rate limits).
 */
export const RATE_LIMITS = {
  weatherPerDay: 20,
  weatherWindowSeconds: 86400,
  saveRoutePerHour: 20,
  saveRouteWindowSeconds: 3600,
  deleteRoutePerHour: 30,
  deleteRouteWindowSeconds: 3600,
  downloadGpxPerHour: 30,
  downloadGpxWindowSeconds: 3600,
  shareLinkPerHour: 20,
  shareLinkWindowSeconds: 3600,
  paymentCreatePerHour: 10,
  paymentCreateWindowSeconds: 3600,
  authPerMinute: 15,
  authWindowSeconds: 60,
  emailResendCooldownSeconds: 60,
  feedbackPerHour: 10,
  feedbackWindowSeconds: 3600,
  analysisPerHour: 60,
  analysisWindowSeconds: 3600,
} as const

/**
 * Bounded GPX parsing limits (AGENTS.md Section 8: size, point count, no external entity resolution).
 */
export const GPX_BOUNDS = {
  maxParseBytes: 50 * MB,
  maxPoints: 100_000,
  maxWaypoints: 1_000,
} as const

/**
 * Operational database and service quota thresholds (PRD Section 9.6 & E7).
 */
export const OPS_QUOTAS = {
  maxDbBytes: 500 * MB,
  dbWarnRatio: 0.8,
  resendDailyLimit: 100,
  resendWarnRatio: 0.7,
} as const

/**
 * Pro tier flat pricing & QRIS prepaid subscription duration.
 */
export const PRO_PRICING = {
  monthlyAmountIdr: 29_000,
  durationDays: 30,
  currency: "IDR",
  paymentType: "qris",
  reminderDaysBeforeExpiry: 3,
} as const
