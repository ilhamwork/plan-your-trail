import fs from "node:fs"
import path from "node:path"
import { describe, it, expect } from "vitest"
import type { Segment, TrackPoint, WaypointSegment } from "@/lib/types"
import { parseGPXSync } from "@/lib/gpx-parser"
import {
  generateAllSegmentProTips,
  generateSegmentProTip,
} from "@/lib/segment-tips"

function buildLinearTrack(
  lengthM: number,
  startEle: number,
  endEle: number,
  stepM = 50
): TrackPoint[] {
  const pts: TrackPoint[] = []
  const count = Math.max(2, Math.floor(lengthM / stepM) + 1)
  const grade = ((endEle - startEle) / Math.max(1, lengthM)) * 100
  for (let i = 0; i < count; i++) {
    const ratio = i / (count - 1)
    pts.push({
      lat: -6.8 - ratio * 0.02,
      lon: 107.6 + ratio * 0.02,
      ele: startEle + (endEle - startEle) * ratio,
      distance: ratio * lengthM,
      gradient: grade,
    })
  }
  return pts
}

function buildPiecewiseTrack(
  legs: { lengthM: number; deltaEle: number }[],
  startEle = 1000,
  stepM = 50
): TrackPoint[] {
  const pts: TrackPoint[] = []
  let dist = 0
  let ele = startEle

  pts.push({ lat: -6.8, lon: 107.6, ele, distance: 0, gradient: 0 })

  for (const leg of legs) {
    const steps = Math.max(1, Math.round(leg.lengthM / stepM))
    const dStep = leg.lengthM / steps
    const eStep = leg.deltaEle / steps
    const grade = (leg.deltaEle / Math.max(1, leg.lengthM)) * 100

    for (let i = 0; i < steps; i++) {
      dist += dStep
      ele += eStep
      pts.push({
        lat: -6.8 - dist * 0.000005,
        lon: 107.6 + dist * 0.000005,
        ele,
        distance: dist,
        gradient: grade,
      })
    }
  }

  return pts
}

function makeSegment(
  track: TrackPoint[],
  overrides: Partial<Segment> = {}
): Segment {
  const startPt = track[0]
  const endPt = track[track.length - 1]
  let gain = 0
  let loss = 0
  for (let i = 1; i < track.length; i++) {
    const diff = track[i].ele - track[i - 1].ele
    if (diff > 0) gain += diff
    else loss += Math.abs(diff)
  }
  const distance = endPt.distance - startPt.distance
  const elevationChange = endPt.ele - startPt.ele
  const avgGradient = distance > 0 ? Math.round(((elevationChange / distance) * 100) * 10) / 10 : 0

  return {
    id: 0,
    type: "flat",
    label: "Flat",
    startKm: startPt.distance / 1000,
    endKm: endPt.distance / 1000,
    distance,
    elevationChange: Math.round(elevationChange),
    elevationGain: Math.round(gain),
    elevationLoss: Math.round(loss),
    avgGradient,
    startElevation: Math.round(startPt.ele),
    endElevation: Math.round(endPt.ele),
    startIndex: 0,
    endIndex: track.length - 1,
    ...overrides,
  }
}

