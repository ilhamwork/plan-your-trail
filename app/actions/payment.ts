"use server"

import crypto from "node:crypto"
import { z } from "zod"
import { getSession } from "@/lib/auth"
import { PRO_PRICING, RATE_LIMITS } from "@/lib/entitlements/config"
import { checkRateLimit } from "@/lib/rate-limit"
import {
  createCheckoutSession,
  type CheckoutMode,
  type PaymentProviderName,
} from "@/lib/payment"
import {
  createPendingSubscription,
  getSubscriptionByOrderId,
  recordPaymentTransaction,
} from "@/lib/db/queries/subscriptions"
import { writeAuditLog } from "@/lib/db/queries/audit-log"
import { getServerTranslations } from "@/lib/i18n/server"
import { logger } from "@/lib/logger"
import type { ActionResult } from "@/lib/types"

export interface CheckoutData {
  provider: PaymentProviderName
  mode: CheckoutMode
  orderId: string
  amount: number
  qrCodeUrl?: string
  qrString?: string
  checkoutUrl?: string
  expiresAt: string
}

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

const CreateCheckoutSchema = z
  .object({
    provider: z.enum(["midtrans", "mayar"]).optional(),
  })
  .strict()
  .optional()

const CheckPaymentStatusSchema = z
  .object({
    orderId: z.string().min(4).max(80),
  })
  .strict()

/**
 * Provider-agnostic checkout action for 30 days of PlanYourTrail Pro.
 * Uses PAYMENT_PROVIDER env by default, or an explicit provider override.
 */
export async function createCheckoutAction(
  rawInput?: unknown
): Promise<ActionResult<CheckoutData>> {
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

  const parsed = CreateCheckoutSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: t("actions.paymentInvalidOrder"),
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
    const checkout = await createCheckoutSession(
      {
        orderId,
        amount,
        customerEmail: user.email,
        customerName: user.name ?? undefined,
      },
      parsed.data?.provider
    )

    await createPendingSubscription(user.id, {
      orderId: checkout.orderId,
      amount,
      paymentType: checkout.mode === "qris" ? PRO_PRICING.paymentType : checkout.provider,
    })

    await recordPaymentTransaction(user.id, {
      orderId: checkout.orderId,
      transactionId: checkout.transactionId || null,
      grossAmount: amount,
      transactionStatus: checkout.transactionStatus,
      qrCodeUrl: checkout.qrCodeUrl ?? checkout.checkoutUrl ?? null,
      expiresAt: new Date(checkout.expiresAt),
      rawPayload: checkout.rawPayload,
    })

    void writeAuditLog({
      userId: user.id,
      action: `payment.${checkout.provider}.created`,
      entityType: "subscription",
      entityId: checkout.orderId,
      payload: { amount, provider: checkout.provider, mode: checkout.mode },
    })

    return {
      ok: true,
      data: {
        provider: checkout.provider,
        mode: checkout.mode,
        orderId: checkout.orderId,
        amount,
        qrCodeUrl: checkout.qrCodeUrl,
        qrString: checkout.qrString,
        checkoutUrl: checkout.checkoutUrl,
        expiresAt: checkout.expiresAt,
      },
    }
  } catch (err) {
    logger.error({ err, userId: user.id, orderId }, "Failed to initiate payment checkout")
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
 * Initiates a new Rp 29.000 Midtrans QRIS payment for 30 days of PlanYourTrail Pro.
 * Preserved for QrisCheckoutModal compatibility.
 */
export async function createQrisPaymentAction(): Promise<
  ActionResult<QrisCheckoutData>
> {
  const res = await createCheckoutAction({ provider: "midtrans" })
  if (!res.ok) return res

  return {
    ok: true,
    data: {
      orderId: res.data.orderId,
      amount: res.data.amount,
      qrCodeUrl: res.data.qrCodeUrl ?? "",
      qrString: res.data.qrString,
      expiresAt: res.data.expiresAt,
    },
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
