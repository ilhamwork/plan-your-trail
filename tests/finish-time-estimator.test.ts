import { describe, it, expect } from "vitest"
import type { RouteStats, TrackPoint, Waypoint } from "@/lib/types"
import {
  calculateHeartRateGuidance,
  estimateFinishTime,
  estimateTanakaMaxHr,
  getAltitudeMultiplier,
  getSlopePaceMultiplier,
} from "@/lib/pace/finish-time"
import {
  calculateCutoffSchedule,
  formatSignedBuffer,
  summarizeCutoffSchedule,
} from "@/lib/pace/cutoff"
import {
  computeHourlyCopBadges,
  computeRaceWeatherWindow,
  formatCutoffHoursHhMm,
  formatCutoffDuration,
  splitCutoffHoursToHhMm,
} from "@/lib/weather/window"

const mountainTrack: TrackPoint[] = [
  { lat: -8.36, lon: 116.41, ele: 1150, distance: 0, gradient: 0 },
  { lat: -8.38, lon: 116.42, ele: 1500, distance: 5000, gradient: 7 },
  { lat: -8.4, lon: 116.43, ele: 2650, distance: 12000, gradient: 16.4 },
  { lat: -8.41, lon: 116.44, ele: 3700, distance: 16500, gradient: 23.3 },
  { lat: -8.42, lon: 116.45, ele: 1900, distance: 26500, gradient: -18 },
  { lat: -8.43, lon: 116.46, ele: 1150, distance: 36000, gradient: -7.9 },
]

const mountainStats: RouteStats = {
  totalDistance: 36000,
  elevationGain: 2550,
  elevationLoss: 2550,
  highestPoint: 3700,
  lowestPoint: 1150,
  waypointCount: 2,
}

