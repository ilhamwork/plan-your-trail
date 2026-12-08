import crypto from "node:crypto"
import { env } from "../env"
import type {
  CheckoutSessionResult,
  CreateCheckoutInput,
  PaymentProvider,
} from "./types"

export interface QrisChargeInput {
  orderId: string
  grossAmount: number
  customerEmail: string
  customerName?: string
}

export interface QrisChargeResult {
  orderId: string
  transactionId: string
  transactionStatus: string
  grossAmount: number
  qrCodeUrl: string
  qrString?: string
  expiresAt: string
  rawPayload: Record<string, unknown>
}

function getMidtransBaseUrl(): string {
  const isProd = env().MIDTRANS_IS_PRODUCTION === "true"
  return isProd
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com"
}

/**
 * Initiates a Midtrans QRIS charge via Core API (/v2/charge).
 * Returns the QR code image URL, QRIS string, and 15-minute expiry timestamp.
 */
export async function createQrisCharge(
  input: QrisChargeInput
): Promise<QrisChargeResult> {
  const envVars = env()
  const serverKey = envVars.MIDTRANS_SERVER_KEY

  // Allow clean local dev / test simulation when Midtrans key is not configured outside production
  if (!serverKey) {
    if (envVars.NODE_ENV === "production") {
      throw new Error("MIDTRANS_SERVER_KEY is not configured")
    }
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()
    const mockQrString = `00020101021226580014ID.CO.PLANYOURTRAIL.MOCK0215${input.orderId}5405${input.grossAmount}5802ID5913PLANYOURTRAIL6304MOCK`
    const mockQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(mockQrString)}`
    return {
      orderId: input.orderId,
      transactionId: `mock-tx-${crypto.randomUUID()}`,
      transactionStatus: "pending",
      grossAmount: input.grossAmount,
      qrCodeUrl: mockQrUrl,
      qrString: mockQrString,
      expiresAt,
      rawPayload: {
        mock: true,
        order_id: input.orderId,
        gross_amount: String(input.grossAmount),
        payment_type: "qris",
      },
    }
  }

  const baseUrl = getMidtransBaseUrl()
  const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`

  const payload = {
    payment_type: "qris",
    transaction_details: {
      order_id: input.orderId,
      gross_amount: input.grossAmount,
    },
    item_details: [
      {
        id: "PYT-PRO-30D",
        price: input.grossAmount,
        quantity: 1,
        name: "PlanYourTrail Pro (30 Hari)",
      },
    ],
    customer_details: {
      first_name: input.customerName || "Trail Runner",
      email: input.customerEmail,
    },
    qris: {
      acquirer: "gopay",
    },
    custom_expiry: {
      expiry_duration: 15,
      unit: "minute",
    },
  }

  const response = await fetch(`${baseUrl}/v2/charge`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  })

  if (!response.ok) {
    throw new Error(`Midtrans charge failed with HTTP ${response.status}`)
  }

  const data = (await response.json()) as Record<string, unknown>
  const statusCode = String(data.status_code ?? "")
  if (statusCode && !statusCode.startsWith("2")) {
    throw new Error(
      `Midtrans charge rejected: ${String(data.status_message ?? statusCode)}`
    )
  }

  const actions = Array.isArray(data.actions)
    ? (data.actions as Array<{ name?: string; url?: string }>)
    : []
  const qrAction = actions.find((a) => a.name === "generate-qr-code")
  const qrCodeUrl = qrAction?.url ?? ""

  if (!qrCodeUrl) {
    throw new Error("Midtrans response did not include generate-qr-code URL")
  }

  const expiryRaw = typeof data.expiry_time === "string" ? data.expiry_time : null
  const expiresAt = expiryRaw
    ? new Date(expiryRaw.replace(" ", "T") + "+07:00").toISOString()
    : new Date(Date.now() + 15 * 60 * 1000).toISOString()

  return {
    orderId: String(data.order_id ?? input.orderId),
    transactionId: String(data.transaction_id ?? ""),
    transactionStatus: String(data.transaction_status ?? "pending"),
    grossAmount: Math.round(Number(data.gross_amount ?? input.grossAmount)),
    qrCodeUrl,
    qrString: typeof data.qr_string === "string" ? data.qr_string : undefined,
    expiresAt,
    rawPayload: data,
  }
}

/**
 * Verifies Midtrans webhook SHA512 signature in constant time.
 * Formula: SHA512(order_id + status_code + gross_amount + server_key)
 */
export function verifyMidtransSignature(params: {
  orderId: string
  statusCode: string
  grossAmount: string
  signatureKey: string
  serverKey?: string
}): boolean {
  const key = params.serverKey ?? env().MIDTRANS_SERVER_KEY
  if (!key || !params.signatureKey) return false

  const expected = crypto
    .createHash("sha512")
    .update(`${params.orderId}${params.statusCode}${params.grossAmount}${key}`)
    .digest("hex")

  const expectedBuf = Buffer.from(expected, "utf8")
  const providedBuf = Buffer.from(params.signatureKey.toLowerCase(), "utf8")

  if (expectedBuf.length !== providedBuf.length) {
    return false
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf)
}

export const midtransProvider: PaymentProvider = {
  name: "midtrans",
  async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSessionResult> {
    const charge = await createQrisCharge({
      orderId: input.orderId,
      grossAmount: input.amount,
      customerEmail: input.customerEmail,
      customerName: input.customerName,
    })

    return {
      provider: "midtrans",
      mode: "qris",
      orderId: charge.orderId,
      transactionId: charge.transactionId,
      transactionStatus: charge.transactionStatus,
      amount: charge.grossAmount,
      expiresAt: charge.expiresAt,
      qrCodeUrl: charge.qrCodeUrl,
      qrString: charge.qrString,
      rawPayload: charge.rawPayload,
    }
  },
}
