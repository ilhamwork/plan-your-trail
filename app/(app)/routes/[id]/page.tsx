import { notFound } from "next/navigation"
import { requireUser } from "@/lib/auth"
import { getRoute } from "@/lib/db/queries/routes"
import { Header } from "@/components/trail/Header"
import { RouteDetailView } from "@/components/routes/RouteDetailView"
import { analyzeSegments, buildWaypointSegments } from "@/lib/segment-analysis"
import type { GPXData, RouteStats, TrackPoint, Waypoint } from "@/lib/types"
import { getServerTranslations } from "@/lib/i18n/server"

interface RouteDetailPageProps {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: RouteDetailPageProps) {
  const { t } = await getServerTranslations()
  try {
    const user = await requireUser()
    const resolvedParams = await Promise.resolve(params)
    const savedRoute = await getRoute(user.id, resolvedParams.id)
    return {
      title: savedRoute
        ? t("routes.detailMetadataTitle", { name: savedRoute.name })
        : t("routes.detailMetadataFallback"),
    }
  } catch {
    return {
      title: t("routes.detailMetadataFallback"),
    }
  }
}

export default async function RouteDetailPage({ params }: RouteDetailPageProps) {
  const user = await requireUser()
  const resolvedParams = await Promise.resolve(params)
  const routeId = resolvedParams.id

  if (!routeId) {
    notFound()
  }

  const savedRoute = await getRoute(user.id, routeId)
  if (!savedRoute) {
    notFound()
  }

  const metrics = savedRoute.metrics as {
    stats: RouteStats
    bounds: [[number, number], [number, number]]
    center: [number, number]
    raceDate?: string
    startTime?: string
    cutoffHours?: number | null
    runnerName?: string
    waypoints?: Waypoint[]
  }

  const trackPoints = (savedRoute.trackSimplified as TrackPoint[]) || []
  const waypoints = ((metrics.waypoints || []) as Waypoint[]).map((wp, idx) => ({
    ...wp,
    id: wp.id || `wpt-${idx}`,
    isFromGpx: wp.isFromGpx ?? true,
  }))
  const segments = analyzeSegments(trackPoints)
  const waypointSegments = buildWaypointSegments(trackPoints, waypoints)

  const computedAvgElevation =
    metrics.stats.averageElevation ??
    (trackPoints.length > 0
      ? Math.round(
          trackPoints.reduce((sum, p) => sum + p.ele, 0) / trackPoints.length
        )
      : Math.round((metrics.stats.highestPoint + metrics.stats.lowestPoint) / 2))

  const gpxData: GPXData = {
    trackPoints,
    stats: {
      ...metrics.stats,
      averageElevation: computedAvgElevation,
    },
    segments,
    waypointSegments,
    waypoints,
    bounds: metrics.bounds,
    center: metrics.center,
  }

  return (
    <div className="min-h-screen bg-background pb-20 sm:pb-0">
      <Header />

      <main>
        <RouteDetailView
          routeId={savedRoute.id}
          routeName={savedRoute.name}
          gpxData={gpxData}
          raceDate={metrics.raceDate}
          startTime={metrics.startTime}
          cutoffHours={metrics.cutoffHours}
          runnerName={metrics.runnerName || savedRoute.userName || undefined}
          createdAt={
            savedRoute.createdAt
              ? new Date(savedRoute.createdAt).toISOString()
              : undefined
          }
        />
      </main>
    </div>
  )
}
