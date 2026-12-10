import { describe, it, expect } from "vitest"
import { parseGPXSync } from "@/lib/gpx-parser"
import { extractFxp } from "@/lib/gpx/extract-fxp"
import { computeGPXData } from "@/lib/gpx/compute"
import {
  analyzeFlyoverCameraPlan,
  buildCompletedCoords,
  buildFlyoverProfile,
  computeBearing,
  computeFlatLayOverview,
  computeFlyoverDurationMs,
  computeLookAheadBearing,
  formatElapsedDuration,
  formatPaceMinPerKm,
  getFlyoverCameraPreset,
  hasValidTimestamps,
  interpolateFlyoverAtDistance,
  lerpBearing,
  resolveFlyoverTimeline,
} from "@/components/trail/map/flyover-math"
import type { TrackPoint } from "@/lib/types"

const RECORDED_ACTIVITY_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="StravaGPX">
  <trk>
    <name>Merbabu Morning Vertical</name>
    <trkseg>
      <trkpt lat="-7.4500" lon="110.4300">
        <ele>1800</ele>
        <time>2026-08-15T00:00:00Z</time>
      </trkpt>
      <trkpt lat="-7.4520" lon="110.4320">
        <ele>1860</ele>
        <time>2026-08-15T00:04:00Z</time>
      </trkpt>
      <trkpt lat="-7.4540" lon="110.4340">
        <ele>1920</ele>
        <time>2026-08-15T00:08:00Z</time>
      </trkpt>
      <trkpt lat="-7.4550" lon="110.4350">
        <ele>1950</ele>
        <time>2026-08-15T00:10:00Z</time>
      </trkpt>
      <trkpt lat="-7.4570" lon="110.4370">
        <ele>2030</ele>
        <time>2026-08-15T00:16:00Z</time>
      </trkpt>
      <trkpt lat="-7.4590" lon="110.4390">
        <ele>2100</ele>
        <time>2026-08-15T00:21:00Z</time>
      </trkpt>
      <trkpt lat="-7.4600" lon="110.4400">
        <ele>2150</ele>
        <time>2026-08-15T00:25:00Z</time>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`

const PLANNED_ROUTE_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PlanYourTrail">
  <trk>
    <trkseg>
      <trkpt lat="-7.4500" lon="110.4300"><ele>1800</ele></trkpt>
      <trkpt lat="-7.4550" lon="110.4350"><ele>1900</ele></trkpt>
      <trkpt lat="-7.4600" lon="110.4400"><ele>2050</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`

