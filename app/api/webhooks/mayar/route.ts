import { NextResponse } from "next/server"
import { z } from "zod"
import { verifyMayarWebhookToken } from "@/lib/payment/mayar"
import { processPaymentWebhookEvent } from "@/lib/payment/settlement"
import {
  getSubscriptionByOrderId,
  getSubscriptionByTransactionId,
} from "@/lib/db/queries/subscriptions"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"

const MayarWebhookSchema = z.object({
  event: z.string().min(1),
  data: z.object({
    id: z.string().min(1),
    transactionId: z.string().min(1),
    amount: z.coerce.number(),
    customerName: z.string().optional(),
    customerEmail: z.string().optional(),
    status: z.string().min(1),
  }),
})

/**
 * Mayar.id Webhook Notification Handler.
 * Secured via constant-time secret query token (?token=MAYAR_WEBHOOK_TOKEN).
 */
export async function POST(request: Request) {
  const url = new URL(request.url)
  const token = url.searchParams.get("token")

  if (!verifyMayarWebhookToken(token)) {
    logger.warn("Rejected Mayar webhook with invalid or missing token")
    return NextResponse.json(
      { ok: false, error: "Invalid webhook token" },
      { status: 401 }
    )
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400 }
    )
  }

  const parsed = MayarWebhookSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Missing required Mayar webhook fields" },
      { status: 400 }
    )
  }

  const { event, data } = parsed.data

  const sub =
    (await getSubscriptionByTransactionId(data.transactionId)) ??
    (await getSubscriptionByOrderId(data.id))

  if (!sub) {
    logger.warn(
      { transactionId: data.transactionId, mayarId: data.id },
      "Mayar webhook received for unknown transaction"
    )
    return NextResponse.json(
      { ok: false, error: "Order not found" },
      { status: 404 }
    )
  }

  const upperStatus = data.status.toUpperCase()
  const isSettled = event === "payment.received" && upperStatus === "PAID"
  const isFailedOrExpired =
    upperStatus === "EXPIRED" ||
    upperStatus === "FAILED" ||
    upperStatus === "CANCELLED"

  return processPaymentWebhookEvent({
    provider: "mayar",
    subscription: sub,
    transactionId: data.transactionId,
    paidAmount: Math.round(data.amount),
    transactionStatus: data.status,
    outcome: isSettled
      ? "settled"
      : isFailedOrExpired
        ? "failed_or_expired"
        : "pending",
    rawPayload: rawBody,
  })
}
