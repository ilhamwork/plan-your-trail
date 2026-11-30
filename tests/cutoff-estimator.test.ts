import { describe, it, expect } from "vitest"
import { calculateCutoffSchedule } from "@/lib/pace/cutoff"
import type { TrackPoint, Waypoint } from "@/lib/types"

const sampleTrack: TrackPoint[] = [
  { lat: -7.25, lon: 110.4, ele: 1000, distance: 0, gradient: 0 },
  { lat: -7.26, lon: 110.41, ele: 1300, distance: 5000, gradient: 6 },
  { lat: -7.27, lon: 110.42, ele: 1800, distance: 10000, gradient: 10 },
  { lat: -7.28, lon: 110.43, ele: 1500, distance: 15000, gradient: -6 },
  { lat: -7.29, lon: 110.44, ele: 2000, distance: 20000, gradient: 10 },
]

describe("P2-T1/T4: Cutoff Schedule Calculator", () => {
  it("returns empty array for empty track and returns automatic Finish row when waypoints are empty", () => {
    const finishOnly = calculateCutoffSchedule({
      waypoints: [],
      trackPoints: sampleTrack,
      basePaceMinPerKm: 7.5,
      startTimeStr: "06:00",
      defaultStopMinutes: 0,
    })
    expect(finishOnly).toHaveLength(1)
    expect(finishOnly[0].isFinish).toBe(true)

    expect(
      calculateCutoffSchedule({
        waypoints: [
          {
            id: "wp-1",
            name: "WS 1",
            lat: -7.26,
            lon: 110.41,
            ele: 1300,
            distance: 5000,
          },
        ],
        trackPoints: [],
        basePaceMinPerKm: 7.5,
        startTimeStr: "06:00",
      })
    ).toEqual([])
  })

  it("computes safe, warning, missed, and no_cutoff statuses accurately", () => {
    // With defaultStopMinutes=0 & fatigueLevel="none":
    // Leg 1 (0->5km, +300m): 8 km-effort * 7.5 = 60 min => ETA 07:00
    // Leg 2 (5->10km, +500m): 10 km-effort * 7.5 = 75 min => cum 135 min => ETA 08:15
    // Leg 3 (10->15km, +0m): 5 km-effort * 7.5 = 38 min => cum 173 min => ETA 08:53
    // Leg 4 (15->20km, +500m): 10 km-effort * 7.5 = 75 min => cum 248 min => ETA 10:08
    const waypoints: Waypoint[] = [
      {
        id: "wp-4",
        name: "Finish",
        lat: -7.29,
        lon: 110.44,
        ele: 2000,
        distance: 20000,
      },
      {
        id: "wp-1",
        name: "WS 1",
        lat: -7.26,
        lon: 110.41,
        ele: 1300,
        distance: 5000,
        cutoffTime: "07:45", // +45 min => safe
      },
      {
        id: "wp-2",
        name: "Pos 2",
        lat: -7.27,
        lon: 110.42,
        ele: 1800,
        distance: 10000,
        cutoffTime: "08:30", // +15 min => warning (< 30)
      },
      {
        id: "wp-3",
        name: "Pos 3",
        lat: -7.28,
        lon: 110.43,
        ele: 1500,
        distance: 15000,
        cutoffTime: "08:40", // -13 min => missed (< 0)
      },
    ]

    const estimates = calculateCutoffSchedule({
      waypoints,
      trackPoints: sampleTrack,
      basePaceMinPerKm: 7.5,
      startTimeStr: "06:00",
      fatigueLevel: "none",
      defaultStopMinutes: 0,
      useKmEffort: true,
    })
    expect(estimates).toHaveLength(4)

    // Sorted by distance
    expect(estimates[0].name).toBe("WS 1")
    expect(estimates[0].projectedElapsedTimeMinutes).toBe(60)
    expect(estimates[0].projectedClockTime).toBe("07:00")
    expect(estimates[0].bufferMinutes).toBe(45)
    expect(estimates[0].status).toBe("safe")

    expect(estimates[1].name).toBe("Pos 2")
    expect(estimates[1].projectedElapsedTimeMinutes).toBe(135)
    expect(estimates[1].projectedClockTime).toBe("08:15")
    expect(estimates[1].bufferMinutes).toBe(15)
    expect(estimates[1].status).toBe("warning")

    expect(estimates[2].name).toBe("Pos 3")
    expect(estimates[2].projectedElapsedTimeMinutes).toBe(173)
    expect(estimates[2].projectedClockTime).toBe("08:53")
    expect(estimates[2].bufferMinutes).toBe(-13)
    expect(estimates[2].status).toBe("missed")

    expect(estimates[3].name).toBe("Finish")
    expect(estimates[3].isFinish).toBe(true)
    expect(estimates[3].projectedElapsedTimeMinutes).toBe(248)
    expect(estimates[3].projectedClockTime).toBe("10:08")
    expect(estimates[3].officialCutoffClockTime).toBeNull()
    expect(estimates[3].bufferMinutes).toBeNull()
    expect(estimates[3].status).toBe("no_cutoff")
  })

  it("supports flat pace calculation when useKmEffort is false", () => {
    const waypoints: Waypoint[] = [
      {
        id: "wp-1",
        name: "WS 1",
        lat: -7.26,
        lon: 110.41,
        ele: 1300,
        distance: 10000,
        cutoffTime: "07:30",
      },
    ]
    // 10 km * 6 min/km = 60 min => ETA 07:00, cutoff 07:30 => +30 min (safe)
    const estimates = calculateCutoffSchedule({
      waypoints,
      trackPoints: sampleTrack,
      basePaceMinPerKm: 6,
      startTimeStr: "06:00",
      fatigueLevel: "none",
      defaultStopMinutes: 0,
      useKmEffort: false,
    })
    expect(estimates[0].projectedElapsedTimeMinutes).toBe(60)
    expect(estimates[0].projectedClockTime).toBe("07:00")
    expect(estimates[0].bufferMinutes).toBe(30)
    expect(estimates[0].status).toBe("safe")
  })

  it("wraps clock time cleanly past midnight", () => {
    const waypoints: Waypoint[] = [
      {
        id: "wp-1",
        name: "Night CP",
        lat: -7.27,
        lon: 110.42,
        ele: 1800,
        distance: 10000,
      },
    ]
    // 10 km flat at 10 min/km = 100 min. Start 23:00 => 00:40 (+1d)
    const estimates = calculateCutoffSchedule({
      waypoints,
      trackPoints: sampleTrack,
      basePaceMinPerKm: 10,
      startTimeStr: "23:00",
      fatigueLevel: "none",
      defaultStopMinutes: 0,
      useKmEffort: false,
    })
    expect(estimates[0].projectedClockTime).toBe("00:40")
    expect(estimates[0].dayOffset).toBe(1)
  })
})
