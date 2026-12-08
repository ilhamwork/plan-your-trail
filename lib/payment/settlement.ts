import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { PRO_PRICING } from "@/lib/entitlements/config"
import {
  getActiveSubscription,
  activateSubscriptionByOrderId,
  markSubscriptionExpired,
  recordPaymentTransaction,
} from "@/lib/db/queries/subscriptions"
import { upsertProfile } from "@/lib/db/queries/profiles"
import { restoreHiddenRoutes } from "@/lib/db/queries/routes"
import { writeAuditLog } from "@/lib/db/queries/audit-log"
import { sendQrisReceiptEmail } from "@/lib/email/client"
import { db } from "@/lib/db"
import { user, type Subscription } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { logger } from "@/lib/logger"
import type { PaymentProviderName } from "./types"

export type WebhookOutcome = "settled" | "failed_or_expired" | "pending"

export interface ProcessWebhookEventInput {
  provider: PaymentProviderName
  subscription: Subscription
  transactionId?: string | null
  paidAmount: number
  transactionStatus: string
  outcome: WebhookOutcome
  rawPayload: unknown
}

/**
 * Provider-agnostic webhook settlement handler.
 * Handles transaction logging, idempotent 30-day Pro activation,
 * hidden route restoration, audit logging, and receipt email.
 */
export async function processPaymentWebhookEvent(
  input: ProcessWebhookEventInput
): Promise<NextResponse> {
  const {
    provider,
    subscription: sub,
    transactionId,
    paidAmount,
    transactionStatus,
    outcome,
    rawPayload,
  } = input

  if (!Number.isFinite(paidAmount) || paidAmount !== sub.amount) {
    logger.warn(
      {
        provider,
        orderId: sub.orderId,
        expected: sub.amount,
        received: paidAmount,
      },
      "Payment webhook amount mismatch"
    )
    return NextResponse.json(
      { ok: false, error: "Amount mismatch" },
      { status: 400 }
    )
  }

  try {
    await recordPaymentTransaction(sub.userId, {
      orderId: sub.orderId,
      transactionId: transactionId ?? null,
      grossAmount: paidAmount,
      transactionStatus,
      rawPayload,
    })
  } catch (err) {
    logger.warn(
      { err, provider, orderId: sub.orderId },
      "Could not upsert payment_transaction log"
    )
  }

  if (outcome === "settled") {
    if (sub.status === "active") {
      return NextResponse.json({ ok: true, idempotent: true })
    }

    const existingActive = await getActiveSubscription(sub.userId)
    const now = new Date()
    const baseStart =
      existingActive?.periodEnd &&
      new Date(existingActive.periodEnd).getTime() > now.getTime()
        ? new Date(existingActive.periodEnd)
        : now

    const periodEnd = new Date(
      baseStart.getTime() + PRO_PRICING.durationDays * 24 * 60 * 60 * 1000
    )

    await activateSubscriptionByOrderId(sub.orderId, now, periodEnd)
    await upsertProfile(sub.userId, "pro")
    await restoreHiddenRoutes(sub.userId)

    void writeAuditLog({
      userId: sub.userId,
      action: `payment.${provider}.settled`,
      entityType: "subscription",
      entityId: sub.id,
      payload: {
        provider,
        orderId: sub.orderId,
        amount: paidAmount,
        periodEnd: periodEnd.toISOString(),
      },
    })

    try {
      const [userRow] = await db
        .select({ email: user.email, name: user.name })
        .from(user)
        .where(eq(user.id, sub.userId))
        .limit(1)

      if (userRow?.email) {
        const appUrl =
          env().NEXT_PUBLIC_APP_URL ||
          env().BETTER_AUTH_URL ||
          "https://planyourtrail.run"
        await sendQrisReceiptEmail(userRow.email, {
          name: userRow.name,
          orderId: sub.orderId,
          amountIdr: paidAmount,
          periodStart: now,
          periodEnd,
          accountUrl: `${appUrl}/account/subscription`,
        })
      }
    } catch (emailErr) {
      logger.warn(
        { err: emailErr, provider, orderId: sub.orderId },
        "Failed to send payment receipt email"
      )
    }

    return NextResponse.json({
      ok: true,
      status: "active",
      periodEnd: periodEnd.toISOString(),
    })
  }

  if (outcome === "failed_or_expired") {
    if (sub.status === "pending") {
      await markSubscriptionExpired(sub.id)
      void writeAuditLog({
        userId: sub.userId,
        action: `payment.${provider}.expired`,
        entityType: "subscription",
        entityId: sub.id,
        payload: { provider, orderId: sub.orderId, transactionStatus },
      })
    }
    return NextResponse.json({ ok: true, status: "expired" })
  }

  return NextResponse.json({ ok: true, status: transactionStatus })
}
