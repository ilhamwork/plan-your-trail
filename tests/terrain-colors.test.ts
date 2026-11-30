import { describe, it, expect } from "vitest"
import {
  classifyChartGradient,
  computeSmoothedGradientStops,
  GRADIENT_CHART_COLORS,
} from "@/lib/terrain-colors"
import type { TrackPoint } from "@/lib/types"

describe("Gradient Elevation Chart Colors (lib/terrain-colors.ts)", () => {
  it("classifies all 5 unified slope levels (-15 / -5 / +5 / +15) accurately", () => {
    expect(classifyChartGradient(-18)).toBe("descent")
    expect(classifyChartGradient(-15)).toBe("downhill")
    expect(classifyChartGradient(-10)).toBe("downhill")
    expect(classifyChartGradient(-5)).toBe("flat")
    expect(classifyChartGradient(0)).toBe("flat")
    expect(classifyChartGradient(5)).toBe("flat")
    expect(classifyChartGradient(10)).toBe("uphill")
    expect(classifyChartGradient(15)).toBe("uphill")
    expect(classifyChartGradient(18)).toBe("climb")
  })

  it("computes smoothed hard-edged gradient stops spanning 0% to 100%", () => {
    const points: TrackPoint[] = []
    // First 1km steep climb (+20%), next 1km flat (0%), final 1km steep descent (-20%)
    for (let d = 0; d <= 3000; d += 50) {
      let ele = 1000
      let gradient = 0
      if (d <= 1000) {
        ele = 1000 + d * 0.2
        gradient = 20
      } else if (d <= 2000) {
        ele = 1200
        gradient = 0
      } else {
        ele = 1200 - (d - 2000) * 0.2
        gradient = -20
      }
      points.push({ lat: -6.8, lon: 107.6, ele, distance: d, gradient })
    }

    const stops = computeSmoothedGradientStops(points, 120, 180)
    expect(stops.length).toBeGreaterThanOrEqual(4)
    expect(stops[0].offsetPct).toBe(0)
    expect(stops[stops.length - 1].offsetPct).toBe(100)

    const colors = new Set(stops.map((s) => s.color))
    expect(colors.has(GRADIENT_CHART_COLORS.climb)).toBe(true)
    expect(colors.has(GRADIENT_CHART_COLORS.flat)).toBe(true)
    expect(colors.has(GRADIENT_CHART_COLORS.descent)).toBe(true)
  })
})