describe("Pro Tips per Segment (lib/segment-tips.ts)", () => {
  it("recommends power_hike for genuine steep climbs (> 15% avg grade)", () => {
    const track = buildLinearTrack(2000, 1000, 1360) // +18%
    const seg = makeSegment(track, { type: "climb", label: "Climb" })

    const tipId = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tipId.tag).toBe("power_hike")
    expect(tipId.tagLabel).toBe("Power Hike")
    expect(tipId.peakGradeDisplay).toBe("+18.0%")
    expect(tipId.bullets.length).toBeGreaterThanOrEqual(1)

    const tipEn = generateSegmentProTip(seg, track, [seg], 0, "en")
    expect(tipEn.tag).toBe("power_hike")
    expect(tipEn.headline.toLowerCase()).toContain("power hik")
  })

  it("does NOT misclassify a mostly gentle 5km segment with one short 20% spike as power_hike", () => {
    const track = buildPiecewiseTrack(
      [
        { lengthM: 2400, deltaEle: 50 }, // +2.1%
        { lengthM: 120, deltaEle: 25 }, // +20.8% short kicker
        { lengthM: 2480, deltaEle: 60 }, // +2.4%
      ],
      1000
    )
    const seg = makeSegment(track, { type: "flat", label: "Flat" })

    const tip = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tip.tag).not.toBe("power_hike")
    // Instead, it should warn about the localized steep pitch near KM 2.5
    expect(tip.bullets.some((b) => b.includes("KM 2."))).toBe(true)
  })

  it("detects summit_over for mixed climb-then-descend waypoint segments", () => {
    const track = buildPiecewiseTrack(
      [
        { lengthM: 3000, deltaEle: 520 }, // +17.3% climb
        { lengthM: 3000, deltaEle: -500 }, // -16.7% descent
      ],
      1500
    )
    const wpSeg: WaypointSegment = {
      id: 0,
      name: "Pos 1 - Pos 2",
      startKm: 0,
      endKm: 6,
      distance: 6000,
      startElevation: 1500,
      endElevation: 1520,
      elevationGain: 520,
      elevationLoss: 500,
      avgGradient: 0.3,
      startIndex: 0,
      endIndex: track.length - 1,
    }

    const tip = generateSegmentProTip(wpSeg, track, [wpSeg], 0, "id")
    expect(tip.tag).toBe("summit_over")
    expect(tip.headline).toContain("KM 3.0")
    expect(tip.peakGradeDisplay).toContain("+")
    expect(tip.peakGradeDisplay).toContain("/")
    expect(tip.peakGradeDisplay).toContain("-")
    expect(tip.bullets.length).toBeGreaterThanOrEqual(2)
  })

  it("detects valley_crossing for mixed descend-then-climb waypoint segments", () => {
    const track = buildPiecewiseTrack(
      [
        { lengthM: 2000, deltaEle: -300 }, // -15% drop
        { lengthM: 2000, deltaEle: 320 }, // +16% climb out
      ],
      1800
    )
    const wpSeg: WaypointSegment = {
      id: 0,
      name: "Ridge A - Ridge B",
      startKm: 0,
      endKm: 4,
      distance: 4000,
      startElevation: 1800,
      endElevation: 1820,
      elevationGain: 320,
      elevationLoss: 300,
      avgGradient: 0.5,
      startIndex: 0,
      endIndex: track.length - 1,
    }

    const tip = generateSegmentProTip(wpSeg, track, [wpSeg], 0, "en")
    expect(tip.tag).toBe("valley_crossing")
    expect(tip.headline).toContain("KM 2.0")
    expect(tip.peakGradeDisplay).toContain("/")
  })

  it("displays negative peakGradeDisplay on steep descents even when a small positive bump exists", () => {
    const track = buildPiecewiseTrack(
      [
        { lengthM: 200, deltaEle: 8 }, // +4% small bump
        { lengthM: 2300, deltaEle: -420 }, // -18.3% steep descent
      ],
      2450
    )
    const seg = makeSegment(track, { type: "descent", label: "Descent" })

    const tip = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tip.tag).toBe("steep_descent")
    expect(tip.peakGradeDisplay.startsWith("-")).toBe(true)
    expect(tip.maxElevation).toBe(2458)
  })

  it("distinguishes runnable_descent (fresh legs) from fatigued_descent (heavy prior descending)", () => {
    const track = buildLinearTrack(2500, 1225, 1000) // -9%
    const descentSeg = makeSegment(track, {
      id: 1,
      type: "downhill",
      label: "Downhill",
      startKm: 0,
      endKm: 2.5,
    })

    // Fresh legs (first segment)
    const freshTip = generateSegmentProTip(descentSeg, track, [descentSeg], 0, "id")
    expect(freshTip.tag).toBe("runnable_descent")
    expect(freshTip.tagLabel).toBe("Curi Waktu")

    // Tired legs (after -1800m prior descending & 35 km-effort)
    const priorHeavy: Segment = {
      ...descentSeg,
      id: 0,
      distance: 25000,
      elevationGain: 1500,
      elevationLoss: 1800,
      startKm: 0,
      endKm: 25,
    }
    const lateSeg: Segment = {
      ...descentSeg,
      id: 1,
      startKm: 25,
      endKm: 27.5,
    }
    const tiredTip = generateSegmentProTip(
      lateSeg,
      track,
      [priorHeavy, lateSeg],
      1,
      "id"
    )
    expect(tiredTip.tag).toBe("fatigued_descent")
    expect(tiredTip.headline).toContain("-1800 m")
  })

  it("normalizes rolling terrain by vertical density instead of raw unscaled gain/loss", () => {
    // 10 km with +100m / -100m -> 20 m/km (essentially flat, NOT rolling)
    const flatLongTrack = buildLinearTrack(10000, 1000, 1000)
    const flatLongSeg = makeSegment(flatLongTrack, {
      elevationGain: 100,
      elevationLoss: 100,
      avgGradient: 0,
    })
    expect(
      generateSegmentProTip(flatLongSeg, flatLongTrack, [flatLongSeg], 0, "id").tag
    ).toBe("cruise")

    // 1.5 km with +80m / -80m -> 106 m/km (genuinely punchy rolling)
    const punchyTrack = buildPiecewiseTrack(
      [
        { lengthM: 400, deltaEle: 40 },
        { lengthM: 350, deltaEle: -40 },
        { lengthM: 400, deltaEle: 40 },
        { lengthM: 350, deltaEle: -40 },
      ],
      1000
    )
    const punchySeg = makeSegment(punchyTrack, { type: "flat" })
    expect(
      generateSegmentProTip(punchySeg, punchyTrack, [punchySeg], 0, "id").tag
    ).toBe("rolling_effort")
  })

  it("classifies moderate runnable uphill as tempo_uphill instead of flat cruise", () => {
    const track = buildLinearTrack(1500, 1000, 1105) // +7%, +105m
    const seg = makeSegment(track, { type: "uphill", label: "Uphill" })

    const tip = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tip.tag).toBe("tempo_uphill")
  })

  it("produces accurate, non-repetitive tips across all 8 segments of Rinjani 36K", () => {
    const gpxPath = path.resolve(process.cwd(), "public/Rinjani-36K-2026.gpx")
    const data = parseGPXSync(fs.readFileSync(gpxPath, "utf8"))

    const tipsId = generateAllSegmentProTips(data.segments, data.trackPoints, "id")
    const tipsEn = generateAllSegmentProTips(data.segments, data.trackPoints, "en")

    expect(tipsId.length).toBe(data.segments.length)
    expect(tipsEn.length).toBe(data.segments.length)

    // GR #2 (KM 1.8-10.0, +6.2% avg) must NOT be misclassified as power_hike
    expect(tipsId[1].tag).toBe("sustained_climb")

    // GR #3 (KM 10.0-14.7, +1326m, +27.7% avg) is the crux power_hike climb
    expect(tipsId[2].tag).toBe("power_hike")

    // GR #4 (KM 14.7-18.7, 3005 -> 3682 -> 3439m) must be summit_over with both peak signs
    expect(tipsId[3].tag).toBe("summit_over")
    expect(tipsId[3].peakGradeDisplay).toContain("/")

    // GR #5 (KM 18.7-23.0, -880m, -19.7%) must show negative peakGradeDisplay
    expect(tipsId[4].tag).toBe("steep_descent")
    expect(tipsId[4].peakGradeDisplay.startsWith("-")).toBe(true)

    // GR #6 (KM 23.0-32.2, -1462m, -13.5% avg) must NEVER be power_hike!
    expect(tipsId[5].tag).toBe("steep_descent")
    expect(tipsId[5].peakGradeDisplay.startsWith("-")).toBe(true)

    // GR #7 (KM 32.3-34.1, -160m after huge cumulative descending) -> fatigued_descent
    expect(tipsId[6].tag).toBe("fatigued_descent")
    expect(tipsId[6].peakGradeDisplay.startsWith("-")).toBe(true)

    // GR #8 (final flat to finish) -> final_push
    expect(tipsId[7].tag).toBe("final_push")

    // No two consecutive segments should share the exact same headline or identical bullet text
    for (let i = 1; i < tipsId.length; i++) {
      expect(tipsId[i].headline).not.toBe(tipsId[i - 1].headline)
      const prevBullets = new Set(tipsId[i - 1].bullets)
      for (const b of tipsId[i].bullets) {
        expect(prevBullets.has(b)).toBe(false)
      }
    }

    // Bilingual parity: every EN tip has non-empty headline, tagLabel, and bullets
    for (const tip of tipsEn) {
      expect(tip.tagLabel.length).toBeGreaterThan(0)
      expect(tip.headline.length).toBeGreaterThan(10)
      expect(tip.bullets.length).toBeGreaterThanOrEqual(1)
    }
  })
})
