import { NextResponse } from "next/server"
import { z } from "zod"
import { verifyMidtransSignature } from "@/lib/payment/midtrans"
import { processPaymentWebhookEvent } from "@/lib/payment/settlement"
import { getSubscriptionByOrderId } from "@/lib/db/queries/subscriptions"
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
 * Midtrans QRIS Webhook Notification Handler.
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

  const status = notification.transaction_status
  const isSettled =
    status === "settlement" ||
    (status === "capture" && notification.fraud_status !== "challenge")
  const isFailedOrExpired =
    status === "expire" || status === "cancel" || status === "deny"

  return processPaymentWebhookEvent({
    provider: "midtrans",
    subscription: sub,
    transactionId: notification.transaction_id ?? null,
    paidAmount: Math.round(Number(notification.gross_amount)),
    transactionStatus: status,
    outcome: isSettled
      ? "settled"
      : isFailedOrExpired
        ? "failed_or_expired"
        : "pending",
    rawPayload: rawBody,
  })
}
