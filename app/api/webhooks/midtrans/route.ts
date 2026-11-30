import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { verifyMidtransSignature } from "@/lib/payment/midtrans"
import { PRO_PRICING } from "@/lib/entitlements/config"
import {
  getSubscriptionByOrderId,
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
import { user } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"

const MidtransWebhookSchema = z.object({
  order_id: z.string().min(1),
  status_code: z.string().min(1),
  gross_amount: z.string().min(1),
  signature_key: z.string().min(1),
  transaction_status: z.string().min(1),
  transaction_id: z.string().optional(),
  fraud_status: z.string().optional(),
  payment_type: z.string().optional(),
})

/**
 * Midtrans QRIS Webhook Notification Handler (P5-T3).
 *
 * Security & idempotency guarantees:
 * 1. Zod validates required payload fields.
 * 2. Constant-time SHA512 signature verification against MIDTRANS_SERVER_KEY.
 * 3. Verifies gross_amount matches the stored subscription order amount.
 * 4. Idempotent settlement: repeated webhooks for an already-active order succeed cleanly
 *    without double-extending the 30-day period or sending duplicate receipt emails.
 */
export async function POST(request: Request) {
  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400 }
    )
  }

  const parsed = MidtransWebhookSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Missing required Midtrans notification fields" },
      { status: 400 }
    )
  }

  const notification = parsed.data

  // 1. Verify Midtrans SHA512 signature
  const isValidSignature = verifyMidtransSignature({
    orderId: notification.order_id,
    statusCode: notification.status_code,
    grossAmount: notification.gross_amount,
    signatureKey: notification.signature_key,
  })

  if (!isValidSignature) {
    logger.warn(
      { orderId: notification.order_id },
      "Rejected Midtrans webhook with invalid signature"
    )
    return NextResponse.json(
      { ok: false, error: "Invalid signature" },
      { status: 401 }
    )
  }

  // 2. Lookup subscription order
  const sub = await getSubscriptionByOrderId(notification.order_id)
  if (!sub) {
    logger.warn(
      { orderId: notification.order_id },
      "Midtrans webhook received for unknown order_id"
    )
    return NextResponse.json(
      { ok: false, error: "Order not found" },
      { status: 404 }
    )
  }

  // 3. Validate amount integrity
  const paidAmount = Math.round(Number(notification.gross_amount))
  if (!Number.isFinite(paidAmount) || paidAmount !== sub.amount) {
    logger.warn(
      {
        orderId: notification.order_id,
        expected: sub.amount,
        received: paidAmount,
      },
      "Midtrans webhook gross_amount mismatch"
    )
    return NextResponse.json(
      { ok: false, error: "Amount mismatch" },
      { status: 400 }
    )
  }

  // 4. Record transaction event
  try {
    await recordPaymentTransaction(sub.userId, {
      orderId: sub.orderId,
      transactionId: notification.transaction_id ?? null,
      grossAmount: paidAmount,
      transactionStatus: notification.transaction_status,
      rawPayload: rawBody,
    })
  } catch (err) {
    logger.warn(
      { err, orderId: sub.orderId },
      "Could not upsert payment_transaction log"
    )
  }

  const status = notification.transaction_status
  const isSettled =
    status === "settlement" ||
    (status === "capture" && notification.fraud_status !== "challenge")
  const isFailedOrExpired =
    status === "expire" || status === "cancel" || status === "deny"

  if (isSettled) {
    // Idempotency: if this order is already active, do not extend again
    if (sub.status === "active") {
      return NextResponse.json({ ok: true, idempotent: true })
    }

    // Extend from current active periodEnd if renewing early, else start now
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
      action: "payment.qris.settled",
      entityType: "subscription",
      entityId: sub.id,
      payload: {
        orderId: sub.orderId,
        amount: paidAmount,
        periodEnd: periodEnd.toISOString(),
      },
    })

    // Send Indonesian QRIS receipt email via Resend (best-effort)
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
        { err: emailErr, orderId: sub.orderId },
        "Failed to send QRIS receipt email"
      )
    }

    return NextResponse.json({
      ok: true,
      status: "active",
      periodEnd: periodEnd.toISOString(),
    })
  }

  if (isFailedOrExpired) {
    if (sub.status === "pending") {
      await markSubscriptionExpired(sub.id)
      void writeAuditLog({
        userId: sub.userId,
        action: "payment.qris.expired",
        entityType: "subscription",
        entityId: sub.id,
        payload: { orderId: sub.orderId, transactionStatus: status },
      })
    }
    return NextResponse.json({ ok: true, status: "expired" })
  }

  return NextResponse.json({ ok: true, status })
}
