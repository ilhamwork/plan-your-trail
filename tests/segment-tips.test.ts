import { describe, it, expect } from "vitest"
import type { Segment, TrackPoint } from "@/lib/types"
import { generateSegmentProTip } from "@/lib/segment-tips"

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

describe("Pro Tips per Segment (lib/segment-tips.ts)", () => {
  it("recommends power_hike for steep climbs (> 15% avg grade)", () => {
    const track = buildLinearTrack(2000, 1000, 1360) // +18%
    const seg: Segment = {
      id: 0,
      type: "climb",
      label: "Climb",
      startKm: 0,
      endKm: 2,
      distance: 2000,
      elevationChange: 360,
      elevationGain: 360,
      elevationLoss: 0,
      avgGradient: 18,
      startElevation: 1000,
      endElevation: 1360,
      startIndex: 0,
      endIndex: track.length - 1,
    }

    const tipId = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tipId.tag).toBe("power_hike")
    expect(tipId.tagLabel).toBe("Power Hike")
    expect(tipId.bullets.length).toBeGreaterThanOrEqual(1)

    const tipEn = generateSegmentProTip(seg, track, [seg], 0, "en")
    expect(tipEn.tag).toBe("power_hike")
    expect(tipEn.headline).toContain("power hiking")
  })

  it("flags steep descents for quad protection and adds altitude callout above 2000m", () => {
    const track = buildLinearTrack(2500, 2450, 2025) // -17%, peak 2450m
    const seg: Segment = {
      id: 0,
      type: "descent",
      label: "Descent",
      startKm: 0,
      endKm: 2.5,
      distance: 2500,
      elevationChange: -425,
      elevationGain: 0,
      elevationLoss: 425,
      avgGradient: -17,
      startElevation: 2450,
      endElevation: 2025,
      startIndex: 0,
      endIndex: track.length - 1,
    }

    const tip = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tip.tag).toBe("steep_descent")
    expect(tip.maxElevation).toBe(2450)
    // Includes secondary altitude bullet
    expect(tip.bullets.length).toBe(2)
    expect(tip.bullets[1]).toContain("mdpl")
  })

  it("detects runnable descents to bank time", () => {
    const track = buildLinearTrack(3000, 1240, 1000) // -8%
    const seg: Segment = {
      id: 0,
      type: "downhill",
      label: "Downhill",
      startKm: 0,
      endKm: 3,
      distance: 3000,
      elevationChange: -240,
      elevationGain: 0,
      elevationLoss: 240,
      avgGradient: -8,
      startElevation: 1240,
      endElevation: 1000,
      startIndex: 0,
      endIndex: track.length - 1,
    }

    const tip = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tip.tag).toBe("runnable_descent")
    expect(tip.tagLabel).toBe("Curi Waktu")
  })

  it("detects deceptive rolling segments (low net avg gradient, high gain & loss)", () => {
    const track = buildLinearTrack(4000, 1000, 1020)
    const seg: Segment = {
      id: 0,
      type: "flat",
      label: "Flat",
      startKm: 0,
      endKm: 4,
      distance: 4000,
      elevationChange: 20,
      elevationGain: 180,
      elevationLoss: 160,
      avgGradient: 0.5,
      startElevation: 1000,
      endElevation: 1020,
      startIndex: 0,
      endIndex: track.length - 1,
    }

    const tip = generateSegmentProTip(seg, track, [seg], 0, "id")
    expect(tip.tag).toBe("rolling_effort")
  })
})
