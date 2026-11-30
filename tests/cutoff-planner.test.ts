import { describe, it, expect } from "vitest"
import type { TrackPoint, Waypoint } from "@/lib/types"
import {
  calculateCutoffSchedule,
  estimateSunWindowMinutes,
  formatPaceMinPerKm,
  formatDurationCompact,
} from "@/lib/pace/cutoff"

const sampleTrack: TrackPoint[] = [
  { lat: -6.8, lon: 107.6, ele: 1000, distance: 0, gradient: 0 },
  { lat: -6.81, lon: 107.61, ele: 1500, distance: 5000, gradient: 10 },
  { lat: -6.82, lon: 107.62, ele: 1500, distance: 10000, gradient: 0 },
  { lat: -6.83, lon: 107.63, ele: 1200, distance: 15000, gradient: -6 },
  { lat: -6.84, lon: 107.64, ele: 1400, distance: 20000, gradient: 4 },
]

const sampleWaypoints: Waypoint[] = [
  {
    id: "wp-1",
    name: "WS 1 Lembah",
    lat: -6.81,
    lon: 107.61,
    ele: 1500,
    distance: 5000,
    cutoffTime: "08:30",
    stopMinutes: 5,
  },
  {
    id: "wp-2",
    name: "WS 2 Puncak",
    lat: -6.82,
    lon: 107.62,
    ele: 1500,
    distance: 10000,
    cutoffTime: "09:10",
  },
]

describe("Race Pacing & Cutoff Planner (lib/pace/cutoff.ts)", () => {
  it("computes per-leg splits, WS stop accumulation, and appends Finish automatically", () => {
    const schedule = calculateCutoffSchedule({
      waypoints: sampleWaypoints,
      trackPoints: sampleTrack,
      basePaceMinPerKm: 8, // 8:00/km
      startTimeStr: "06:00",
      fatigueLevel: "none",
      defaultStopMinutes: 3,
    })

    // 2 waypoints + automatic Finish row
    expect(schedule).toHaveLength(3)

    // Leg 1: 5 km + 500m gain = 10 km-effort * 8 min = 80 min -> ETA 07:20
    expect(schedule[0].name).toBe("WS 1 Lembah")
    expect(schedule[0].legDistanceKm).toBeCloseTo(5, 1)
    expect(schedule[0].legElevationGainM).toBe(500)
    expect(schedule[0].legDurationMinutes).toBe(80)
    expect(schedule[0].projectedClockTime).toBe("07:20")
    expect(schedule[0].stopMinutes).toBe(5)
    // Cutoff 08:30 -> buffer +70 min -> safe
    expect(schedule[0].bufferMinutes).toBe(70)
    expect(schedule[0].status).toBe("safe")
    expect(schedule[0].maxPaceForCutoffMinPerKm).toBeCloseTo(15, 1)

    // Leg 2: 5 km flat = 5 km-effort * 8 min = 40 min. Departed WS1 at 07:25 -> ETA 08:05
    expect(schedule[1].name).toBe("WS 2 Puncak")
    expect(schedule[1].legDurationMinutes).toBe(40)
    expect(schedule[1].cumulativeStopMinutes).toBe(5)
    expect(schedule[1].projectedClockTime).toBe("08:05")
    expect(schedule[1].stopMinutes).toBe(3) // uses defaultStopMinutes

    // Finish row: 10 km + 200m gain = 12 km-effort * 8 = 96 min. Departed WS2 at 08:08 -> ETA 09:44
    expect(schedule[2].isFinish).toBe(true)
    expect(schedule[2].name).toBe("Finish")
    expect(schedule[2].stopMinutes).toBe(0)
    expect(schedule[2].cumulativeStopMinutes).toBe(8)
    expect(schedule[2].projectedClockTime).toBe("09:44")
  })

  it("applies progressive fatigue slowdown on later legs", () => {
    const steady = calculateCutoffSchedule({
      waypoints: sampleWaypoints,
      trackPoints: sampleTrack,
      basePaceMinPerKm: 8,
      startTimeStr: "06:00",
      fatigueLevel: "none",
      defaultStopMinutes: 0,
    })

    const ultra = calculateCutoffSchedule({
      waypoints: sampleWaypoints,
      trackPoints: sampleTrack,
      basePaceMinPerKm: 8,
      startTimeStr: "06:00",
      fatigueLevel: "ultra",
      defaultStopMinutes: 0,
    })

    // First leg (midpoint 12.5%) is before ultra onset (30%), so identical
    expect(ultra[0].legDurationMinutes).toBe(steady[0].legDurationMinutes)
    // Final leg (midpoint 75%) is slowed down under ultra fatigue
    expect(ultra[2].legDurationMinutes).toBeGreaterThan(
      steady[2].legDurationMinutes
    )
    expect(ultra[2].projectedElapsedTimeMinutes).toBeGreaterThan(
      steady[2].projectedElapsedTimeMinutes
    )
  })

  it("handles overnight races (+1d) and flags night arrivals", () => {
    const schedule = calculateCutoffSchedule({
      waypoints: [
        {
          id: "wp-night",
          name: "CP Malam",
          lat: -6.82,
          lon: 107.62,
          ele: 1500,
          distance: 10000,
          cutoffTime: "01:30",
        },
      ],
      trackPoints: sampleTrack,
      basePaceMinPerKm: 12,
      startTimeStr: "22:00",
      fatigueLevel: "none",
      defaultStopMinutes: 0,
      raceDate: "2026-08-15",
    })

    // 10 km + 500m gain = 15 km-effort * 12 min = 180 min -> 22:00 + 3h = 01:00 (+1d)
    expect(schedule[0].projectedClockTime).toBe("01:00")
    expect(schedule[0].dayOffset).toBe(1)
    expect(schedule[0].isNight).toBe(true)
    // Cutoff 01:30 next day -> buffer +30 min -> safe
    expect(schedule[0].bufferMinutes).toBe(30)
    expect(schedule[0].status).toBe("safe")
  })

  it("computes realistic tropical sun window for Indonesia coordinates", () => {
    const { sunriseMin, sunsetMin } = estimateSunWindowMinutes(
      -6.9,
      107.6,
      "2026-06-21"
    )
    // Bandung sunrise ~05:45-06:15 (345-375), sunset ~17:30-18:10 (1050-1090)
    expect(sunriseMin).toBeGreaterThan(320)
    expect(sunriseMin).toBeLessThan(390)
    expect(sunsetMin).toBeGreaterThan(1040)
    expect(sunsetMin).toBeLessThan(1110)
  })

  it("formats pace and durations cleanly", () => {
    expect(formatPaceMinPerKm(7.5)).toBe("7:30")
    expect(formatPaceMinPerKm(10.25)).toBe("10:15")
    expect(formatDurationCompact(95, "j", "m")).toBe("1j 35m")
    expect(formatDurationCompact(45, "h", "m")).toBe("45m")
  })
})