describe("3D Flyover: GPX Timestamp Extraction & Playback Math", () => {
  it("extracts <time> timestamps from recorded GPX via regex and FXP parsers", () => {
    const regexParsed = parseGPXSync(RECORDED_ACTIVITY_GPX)
    expect(regexParsed.trackPoints).toHaveLength(7)
    expect(regexParsed.trackPoints[0].time).toBe(
      Date.parse("2026-08-15T00:00:00Z")
    )
    expect(regexParsed.trackPoints[3].time).toBe(
      Date.parse("2026-08-15T00:10:00Z")
    )
    expect(regexParsed.trackPoints[6].time).toBe(
      Date.parse("2026-08-15T00:25:00Z")
    )
    expect(hasValidTimestamps(regexParsed.trackPoints)).toBe(true)

    const fxpParsed = computeGPXData(extractFxp(RECORDED_ACTIVITY_GPX, true))
    expect(fxpParsed.trackPoints[6].time).toBe(
      Date.parse("2026-08-15T00:25:00Z")
    )
  })

  it("omits time property on planned routes without <time> tags", () => {
    const parsed = parseGPXSync(PLANNED_ROUTE_GPX)
    expect(parsed.trackPoints).toHaveLength(3)
    expect("time" in parsed.trackPoints[0]).toBe(false)
    expect(hasValidTimestamps(parsed.trackPoints)).toBe(false)
  })

  it("interpolates real elapsed time & scaled cumulative gain on recorded activities", () => {
    const data = parseGPXSync(RECORDED_ACTIVITY_GPX)
    const profile = buildFlyoverProfile(data.trackPoints, 350)
    expect(profile.hasRealTimestamps).toBe(true)

    const startState = interpolateFlyoverAtDistance(profile, 0)
    expect(startState).not.toBeNull()
    expect(startState!.progress).toBe(0)
    expect(startState!.elapsedMs).toBe(0)
    expect(startState!.isSimulatedTime).toBe(false)

    const endState = interpolateFlyoverAtDistance(
      profile,
      profile.totalDistance
    )
    expect(endState).not.toBeNull()
    expect(endState!.progress).toBeCloseTo(1, 5)
    // 25 minutes = 1,500,000 ms
    expect(endState!.elapsedMs).toBe(25 * 60 * 1000)
    expect(endState!.cumulativeGain).toBeCloseTo(350, 3)

    const midDist = profile.points[3].distance - profile.startDistance
    const midState = interpolateFlyoverAtDistance(profile, midDist)
    expect(midState!.elapsedMs).toBeCloseTo(10 * 60 * 1000, -1)
  })

  it("simulates grade-adjusted elapsed time & pace on planned routes", () => {
    const mockPoints: TrackPoint[] = [
      { lat: -7.0, lon: 110.0, ele: 1000, distance: 0, gradient: 0 },
      { lat: -7.01, lon: 110.0, ele: 1000, distance: 1000, gradient: 0 },
      { lat: -7.02, lon: 110.0, ele: 1150, distance: 2000, gradient: 15 },
    ]
    const profile = buildFlyoverProfile(mockPoints, 150)
    expect(profile.hasRealTimestamps).toBe(false)

    const flatEnd = interpolateFlyoverAtDistance(profile, 900)!
    const steepClimb = interpolateFlyoverAtDistance(profile, 1900)!

    expect(flatEnd.isSimulatedTime).toBe(true)
    // Climbing at +15% should produce slower simulated pace (higher sec/km) than flat 0%
    expect(steepClimb.paceSecPerKm).toBeGreaterThan(flatEnd.paceSecPerKm)
  })

  it("interpolates bearing across 360/0 degree wrap-around via shortest arc", () => {
    // 350° -> 10° (delta +20°, halfway = 0°)
    const cw = lerpBearing(350, 10, 0.5)
    expect(cw % 360).toBeCloseTo(0, 5)

    // 10° -> 350° (delta -20°, halfway = 0°)
    const ccw = lerpBearing(10, 350, 0.5)
    expect(ccw % 360).toBeCloseTo(0, 5)
  })

  it("computes forward bearing, look-ahead bearing, and progressive coordinates", () => {
    const northBearing = computeBearing(-7.5, 110.4, -7.4, 110.4)
    expect(northBearing).toBeCloseTo(0, 1)

    const eastBearing = computeBearing(0, 110.0, 0, 110.1)
    expect(eastBearing).toBeCloseTo(90, 1)

    const data = parseGPXSync(PLANNED_ROUTE_GPX)
    const profile = buildFlyoverProfile(data.trackPoints)
    const lookAhead = computeLookAheadBearing(profile, 0, 200)
    expect(lookAhead).toBeGreaterThan(100)
    expect(lookAhead).toBeLessThan(170) // South-East direction

    const mid = interpolateFlyoverAtDistance(
      profile,
      profile.totalDistance * 0.5
    )!
    const coords = buildCompletedCoords(profile, mid)
    expect(coords.length).toBeGreaterThanOrEqual(2)
    expect(coords[coords.length - 1][0]).toBeCloseTo(mid.point.lon, 5)
    expect(coords[coords.length - 1][1]).toBeCloseTo(mid.point.lat, 5)
  })

  it("formats elapsed duration and pace labels cleanly", () => {
    expect(formatElapsedDuration(65_000)).toBe("01:05")
    expect(formatElapsedDuration(3_723_000)).toBe("1:02:03")
    expect(formatPaceMinPerKm(425)).toBe("7:05 /km")
  })

  it("provides separate 9:16 vertical vs 16:9 horizontal camera presets while keeping the dot dead-center", () => {
    const vertical = getFlyoverCameraPreset("9:16", "follow", 36_000)
    const horizontal = getFlyoverCameraPreset("16:9", "follow", 36_000)

    // Vertical keeps existing approved 58° pitch & centered framing
    expect(vertical.pitch).toBe(58)
    expect(vertical.topPaddingRatio).toBe(0)

    // Horizontal pulls back further & lowers pitch while keeping dot dead-center (topPaddingRatio = 0)
    expect(horizontal.zoom).toBeLessThan(vertical.zoom)
    expect(horizontal.pitch).toBeLessThan(vertical.pitch)
    expect(horizontal.topPaddingRatio).toBe(0)
  })

  it("starts and ends timeline in flat-lay overview (aerialBlend = 0) with full 3D flight in the middle", () => {
    const start = resolveFlyoverTimeline(0)
    expect(start.phase).toBe("intro")
    expect(start.trailProgress).toBe(0)
    expect(start.aerialBlend).toBe(0)

    const midIntro = resolveFlyoverTimeline(0.06)
    expect(midIntro.phase).toBe("intro")
    expect(midIntro.trailProgress).toBe(0)
    expect(midIntro.aerialBlend).toBeGreaterThan(0)
    expect(midIntro.aerialBlend).toBeLessThan(1)

    const midFlight = resolveFlyoverTimeline(0.5)
    expect(midFlight.phase).toBe("flight")
    expect(midFlight.aerialBlend).toBe(1)
    expect(midFlight.trailProgress).toBeGreaterThan(0.4)
    expect(midFlight.trailProgress).toBeLessThan(0.6)

    const end = resolveFlyoverTimeline(1)
    expect(end.phase).toBe("outro")
    expect(end.trailProgress).toBe(1)
    expect(end.aerialBlend).toBe(0)

    const data = parseGPXSync(RECORDED_ACTIVITY_GPX)
    const overview16x9 = computeFlatLayOverview(data.trackPoints, "16:9")
    const overview9x16 = computeFlatLayOverview(data.trackPoints, "9:16")
    expect(overview16x9.center[0]).toBeCloseTo(110.435, 3)
    expect(overview16x9.center[1]).toBeCloseTo(-7.455, 3)
    expect(overview16x9.zoom).toBeGreaterThan(4)
    expect(overview9x16.zoom).toBeGreaterThan(4)
  })

  it("fits flat-lay zoom separately for 16:9 and 9:16 based on route shape", () => {
    // Wide east-west route: horizontal frame can zoom in more than the narrow vertical frame
    const wide: TrackPoint[] = Array.from({ length: 5 }, (_, i) => ({
      lat: -7.5 + i * 0.0005,
      lon: 110.4 + i * 0.03,
      ele: 1000,
      distance: i * 3300,
      gradient: 0,
    }))
    // Tall north-south route: vertical frame can zoom in more than the horizontal frame
    const tall: TrackPoint[] = Array.from({ length: 5 }, (_, i) => ({
      lat: -7.5 + i * 0.03,
      lon: 110.4 + i * 0.0005,
      ele: 1000,
      distance: i * 3300,
      gradient: 0,
    }))

    const wideH = computeFlatLayOverview(wide, "16:9")
    const wideV = computeFlatLayOverview(wide, "9:16")
    const tallH = computeFlatLayOverview(tall, "16:9")
    const tallV = computeFlatLayOverview(tall, "9:16")

    expect(wideH.zoom).toBeGreaterThan(wideV.zoom)
    expect(tallV.zoom).toBeGreaterThan(tallH.zoom)
  })

  it("adapts camera zoom, pitch, look-ahead, and turn smoothing based on GPX route relief and switchback sinuosity", () => {
    // GPX A: Straight low-relief valley run (~10 km, 100 m relief)
    const valleyPoints: TrackPoint[] = Array.from({ length: 11 }, (_, i) => ({
      lat: -7.5 + i * 0.009,
      lon: 110.4,
      ele: 500 + i * 10,
      distance: i * 1000,
      gradient: 1,
    }))

    // GPX B: Same 10 km distance, but dense switchbacks up a 2,000 m volcano
    const volcanoPoints: TrackPoint[] = Array.from({ length: 21 }, (_, i) => ({
      lat: -7.5 + (i % 2 === 0 ? 0 : 0.006) + i * 0.0008,
      lon: 110.4 + (i % 2 === 0 ? 0 : 0.006),
      ele: 1000 + i * 100,
      distance: i * 500,
      gradient: 20,
    }))

    const valleyPlan = analyzeFlyoverCameraPlan(
      buildFlyoverProfile(valleyPoints),
      "16:9",
      "follow"
    )
    const volcanoPlan = analyzeFlyoverCameraPlan(
      buildFlyoverProfile(volcanoPoints),
      "16:9",
      "follow"
    )

    // Steep volcano should have gentler pitch, higher elevation pullback, longer look-ahead, and smoother bearing damping
    expect(volcanoPlan.pitch).toBeLessThan(valleyPlan.pitch)
    expect(volcanoPlan.elevationZoomFactor).toBeGreaterThan(
      valleyPlan.elevationZoomFactor
    )
    expect(volcanoPlan.metrics.sinuosity).toBeGreaterThan(
      valleyPlan.metrics.sinuosity
    )
    expect(volcanoPlan.lookAheadMeters).toBeGreaterThan(
      valleyPlan.lookAheadMeters
    )
    expect(volcanoPlan.bearingSmoothRate).toBeLessThan(
      valleyPlan.bearingSmoothRate
    )
  })

  it("scales 1x ground speed faster for longer routes", () => {
    const dur5k = computeFlyoverDurationMs(5_000, "full")
    const dur36k = computeFlyoverDurationMs(36_000, "full")
    const dur100k = computeFlyoverDurationMs(100_000, "full")

    const speed5k = 5_000 / dur5k
    const speed36k = 36_000 / dur36k
    const speed100k = 100_000 / dur100k

    expect(speed36k).toBeGreaterThan(speed5k)
    expect(speed100k).toBeGreaterThan(speed36k)
  })

  it("smooths high-frequency GPS zig-zags along the camera rail while preserving exact start and finish points", () => {
    // 2 km trail with ±0.0005° (~55m) alternating lateral GPS zig-zag every 50m
    const zigzagPoints: TrackPoint[] = Array.from({ length: 41 }, (_, i) => ({
      lat: -7.5 + i * 0.00045,
      lon: 110.4 + (i % 2 === 0 ? 0.0005 : -0.0005),
      ele: 1500 + (i % 2 === 0 ? 15 : -15),
      distance: i * 50,
      gradient: 0,
    }))

    const profile = buildFlyoverProfile(zigzagPoints)
    const start = interpolateFlyoverAtDistance(profile, 0)!
    const mid = interpolateFlyoverAtDistance(profile, 1000)!
    const end = interpolateFlyoverAtDistance(profile, 2000)!

    // Endpoints stay anchored to start & finish
    expect(start.cameraCenter[0]).toBeCloseTo(zigzagPoints[0].lon, 6)
    expect(end.cameraCenter[0]).toBeCloseTo(zigzagPoints[40].lon, 6)

    // Mid-route camera rail filters out the ±0.0005° zig-zag down to near 110.4000
    expect(Math.abs(mid.cameraCenter[0] - 110.4)).toBeLessThan(0.0001)
  })

  it("scales 16:9 flat-lay and flight zoom down for mobile viewport dimensions", () => {
    // ~20 km mountain loop
    const points: TrackPoint[] = Array.from({ length: 21 }, (_, i) => ({
      lat: -7.9 + Math.sin((i / 20) * Math.PI) * 0.08,
      lon: 112.9 + (i / 20) * 0.12,
      ele: 1600 + Math.sin((i / 20) * Math.PI) * 900,
      distance: i * 1000,
      gradient: 5,
    }))
    const profile = buildFlyoverProfile(points)

    const desktopPlan = analyzeFlyoverCameraPlan(profile, "16:9", "follow", {
      width: 1280,
      height: 720,
    })
    const mobilePlan = analyzeFlyoverCameraPlan(profile, "16:9", "follow", {
      width: 390,
      height: 219,
    })

    expect(mobilePlan.flatLayZoom).toBeLessThan(desktopPlan.flatLayZoom)
    expect(mobilePlan.flightBaseZoom).toBeLessThan(desktopPlan.flightBaseZoom)
  })
})