describe("Unified Trail Finish Time & Heart Rate Estimator (3 Levels x 3 Efforts)", () => {
  it("orders finish times monotonically across all 3 runner levels", () => {
    const beginner = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      runnerLevel: "beginner",
      effortLevel: "medium",
    })
    const intermediate = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      runnerLevel: "intermediate",
      effortLevel: "medium",
    })
    const competitive = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      runnerLevel: "competitive",
      effortLevel: "medium",
    })

    expect(competitive.totalMinutes).toBeLessThan(intermediate.totalMinutes)
    expect(intermediate.totalMinutes).toBeLessThan(beginner.totalMinutes)

    for (const res of [beginner, intermediate, competitive]) {
      expect(res.likelyRangeMinutes.min).toBeLessThan(res.totalMinutes)
      expect(res.likelyRangeMinutes.max).toBeGreaterThan(res.totalMinutes)
      expect(res.hasAltitudePenalty).toBe(true)
    }
  })

  it("adjusts finish time and ultra warning across Low, Medium, and High effort", () => {
    const low = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      runnerLevel: "intermediate",
      effortLevel: "low",
    })
    const medium = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      runnerLevel: "intermediate",
      effortLevel: "medium",
    })
    const high = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      runnerLevel: "intermediate",
      effortLevel: "high",
    })

    expect(high.totalMinutes).toBeLessThan(medium.totalMinutes)
    expect(medium.totalMinutes).toBeLessThan(low.totalMinutes)
    expect(high.highEffortLongRouteWarning).toBe(true)
    expect(medium.highEffortLongRouteWarning).toBe(false)
  })

  it("computes HR zones progressively: none -> Tanaka age -> Max HR -> Karvonen HRR", () => {
    expect(estimateTanakaMaxHr(30)).toBe(187)
    expect(estimateTanakaMaxHr(5)).toBeNull()

    const noHr = calculateHeartRateGuidance("medium")
    expect(noHr.method).toBe("none")
    expect(noHr.avgBpmRange).toBeNull()

    const fromAge = calculateHeartRateGuidance("medium", { age: 30 })
    expect(fromAge.method).toBe("tanaka_age")
    expect(fromAge.effectiveMaxHr).toBe(187)
    expect(fromAge.avgBpmRange).toEqual({ min: 140, max: 155 })
    expect(fromAge.climbCapBpm).toBe(163)

    const fromMax = calculateHeartRateGuidance("medium", {
      age: 30,
      maxHr: 195,
    })
    expect(fromMax.method).toBe("max_hr_pct")
    expect(fromMax.effectiveMaxHr).toBe(195)
    expect(fromMax.avgBpmRange).toEqual({ min: 146, max: 162 })

    const karvonen = calculateHeartRateGuidance("medium", {
      age: 30,
      maxHr: 195,
      restingHr: 55,
    })
    expect(karvonen.method).toBe("karvonen_hrr")
    expect(karvonen.avgBpmRange).toEqual({ min: 153, max: 167 })
    expect(karvonen.climbCapBpm).toBe(174)
  })

  it("applies gentle downhill speed assist and steep downhill eccentric braking penalty", () => {
    const flat = getSlopePaceMultiplier(0, 1.0)
    const gentleDown = getSlopePaceMultiplier(-0.06, 1.0)
    const steepDown = getSlopePaceMultiplier(-0.22, 1.0)
    const steepClimb = getSlopePaceMultiplier(0.22, 1.0)

    expect(flat).toBeCloseTo(1.0, 3)
    expect(gentleDown).toBeLessThan(flat)
    expect(steepDown).toBeGreaterThan(1.4)
    expect(steepClimb).toBeGreaterThan(4.0)
    expect(getAltitudeMultiplier(800)).toBe(1)
    expect(getAltitudeMultiplier(3200)).toBeCloseTo(1.1, 3)
  })

  it("guarantees exact minute parity between estimateFinishTime and calculateCutoffSchedule", () => {
    const waypoints: Waypoint[] = [
      {
        id: "ws-1",
        name: "Plawangan",
        lat: -8.4,
        lon: 116.43,
        ele: 2650,
        distance: 12000,
        stopMinutes: 10,
      },
      {
        id: "ws-2",
        name: "Torean",
        lat: -8.42,
        lon: 116.45,
        ele: 1900,
        distance: 26500,
        stopMinutes: 5,
      },
    ]

    const summary = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      waypoints,
      runnerLevel: "intermediate",
      effortLevel: "medium",
      defaultStopMinutes: 3,
    })

    const schedule = calculateCutoffSchedule({
      waypoints,
      trackPoints: mountainTrack,
      runnerProfile: {
        runnerLevel: "intermediate",
        effortLevel: "medium",
      },
      startTimeStr: "05:00",
      defaultStopMinutes: 3,
    })

    const finishRow = schedule[schedule.length - 1]
    expect(summary.stopMinutes).toBe(15)
    expect(finishRow.cumulativeStopMinutes).toBe(15)
    expect(finishRow.projectedElapsedTimeMinutes).toBe(summary.totalMinutes)
  })

  it("evaluates overall COT buffer and COP buffers with exact parity and tightest-point summary", () => {
    const waypoints: Waypoint[] = [
      {
        id: "cop-1",
        name: "COP 1 Plawangan",
        lat: -8.4,
        lon: 116.43,
        ele: 2650,
        distance: 12000,
        stopMinutes: 5,
        cutoffTime: "10:30",
      },
      {
        id: "cop-2",
        name: "COP 2 Torean",
        lat: -8.42,
        lon: 116.45,
        ele: 1900,
        distance: 26500,
        stopMinutes: 5,
        cutoffTime: "15:30",
      },
    ]

    const raceCotMinutes = 14 * 60 // 14 hours COT
    const finishEst = estimateFinishTime({
      trackPoints: mountainTrack,
      stats: mountainStats,
      waypoints,
      runnerLevel: "intermediate",
      effortLevel: "medium",
      defaultStopMinutes: 5,
      raceCotMinutes,
    })

    expect(finishEst.cotComparison).not.toBeNull()
    expect(finishEst.cotComparison?.cotMinutes).toBe(840)
    expect(finishEst.cotComparison?.bufferMinutes).toBe(
      840 - finishEst.totalMinutes
    )

    const schedule = calculateCutoffSchedule({
      waypoints,
      trackPoints: mountainTrack,
      runnerProfile: {
        runnerLevel: "intermediate",
        effortLevel: "medium",
      },
      startTimeStr: "05:00",
      raceCotMinutes,
      defaultStopMinutes: 5,
    })

    const finishRow = schedule[schedule.length - 1]
    expect(finishRow.isFinish).toBe(true)
    expect(finishRow.officialCutoffClockTime).toBe("19:00")
    expect(finishRow.bufferMinutes).toBe(
      finishEst.cotComparison?.bufferMinutes
    )

    const summary = summarizeCutoffSchedule(schedule)
    expect(summary.configuredCount).toBe(3)
    expect(summary.tightestPoint).not.toBeNull()

    expect(formatSignedBuffer(195, "j", "m")).toBe("+3j 15m")
    expect(formatSignedBuffer(-25, "j", "m")).toBe("-25m")
  })

  it("ignores cutoffTime when a waypoint has isCop toggled off (false)", () => {
    const waypoints: Waypoint[] = [
      {
        id: "ws-regular",
        name: "WS 1 Biasa",
        lat: -8.38,
        lon: 116.42,
        ele: 1500,
        distance: 5000,
        isCop: false,
        cutoffTime: "06:15", // should be ignored because isCop is explicitly false
      },
      {
        id: "ws-cop",
        name: "Pos 2 Plawangan",
        lat: -8.4,
        lon: 116.43,
        ele: 2650,
        distance: 12000,
        isCop: true,
        cutoffTime: "11:00",
      },
    ]

    const schedule = calculateCutoffSchedule({
      waypoints,
      trackPoints: mountainTrack,
      runnerProfile: {
        runnerLevel: "intermediate",
        effortLevel: "medium",
      },
      startTimeStr: "05:00",
      defaultStopMinutes: 5,
    })

    expect(schedule[0].name).toBe("WS 1 Biasa")
    expect(schedule[0].isCop).toBe(false)
    expect(schedule[0].officialCutoffClockTime).toBeNull()
    expect(schedule[0].bufferMinutes).toBeNull()
    expect(schedule[0].status).toBe("no_cutoff")

    expect(schedule[1].name).toBe("Pos 2 Plawangan")
    expect(schedule[1].isCop).toBe(true)
    expect(schedule[1].officialCutoffClockTime).toBe("11:00")
    expect(schedule[1].bufferMinutes).not.toBeNull()

    const summary = summarizeCutoffSchedule(schedule)
    expect(summary.configuredCount).toBe(1)
    expect(summary.tightestPoint?.name).toBe("Pos 2 Plawangan")
  })

  it("splits and formats decimal cutoffHours into exact HH:MM strings without float drift", () => {
    expect(splitCutoffHoursToHhMm(8 + 5 / 60)).toEqual({ hours: 8, minutes: 5 })
    expect(formatCutoffHoursHhMm(8 + 5 / 60)).toBe("08:05")
    expect(formatCutoffHoursHhMm(14 + 20 / 60)).toBe("14:20")
    expect(formatCutoffHoursHhMm(36.75)).toBe("36:45")
    expect(splitCutoffHoursToHhMm(null)).toBeNull()
  })

  it("formats cutoff duration in hours/minutes instead of clock-like HH:MM", () => {
    expect(formatCutoffDuration(15, "id")).toBe("15 jam")
    expect(formatCutoffDuration(15.5, "id")).toBe("15 jam 30 mnt")
    expect(formatCutoffDuration(15, "en")).toBe("15h")
    expect(formatCutoffDuration(15.5, "en")).toBe("15h 30m")
    expect(formatCutoffDuration(null, "id")).toBe("0 jam")
  })

  it("maps active COP waypoints sequentially (COP 1, COP 2) onto hourly weather slots including overnight", () => {
    const waypoints: Waypoint[] = [
      {
        id: "ws-1",
        name: "WS 1 Biasa",
        lat: -8.38,
        lon: 116.42,
        ele: 1500,
        distance: 4000,
        isCop: false,
        cutoffTime: "23:15", // disabled COP, must not get numbered
      },
      {
        id: "cop-1",
        name: "Pos Plawangan",
        lat: -8.4,
        lon: 116.43,
        ele: 2650,
        distance: 12000,
        isCop: true,
        cutoffTime: "23:45", // Day 0, hour 23
      },
      {
        id: "cop-2",
        name: "Pos Torean",
        lat: -8.42,
        lon: 116.45,
        ele: 1900,
        distance: 26500,
        isCop: true,
        cutoffTime: "04:30", // Overnight after 22:00 start -> Day 1, hour 4
      },
    ]

    // Start at 22:00 (1320 min)
    const badges = computeHourlyCopBadges(22 * 60, waypoints)
    expect(badges).toHaveLength(2)
    expect(badges[0]).toEqual({
      copNumber: 1,
      waypointName: "Pos Plawangan",
      cutoffClockTime: "23:45",
      dayIndex: 0,
      hour: 23,
    })
    expect(badges[1]).toEqual({
      copNumber: 2,
      waypointName: "Pos Torean",
      cutoffClockTime: "04:30",
      dayIndex: 1,
      hour: 4,
    })

    // Weather window expands to 2 days automatically when overnight COP exists even without cutoffHours
    const win = computeRaceWeatherWindow("2026-11-30", "22:00", null, waypoints)
    expect(win.dates).toEqual(["2026-11-30", "2026-12-01"])
  })

  it("keeps beginner + low effort within a 15h COT on a Rinjani 36K-class mountain course (2800m D+)", () => {
    const rinjani36kStats: RouteStats = {
      totalDistance: 36000,
      elevationGain: 2800,
      elevationLoss: 2800,
      highestPoint: 3680,
      lowestPoint: 1160,
      averageElevation: 2280,
      waypointCount: 2,
    }
    const rinjani36kTrack: TrackPoint[] = [
      { lat: -8.36, lon: 116.41, ele: 1160, distance: 0, gradient: 0 },
      { lat: -8.38, lon: 116.42, ele: 1550, distance: 5000, gradient: 7.8 },
      { lat: -8.4, lon: 116.43, ele: 2650, distance: 12000, gradient: 15.7 },
      { lat: -8.41, lon: 116.44, ele: 3680, distance: 16500, gradient: 22.9 },
      { lat: -8.42, lon: 116.45, ele: 3960 - 2000, distance: 26500, gradient: -17.2 },
      { lat: -8.43, lon: 116.46, ele: 1160, distance: 36000, gradient: -8.4 },
    ]

    const beginnerLow = estimateFinishTime({
      trackPoints: rinjani36kTrack,
      stats: rinjani36kStats,
      runnerLevel: "beginner",
      effortLevel: "low",
      raceCotMinutes: 15 * 60, // 900 min
    })

    expect(beginnerLow.totalMinutes).toBeLessThanOrEqual(900)
    expect(beginnerLow.cotComparison?.bufferMinutes).toBeGreaterThanOrEqual(0)
    expect(beginnerLow.cotComparison?.status).not.toBe("missed")

    const competitiveHigh = estimateFinishTime({
      trackPoints: rinjani36kTrack,
      stats: rinjani36kStats,
      runnerLevel: "competitive",
      effortLevel: "high",
      raceCotMinutes: 15 * 60,
    })

    // Calibrated against Rinjani 36K winners (5:48 - 6:11 in 2023-2026)
    expect(competitiveHigh.totalMinutes).toBeGreaterThanOrEqual(300)
    expect(competitiveHigh.totalMinutes).toBeLessThanOrEqual(390)
  })
})
