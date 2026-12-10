import { and, desc, eq, gt } from "drizzle-orm"
import { db } from "../client"
import { account, profile, route, session, user } from "../schema"

export interface ActiveSessionItem {
  id: string
  token: string
  ipAddress: string | null
  userAgent: string | null
  createdAtIso: string
  updatedAtIso: string
  expiresAtIso: string
}

export interface AccountDetails {
  id: string
  name: string
  email: string
  emailVerified: boolean
  image: string | null
  createdAt: Date
  providers: string[]
  hasPassword: boolean
  activeSessionsCount: number
  activeSessions: ActiveSessionItem[]
  savedRoutesCount: number
  totalDistanceKm: number
  totalElevationGainM: number
  hideSegmentProTip: boolean
  hasCompletedGuides: boolean
}

function extractNumericMetric(
  metrics: unknown,
  keys: string[]
): number {
  if (!metrics || typeof metrics !== "object") return 0
  const record = metrics as Record<string, unknown>

  // Saved routes store parsed GPX stats under `metrics.stats`
  const nestedStats =
    record.stats && typeof record.stats === "object"
      ? (record.stats as Record<string, unknown>)
      : null

  for (const source of [nestedStats, record]) {
    if (!source) continue
    for (const key of keys) {
      const val = source[key]
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        return val
      }
    }
  }
  return 0
}

/**
 * Owner-scoped query helper returning complete account & profile summary
 * for the authenticated user.
 */
export async function getAccountDetails(
  userId: string
): Promise<AccountDetails | null> {
  const [userRow] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      image: user.image,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)

  if (!userRow) return null

  const now = new Date()

  const [accounts, sessionRows, userRoutes, profileRows] = await Promise.all([
    db
      .select({
        providerId: account.providerId,
        password: account.password,
      })
      .from(account)
      .where(eq(account.userId, userId)),
    db
      .select({
        id: session.id,
        token: session.token,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        expiresAt: session.expiresAt,
      })
      .from(session)
      .where(and(eq(session.userId, userId), gt(session.expiresAt, now)))
      .orderBy(desc(session.updatedAt)),
    db
      .select({
        metrics: route.metrics,
      })
      .from(route)
      .where(and(eq(route.userId, userId), eq(route.hidden, false))),
    db
      .select({
        tourEmptyDone: profile.tourEmptyDone,
        tourAnalysisDone: profile.tourAnalysisDone,
        hideSegmentProTip: profile.hideSegmentProTip,
      })
      .from(profile)
      .where(eq(profile.userId, userId))
      .limit(1),
  ])

  const providers = Array.from(new Set(accounts.map((a) => a.providerId)))
  const hasPassword = accounts.some(
    (a) => a.providerId === "credential" && Boolean(a.password)
  )

  let totalDistanceKm = 0
  let totalElevationGainM = 0
  for (const r of userRoutes) {
    totalDistanceKm += extractNumericMetric(r.metrics, [
      "totalDistanceKm",
      "totalDistance",
      "distanceKm",
    ])
    totalElevationGainM += extractNumericMetric(r.metrics, [
      "elevationGainM",
      "elevationGain",
      "totalElevationGain",
    ])
  }

  const prof = profileRows[0]

  const activeSessions: ActiveSessionItem[] = sessionRows.map((s) => ({
    id: s.id,
    token: s.token,
    ipAddress: s.ipAddress ?? null,
    userAgent: s.userAgent ?? null,
    createdAtIso: s.createdAt.toISOString(),
    updatedAtIso: s.updatedAt.toISOString(),
    expiresAtIso: s.expiresAt.toISOString(),
  }))

  return {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    emailVerified: userRow.emailVerified,
    image: userRow.image ?? null,
    createdAt: userRow.createdAt,
    providers,
    hasPassword,
    activeSessionsCount: activeSessions.length,
    activeSessions,
    savedRoutesCount: userRoutes.length,
    totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
    totalElevationGainM: Math.round(totalElevationGainM),
    hideSegmentProTip: prof?.hideSegmentProTip ?? false,
    hasCompletedGuides: Boolean(
      prof?.tourEmptyDone || prof?.tourAnalysisDone || prof?.hideSegmentProTip
    ),
  }
}

/**
 * Owner-scoped mutation helper to update the user's display name.
 */
export async function updateUserDisplayName(
  userId: string,
  name: string
): Promise<{ name: string } | null> {
  const [updated] = await db
    .update(user)
    .set({
      name,
      updatedAt: new Date(),
    })
    .where(eq(user.id, userId))
    .returning({ name: user.name })

  return updated ?? null
}

/**
 * Owner-scoped mutation helper resetting guided tour and Pro Tip visibility.
 */
export async function resetUserGuidesAndTips(userId: string): Promise<void> {
  await db
    .insert(profile)
    .values({
      userId,
      plan: "free",
      tourEmptyDone: false,
      tourAnalysisDone: false,
      hideSegmentProTip: false,
    })
    .onConflictDoUpdate({
      target: profile.userId,
      set: {
        tourEmptyDone: false,
        tourAnalysisDone: false,
        hideSegmentProTip: false,
        updatedAt: new Date(),
      },
    })
}

/**
 * Owner-scoped query returning all GPX object keys (including hidden routes)
 * so storage objects can be cleaned up before deleting the user.
 */
export async function listAllUserGpxKeys(userId: string): Promise<string[]> {
  const rows = await db
    .select({ gpxObjectKey: route.gpxObjectKey })
    .from(route)
    .where(eq(route.userId, userId))

  return rows.map((r) => r.gpxObjectKey).filter(Boolean)
}

/**
 * Owner-scoped permanent account deletion.
 * Cascades to profile, saved_route, route_share, session, account, subscription, payment_transaction.
 */
export async function deleteUserAccount(userId: string): Promise<boolean> {
  const deleted = await db
    .delete(user)
    .where(eq(user.id, userId))
    .returning({ id: user.id })

  return deleted.length > 0
}
