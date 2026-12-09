"use client"

import { memo, useEffect, useId, useRef, useState } from "react"
import type { RouteStats } from "@/lib/types"
import {
  Route,
  Zap,
  TrendingUp,
  TrendingDown,
  Mountain,
  ArrowDownToLine,
  Activity,
  MapPin,
  Info,
} from "lucide-react"
import { formatKm } from "@/lib/format"
import { useI18n } from "@/lib/i18n/context"

interface MetricsPanelProps {
  stats: RouteStats
  waypointCount?: number
}

export const MetricsPanel = memo(function MetricsPanel({
  stats,
  waypointCount = 0,
}: MetricsPanelProps) {
  const { t, locale } = useI18n()
  const [showEffortInfo, setShowEffortInfo] = useState(false)
  const effortTooltipId = useId()
  const effortContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showEffortInfo) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowEffortInfo(false)
    }
    const handleClickOutside = (e: MouseEvent) => {
      if (
        effortContainerRef.current &&
        !effortContainerRef.current.contains(e.target as Node)
      ) {
        setShowEffortInfo(false)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    document.addEventListener("mousedown", handleClickOutside)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [showEffortInfo])

  const numLocale = locale === "id" ? "id-ID" : "en-US"
  const avgElevation =
    stats.averageElevation ??
    Math.round((stats.highestPoint + stats.lowestPoint) / 2)

  const rows = [
    {
      id: "distance",
      icon: Route,
      label: t("metrics.distance"),
      value: `${formatKm(stats.totalDistance)} km`,
    },
    {
      id: "effort",
      icon: Zap,
      label: t("metrics.kmEffortLabel"),
      value: `${(stats.totalDistance / 1000 + stats.elevationGain * 0.01).toFixed(1)} km`,
      hasEffortInfo: true,
    },
    {
      id: "elevGain",
      icon: TrendingUp,
      label: t("metrics.elevGain"),
      value: `+${stats.elevationGain.toLocaleString(numLocale)} m`,
    },
    {
      id: "elevLoss",
      icon: TrendingDown,
      label: t("metrics.elevLoss"),
      value: `-${stats.elevationLoss.toLocaleString(numLocale)} m`,
    },
    {
      id: "highest",
      icon: Mountain,
      label: t("metrics.maxElev"),
      value: `${stats.highestPoint.toLocaleString(numLocale)} m`,
    },
    {
      id: "lowest",
      icon: ArrowDownToLine,
      label: t("metrics.minElev"),
      value: `${stats.lowestPoint.toLocaleString(numLocale)} m`,
    },
    {
      id: "avgElev",
      icon: Activity,
      label: t("metrics.avgElev"),
      value: `${avgElevation.toLocaleString(numLocale)} m`,
    },
    ...(waypointCount > 0
      ? [
          {
            id: "waypoints",
            icon: MapPin,
            label: t("metrics.waypointsLabel"),
            value: t("metrics.waypointsCount", { count: waypointCount }),
          },
        ]
      : []),
  ]

  return (
    <section aria-label={t("metrics.title")} className="py-1">
      <h3 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
        {t("metrics.title")}
      </h3>

      <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-col justify-between gap-1.5 rounded-xl border border-border/80 bg-card/70 px-3 py-2.5 shadow-2xs"
          >
            <div
              ref={row.hasEffortInfo ? effortContainerRef : undefined}
              className="relative flex items-center gap-1.5"
            >
              <row.icon
                className="h-3.5 w-3.5 shrink-0 text-primary stroke-[2]"
                aria-hidden="true"
              />
              <span className="line-clamp-1 text-[11px] font-medium text-muted-foreground sm:text-xs">
                {row.label}
              </span>

              {row.hasEffortInfo && (
                <>
                  <button
                    type="button"
                    aria-label={t("metrics.kmEffortInfoAria")}
                    aria-expanded={showEffortInfo}
                    aria-controls={effortTooltipId}
                    onClick={() => setShowEffortInfo((prev) => !prev)}
                    className="-my-1 -mr-1 ml-auto inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {showEffortInfo && (
                    <div
                      id={effortTooltipId}
                      role="region"
                      aria-label={t("metrics.kmEffortInfoAria")}
                      className="absolute top-full right-0 z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-3 text-xs leading-relaxed text-popover-foreground shadow-lg sm:right-auto sm:left-0 sm:w-72"
                    >
                      {t("metrics.kmEffortTooltip")}
                    </div>
                  )}
                </>
              )}
            </div>

            <span className="text-base font-bold tracking-tight text-foreground tabular-nums sm:text-lg">
              {row.value}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
})
