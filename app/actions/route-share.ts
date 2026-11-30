"use server"

import crypto from "node:crypto"
import { z } from "zod"
import { getSession } from "@/lib/auth"
import { can, RATE_LIMITS } from "@/lib/entitlements"
import { checkRateLimit } from "@/lib/rate-limit"
import { getRoute } from "@/lib/db/queries/routes"
import {
  createRouteShare,
  getRouteShareByRoute,
  revokeRouteShare,
} from "@/lib/db/queries/route-share"
import { writeAuditLog } from "@/lib/db/queries/audit-log"
import { getServerTranslations } from "@/lib/i18n/server"
import { logger } from "@/lib/logger"
import type { ActionResult } from "@/lib/types"

const CreateShareLinkInputSchema = z
  .object({
    routeId: z.string().uuid("ID rute tidak valid"),
  })
  .strict()

const RevokeShareLinkInputSchema = z
  .object({
    shareId: z.string().uuid("ID tautan tidak valid"),
  })
  .strict()

export interface RouteShareResult {
  shareId: string
  token: string
  path: string
}

/**
 * Generates a URL-safe, unguessable 16-character share token using Node crypto.
 */
function generateShareToken(): string {
  return crypto.randomBytes(12).toString("base64url")
}

/**
 * Creates (or returns existing) public view-only share link for a route.
 * Requires Pro entitlement (`share_link`) and route ownership.
 */
export async function createRouteShareLinkAction(
  rawInput: unknown
): Promise<ActionResult<RouteShareResult>> {
  const [{ t }, session] = await Promise.all([
    getServerTranslations(),
    getSession(),
  ])

  if (!session?.user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: t("actions.shareUnauthorized"),
      },
    }
  }

  const user = session.user
  if (!can(user, "share_link")) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: t("actions.shareForbidden"),
      },
    }
  }

  const parsed = CreateShareLinkInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: t("actions.routeIdInvalid"),
      },
    }
  }

  const rateLimitResult = await checkRateLimit(
    `route_share:${user.id}`,
    RATE_LIMITS.shareLinkPerHour,
    RATE_LIMITS.shareLinkWindowSeconds
  )

  if (!rateLimitResult.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: t("actions.shareRateLimited"),
      },
    }
  }

  // Ownership check via owner-scoped getRoute
  const existingRoute = await getRoute(user.id, parsed.data.routeId)
  if (!existingRoute) {
    return {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: t("actions.routeNotFound"),
      },
    }
  }

  try {
    // Reuse existing share link if already created for this route
    const existingShare = await getRouteShareByRoute(user.id, parsed.data.routeId)
    if (existingShare) {
      return {
        ok: true,
        data: {
          shareId: existingShare.id,
          token: existingShare.token,
          path: `/r/${existingShare.token}`,
        },
      }
    }

    const token = generateShareToken()
    const created = await createRouteShare(user.id, parsed.data.routeId, token)

    void writeAuditLog({
      userId: user.id,
      action: "route.share.create",
      entityType: "route_share",
      entityId: created.id,
      payload: { routeId: parsed.data.routeId },
    })

    return {
      ok: true,
      data: {
        shareId: created.id,
        token: created.token,
        path: `/r/${created.token}`,
      },
    }
  } catch (err) {
    logger.error(
      { err, userId: user.id, routeId: parsed.data.routeId },
      "Failed to create route share link"
    )
    return {
      ok: false,
      error: {
        code: "DB_ERROR",
        message: t("actions.shareError"),
      },
    }
  }
}

/**
 * Fetches existing share link for an owned route (if any).
 */
export async function getRouteShareLinkAction(
  rawInput: unknown
): Promise<ActionResult<RouteShareResult | null>> {
  const [{ t }, session] = await Promise.all([
    getServerTranslations(),
    getSession(),
  ])

  if (!session?.user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: t("actions.shareUnauthorized"),
      },
    }
  }

  const parsed = CreateShareLinkInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: t("actions.routeIdInvalid"),
      },
    }
  }

  try {
    const existing = await getRouteShareByRoute(
      session.user.id,
      parsed.data.routeId
    )
    if (!existing) {
      return { ok: true, data: null }
    }
    return {
      ok: true,
      data: {
        shareId: existing.id,
        token: existing.token,
        path: `/r/${existing.token}`,
      },
    }
  } catch (err) {
    logger.error({ err, userId: session.user.id }, "Failed to get route share link")
    return {
      ok: false,
      error: {
        code: "DB_ERROR",
        message: t("actions.shareError"),
      },
    }
  }
}

/**
 * Revokes a public share link owned by the current user.
 */
export async function revokeRouteShareLinkAction(
  rawInput: unknown
): Promise<ActionResult<{ revoked: true }>> {
  const [{ t }, session] = await Promise.all([
    getServerTranslations(),
    getSession(),
  ])

  if (!session?.user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: t("actions.shareUnauthorized"),
      },
    }
  }

  const user = session.user
  if (!can(user, "share_link")) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: t("actions.shareForbidden"),
      },
    }
  }

  const parsed = RevokeShareLinkInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: t("actions.routeIdInvalid"),
      },
    }
  }

  try {
    const deleted = await revokeRouteShare(user.id, parsed.data.shareId)
    if (!deleted) {
      return {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: t("actions.shareNotFound"),
        },
      }
    }

    void writeAuditLog({
      userId: user.id,
      action: "route.share.revoke",
      entityType: "route_share",
      entityId: parsed.data.shareId,
    })

    return { ok: true, data: { revoked: true } }
  } catch (err) {
    logger.error({ err, userId: user.id }, "Failed to revoke route share link")
    return {
      ok: false,
      error: {
        code: "DB_ERROR",
        message: t("actions.shareError"),
      },
    }
  }
}
