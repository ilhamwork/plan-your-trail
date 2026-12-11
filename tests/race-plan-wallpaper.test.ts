import { describe, it, expect } from "vitest"
import {
  WALLPAPER_HEIGHT,
  WALLPAPER_WIDTH,
  buildWallpaperFilename,
  renderRacePlanWallpaper,
  sanitizeWallpaperSlug,
  selectWallpaperCheckpoints,
} from "@/lib/pdf/race-plan-wallpaper"
import type { CheckpointEstimate } from "@/lib/pace/cutoff"
import type { GPXData } from "@/lib/types"

function makeEstimate(
  name: string,
  distanceKm: number,
  opts: Partial<CheckpointEstimate> = {}
): CheckpointEstimate {
  return {
    waypointId: opts.waypointId ?? name,
    isFinish: opts.isFinish ?? false,
    isCop: opts.isCop ?? false,
    name,
    distanceKm,
    legDistanceKm: 10,
    elevationM: 1200,
    legElevationGainM: 400,
    legElevationLossM: 200,
    legAvgGradient: 4,
    legEffectiveKm: 14,
    legDurationMinutes: 90,
    stopMinutes: 5,
    cumulativeStopMinutes: 5,
    projectedElapsedTimeMinutes: 90,
    projectedClockTime: "07:30",
    dayOffset: 0,
    isNight: false,
    officialCutoffClockTime: opts.officialCutoffClockTime ?? null,
    bufferMinutes: opts.bufferMinutes ?? null,
    maxPaceForCutoffMinPerKm: null,
    status: "no_cutoff",
    ...opts,
  }
}

describe("lib/pdf/race-plan-wallpaper", () => {
  it("uses 9:19.5 smartphone lock-screen dimensions (1080x2340)", () => {
    expect(WALLPAPER_WIDTH).toBe(1080)
    expect(WALLPAPER_HEIGHT).toBe(2340)
  })

  it("sanitizes race names into clean wallpaper filenames", () => {
    expect(sanitizeWallpaperSlug("Gede Pangrango 50K.gpx")).toBe(
      "gede-pangrango-50k"
    )
    expect(sanitizeWallpaperSlug("   ---   ")).toBe("trail-route")
    expect(buildWallpaperFilename("BTS Ultra 70K.gpx", "dark")).toBe(
      "bts-ultra-70k-wallpaper-dark.png"
    )
    expect(buildWallpaperFilename("BTS Ultra 70K", "light")).toBe(
      "bts-ultra-70k-wallpaper-light.png"
    )
  })

  it("keeps all checkpoints when count fits within maxRows", () => {
    const estimates = [
      makeEstimate("WS 1", 10),
      makeEstimate("WS 2", 20),
      makeEstimate("Finish", 30, { isFinish: true }),
    ]

    const result = selectWallpaperCheckpoints(estimates, 5)
    expect(result.rows).toHaveLength(3)
    expect(result.omittedCount).toBe(0)
  })

  it("prioritizes COPs and always preserves the Finish row when overflowing", () => {
    const estimates = [
      makeEstimate("WS 1", 8),
      makeEstimate("COP 1", 16, { isCop: true, officialCutoffClockTime: "10:00" }),
      makeEstimate("WS 3", 24),
      makeEstimate("WS 4", 32),
      makeEstimate("COP 2", 40, { isCop: true, officialCutoffClockTime: "15:00" }),
      makeEstimate("WS 6", 48),
      makeEstimate("Finish", 55, { isFinish: true }),
    ]

    const result = selectWallpaperCheckpoints(estimates, 4)
    expect(result.rows).toHaveLength(4)
    expect(result.omittedCount).toBe(3)
    expect(result.rows.map((r) => r.name)).toContain("COP 1")
    expect(result.rows.map((r) => r.name)).toContain("COP 2")
    expect(result.rows[result.rows.length - 1]?.isFinish).toBe(true)
  })

  it("handles edge cases for maxRows <= 1", () => {
    const estimates = [
      makeEstimate("WS 1", 10),
      makeEstimate("Finish", 20, { isFinish: true }),
    ]

    expect(selectWallpaperCheckpoints(estimates, 0)).toEqual({
      rows: [],
      omittedCount: 2,
    })

    const single = selectWallpaperCheckpoints(estimates, 1)
    expect(single.rows).toHaveLength(1)
    expect(single.rows[0]?.isFinish).toBe(true)
    expect(single.omittedCount).toBe(1)
  })

  it("returns null safely in non-DOM environments or with insufficient track points", () => {
    const emptyGpx: GPXData = {
      trackPoints: [],
      waypoints: [],
      segments: [],
      waypointSegments: [],
      stats: {
        totalDistance: 0,
        elevationGain: 0,
        elevationLoss: 0,
        highestPoint: 0,
        lowestPoint: 0,
        waypointCount: 0,
      },
      bounds: [
        [0, 0],
        [0, 0],
      ],
      center: [0, 0],
    }

    const canvas = renderRacePlanWallpaper({
      gpxData: emptyGpx,
      waypoints: [],
      raceName: "Empty",
      startTime: "06:00",
      defaultStopMinutes: 5,
      locale: "id",
    })
    expect(canvas).toBeNull()
  })
})
