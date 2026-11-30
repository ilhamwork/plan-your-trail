import { and, eq } from "drizzle-orm"
import { db } from "../client"
import { routeShare, savedRoute, type RouteShare } from "../schema"

export interface PublicSharedRoute {
  shareId: string
  token: string
  routeId: string
  name: string
  userName: string | null
  metrics: unknown
  trackSimplified: unknown
  createdAt: Date
}

/**
 * Owner-scoped helper to create a share link for a route.
 * AGENTS.md Hard Rule: First parameter is always userId.
 */
export async function createRouteShare(
  userId: string,
  routeId: string,
  token: string
): Promise<RouteShare> {
  const [created] = await db
    .insert(routeShare)
    .values({
      createdBy: userId,
      routeId,
      token,
    })
    .returning()

  return created
}

/**
 * Owner-scoped helper to retrieve an existing share link for a route.
 */
export async function getRouteShareByRoute(
  userId: string,
  routeId: string
): Promise<RouteShare | null> {
  const rows = await db
    .select()
    .from(routeShare)
    .where(and(eq(routeShare.createdBy, userId), eq(routeShare.routeId, routeId)))
    .limit(1)

  return rows[0] ?? null
}

/**
 * Owner-scoped helper to revoke (permanently delete) a share link.
 */
export async function revokeRouteShare(
  userId: string,
  shareId: string
): Promise<boolean> {
  const deleted = await db
    .delete(routeShare)
    .where(and(eq(routeShare.createdBy, userId), eq(routeShare.id, shareId)))
    .returning({ id: routeShare.id })

  return deleted.length > 0
}

/**
 * Public read-only token resolver for /r/[token].
 * Intentionally returns ONLY safe display fields (never gpxObjectKey or owner userId).
 */
export async function resolvePublicRouteByToken(
  token: string
): Promise<PublicSharedRoute | null> {
  const rows = await db
    .select({
      shareId: routeShare.id,
      token: routeShare.token,
      routeId: savedRoute.id,
      name: savedRoute.name,
      userName: savedRoute.userName,
      metrics: savedRoute.metrics,
      trackSimplified: savedRoute.trackSimplified,
      createdAt: savedRoute.createdAt,
    })
    .from(routeShare)
    .innerJoin(savedRoute, eq(routeShare.routeId, savedRoute.id))
    .where(and(eq(routeShare.token, token), eq(savedRoute.hidden, false)))
    .limit(1)

  return rows[0] ?? null
}
