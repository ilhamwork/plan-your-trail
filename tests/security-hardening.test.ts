import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { sanitizeReturnTo } from "@/lib/auth/redirect"
import { verifyInvoiceBasicAuth } from "@/lib/auth/basic"
import { sendFeedbackAction } from "@/lib/feedback/actions"
import { setDbForTesting } from "@/lib/db/client"

describe("Security Hardening Controls", () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    setDbForTesting(null)
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  describe("sanitizeReturnTo (Open Redirect Protection)", () => {
    it("allows valid relative paths", () => {
      expect(sanitizeReturnTo("/")).toBe("/")
      expect(sanitizeReturnTo("/routes")).toBe("/routes")
      expect(sanitizeReturnTo("/routes/123?tab=weather")).toBe(
        "/routes/123?tab=weather"
      )
    })

    it("rejects external URLs, protocol-relative URLs, backslashes, and control chars", () => {
      expect(sanitizeReturnTo("https://evil.com")).toBe("/")
      expect(sanitizeReturnTo("http://evil.com/login")).toBe("/")
      expect(sanitizeReturnTo("//evil.com")).toBe("/")
      expect(sanitizeReturnTo("/\\evil.com")).toBe("/")
      expect(sanitizeReturnTo("javascript:alert(1)")).toBe("/")
      expect(sanitizeReturnTo("/routes\r\nLocation: https://evil.com")).toBe("/")
      expect(sanitizeReturnTo(null)).toBe("/")
      expect(sanitizeReturnTo("")).toBe("/")
    })
  })

  describe("verifyInvoiceBasicAuth (Constant-time Basic Auth)", () => {
    it("validates matching credentials and rejects mismatches", () => {
      process.env.INVOICE_ADMIN_USER = "admin"
      process.env.INVOICE_ADMIN_PASSWORD = "super-secret-password"

      const validHeader = `Basic ${Buffer.from("admin:super-secret-password").toString("base64")}`
      const wrongPassHeader = `Basic ${Buffer.from("admin:wrong").toString("base64")}`
      const wrongUserHeader = `Basic ${Buffer.from("other:super-secret-password").toString("base64")}`

      expect(verifyInvoiceBasicAuth(validHeader)).toBe(true)
      expect(verifyInvoiceBasicAuth(wrongPassHeader)).toBe(false)
      expect(verifyInvoiceBasicAuth(wrongUserHeader)).toBe(false)
      expect(verifyInvoiceBasicAuth(null)).toBe(false)
      expect(verifyInvoiceBasicAuth("Bearer token")).toBe(false)
    })
  })

  describe("sendFeedbackAction (Zod Validation & Rate Limit)", () => {
    it("rejects overly short or invalid email feedback", async () => {
      const shortRes = await sendFeedbackAction({ message: "hi" })
      expect(shortRes.success).toBe(false)

      const badEmailRes = await sendFeedbackAction({
        message: "Valid feedback message",
        email: "not-an-email",
      })
      expect(badEmailRes.success).toBe(false)
    })

    it("rejects when rate limit is exceeded", async () => {
      const mockReturning = vi
        .fn()
        .mockResolvedValue([{ count: 11, windowStart: new Date() }])
      const mockOnConflictDoUpdate = vi
        .fn()
        .mockReturnValue({ returning: mockReturning })
      const mockValues = vi
        .fn()
        .mockReturnValue({ onConflictDoUpdate: mockOnConflictDoUpdate })
      const mockInsert = vi.fn().mockReturnValue({ values: mockValues })

      setDbForTesting({
        insert: mockInsert,
      } as unknown as Parameters<typeof setDbForTesting>[0])

      const res = await sendFeedbackAction({
        message: "Great app, keep it up!",
      })
      expect(res.success).toBe(false)
      expect(res.error).toContain("Terlalu banyak")
    })
  })
})
