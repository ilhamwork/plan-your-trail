import crypto from "node:crypto"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { POST as midtransWebhookPOST } from "@/app/api/webhooks/midtrans/route"
import { GET as subscriptionsCronGET } from "@/app/api/cron/subscriptions/route"
import { verifyMidtransSignature } from "@/lib/payment/midtrans"
import {
  syncDowngradeRetention,
  restoreHiddenRoutes,
} from "@/lib/db/queries/routes"
import { setDbForTesting } from "@/lib/db/client"
import { _resetEnvForTesting } from "@/lib/env"
import { PRO_PRICING } from "@/lib/entitlements/config"

function signNotification(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string
): string {
  return crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest("hex")
}

describe("P5/P7/P8: Midtrans QRIS Webhook, Cron & Lifecycle Retention", () => {
  const originalEnv = { ...process.env }
  const SERVER_KEY = "SB-Mid-server-test-secret-key-12345"
  const CRON_SECRET = "test-cron-secret-sub-999"

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.MIDTRANS_SERVER_KEY = SERVER_KEY
    process.env.CRON_SECRET = CRON_SECRET
    _resetEnvForTesting()
    setDbForTesting(null)
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    _resetEnvForTesting()
    setDbForTesting(null)
  })

  it("verifies valid SHA512 Midtrans signatures and rejects forged ones", () => {
    const sig = signNotification("PYT-1001", "200", "29000.00", SERVER_KEY)
    expect(
      verifyMidtransSignature({
        orderId: "PYT-1001",
        statusCode: "200",
        grossAmount: "29000.00",
        signatureKey: sig,
      })
    ).toBe(true)

    expect(
      verifyMidtransSignature({
        orderId: "PYT-1001",
        statusCode: "200",
        grossAmount: "100.00", // tampered amount
        signatureKey: sig,
      })
    ).toBe(false)

    expect(
      verifyMidtransSignature({
        orderId: "PYT-1001",
        statusCode: "200",
        grossAmount: "29000.00",
        signatureKey: "deadbeef",
      })
    ).toBe(false)
  })

  it("rejects Midtrans webhook with invalid signature (401)", async () => {
    const req = new Request("http://localhost:3000/api/webhooks/midtrans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        order_id: "PYT-BAD-SIG",
        status_code: "200",
        gross_amount: "29000.00",
        signature_key: "forged-signature",
        transaction_status: "settlement",
      }),
    })

    const res = await midtransWebhookPOST(req)
    expect(res.status).toBe(401)
  })

  it("rejects Midtrans webhook when gross_amount mismatches stored order amount (400)", async () => {
    const orderId = "PYT-TAMPER-1"
    const grossAmount = "1000.00"
    const sig = signNotification(orderId, "200", grossAmount, SERVER_KEY)

    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: "sub-1",
              userId: "user-1",
              orderId,
              status: "pending",
              amount: PRO_PRICING.monthlyAmountIdr,
            },
          ]),
        }),
      }),
    })

    setDbForTesting({
      select: mockSelect,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const req = new Request("http://localhost:3000/api/webhooks/midtrans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        order_id: orderId,
        status_code: "200",
        gross_amount: grossAmount,
        signature_key: sig,
        transaction_status: "settlement",
      }),
    })

    const res = await midtransWebhookPOST(req)
    expect(res.status).toBe(400)
  })

  it("activates 30-day Pro subscription and restores hidden routes on QRIS settlement", async () => {
    const orderId = "PYT-SETTLE-1"
    const grossAmount = "29000.00"
    const sig = signNotification(orderId, "200", grossAmount, SERVER_KEY)

    let selectCount = 0
    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockImplementation(() => ({
          limit: vi.fn().mockImplementation(async () => {
            selectCount += 1
            if (selectCount === 1) {
              // getSubscriptionByOrderId
              return [
                {
                  id: "sub-1",
                  userId: "user-pro-new",
                  orderId,
                  status: "pending",
                  amount: PRO_PRICING.monthlyAmountIdr,
                },
              ]
            }
            // user email lookup
            return [{ email: "runner@test.com", name: "Ilham" }]
          }),
          orderBy: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]), // getActiveSubscription -> none yet
          }),
        })),
      }),
    })

    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "tx-1" }]),
        }),
      }),
    })

    const mockUpdateReturning = vi.fn().mockResolvedValue([{ id: "sub-1" }])
    const mockUpdate = vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: mockUpdateReturning,
        }),
      }),
    })

    setDbForTesting({
      select: mockSelect,
      insert: mockInsert,
      update: mockUpdate,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const req = new Request("http://localhost:3000/api/webhooks/midtrans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        order_id: orderId,
        status_code: "200",
        gross_amount: grossAmount,
        signature_key: sig,
        transaction_status: "settlement",
        transaction_id: "midtrans-tx-001",
      }),
    })

    const res = await midtransWebhookPOST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.ok).toBe(true)
    expect(json.status).toBe("active")
    expect(json.periodEnd).toBeTruthy()
    // subscription update + restoreHiddenRoutes update
    expect(mockUpdate).toHaveBeenCalledTimes(2)
  })

  it("handles duplicate settlement webhooks idempotently without re-activating", async () => {
    const orderId = "PYT-DUP-1"
    const grossAmount = "29000.00"
    const sig = signNotification(orderId, "200", grossAmount, SERVER_KEY)

    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: "sub-dup",
              userId: "user-1",
              orderId,
              status: "active", // Already active!
              amount: PRO_PRICING.monthlyAmountIdr,
            },
          ]),
        }),
      }),
    })

    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "tx-dup" }]),
        }),
      }),
    })
    const mockUpdate = vi.fn()

    setDbForTesting({
      select: mockSelect,
      insert: mockInsert,
      update: mockUpdate,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const req = new Request("http://localhost:3000/api/webhooks/midtrans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        order_id: orderId,
        status_code: "200",
        gross_amount: grossAmount,
        signature_key: sig,
        transaction_status: "settlement",
      }),
    })

    const res = await midtransWebhookPOST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.ok).toBe(true)
    expect(json.idempotent).toBe(true)
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("rejects unauthorized cron request to /api/cron/subscriptions with 401", async () => {
    const req = new Request("http://localhost:3000/api/cron/subscriptions")
    const res = await subscriptionsCronGET(req)
    expect(res.status).toBe(401)
  })

  it("syncDowngradeRetention hides routes beyond the 3 newest and restoreHiddenRoutes restores them", async () => {
    const fiveRoutes = [
      { id: "r-5" },
      { id: "r-4" },
      { id: "r-3" },
      { id: "r-2" },
      { id: "r-1" },
    ]

    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockResolvedValue(fiveRoutes),
        }),
      }),
    })

    const mockUpdate = vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "r-2" }, { id: "r-1" }]),
        }),
      }),
    })

    setDbForTesting({
      select: mockSelect,
      update: mockUpdate,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const downgradeRes = await syncDowngradeRetention("user-pro-downgrade")
    expect(downgradeRes.hiddenCount).toBe(2)

    const restoreRes = await restoreHiddenRoutes("user-pro-downgrade")
    expect(restoreRes.restoredCount).toBe(2)
  })
})
