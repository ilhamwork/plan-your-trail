import { and, desc, eq, count, inArray, sql } from "drizzle-orm"
import { db } from "../client"
import { TIER_LIMITS } from "../../entitlements/config"
import {
  route,
  type Route,
  type NewRoute,
} from "../schema"

/**
 * Owner-scoped query helper for listing non-hidden routes.
 * AGENTS.md Hard Rule: First parameter is always userId.
 */
export async function listRoutes(userId: string): Promise<Route[]> {
  return db
    .select()
    .from(route)
    .where(and(eq(route.userId, userId), eq(route.hidden, false)))
    .orderBy(desc(route.createdAt))
}

/**
 * Owner-scoped query helper for retrieving a specific route.
 * Prevents user A from accessing user B's route.
 */
export async function getRoute(
  userId: string,
  routeId: string
): Promise<Route | null> {
  const results = await db
    .select()
    .from(route)
    .where(and(eq(route.userId, userId), eq(route.id, routeId)))
    .limit(1)

  return results[0] ?? null
}

/**
 * Counts non-hidden routes owned by user for Free tier limit enforcement (3 routes).
 */
export async function countActiveRoutes(userId: string): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(route)
    .where(and(eq(route.userId, userId), eq(route.hidden, false)))

  return result?.total ?? 0
}

export type CreateRouteWithLimitResult =
  | { ok: true; route: Route }
  | { ok: false; reason: "LIMIT_REACHED" }

/**
 * Atomically checks the active route count under a per-user transaction advisory lock
 * and inserts the route if within limits (prevents TOCTOU race conditions).
 */
export async function createRouteWithinLimit(
  userId: string,
  maxSavedRoutes: number | null,
  data: Omit<NewRoute, "userId" | "createdAt">
): Promise<CreateRouteWithLimitResult> {
  if (typeof db.transaction !== "function") {
    const created = await createRoute(userId, data)
    return { ok: true, route: created }
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${userId}))`)

    if (maxSavedRoutes !== null) {
      const [result] = await tx
        .select({ total: count() })
        .from(route)
        .where(and(eq(route.userId, userId), eq(route.hidden, false)))

      if ((result?.total ?? 0) >= maxSavedRoutes) {
        return { ok: false, reason: "LIMIT_REACHED" }
      }
    }

    const [created] = await tx
      .insert(route)
      .values({
        ...data,
        userId,
      })
      .returning()

    return { ok: true, route: created }
  })
}

/**
 * Owner-scoped insert helper for a new route.
 */
export async function createRoute(
  userId: string,
  data: Omit<NewRoute, "userId" | "createdAt">
): Promise<Route> {
  const [created] = await db
    .insert(route)
    .values({
      ...data,
      userId,
    })
    .returning()

  return created
}

/**
 * Owner-scoped helper to update an existing route's metadata or metrics.
 */
export async function updateRoute(
  userId: string,
  routeId: string,
  data: {
    name?: string
    metrics?: unknown
  }
): Promise<Route | null> {
  const [updated] = await db
    .update(route)
    .set(data)
    .where(and(eq(route.userId, userId), eq(route.id, routeId)))
    .returning()

  return updated ?? null
}

/**
 * Owner-scoped helper to mark a route as hidden (e.g. on tier downgrade).
 */
export async function hideRoute(
  userId: string,
  routeId: string
): Promise<Route | null> {
  const [updated] = await db
    .update(route)
    .set({ hidden: true })
    .where(and(eq(route.userId, userId), eq(route.id, routeId)))
    .returning()

  return updated ?? null
}

/**
 * Owner-scoped helper to permanently delete a route.
 */
export async function deleteRoute(
  userId: string,
  routeId: string
): Promise<boolean> {
  const result = await db
    .delete(route)
    .where(and(eq(route.userId, userId), eq(route.id, routeId)))
    .returning({ id: route.id })

  return result.length > 0
}

/**
 * Owner-scoped lifecycle helper on Pro -> Free downgrade (P8-T2).
 * Keeps the most recent Free-tier routes (3) visible and marks older ones hidden
 * without deleting rows or MinIO GPX objects.
 */
export async function syncDowngradeRetention(
  userId: string
): Promise<{ hiddenCount: number }> {
  const maxFreeRoutes = TIER_LIMITS.free.maxSavedRoutes
  const activeRoutes = await db
    .select({ id: route.id })
    .from(route)
    .where(and(eq(route.userId, userId), eq(route.hidden, false)))
    .orderBy(desc(route.createdAt))

  if (activeRoutes.length <= maxFreeRoutes) {
    return { hiddenCount: 0 }
  }

  const idsToHide = activeRoutes.slice(maxFreeRoutes).map((r) => r.id)
  const updated = await db
    .update(route)
    .set({ hidden: true })
    .where(and(eq(route.userId, userId), inArray(route.id, idsToHide)))
    .returning({ id: route.id })

  return { hiddenCount: updated.length }
}

/**
 * Owner-scoped lifecycle helper on Free -> Pro upgrade/renewal (P8-T2).
 * Automatically restores all previously archived (hidden) routes for this user.
 */
export async function restoreHiddenRoutes(
  userId: string
): Promise<{ restoredCount: number }> {
  const updated = await db
    .update(route)
    .set({ hidden: false })
    .where(and(eq(route.userId, userId), eq(route.hidden, true)))
    .returning({ id: route.id })

  return { restoredCount: updated.length }
}
