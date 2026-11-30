import { NextResponse } from "next/server"
import { verifyCronRequest } from "@/lib/cron/auth"
import { PRO_PRICING } from "@/lib/entitlements/config"
import {
  findSubscriptionsExpiringSoon,
  markRenewalReminderSent,
  findExpiredActiveSubscriptions,
  markSubscriptionExpired,
  getActiveSubscription,
} from "@/lib/db/queries/subscriptions"
import { upsertProfile } from "@/lib/db/queries/profiles"
import { syncDowngradeRetention } from "@/lib/db/queries/routes"
import { writeAuditLog } from "@/lib/db/queries/audit-log"
import { sendQrisRenewalReminderEmail } from "@/lib/email/client"
import { env } from "@/lib/env"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"

/**
 * Scheduled Subscriptions Lifecycle Cron (P7-T3 & P8-T2).
 * Protected by Authorization: Bearer ${CRON_SECRET}.
 *
 * 1. Sends H-3 QRIS renewal reminder emails via Resend for subscriptions nearing expiry.
 * 2. Expires overdue active subscriptions, downgrades profile.plan -> 'free' if no other
 *    active subscription exists, and archives routes beyond Free tier's 3-route limit
 *    (hidden = true, preserving rows & MinIO files).
 */
export async function GET(request: Request) {
  const authResult = verifyCronRequest(request)
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, error: authResult.error },
      { status: authResult.status }
    )
  }

  const appUrl =
    env().NEXT_PUBLIC_APP_URL ||
    env().BETTER_AUTH_URL ||
    "https://planyourtrail.run"

  let remindersSent = 0
  let subscriptionsExpired = 0
  let usersDowngraded = 0
  let routesArchived = 0

  try {
    // 1. Send H-3 renewal reminders
    const expiringSoon = await findSubscriptionsExpiringSoon(
      PRO_PRICING.reminderDaysBeforeExpiry
    )

    for (const item of expiringSoon) {
      const daysRemaining = Math.max(
        1,
        Math.ceil(
          (item.periodEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        )
      )

      const emailRes = await sendQrisRenewalReminderEmail(item.email, {
        name: item.name,
        periodEnd: item.periodEnd,
        daysRemaining,
        renewUrl: `${appUrl}/pricing`,
      })

      if (emailRes.ok) {
        await markRenewalReminderSent(item.subscriptionId)
        remindersSent += 1
      }
    }

    // 2. Expire overdue subscriptions & enforce downgrade retention
    const overdue = await findExpiredActiveSubscriptions()
    for (const sub of overdue) {
      await markSubscriptionExpired(sub.id)
      subscriptionsExpired += 1

      // Check if user renewed early with another active subscription
      const stillActive = await getActiveSubscription(sub.userId)
      if (!stillActive) {
        await upsertProfile(sub.userId, "free")
        const { hiddenCount } = await syncDowngradeRetention(sub.userId)
        usersDowngraded += 1
        routesArchived += hiddenCount

        void writeAuditLog({
          userId: sub.userId,
          action: "subscription.downgraded",
          entityType: "subscription",
          entityId: sub.id,
          payload: { orderId: sub.orderId, routesArchived: hiddenCount },
        })
      }
    }

    return NextResponse.json({
      ok: true,
      remindersSent,
      subscriptionsExpired,
      usersDowngraded,
      routesArchived,
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    logger.error({ err }, "Subscriptions lifecycle cron failed")
    return NextResponse.json(
      { ok: false, error: "Failed to process subscription lifecycle" },
      { status: 500 }
    )
  }
}
