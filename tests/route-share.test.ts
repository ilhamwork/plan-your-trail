import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  createRouteShareLinkAction,
  revokeRouteShareLinkAction,
} from "@/app/actions/route-share"
import { resolvePublicRouteByToken } from "@/lib/db/queries/route-share"
import { setSessionForTesting } from "@/lib/auth"
import { setDbForTesting } from "@/lib/db/client"
import { _setProLaunchedForTesting } from "@/lib/entitlements/can"

const ROUTE_UUID = "a0000000-0000-4000-8000-000000000011"
const SHARE_UUID = "b0000000-0000-4000-8000-000000000022"

describe("P3-T2/T3/T5: Route Share Link Backend & Security", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setSessionForTesting(null)
    setDbForTesting(null)
    _setProLaunchedForTesting(null)
  })

  afterEach(() => {
    _setProLaunchedForTesting(null)
  })

  it("rejects anonymous user with UNAUTHORIZED", async () => {
    const res = await createRouteShareLinkAction({ routeId: ROUTE_UUID })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("UNAUTHORIZED")
    }
  })

  it("rejects Free user with FORBIDDEN even when Pro is launched", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "user-free-1", email: "free@test.com", plan: "free" },
    })

    const res = await createRouteShareLinkAction({ routeId: ROUTE_UUID })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("FORBIDDEN")
    }
  })

  it("rejects unknown fields via strict Zod validation", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "user-pro-1", email: "pro@test.com", plan: "pro" },
    })

    const res = await createRouteShareLinkAction({
      routeId: ROUTE_UUID,
      spoofedOwner: "other-user",
    })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR")
    }
  })

  it("prevents creating a share link for another user's route (NOT_FOUND)", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "user-pro-a", email: "a@test.com", plan: "pro" },
    })

    // First select: checkRateLimit -> [], second select: getRoute -> [] (not owned)
    const mockLimit = vi.fn().mockResolvedValue([])
    const mockWhere = vi.fn().mockReturnValue({ limit: mockLimit })
    const mockFrom = vi.fn().mockReturnValue({ where: mockWhere })
    const mockSelect = vi.fn().mockReturnValue({ from: mockFrom })
    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue({}),
      }),
    })

    setDbForTesting({
      select: mockSelect,
      insert: mockInsert,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const res = await createRouteShareLinkAction({ routeId: ROUTE_UUID })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("NOT_FOUND")
    }
  })

  it("creates unique share token for route owner with Pro plan", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "user-pro-1", email: "pro@test.com", plan: "pro" },
    })

    let selectCall = 0
    const mockLimit = vi.fn().mockImplementation(async () => {
      selectCall += 1
      if (selectCall === 1) {
        // getRoute -> owned route
        return [{ id: ROUTE_UUID, userId: "user-pro-1", name: "Merbabu 30K" }]
      }
      return [] // getRouteShareByRoute -> no existing share
    })

    const mockWhere = vi.fn().mockReturnValue({ limit: mockLimit })
    const mockFrom = vi.fn().mockReturnValue({ where: mockWhere })
    const mockSelect = vi.fn().mockReturnValue({ from: mockFrom })

    let capturedToken = ""
    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockImplementation((vals: Record<string, unknown>) => {
        if (typeof vals.token === "string") {
          capturedToken = vals.token
        }
        return {
          onConflictDoUpdate: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([
              { count: 1, windowStart: new Date() },
            ]),
          }),
          returning: vi.fn().mockResolvedValue([
            {
              id: SHARE_UUID,
              routeId: ROUTE_UUID,
              token: capturedToken,
              createdBy: "user-pro-1",
            },
          ]),
        }
      }),
    })

    setDbForTesting({
      select: mockSelect,
      insert: mockInsert,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const res = await createRouteShareLinkAction({ routeId: ROUTE_UUID })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.shareId).toBe(SHARE_UUID)
      expect(res.data.token).toMatch(/^[A-Za-z0-9_-]{16}$/)
      expect(res.data.path).toBe(`/r/${res.data.token}`)
    }
  })

  it("revokes an existing share link owned by the user", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "user-pro-1", email: "pro@test.com", plan: "pro" },
    })

    const mockDelete = vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: SHARE_UUID }]),
      }),
    })
    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockResolvedValue({}),
    })

    setDbForTesting({
      delete: mockDelete,
      insert: mockInsert,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const res = await revokeRouteShareLinkAction({ shareId: SHARE_UUID })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.revoked).toBe(true)
    }
  })

  it("resolvePublicRouteByToken returns safe public display fields without gpxObjectKey or userId", async () => {
    const publicRow = {
      shareId: SHARE_UUID,
      token: "AbCdEf1234567890",
      routeId: ROUTE_UUID,
      name: "Rinjani 50K",
      userName: "Ilham",
      metrics: { stats: { totalDistance: 50000 } },
      trackSimplified: [],
      createdAt: new Date("2026-10-01T00:00:00Z"),
    }

    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([publicRow]),
          }),
        }),
      }),
    })

    setDbForTesting({
      select: mockSelect,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const resolved = await resolvePublicRouteByToken("AbCdEf1234567890")
    expect(resolved).not.toBeNull()
    expect(resolved?.name).toBe("Rinjani 50K")
    expect("gpxObjectKey" in (resolved as unknown as Record<string, unknown>)).toBe(false)
    expect("userId" in (resolved as unknown as Record<string, unknown>)).toBe(false)
  })
})
