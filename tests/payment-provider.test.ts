import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { POST as mayarWebhookPOST } from "@/app/api/webhooks/mayar/route"
import { createCheckoutSession, getPaymentProvider } from "@/lib/payment"
import { verifyMayarWebhookToken } from "@/lib/payment/mayar"
import { setDbForTesting } from "@/lib/db/client"
import { _resetEnvForTesting } from "@/lib/env"
import { PRO_PRICING } from "@/lib/entitlements/config"

describe("Provider-agnostic payment framework & Mayar adapter", () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.PAYMENT_PROVIDER = "midtrans"
    process.env.MAYAR_WEBHOOK_TOKEN = "mayar-secret-token-xyz"
    delete process.env.MIDTRANS_SERVER_KEY
    delete process.env.MAYAR_API_KEY
    _resetEnvForTesting()
    setDbForTesting(null)
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    _resetEnvForTesting()
    setDbForTesting(null)
    vi.restoreAllMocks()
  })

  it("selects payment provider from PAYMENT_PROVIDER env or override", () => {
    expect(getPaymentProvider().name).toBe("midtrans")
    expect(getPaymentProvider("mayar").name).toBe("mayar")

    process.env.PAYMENT_PROVIDER = "mayar"
    _resetEnvForTesting()
    expect(getPaymentProvider().name).toBe("mayar")
  })

  it("creates mock checkout sessions for both midtrans (qris) and mayar (redirect)", async () => {
    const midtransRes = await createCheckoutSession(
      {
        orderId: "PYT-MID-1",
        amount: PRO_PRICING.monthlyAmountIdr,
        customerEmail: "runner@test.com",
      },
      "midtrans"
    )
    expect(midtransRes.provider).toBe("midtrans")
    expect(midtransRes.mode).toBe("qris")
    expect(midtransRes.qrCodeUrl).toBeTruthy()

    const mayarRes = await createCheckoutSession(
      {
        orderId: "PYT-MAY-1",
        amount: PRO_PRICING.monthlyAmountIdr,
        customerEmail: "runner@test.com",
      },
      "mayar"
    )
    expect(mayarRes.provider).toBe("mayar")
    expect(mayarRes.mode).toBe("redirect")
    expect(mayarRes.checkoutUrl).toContain("PYT-MAY-1")
  })

  it("verifies Mayar webhook query token in constant time", () => {
    expect(verifyMayarWebhookToken("mayar-secret-token-xyz")).toBe(true)
    expect(verifyMayarWebhookToken("wrong-token")).toBe(false)
    expect(verifyMayarWebhookToken(null)).toBe(false)
  })

  it("rejects Mayar webhook with invalid token (401)", async () => {
    const req = new Request(
      "http://localhost:3000/api/webhooks/mayar?token=bad-token",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event: "payment.received",
          data: {
            id: "mayar-id-1",
            transactionId: "mayar-tx-1",
            amount: PRO_PRICING.monthlyAmountIdr,
            status: "PAID",
          },
        }),
      }
    )

    const res = await mayarWebhookPOST(req)
    expect(res.status).toBe(401)
  })

  it("activates 30-day Pro subscription on valid Mayar payment.received webhook", async () => {
    let selectCount = 0
    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([
              {
                sub: {
                  id: "sub-mayar-1",
                  userId: "user-mayar-1",
                  orderId: "PYT-MAYAR-100",
                  status: "pending",
                  amount: PRO_PRICING.monthlyAmountIdr,
                },
              },
            ]),
          }),
        }),
        where: vi.fn().mockImplementation(() => ({
          limit: vi.fn().mockImplementation(async () => {
            selectCount += 1
            if (selectCount === 1) {
              return [{ email: "runner@test.com", name: "Ilham" }]
            }
            return []
          }),
          orderBy: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        })),
      }),
    })

    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "tx-1" }]),
        }),
        returning: vi.fn().mockResolvedValue([]),
      }),
    })

    const mockUpdate = vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "sub-mayar-1", status: "active" }]),
        }),
      }),
    })

    setDbForTesting({
      select: mockSelect,
      insert: mockInsert,
      update: mockUpdate,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const req = new Request(
      "http://localhost:3000/api/webhooks/mayar?token=mayar-secret-token-xyz",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event: "payment.received",
          data: {
            id: "mayar-id-1",
            transactionId: "mayar-tx-1",
            amount: PRO_PRICING.monthlyAmountIdr,
            customerEmail: "runner@test.com",
            status: "PAID",
          },
        }),
      }
    )

    const res = await mayarWebhookPOST(req)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { ok: boolean; status: string }
    expect(body.ok).toBe(true)
    expect(body.status).toBe("active")
    expect(mockUpdate).toHaveBeenCalled()
  })
})
