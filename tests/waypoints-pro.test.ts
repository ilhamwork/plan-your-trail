import { describe, it, expect } from "vitest"
import type { Waypoint } from "@/lib/types"
import { can } from "@/lib/entitlements/can"
import { buildWaypointSegments } from "@/lib/segment-analysis"

describe("Waypoints & Pro Features Entitlements", () => {
  const dummyTrackPoints = [
    { lat: -6.8, lon: 107.6, ele: 1000, distance: 0, gradient: 0 },
    { lat: -6.81, lon: 107.61, ele: 1200, distance: 5000, gradient: 4 },
    { lat: -6.82, lon: 107.62, ele: 1500, distance: 10000, gradient: 6 },
    { lat: -6.83, lon: 107.63, ele: 1300, distance: 15000, gradient: -4 },
  ]

  const freeUser = {
    id: "user-free-1",
    email: "free@example.com",
    plan: "free" as const,
  }

  const proUser = {
    id: "user-pro-1",
    email: "pro@example.com",
    plan: "pro" as const,
  }

  it("permits custom waypoint model with cutoffTime and stopMinutes", () => {
    const customWp: Waypoint = {
      id: "wp-test-1",
      name: "WS 1 Pos Rawa",
      distance: 5000,
      lat: -6.81,
      lon: 107.61,
      ele: 1200,
      isFromGpx: false,
      cutoffTime: "08:30",
      stopMinutes: 5,
    }

    expect(customWp.name).toBe("WS 1 Pos Rawa")
    expect(customWp.cutoffTime).toBe("08:30")
    expect(customWp.stopMinutes).toBe(5)
    expect(customWp.isFromGpx).toBe(false)
  })

  it("gates elevation_gradient_chart and segment_pro_tips to Pro tier", () => {
    expect(can(null, "elevation_gradient_chart")).toBe(false)
    expect(can(freeUser, "elevation_gradient_chart")).toBe(false)
    expect(can(proUser, "elevation_gradient_chart")).toBe(true)

    expect(can(null, "segment_pro_tips")).toBe(false)
    expect(can(freeUser, "segment_pro_tips")).toBe(false)
    expect(can(proUser, "segment_pro_tips")).toBe(true)
  })

  it("checks entitlement for waypoint_user_chart", () => {
    expect(can(freeUser, "waypoint_user_chart")).toBe(true)
    expect(can(proUser, "waypoint_user_chart")).toBe(true)
    expect(can(null, "waypoint_user_chart")).toBe(false)
  })

  it("correctly integrates custom waypoints into waypoint segments calculation", () => {
    const waypoints: Waypoint[] = [
      {
        id: "wp-1",
        name: "Start",
        distance: 0,
        lat: -6.8,
        lon: 107.6,
        ele: 1000,
        isFromGpx: false,
      },
      {
        id: "wp-2",
        name: "CP 1 Puncak",
        distance: 10000,
        lat: -6.82,
        lon: 107.62,
        ele: 1500,
        isFromGpx: false,
        cutoffTime: "09:30",
      },
      {
        id: "wp-3",
        name: "Finish",
        distance: 15000,
        lat: -6.83,
        lon: 107.63,
        ele: 1300,
        isFromGpx: false,
      },
    ]

    const segments = buildWaypointSegments(dummyTrackPoints, waypoints)
    expect(segments.length).toBeGreaterThanOrEqual(1)
    expect(segments[0].name).toContain("Start")
  })
})
