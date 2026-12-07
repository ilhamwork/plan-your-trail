import { db } from "../db"
import { rateLimit } from "../db/schema"
import { sql } from "drizzle-orm"
import { RATE_LIMITS } from "../entitlements/config"
import { logger } from "../logger"

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetInSeconds: number
}

/**
 * Check and record a rate limit attempt atomically using PostgreSQL
 * `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`.
 *
 * @param key Unique identifier (e.g. "auth:login:127.0.0.1", "auth:reset:user@example.com")
 * @param maxAttempts Maximum allowed attempts within the window
 * @param windowSeconds Window length in seconds
 */
export async function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = new Date()
  const windowCutoff = new Date(now.getTime() - windowSeconds * 1000)

  try {
    const [current] = await db
      .insert(rateLimit)
      .values({
        key,
        windowStart: now,
        count: 1,
      })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`CASE WHEN ${rateLimit.windowStart} <= ${windowCutoff} THEN 1 ELSE ${rateLimit.count} + 1 END`,
          windowStart: sql`CASE WHEN ${rateLimit.windowStart} <= ${windowCutoff} THEN ${now} ELSE ${rateLimit.windowStart} END`,
        },
      })
      .returning({
        count: rateLimit.count,
        windowStart: rateLimit.windowStart,
      })

    if (!current || typeof current.count !== "number" || !current.windowStart) {
      return {
        allowed: true,
        remaining: Math.max(0, maxAttempts - 1),
        resetInSeconds: windowSeconds,
      }
    }

    const elapsedSeconds = Math.max(
      0,
      Math.floor(
        (now.getTime() - new Date(current.windowStart).getTime()) / 1000
      )
    )
    const resetInSeconds = Math.max(1, windowSeconds - elapsedSeconds)
    const allowed = current.count <= maxAttempts

    return {
      allowed,
      remaining: Math.max(0, maxAttempts - current.count),
      resetInSeconds,
    }
  } catch (error) {
    // If DB is unreachable or in non-DB tests, allow with warning to avoid breaking flows
    logger.error({ err: error, rateLimitKey: key }, "Rate limit check error")
    return {
      allowed: true,
      remaining: 1,
      resetInSeconds: windowSeconds,
    }
  }
}

/**
 * Enforce a strict minimum cooldown between actions (e.g. email resend >= 60s per user).
 *
 * @param key Unique key for the action (e.g. "email-resend:user@example.com")
 * @param cooldownSeconds Minimum seconds required before next allowed action
 */
export async function checkCooldown(
  key: string,
  cooldownSeconds: number = RATE_LIMITS.emailResendCooldownSeconds
): Promise<{ allowed: boolean; remainingSeconds: number }> {
  const result = await checkRateLimit(key, 1, cooldownSeconds)
  return {
    allowed: result.allowed,
    remainingSeconds: result.resetInSeconds,
  }
}
