"use server"

import crypto from "node:crypto"
import { z } from "zod"
import { getSession } from "@/lib/auth"
import { PRO_PRICING, RATE_LIMITS } from "@/lib/entitlements/config"
import { checkRateLimit } from "@/lib/rate-limit"
import { createQrisCharge } from "@/lib/payment/midtrans"
import {
  createPendingSubscription,
  getSubscriptionByOrderId,
  recordPaymentTransaction,
} from "@/lib/db/queries/subscriptions"
import { writeAuditLog } from "@/lib/db/queries/audit-log"
import { getServerTranslations } from "@/lib/i18n/server"
import { logger } from "@/lib/logger"
import type { ActionResult } from "@/lib/types"

export interface QrisCheckoutData {
  orderId: string
  amount: number
  qrCodeUrl: string
  qrString?: string
  expiresAt: string
}

export interface QrisPaymentStatusData {
  orderId: string
  status: string
  periodEnd: string | null
}

const CheckPaymentStatusSchema = z
  .object({
    orderId: z.string().min(4).max(80),
  })
  .strict()

/**
 * Initiates a new Rp 29.900 Midtrans QRIS payment for 30 days of PlanYourTrail Pro.
 */
export async function createQrisPaymentAction(): Promise<
  ActionResult<QrisCheckoutData>
> {
  const [{ t }, session] = await Promise.all([
    getServerTranslations(),
    getSession(),
  ])

  if (!session?.user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: t("actions.paymentUnauthorized"),
      },
    }
  }

  const user = session.user

  const rateLimitResult = await checkRateLimit(
    `payment_qris:${user.id}`,
    RATE_LIMITS.paymentCreatePerHour,
    RATE_LIMITS.paymentCreateWindowSeconds
  )

  if (!rateLimitResult.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: t("actions.paymentRateLimited"),
      },
    }
  }

  const orderId = `PYT-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`
  const amount = PRO_PRICING.monthlyAmountIdr

  try {
    const charge = await createQrisCharge({
      orderId,
      grossAmount: amount,
      customerEmail: user.email,
      customerName: user.name ?? undefined,
    })

    await createPendingSubscription(user.id, {
      orderId: charge.orderId,
      amount,
      paymentType: PRO_PRICING.paymentType,
    })

    await recordPaymentTransaction(user.id, {
      orderId: charge.orderId,
      transactionId: charge.transactionId || null,
      grossAmount: amount,
      transactionStatus: charge.transactionStatus,
      qrCodeUrl: charge.qrCodeUrl,
      expiresAt: new Date(charge.expiresAt),
      rawPayload: charge.rawPayload,
    })

    void writeAuditLog({
      userId: user.id,
      action: "payment.qris.created",
      entityType: "subscription",
      entityId: charge.orderId,
      payload: { amount },
    })

    return {
      ok: true,
      data: {
        orderId: charge.orderId,
        amount,
        qrCodeUrl: charge.qrCodeUrl,
        qrString: charge.qrString,
        expiresAt: charge.expiresAt,
      },
    }
  } catch (err) {
    logger.error({ err, userId: user.id, orderId }, "Failed to initiate QRIS payment")
    return {
      ok: false,
      error: {
        code: "PAYMENT_INIT_FAILED",
        message: t("actions.paymentInitFailed"),
      },
    }
  }
}

/**
 * Owner-scoped lightweight polling action to check if webhook has activated a QRIS order.
 */
export async function checkQrisPaymentStatusAction(
  rawInput: unknown
): Promise<ActionResult<QrisPaymentStatusData>> {
  const [{ t }, session] = await Promise.all([
    getServerTranslations(),
    getSession(),
  ])

  if (!session?.user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: t("actions.paymentUnauthorized"),
      },
    }
  }

  const parsed = CheckPaymentStatusSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: t("actions.paymentInvalidOrder"),
      },
    }
  }

  const sub = await getSubscriptionByOrderId(parsed.data.orderId)
  if (!sub || sub.userId !== session.user.id) {
    return {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: t("actions.paymentNotFound"),
      },
    }
  }

  return {
    ok: true,
    data: {
      orderId: sub.orderId,
      status: sub.status,
      periodEnd: sub.periodEnd ? new Date(sub.periodEnd).toISOString() : null,
    },
  }
}
