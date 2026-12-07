"use server"

import { headers } from "next/headers"
import { z } from "zod"
import { getSession } from "@/lib/auth"
import { createRouteAnalysis } from "@/lib/db/queries/route-analysis"
import { checkRateLimit } from "@/lib/rate-limit"
import { GPX_BOUNDS, RATE_LIMITS } from "@/lib/entitlements/config"
import type { ActionResult } from "@/lib/types"
import { getServerTranslations } from "@/lib/i18n/server"
import { logger } from "@/lib/logger"

const RouteStatsSchema = z.object({
  totalDistance: z.number().nonnegative(),
  elevationGain: z.number().nonnegative(),
  elevationLoss: z.number().nonnegative(),
  highestPoint: z.number(),
  lowestPoint: z.number(),
  averageElevation: z.number().optional(),
  waypointCount: z.number().int().nonnegative(),
})

const RecordRouteAnalysisInputSchema = z
  .object({
    userName: z.string().max(100).optional(),
    fileName: z.string().min(1).max(255),
    fileSizeBytes: z.number().int().nonnegative().max(GPX_BOUNDS.maxParseBytes),
    source: z.enum(["upload", "example"]).default("upload"),
    pointCount: z.number().int().nonnegative().max(GPX_BOUNDS.maxPoints),
    metrics: z.object({
      stats: RouteStatsSchema,
      bounds: z
        .tuple([
          z.tuple([z.number(), z.number()]),
          z.tuple([z.number(), z.number()]),
        ])
        .optional(),
      center: z.tuple([z.number(), z.number()]).optional(),
      raceDate: z.string().max(32).optional(),
      runnerName: z.string().max(100).optional(),
    }),
  })
  .strict()

async function getAnalysisClientIp(): Promise<string> {
  try {
    const headerList = await headers()
    const forwarded = headerList.get("x-forwarded-for")
    return forwarded ? forwarded.split(",")[0].trim() : "unknown"
  } catch {
    return "unknown"
  }
}

/**
 * Server action to record route analysis metrics into the database.
 * Stored without uploading the GPX to object storage.
 * Supports both anonymous users (userId = null) and authenticated users.
 */
export async function recordRouteAnalysisAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const { t } = await getServerTranslations()
  const parsed = RecordRouteAnalysisInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message:
          parsed.error.issues[0]?.message || t("actions.analysisInputInvalid"),
      },
    }
  }

  try {
    const session = await getSession()
    const userId = session?.user?.id ?? null
    const rateKey = userId
      ? `analysis:user:${userId}`
      : `analysis:ip:${await getAnalysisClientIp()}`
    const rateLimit = await checkRateLimit(
      rateKey,
      RATE_LIMITS.analysisPerHour,
      RATE_LIMITS.analysisWindowSeconds
    )
    if (!rateLimit.allowed) {
      return {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: t("actions.analysisRateLimited"),
        },
      }
    }
    const userName =
      parsed.data.userName ||
      parsed.data.metrics.runnerName ||
      session?.user?.name ||
      null

    const created = await createRouteAnalysis({
      userId,
      userName,
      fileName: parsed.data.fileName,
      fileSizeBytes: parsed.data.fileSizeBytes,
      source: parsed.data.source,
      metrics: parsed.data.metrics,
      pointCount: parsed.data.pointCount,
    })

    logger.info(
      {
        action: "recordAnalysis",
        userId,
        analysisId: created.id,
        fileName: parsed.data.fileName,
        distanceKm: parsed.data.metrics.stats.totalDistance,
        elevationGainM: parsed.data.metrics.stats.elevationGain,
      },
      "Route analysis recorded"
    )

    return {
      ok: true,
      data: {
        id: created.id,
      },
    }
  } catch (err) {
    logger.error({ err }, "Failed to record route analysis")
    return {
      ok: false,
      error: {
        code: "DATABASE_ERROR",
        message: t("actions.analysisDbError"),
      },
    }
  }
}
