"use client"

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react"
import Link from "next/link"
import { useTheme } from "next-themes"
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
  ReferenceArea,
} from "recharts"
import type {
  TrackPoint,
  Waypoint,
  RouteStats,
  HighlightRange,
} from "@/lib/types"
import { Lock, ChevronLeft, ChevronRight, Palette } from "lucide-react"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import {
  GRADIENT_CHART_COLORS,
  computeSmoothedGradientStops,
  getGradientHexColor,
} from "@/lib/terrain-colors"

interface ElevationChartProps {
  trackPoints: TrackPoint[]
  waypoints: Waypoint[]
  onHover: (point: TrackPoint | null) => void
  stats?: RouteStats
  routeName?: string
  hoveredPoint?: TrackPoint | null
  highlightRange?: HighlightRange | null
  onClearHighlight?: () => void
  onPrevSegment?: () => void
  onNextSegment?: () => void
  hasPrevSegment?: boolean
  hasNextSegment?: boolean
  currentSegmentLabel?: string
  embedded?: boolean
  className?: string
  showSubHeader?: boolean
  hideGradientControls?: boolean
}

const emptySubscribe = () => () => {}

/**
 * Displays the active segment label centered when it fits, or as a smooth
 * looping marquee when it overflows the fixed-width pill container.
 */
function SegmentLabel({ label }: { label: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)

  useEffect(() => {
    const containerEl = containerRef.current
    const textEl = textRef.current
    if (!containerEl || !textEl) return

    const checkOverflow = () => {
      setIsOverflowing(textEl.scrollWidth > containerEl.clientWidth)
    }

    checkOverflow()

    const observer = new ResizeObserver(checkOverflow)
    observer.observe(containerEl)
    observer.observe(textEl)

    let cancelled = false
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) checkOverflow()
      })
    }

    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [label])

  const durationSec = Math.max(6, Math.round(label.length * 0.35))

  return (
    <div
      ref={containerRef}
      title={label}
      className={`relative flex h-8 min-w-0 flex-1 items-center overflow-hidden sm:flex-initial sm:px-2 ${
        isOverflowing
          ? "[mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
          : "justify-center"
      }`}
    >
      {isOverflowing ? (
        <div
          className="animate-segment-marquee inline-flex w-max shrink-0 items-center gap-6 pr-6 hover:[animation-play-state:paused]"
          style={{ "--marquee-duration": `${durationSec}s` } as CSSProperties}
        >
          <span
            ref={textRef}
            className="inline-block shrink-0 whitespace-nowrap text-xs font-semibold text-foreground select-none"
          >
            {label}
          </span>
          <span
            aria-hidden="true"
            className="inline-block shrink-0 whitespace-nowrap text-xs font-semibold text-foreground select-none"
          >
            {label}
          </span>
        </div>
      ) : (
        <span
          ref={textRef}
          className="inline-block shrink-0 whitespace-nowrap text-xs font-semibold text-foreground select-none"
        >
          {label}
        </span>
      )}
    </div>
  )
}

