"use client"

import { memo, useMemo } from "react"
import { TrendingUp, TrendingDown, Minus, Mountain, ArrowDownRight } from "lucide-react"
import type { SegmentType, TrackPoint } from "@/lib/types"
import { formatKmLabel, formatElevationLabel } from "@/lib/format"
import { useI18n } from "@/lib/i18n/context"
import {
  GRADIENT_ZONE_TOKENS,
  classifyChartGradient,
} from "@/lib/terrain-colors"

interface GradientDistributionProps {
  points: TrackPoint[]
}

export const GradientDistribution = memo(function GradientDistribution({
  points,
}: GradientDistributionProps) {
  const { t } = useI18n()

  const { distances, total } = useMemo(() => {
    const dists: Record<SegmentType, number> = {
      climb: 0,
      uphill: 0,
      flat: 0,
      downhill: 0,
      descent: 0,
    }

    for (let i = 1; i < points.length; i++) {
      const segDist = points[i].distance - points[i - 1].distance
      if (segDist <= 0) continue

      const cat = classifyChartGradient(points[i].gradient)
      dists[cat] += segDist
    }

    const totalDist =
      dists.climb + dists.uphill + dists.flat + dists.downhill + dists.descent
    return { distances: dists, total: totalDist }
  }, [points])

  const pct = (d: number) => (total > 0 ? Math.round((d / total) * 100) : 0)
  const fmtKm = (m: number) =>
    m >= 1000 ? formatKmLabel(m, 1) : formatElevationLabel(m)

  const categories = [
    {
      key: "climb" as const,
      label: t("gradientDist.climbLabel"),
      distance: distances.climb,
      percentage: pct(distances.climb),
      tokens: GRADIENT_ZONE_TOKENS.climb,
      icon: Mountain,
    },
    {
      key: "uphill" as const,
      label: t("gradientDist.uphillLabel"),
      distance: distances.uphill,
      percentage: pct(distances.uphill),
      tokens: GRADIENT_ZONE_TOKENS.uphill,
      icon: TrendingUp,
    },
    {
      key: "flat" as const,
      label: t("gradientDist.flatLabel"),
      distance: distances.flat,
      percentage: pct(distances.flat),
      tokens: GRADIENT_ZONE_TOKENS.flat,
      icon: Minus,
    },
    {
      key: "downhill" as const,
      label: t("gradientDist.downhillLabel"),
      distance: distances.downhill,
      percentage: pct(distances.downhill),
      tokens: GRADIENT_ZONE_TOKENS.downhill,
      icon: TrendingDown,
    },
    {
      key: "descent" as const,
      label: t("gradientDist.descentLabel"),
      distance: distances.descent,
      percentage: pct(distances.descent),
      tokens: GRADIENT_ZONE_TOKENS.descent,
      icon: ArrowDownRight,
    },
  ]

  return (
    <section aria-label={t("gradientDist.title")} className="py-1">
      <div>
        <h3 className="text-xl font-bold tracking-tight text-foreground">
          {t("gradientDist.title")}
        </h3>
        <p className="mt-0.5 text-xs font-medium text-muted-foreground">
          {t("gradientDist.subtitle")}
        </p>
      </div>

      {/* Stacked 5-zone terrain proportion bar */}
      <div className="mt-4 flex h-4 gap-1 overflow-hidden rounded-full bg-muted p-0.5">
        {categories.map((cat) =>
          cat.percentage > 0 ? (
            <div
              key={cat.key}
              title={`${cat.label}: ${cat.percentage}%`}
              className={`${cat.tokens.barBg} transition-all duration-500 ease-out first:rounded-l-full last:rounded-r-full`}
              style={{ width: `${cat.percentage}%` }}
            />
          ) : null
        )}
      </div>

      {/* Breakdown list with unified 5-zone color swatches */}
      <ul className="mt-4 divide-y divide-border">
        {categories.map((cat) => (
          <li
            key={cat.key}
            className="flex items-center justify-between gap-4 py-3"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${cat.tokens.swatchBg}`}
                aria-hidden="true"
              />
              <cat.icon
                className={`h-4 w-4 shrink-0 ${cat.tokens.text}`}
                aria-hidden="true"
              />
              <span className="truncate text-sm font-medium text-foreground">
                {cat.label}
              </span>
            </div>

            <div className="flex shrink-0 items-baseline gap-2.5 tabular-nums">
              <span className="text-xs font-medium text-muted-foreground">
                {fmtKm(cat.distance)}
              </span>
              <span
                className={`w-12 text-right text-sm font-bold ${cat.tokens.text}`}
              >
                {cat.percentage}%
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
})
