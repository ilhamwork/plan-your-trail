import type { SegmentType, TrackPoint } from "./types"

/**
 * Unified 5-level terrain gradient palette & thresholds across the entire app:
 *   - climb:    > +15%       (#EF4444 vivid coral red)
 *   - uphill:   +5% to +15%  (#F97316 vivid orange)
 *   - flat:     -5% to +5%   (#22C55E fresh green)
 *   - downhill: -15% to -5%  (#3B82F6 crisp blue)
 *   - descent:  < -15%       (#1D4ED8 deep blue)
 *
 * Shared across ElevationChart, GradientDistribution, SegmentList, ShareCard,
 * segment-analysis.ts, and Race Plan PDF export.
 */
export const GRADIENT_CHART_COLORS: Record<SegmentType, string> = {
  descent: "#1D4ED8", // < -15% steep descent
  downhill: "#3B82F6", // -15% to -5% downhill
  flat: "#22C55E", // -5% to +5% flat
  uphill: "#F97316", // +5% to +15% uphill
  climb: "#EF4444", // > +15% steep climb
}

export const GRADIENT_ZONE_TOKENS: Record<
  SegmentType,
  { barBg: string; swatchBg: string; text: string; pill: string; hex: string }
> = {
  climb: {
    barBg: "bg-[#EF4444]",
    swatchBg: "bg-[#EF4444]",
    text: "text-[#B91C1C]",
    pill: "bg-[#EF4444]/15 text-[#B91C1C]",
    hex: "#EF4444",
  },
  uphill: {
    barBg: "bg-[#F97316]",
    swatchBg: "bg-[#F97316]",
    text: "text-[#C2410C]",
    pill: "bg-[#F97316]/15 text-[#C2410C]",
    hex: "#F97316",
  },
  flat: {
    barBg: "bg-[#22C55E]",
    swatchBg: "bg-[#22C55E]",
    text: "text-[#15803D]",
    pill: "bg-[#22C55E]/15 text-[#15803D]",
    hex: "#22C55E",
  },
  downhill: {
    barBg: "bg-[#3B82F6]",
    swatchBg: "bg-[#3B82F6]",
    text: "text-[#1D4ED8]",
    pill: "bg-[#3B82F6]/15 text-[#1D4ED8]",
    hex: "#3B82F6",
  },
  descent: {
    barBg: "bg-[#1D4ED8]",
    swatchBg: "bg-[#1D4ED8]",
    text: "text-[#1E3A8A]",
    pill: "bg-[#1D4ED8]/15 text-[#1E3A8A]",
    hex: "#1D4ED8",
  },
}

/**
 * 3-category summary tokens aligned with the same unified palette.
 */
export const TERRAIN_CATEGORY_TOKENS = {
  uphill: {
    barBg: GRADIENT_ZONE_TOKENS.uphill.barBg,
    swatchBg: GRADIENT_ZONE_TOKENS.uphill.swatchBg,
    text: GRADIENT_ZONE_TOKENS.uphill.text,
  },
  flat: {
    barBg: GRADIENT_ZONE_TOKENS.flat.barBg,
    swatchBg: GRADIENT_ZONE_TOKENS.flat.swatchBg,
    text: GRADIENT_ZONE_TOKENS.flat.text,
  },
  downhill: {
    barBg: GRADIENT_ZONE_TOKENS.downhill.barBg,
    swatchBg: GRADIENT_ZONE_TOKENS.downhill.swatchBg,
    text: GRADIENT_ZONE_TOKENS.downhill.text,
  },
} as const

export const SEGMENT_PILL_CLASSES: Record<SegmentType, string> = {
  climb: GRADIENT_ZONE_TOKENS.climb.pill,
  uphill: GRADIENT_ZONE_TOKENS.uphill.pill,
  flat: GRADIENT_ZONE_TOKENS.flat.pill,
  downhill: GRADIENT_ZONE_TOKENS.downhill.pill,
  descent: GRADIENT_ZONE_TOKENS.descent.pill,
}

export function classifyChartGradient(gradientPct: number): SegmentType {
  if (gradientPct > 15) return "climb"
  if (gradientPct > 5) return "uphill"
  if (gradientPct < -15) return "descent"
  if (gradientPct < -5) return "downhill"
  return "flat"
}

export function getGradientHexColor(gradientPct: number): string {
  return GRADIENT_CHART_COLORS[classifyChartGradient(gradientPct)]
}

export interface GradientColorStop {
  offsetPct: number // 0..100
  color: string
  category: SegmentType
  gradient: number
}

/**
 * Compute smoothed horizontal gradient stops with crisp (paired) transitions between
 * the 5 slope bands for SVG <linearGradient> and PDF canvas rendering.
 * Uses a distance-based smoothing window (~180m) so GPS elevation jitter does not
 * produce noisy striping.
 */
export function computeSmoothedGradientStops(
  trackPoints: TrackPoint[],
  maxSamples = 160,
  smoothingWindowMeters = 180
): GradientColorStop[] {
  if (trackPoints.length < 2) return []

  const totalDist = trackPoints[trackPoints.length - 1].distance
  if (totalDist <= 0) return []

  const sampleCount = Math.min(maxSamples, trackPoints.length)
  const stops: GradientColorStop[] = []

  const findIndexAtDistance = (targetDist: number): number => {
    let lo = 0
    let hi = trackPoints.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (trackPoints[mid].distance < targetDist) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  const halfWindow = smoothingWindowMeters / 2

  for (let i = 0; i < sampleCount; i++) {
    const ratio = sampleCount === 1 ? 0 : i / (sampleCount - 1)
    const dist = ratio * totalDist
    const startIdx = findIndexAtDistance(Math.max(0, dist - halfWindow))
    const endIdx = findIndexAtDistance(Math.min(totalDist, dist + halfWindow))

    const startPt = trackPoints[startIdx]
    const endPt = trackPoints[endIdx]
    const distSpan = endPt.distance - startPt.distance
    const smoothedGrad =
      distSpan > 5
        ? ((endPt.ele - startPt.ele) / distSpan) * 100
        : trackPoints[findIndexAtDistance(dist)].gradient

    const category = classifyChartGradient(smoothedGrad)
    const color = GRADIENT_CHART_COLORS[category]
    const offsetPct = Math.round(ratio * 1000) / 10

    const prev = stops[stops.length - 1]
    if (!prev) {
      stops.push({ offsetPct: 0, color, category, gradient: smoothedGrad })
    } else if (prev.color !== color) {
      // Emit paired stop at the exact same offset for razor-sharp band boundaries
      stops.push({
        offsetPct,
        color: prev.color,
        category: prev.category,
        gradient: prev.gradient,
      })
      stops.push({ offsetPct, color, category, gradient: smoothedGrad })
    } else if (i === sampleCount - 1) {
      stops.push({ offsetPct: 100, color, category, gradient: smoothedGrad })
    }
  }

  const last = stops[stops.length - 1]
  if (last && last.offsetPct < 100) {
    stops.push({ ...last, offsetPct: 100 })
  }

  return stops
}