export const ElevationChart = memo(function ElevationChart({
  trackPoints,
  waypoints = [],
  onHover,
  stats,
  hoveredPoint,
  highlightRange,
  onPrevSegment,
  onNextSegment,
  hasPrevSegment = false,
  hasNextSegment = false,
  currentSegmentLabel,
  className = "",
  showSubHeader = true,
  hideGradientControls = false,
}: ElevationChartProps) {
  const lastHoveredIdxRef = useRef<number | string | null>(null)
  const { can, user } = useEntitlements()
  const { t, locale } = useI18n()
  const { resolvedTheme } = useTheme()
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const isDark = mounted && resolvedTheme === "dark"
  const primaryChartColor = isDark ? "#52B788" : "#1B4332"
  const gridStrokeColor = isDark ? "#28362F" : "#E5E7EB"
  const axisTickColor = isDark ? "#9CA8A1" : "#6B7280"
  const canShowGpxWaypoints = can("waypoint_gpx_chart")
  const canShowUserWaypoints = can("waypoint_user_chart")
  const canGradientChart = can("elevation_gradient_chart")
  const numLocale = locale === "id" ? "id-ID" : "en-US"

  // Default to classic single-color chart; Pro users can toggle gradient mode on/off
  const [gradientModeEnabled, setGradientModeEnabled] = useState(false)
  const showGradientControls = !hideGradientControls && Boolean(user)
  const isGradientActive =
    showGradientControls && canGradientChart && gradientModeEnabled

  // Downsample points for chart performance and stabilize reference
  const chartData = useMemo(() => {
    const sampleRate = Math.max(1, Math.floor(trackPoints.length / 500))
    const sampled: {
      distance: number
      elevation: number
      gradient: number
      original: TrackPoint
    }[] = []
    for (let i = 0; i < trackPoints.length; i += sampleRate) {
      const point = trackPoints[i]
      sampled.push({
        distance: point.distance / 1000,
        elevation: Math.round(point.ele),
        gradient: Math.round(point.gradient * 10) / 10,
        original: point,
      })
    }
    return sampled
  }, [trackPoints])

  // Smoothed gradient color stops with sharp band transitions (only computed when active)
  const gradientStops = useMemo(() => {
    if (!isGradientActive) return []
    return computeSmoothedGradientStops(trackPoints, 160, 180)
  }, [trackPoints, isGradientActive])

  // Derive fallback route summary if stats prop is not explicitly provided
  const computedSummary = useMemo(() => {
    if (stats) {
      return {
        totalDistanceKm: stats.totalDistance / 1000,
        elevationGainM: Math.round(stats.elevationGain),
      }
    }
    if (trackPoints.length === 0) {
      return { totalDistanceKm: 0, elevationGainM: 0 }
    }
    const lastPt = trackPoints[trackPoints.length - 1]
    let gain = 0
    for (let i = 1; i < trackPoints.length; i++) {
      const diff = trackPoints[i].ele - trackPoints[i - 1].ele
      if (diff > 0) gain += diff
    }
    return {
      totalDistanceKm: lastPt.distance / 1000,
      elevationGainM: Math.round(gain),
    }
  }, [stats, trackPoints])

  // Compute padded Y-axis domain so peaks & waypoint labels above the curve have breathing room
  const yDomain = useMemo<[number, number] | ["dataMin", "dataMax"]>(() => {
    if (chartData.length === 0) return ["dataMin", "dataMax"]
    let minE = Infinity
    let maxE = -Infinity
    for (const d of chartData) {
      if (d.elevation < minE) minE = d.elevation
      if (d.elevation > maxE) maxE = d.elevation
    }
    const span = Math.max(50, maxE - minE)
    const lower = Math.max(0, Math.floor((minE - span * 0.08) / 50) * 50)
    const upper = Math.ceil((maxE + span * 0.22) / 50) * 50
    return [lower, upper]
  }, [chartData])

  // Derive highlighted segment metrics when a segment is selected
  const highlightedSegmentMetrics = useMemo(() => {
    if (!highlightRange || trackPoints.length === 0) return null
    const startIdx = Math.max(0, highlightRange.startIndex)
    const endIdx = Math.min(trackPoints.length - 1, highlightRange.endIndex)
    if (endIdx <= startIdx) return null

    const startPt = trackPoints[startIdx]
    const endPt = trackPoints[endIdx]
    let segGain = 0
    for (let i = startIdx + 1; i <= endIdx; i++) {
      const diff = trackPoints[i].ele - trackPoints[i - 1].ele
      if (diff > 0) segGain += diff
    }

    return {
      startKm: startPt.distance / 1000,
      endKm: endPt.distance / 1000,
      distanceKm: (endPt.distance - startPt.distance) / 1000,
      elevationGainM: Math.round(segGain),
    }
  }, [highlightRange, trackPoints])

  const handleMouseMove = useCallback(
    (data: { activeTooltipIndex?: number | string | null }) => {
      const idx = data?.activeTooltipIndex
      if (idx != null && idx !== lastHoveredIdxRef.current) {
        lastHoveredIdxRef.current = idx
        const point = chartData[Number(idx)]?.original
        if (point) {
          onHover?.(point)
        }
      }
    },
    [onHover, chartData]
  )

  const handleMouseLeave = useCallback(() => {
    if (lastHoveredIdxRef.current !== null) {
      lastHoveredIdxRef.current = null
      onHover?.(null)
    }
  }, [onHover])

  const getElevationAtDistance = useCallback(
    (distanceKm: number) => {
      const point = chartData.find((d) => d.distance >= distanceKm)
      return point
        ? point.elevation
        : chartData[chartData.length - 1]?.elevation
    },
    [chartData]
  )

  // Filter visible waypoints & mark which labels have enough horizontal spacing to render cleanly
  const visibleWaypoints = useMemo(() => {
    const totalKm = computedSummary.totalDistanceKm || 1
    const minLabelGapKm = totalKm * 0.12 // prevent overlapping labels on dense routes
    const allowed = waypoints
      .filter((wp) =>
        wp.isFromGpx === false ? canShowUserWaypoints : canShowGpxWaypoints
      )
      .sort((a, b) => a.distance - b.distance)

    const result: {
      wp: Waypoint
      x: number
      y: number | undefined
      isCustom: boolean
      showLabel: boolean
    }[] = []
    let lastLabelKm = -Infinity
    for (const wp of allowed) {
      const km = wp.distance / 1000
      const isCustom = wp.isFromGpx === false
      const showLabel = isCustom || km - lastLabelKm >= minLabelGapKm
      if (showLabel) {
        lastLabelKm = km
      }
      result.push({
        wp,
        x: km,
        y: getElevationAtDistance(km),
        isCustom,
        showLabel,
      })
    }
    return result
  }, [
    waypoints,
    canShowGpxWaypoints,
    canShowUserWaypoints,
    computedSummary.totalDistanceKm,
    getElevationAtDistance,
  ])

  // Determine values displayed in the two primary telemetry columns
  const distanceLabel = hoveredPoint
    ? t("routeChart.distAtPoint")
    : highlightedSegmentMetrics
      ? t("routeChart.segmentLength")
      : t("routeChart.routeLength")

  const distanceValue = hoveredPoint
    ? `${(hoveredPoint.distance / 1000).toFixed(2)} km`
    : highlightedSegmentMetrics
      ? `${highlightedSegmentMetrics.distanceKm.toFixed(2)} km`
      : `${computedSummary.totalDistanceKm.toFixed(1)} km`

  const elevationLabel = hoveredPoint
    ? t("routeChart.elevation")
    : highlightedSegmentMetrics
      ? t("routeChart.segmentGain")
      : t("routeChart.elevGain")

  const elevationValue = hoveredPoint
    ? `${Math.round(hoveredPoint.ele)} m`
    : highlightedSegmentMetrics
      ? `+${highlightedSegmentMetrics.elevationGainM.toLocaleString(numLocale)} m`
      : `+${computedSummary.elevationGainM.toLocaleString(numLocale)} m`

  // Active dot color matches hovered point's slope color when gradient mode is active
  const activeDotFill =
    isGradientActive && hoveredPoint
      ? getGradientHexColor(hoveredPoint.gradient)
      : primaryChartColor

  const legendItems = [
    { color: GRADIENT_CHART_COLORS.descent, label: t("routeChart.legendDescent") },
    { color: GRADIENT_CHART_COLORS.downhill, label: t("routeChart.legendDownhill") },
    { color: GRADIENT_CHART_COLORS.flat, label: t("routeChart.legendFlat") },
    { color: GRADIENT_CHART_COLORS.uphill, label: t("routeChart.legendUphill") },
    { color: GRADIENT_CHART_COLORS.climb, label: t("routeChart.legendClimb") },
  ]

  return (
    <div className={className}>
      {showSubHeader && (
        <div>
          {waypoints.length > 0 && !canShowGpxWaypoints && (
            <div className="mb-3 flex justify-end border-b border-border pb-3">
              <Link
                href="/login"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-200 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
              >
                <Lock className="h-3 w-3" />
                <span>
                  {t("routeChart.loginForWaypoints", { count: waypoints.length })}
                </span>
              </Link>
            </div>
          )}

          {/* Primary Dual Telemetry Readout */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-4">
            <div className="min-w-0">
              <p className="body-sm-medium text-muted-foreground">{distanceLabel}</p>
              <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-foreground tabular-nums sm:text-3xl">
                {distanceValue}
              </p>
            </div>

            {showSubHeader && (
              <div className="mt-3 flex items-center justify-center">
                <div className="inline-flex w-[136px] items-center gap-0.5 rounded-full border border-border bg-card p-0.5 shadow-2xs sm:w-auto sm:gap-1">
                  <button
                    type="button"
                    onClick={onPrevSegment}
                    disabled={!hasPrevSegment}
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring"
                    title={t("routeChart.prevSegment")}
                    aria-label={t("routeChart.prevSegment")}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <SegmentLabel label={currentSegmentLabel ?? t("routeChart.allRoute")} />

                  <button
                    type="button"
                    onClick={onNextSegment}
                    disabled={!hasNextSegment}
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring"
                    title={t("routeChart.nextSegment")}
                    aria-label={t("routeChart.nextSegment")}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="min-w-0 text-right">
              <p className="body-sm-medium text-muted-foreground">{elevationLabel}</p>
              <div className="mt-0.5 flex items-baseline justify-end gap-2">
                <p className="text-2xl font-extrabold tracking-tight text-primary tabular-nums sm:text-3xl">
                  {elevationValue}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-1 touch-none">
        <ResponsiveContainer width="100%" height={180}>
          <AreaChart
            data={chartData}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onTouchMove={handleMouseMove}
            margin={{ top: 20, right: 14, left: -8, bottom: 2 }}
          >
            <defs>
              <linearGradient
                id="elevationGradient"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="10%" stopColor={primaryChartColor} stopOpacity={isDark ? 0.32 : 0.26} />
                <stop offset="95%" stopColor={primaryChartColor} stopOpacity={0.02} />
              </linearGradient>

              {isGradientActive && gradientStops.length > 0 && (
                <>
                  <linearGradient
                    id="elevationStrokeByGrade"
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="0"
                  >
                    {gradientStops.map((s, idx) => (
                      <stop
                        key={`st-${idx}`}
                        offset={`${s.offsetPct}%`}
                        stopColor={s.color}
                        stopOpacity={1}
                      />
                    ))}
                  </linearGradient>
                  <linearGradient
                    id="elevationFillByGrade"
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="0"
                  >
                    {gradientStops.map((s, idx) => (
                      <stop
                        key={`fl-${idx}`}
                        offset={`${s.offsetPct}%`}
                        stopColor={s.color}
                        stopOpacity={1}
                      />
                    ))}
                  </linearGradient>
                </>
              )}
            </defs>

            <CartesianGrid
              vertical={false}
              stroke={gridStrokeColor}
              strokeOpacity={0.75}
            />

            <XAxis
              dataKey="distance"
              tick={{ fontSize: 11, fill: axisTickColor, fontWeight: 500 }}
              tickFormatter={(v: number) =>
                `${v >= 20 ? Math.round(v) : v.toFixed(1)} km`
              }
              axisLine={{ stroke: gridStrokeColor }}
              tickLine={false}
              type="number"
              domain={["dataMin", "dataMax"]}
              minTickGap={34}
            />

            <YAxis
              tick={{ fontSize: 10, fill: axisTickColor, fontWeight: 500 }}
              tickFormatter={(v: number) => v.toLocaleString(numLocale)}
              tickLine={false}
              axisLine={false}
              domain={yDomain}
              tickCount={5}
              width={44}
            />

            <Tooltip
              cursor={{
                stroke: axisTickColor,
                strokeWidth: 1.25,
                strokeOpacity: 0.7,
              }}
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null
                const data = payload[0].payload
                const gradeStr = `${data.gradient > 0 ? "+" : ""}${Math.round(data.gradient)}%`
                return (
                  <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#111827] px-3 py-1.5 text-xs font-bold text-white shadow-md tabular-nums dark:bg-[#1A2520]">
                    <span>km {data.distance.toFixed(1)}</span>
                    <span className="text-white/40">·</span>
                    <span>{data.elevation.toLocaleString(numLocale)} m</span>
                    <span className="text-white/40">·</span>
                    <span
                      style={{
                        color: isGradientActive
                          ? getGradientHexColor(data.gradient)
                          : "#86EFAC",
                      }}
                    >
                      {gradeStr}
                    </span>
                  </div>
                )
              }}
              animationDuration={60}
            />

            {highlightedSegmentMetrics && (
              <ReferenceArea
                x1={highlightedSegmentMetrics.startKm}
                x2={highlightedSegmentMetrics.endKm}
                fill="#E76F51"
                fillOpacity={0.18}
                stroke="#E76F51"
                strokeOpacity={0.45}
              />
            )}

            <Area
              type="monotone"
              dataKey="elevation"
              stroke={
                isGradientActive && gradientStops.length > 0
                  ? "url(#elevationStrokeByGrade)"
                  : primaryChartColor
              }
              strokeWidth={2.25}
              fill={
                isGradientActive && gradientStops.length > 0
                  ? "url(#elevationFillByGrade)"
                  : "url(#elevationGradient)"
              }
              fillOpacity={1}
              activeDot={{
                r: 5,
                fill: activeDotFill,
                stroke: isDark ? "#0F1512" : "#FFFFFF",
                strokeWidth: 2,
              }}
              animationDuration={800}
              isAnimationActive={false}
            />

            {/* Clean circular waypoint nodes directly on the elevation curve */}
            {visibleWaypoints.map(({ wp, x, y, isCustom, showLabel }, i) => {
              const labelText =
                wp.name.length > 18 ? `${wp.name.slice(0, 17)}…` : wp.name
              return (
                <ReferenceDot
                  key={wp.id || `wp-${i}`}
                  x={x}
                  y={y}
                  r={showLabel ? 4.5 : 3}
                  fill={isCustom ? primaryChartColor : isDark ? "#ECEFEB" : "#2D3436"}
                  stroke={isDark ? "#0F1512" : "#FFFFFF"}
                  strokeWidth={1.75}
                  label={
                    showLabel
                      ? {
                          value: labelText.toUpperCase(),
                          position: "top",
                          fill: isCustom ? primaryChartColor : isDark ? "#ECEFEB" : "#1F2937",
                          fontSize: 9.5,
                          fontWeight: 700,
                          offset: 8,
                        }
                      : undefined
                  }
                />
              )
            })}
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Bottom Controls Bar: Gradient Toggle (Pro) + UTMB-style Dash Legend + Hover Hint */}
      {trackPoints.length > 1 && (
        <div
          className={`mt-2 flex flex-wrap items-center gap-2.5 border-t border-border/70 pt-2 ${
            showGradientControls ? "justify-between" : "justify-end"
          }`}
        >
          {showGradientControls && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {canGradientChart ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={gradientModeEnabled}
                  aria-label={t("routeChart.gradientModeAria")}
                  onClick={() => setGradientModeEnabled((v) => !v)}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-ring ${
                    gradientModeEnabled
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:border-ring/50 hover:text-foreground"
                  }`}
                >
                  <Palette className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{t("routeChart.gradientModeLabel")}</span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                      gradientModeEnabled ? "bg-primary" : "bg-muted-foreground/40"
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                        gradientModeEnabled ? "translate-x-3.5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </button>
              ) : (
                <Link
                  href="/pricing"
                  title={t("routeChart.gradientModeLockedTitle")}
                  className="group inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-950 shadow-2xs transition hover:border-amber-400 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
                >
                  <span className="flex items-center gap-0.5" aria-hidden="true">
                    {legendItems.map((item) => (
                      <span
                        key={item.label}
                        className="h-2.5 w-1.5 rounded-xs"
                        style={{ backgroundColor: item.color }}
                      />
                    ))}
                  </span>
                  <Lock className="h-3 w-3 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>{t("routeChart.gradientModeLocked")}</span>
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-amber-800 transition-transform group-hover:translate-x-0.5 dark:text-amber-300"
                    aria-hidden="true"
                  />
                </Link>
              )}

              {isGradientActive && (
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] font-medium text-muted-foreground">
                  {legendItems.map((item) => (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        className="h-1 w-3.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="hidden text-[11px] text-muted-foreground sm:block">
            {t("routeChart.hoverHint")}
          </p>
        </div>
      )}
    </div>
  )
})
