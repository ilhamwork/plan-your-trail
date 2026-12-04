"use client"

import { useState, useMemo, useCallback } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { ArrowRight, Globe } from "lucide-react"

import type { GPXData, TrackPoint, Segment, WaypointSegment } from "@/lib/types"
import { useHighlightRange } from "@/lib/use-highlight-range"
import { useSegmentNavigation } from "@/components/trail/hooks/useSegmentNavigation"
import { HeaderInfo } from "@/components/trail/HeaderInfo"
import { SegmentList, type SegmentTabType } from "@/components/trail/SegmentList"
import { Footer } from "@/components/trail/Footer"
import { useI18n } from "@/lib/i18n/context"

function MapLoadingFallback() {
  const { t } = useI18n()
  return (
    <div className="flex h-87.5 items-center justify-center rounded-xl bg-muted lg:h-112.5">
      <div className="text-sm text-muted-foreground">{t("home.loadingMap")}</div>
    </div>
  )
}

const MapView = dynamic(
  () => import("@/components/trail/MapView").then((mod) => mod.MapView),
  {
    ssr: false,
    loading: () => <MapLoadingFallback />,
  }
)

const GradientDistribution = dynamic(
  () =>
    import("@/components/trail/GradientDistribution").then(
      (mod) => mod.GradientDistribution
    ),
  { ssr: false }
)

interface PublicRouteViewProps {
  routeName: string
  gpxData: GPXData
  raceDate?: string
  runnerName?: string
}

export function PublicRouteView({
  routeName,
  gpxData,
  raceDate,
  runnerName,
}: PublicRouteViewProps) {
  const { t } = useI18n()
  const [hoveredPoint, setHoveredPoint] = useState<TrackPoint | null>(null)
  const [segmentTab, setSegmentTab] = useState<SegmentTabType | null>(null)

  const {
    highlightRange,
    clearHighlight,
    toggleHighlight,
    selectHighlight,
  } = useHighlightRange()

  const sortedWaypoints = useMemo(
    () => [...(gpxData.waypoints || [])].sort((a, b) => a.distance - b.distance),
    [gpxData.waypoints]
  )

  const hasWaypointSegments = gpxData.waypointSegments.length > 0
  const effectiveSegmentTab: SegmentTabType =
    segmentTab ?? (hasWaypointSegments ? "waypoints" : "gradient")

  const activeSegmentsList = useMemo(() => {
    if (effectiveSegmentTab === "waypoints") {
      return gpxData.waypointSegments
    }
    return gpxData.segments || []
  }, [effectiveSegmentTab, gpxData.waypointSegments, gpxData.segments])

  const {
    hasPrevSegment,
    hasNextSegment,
    handlePrevSegment,
    handleNextSegment,
    currentSegmentLabel,
  } = useSegmentNavigation({
    segments: activeSegmentsList,
    highlightRange,
    selectHighlight,
    clearHighlight,
  })

  const handleSegmentClick = useCallback(
    (segment: Segment) => toggleHighlight(segment),
    [toggleHighlight]
  )

  const handleWaypointSegmentClick = useCallback(
    (segment: WaypointSegment) => toggleHighlight(segment),
    [toggleHighlight]
  )

  return (
    <div>
      {/* Public View-Only Banner */}
      <div className="border-b border-border bg-card px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Globe className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{t("publicShare.bannerText")}</span>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <span>{t("publicShare.tryOwnCta")}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Hero Map & Elevation */}
      <MapView
        trackPoints={gpxData.trackPoints}
        waypoints={sortedWaypoints}
        bounds={gpxData.bounds}
        stats={gpxData.stats}
        routeName={routeName}
        hoveredPoint={hoveredPoint}
        highlightRange={highlightRange}
        onHover={setHoveredPoint}
        onClearHighlight={clearHighlight}
        onPrevSegment={handlePrevSegment}
        onNextSegment={handleNextSegment}
        hasPrevSegment={hasPrevSegment}
        hasNextSegment={hasNextSegment}
        currentSegmentLabel={currentSegmentLabel}
        hideGradientControls
      />

      {/* Route Details */}
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="pb-6">
          <HeaderInfo
            raceName={routeName}
            userName={runnerName || ""}
            raceDate={raceDate || ""}
            stats={gpxData.stats}
            waypointCount={sortedWaypoints.length}
          />
        </div>

        {/* Segment Breakdown */}
        <div className="border-t border-border py-6 sm:py-8">
          <SegmentList
            segments={gpxData.segments}
            waypointSegments={gpxData.waypointSegments}
            trackPoints={gpxData.trackPoints}
            highlightRange={highlightRange}
            activeTab={effectiveSegmentTab}
            onSegmentClick={handleSegmentClick}
            onWaypointSegmentClick={handleWaypointSegmentClick}
            onTabChange={(nextTab) => {
              setSegmentTab(nextTab)
              clearHighlight()
            }}
          />
        </div>

        {/* Gradient Distribution */}
        <div className="border-t border-border py-6 sm:py-8">
          <GradientDistribution points={gpxData.trackPoints} />
        </div>

        {/* Bottom CTA */}
        <div className="mt-6 rounded-2xl border border-border bg-card p-6 text-center shadow-2xs">
          <h2 className="text-lg font-bold text-foreground">
            {t("publicShare.ctaTitle")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("publicShare.ctaDesc")}
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          >
            <span>{t("publicShare.ctaBtn")}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <Footer runnerName={runnerName} />
      </div>
    </div>
  )
}
