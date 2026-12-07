import { describe, it, expect, vi, beforeEach } from "vitest"
import { checkRateLimit, checkCooldown } from "@/lib/rate-limit"
import { setDbForTesting } from "@/lib/db/client"

function mockAtomicRateLimitDb(row: { count: number; windowStart: Date }) {
  const mockReturning = vi.fn().mockResolvedValue([row])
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

  return { mockInsert, mockOnConflictDoUpdate, mockReturning }
}

describe("lib/rate-limit: Atomic Postgres-backed Rate Limiter & Cooldown", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setDbForTesting(null)
  })

  it("allows first request and upserts rate_limit row", async () => {
    const { mockInsert, mockOnConflictDoUpdate } = mockAtomicRateLimitDb({
      count: 1,
      windowStart: new Date(),
    })

    const res = await checkRateLimit("test-key-1", 5, 60)
    expect(res.allowed).toBe(true)
    expect(res.remaining).toBe(4)
    expect(res.resetInSeconds).toBe(60)
    expect(mockInsert).toHaveBeenCalled()
    expect(mockOnConflictDoUpdate).toHaveBeenCalled()
  })

  it("increments count when within active window and limit not exceeded", async () => {
    const windowStart = new Date(Date.now() - 10 * 1000) // 10 seconds ago
    mockAtomicRateLimitDb({
      count: 3,
      windowStart,
    })

    const res = await checkRateLimit("test-key-2", 5, 60)
    expect(res.allowed).toBe(true)
    expect(res.remaining).toBe(2)
    expect(res.resetInSeconds).toBeLessThanOrEqual(50)
  })

  it("blocks requests when limit exceeded in active window", async () => {
    const windowStart = new Date(Date.now() - 5 * 1000)
    mockAtomicRateLimitDb({
      count: 6, // exceeded max 5
      windowStart,
    })

    const res = await checkRateLimit("test-key-3", 5, 60)
    expect(res.allowed).toBe(false)
    expect(res.remaining).toBe(0)
    expect(res.resetInSeconds).toBeGreaterThan(0)
  })

  it("resets window when window has elapsed", async () => {
    mockAtomicRateLimitDb({
      count: 1,
      windowStart: new Date(),
    })

    const res = await checkRateLimit("test-key-4", 5, 60)
    expect(res.allowed).toBe(true)
    expect(res.remaining).toBe(4)
    expect(res.resetInSeconds).toBe(60)
  })

  it("checkCooldown enforces minimum cooldown period (>= 60s)", async () => {
    const recentWindowStart = new Date(Date.now() - 15 * 1000) // 15s ago
    mockAtomicRateLimitDb({
      count: 2,
      windowStart: recentWindowStart,
    })

    const cooldown = await checkCooldown("email-resend:user@example.com", 60)
    expect(cooldown.allowed).toBe(false)
    expect(cooldown.remainingSeconds).toBeGreaterThan(40)
  })
})
