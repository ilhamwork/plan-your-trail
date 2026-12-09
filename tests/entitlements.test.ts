import { describe, it, expect, beforeEach } from "vitest"
import { can, limits, _setProLaunchedForTesting, type Feature } from "@/lib/entitlements/can"
import { TIER_LIMITS } from "@/lib/entitlements/config"
import type { SessionUser } from "@/lib/auth"

const ALL_FEATURES: Feature[] = [
  "weather_session",
  "waypoint_gpx_chart",
  "pace_basic",
  "save_route",
  "download_gpx",
  "waypoint_management",
  "waypoint_user_chart",
  "weather_hourly",
  "cutoff_estimator",
  "export_pdf",
  "share_link",
  "compare_routes",
  "elevation_gradient_chart",
  "segment_pro_tips",
  "flyover_3d",
]

const freeUser: SessionUser = {
  id: "u-free",
  email: "free@example.com",
  plan: "free",
}

const proUser: SessionUser = {
  id: "u-pro",
  email: "pro@example.com",
  plan: "pro",
}

describe("E3: Entitlements Access Decision Matrix (AGENTS.md Section 5)", () => {
  beforeEach(() => {
    _setProLaunchedForTesting(null) // Reset to default PRO_LAUNCHED
  })

  describe("Anonymous Tier (user is null)", () => {
    it("denies access to every gated feature", () => {
      for (const feature of ALL_FEATURES) {
        expect(can(null, feature)).toBe(false)
      }
    })

    it("returns anonymous limits (5MB, 0 saved routes, 0 custom waypoints)", () => {
      const res = limits(null)
      expect(res.maxUploadBytes).toBe(TIER_LIMITS.anonymous.maxUploadBytes)
      expect(res.maxSavedRoutes).toBe(0)
      expect(res.maxCustomWaypoints).toBe(0)
    })
  })

  describe("Free Registered Tier (Before Pro Launch)", () => {
    beforeEach(() => {
      _setProLaunchedForTesting(false)
    })

    it("allows standard Free features and waypoint management", () => {
      expect(can(freeUser, "weather_session")).toBe(true)
      expect(can(freeUser, "waypoint_gpx_chart")).toBe(true)
      expect(can(freeUser, "waypoint_user_chart")).toBe(true)
      expect(can(freeUser, "waypoint_management")).toBe(true)
      expect(can(freeUser, "save_route")).toBe(true)
      expect(can(freeUser, "download_gpx")).toBe(true)
    })

    it("denies Pro-only features", () => {
      const proOnlyFeatures: Feature[] = [
        "pace_basic",
        "weather_hourly",
        "cutoff_estimator",
        "export_pdf",
        "share_link",
        "compare_routes",
        "elevation_gradient_chart",
        "segment_pro_tips",
        "flyover_3d",
      ]

      for (const feature of proOnlyFeatures) {
        expect(can(freeUser, feature)).toBe(false)
      }
    })

    it("returns free limits (10MB, 3 saved routes, 3 custom waypoints)", () => {
      const res = limits(freeUser)
      expect(res.maxUploadBytes).toBe(TIER_LIMITS.free.maxUploadBytes)
      expect(res.maxSavedRoutes).toBe(3)
      expect(res.maxCustomWaypoints).toBe(3)
    })
  })

  describe("Free Registered Tier (After Pro Launch)", () => {
    beforeEach(() => {
      _setProLaunchedForTesting(true)
    })

    it("still allows standard Free features and waypoint management", () => {
      expect(can(freeUser, "weather_session")).toBe(true)
      expect(can(freeUser, "waypoint_gpx_chart")).toBe(true)
      expect(can(freeUser, "waypoint_user_chart")).toBe(true)
      expect(can(freeUser, "waypoint_management")).toBe(true)
      expect(can(freeUser, "save_route")).toBe(true)
      expect(can(freeUser, "download_gpx")).toBe(true)
    })

    it("denies Pro-only features", () => {
      expect(can(freeUser, "pace_basic")).toBe(false)
      expect(can(freeUser, "weather_hourly")).toBe(false)
      expect(can(freeUser, "cutoff_estimator")).toBe(false)
      expect(can(freeUser, "export_pdf")).toBe(false)
      expect(can(freeUser, "elevation_gradient_chart")).toBe(false)
      expect(can(freeUser, "segment_pro_tips")).toBe(false)
      expect(can(freeUser, "flyover_3d")).toBe(false)
    })
  })

  describe("Pro Tier (Before Pro Launch)", () => {
    beforeEach(() => {
      _setProLaunchedForTesting(false)
    })

    it("allows standard Free features and waypoint management", () => {
      expect(can(proUser, "weather_session")).toBe(true)
      expect(can(proUser, "waypoint_gpx_chart")).toBe(true)
      expect(can(proUser, "waypoint_user_chart")).toBe(true)
      expect(can(proUser, "waypoint_management")).toBe(true)
    })

    it("keeps unlaunched Pro-only features locked before Pro launch", () => {
      expect(can(proUser, "pace_basic")).toBe(false)
      expect(can(proUser, "weather_hourly")).toBe(false)
      expect(can(proUser, "export_pdf")).toBe(false)
      expect(can(proUser, "cutoff_estimator")).toBe(false)
      expect(can(proUser, "flyover_3d")).toBe(false)
    })

    it("returns pro limits (20MB, null maxSavedRoutes, null maxCustomWaypoints)", () => {
      const res = limits(proUser)
      expect(res.maxUploadBytes).toBe(TIER_LIMITS.pro.maxUploadBytes)
      expect(res.maxSavedRoutes).toBeNull()
      expect(res.maxCustomWaypoints).toBeNull()
    })
  })

  describe("Pro Tier (After Pro Launch)", () => {
    beforeEach(() => {
      _setProLaunchedForTesting(true)
    })

    it("allows ALL features across the matrix", () => {
      for (const feature of ALL_FEATURES) {
        expect(can(proUser, feature)).toBe(true)
      }
    })

    it("returns pro limits (20MB, null maxSavedRoutes, null maxCustomWaypoints)", () => {
      const res = limits(proUser)
      expect(res.maxUploadBytes).toBe(TIER_LIMITS.pro.maxUploadBytes)
      expect(res.maxSavedRoutes).toBeNull()
      expect(res.maxCustomWaypoints).toBeNull()
    })
  })
})
