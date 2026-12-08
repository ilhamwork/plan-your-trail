import crypto from "node:crypto"
import { z } from "zod"
import { env } from "../env"
import type {
  CheckoutSessionResult,
  CreateCheckoutInput,
  PaymentProvider,
} from "./types"

const MayarCreatePaymentResponseSchema = z.object({
  statusCode: z.number(),
  messages: z.string(),
  data: z.object({
    id: z.string().min(1),
    transactionId: z.string().min(1),
    link: z.string().url(),
  }),
})

function getMayarBaseUrl(): string {
  const isProd = env().MAYAR_IS_PRODUCTION === "true"
  return isProd ? "https://api.mayar.id" : "https://api.mayar.io"
}

/**
 * Creates a Mayar Headless payment request (POST /hl/v1/payment/create).
 * Returns a hosted checkout link and Mayar transactionId.
 * Outside production, falls back to a deterministic mock when MAYAR_API_KEY is unset.
 */
export async function createMayarCheckout(
  input: CreateCheckoutInput
): Promise<CheckoutSessionResult> {
  const envVars = env()
  const apiKey = envVars.MAYAR_API_KEY
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  const appUrl =
    envVars.NEXT_PUBLIC_APP_URL ||
    envVars.BETTER_AUTH_URL ||
    "https://planyourtrail.run"
  const redirectUrl = input.redirectUrl ?? `${appUrl}/pricing?checkout=pending`

  if (!apiKey) {
    if (envVars.NODE_ENV === "production") {
      throw new Error("MAYAR_API_KEY is not configured")
    }
    const mockTxId = `mock-mayar-tx-${crypto.randomUUID()}`
    const mockLink = `${appUrl}/pricing?mockMayarOrder=${encodeURIComponent(input.orderId)}`
    return {
      provider: "mayar",
      mode: "redirect",
      orderId: input.orderId,
      transactionId: mockTxId,
      transactionStatus: "pending",
      amount: input.amount,
      expiresAt,
      checkoutUrl: mockLink,
      rawPayload: {
        mock: true,
        orderId: input.orderId,
        transactionId: mockTxId,
        link: mockLink,
      },
    }
  }

  const baseUrl = getMayarBaseUrl()
  const payload = {
    name: input.customerName || input.customerEmail.split("@")[0] || "Runner",
    email: input.customerEmail,
    amount: input.amount,
    mobile: input.customerMobile || "080000000000",
    redirectURL: redirectUrl,
    description:
      input.description || `PlanYourTrail Pro (30 Hari) - ${input.orderId}`,
    expiredAt: expiresAt,
  }

  const res = await fetch(`${baseUrl}/hl/v1/payment/create`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  })

  const rawJson = (await res.json().catch(() => ({}))) as Record<string, unknown>

  if (!res.ok) {
    throw new Error(
      `Mayar create payment error (${res.status}): ${JSON.stringify(rawJson).slice(0, 200)}`
    )
  }

  const parsed = MayarCreatePaymentResponseSchema.parse(rawJson)

  return {
    provider: "mayar",
    mode: "redirect",
    orderId: input.orderId,
    transactionId: parsed.data.transactionId,
    transactionStatus: "pending",
    amount: input.amount,
    expiresAt,
    checkoutUrl: parsed.data.link,
    rawPayload: {
      mayarId: parsed.data.id,
      transactionId: parsed.data.transactionId,
      link: parsed.data.link,
    },
  }
}

/**
 * Constant-time verification of the secret query token attached to Mayar's webhook URL.
 */
export function verifyMayarWebhookToken(receivedToken: string | null): boolean {
  const expected = env().MAYAR_WEBHOOK_TOKEN
  if (!expected || !receivedToken) return false

  const a = Buffer.from(receivedToken)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export const mayarProvider: PaymentProvider = {
  name: "mayar",
  createCheckout: createMayarCheckout,
}
