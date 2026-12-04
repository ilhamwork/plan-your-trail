import { notFound } from "next/navigation"
import { resolvePublicRouteByToken } from "@/lib/db/queries/route-share"
import { analyzeSegments, buildWaypointSegments } from "@/lib/segment-analysis"
import { Header } from "@/components/trail/Header"
import { PublicRouteView } from "@/components/routes/PublicRouteView"
import type { GPXData, RouteStats, TrackPoint, Waypoint } from "@/lib/types"
import { getServerTranslations } from "@/lib/i18n/server"

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

interface PublicSharePageProps {
  params: Promise<{ token: string }>
}

export async function generateMetadata({ params }: PublicSharePageProps) {
  const { t } = await getServerTranslations()
  const { token } = await Promise.resolve(params)
  if (!TOKEN_PATTERN.test(token)) {
    return { title: t("publicShare.notFoundTitle") }
  }

  const shared = await resolvePublicRouteByToken(token)
  if (!shared) {
    return { title: t("publicShare.notFoundTitle") }
  }

  return {
    title: `${shared.name} — PlanYourTrail`,
    description: t("publicShare.metaDesc", { name: shared.name }),
  }
}

export default async function PublicSharePage({ params }: PublicSharePageProps) {
  const { token } = await Promise.resolve(params)

  if (!TOKEN_PATTERN.test(token)) {
    notFound()
  }

  const shared = await resolvePublicRouteByToken(token)
  if (!shared) {
    notFound()
  }

  const metrics = shared.metrics as {
    stats: RouteStats
    bounds: [[number, number], [number, number]]
    center: [number, number]
    raceDate?: string
    runnerName?: string
    waypoints?: Waypoint[]
  }

  const trackPoints = (shared.trackSimplified as TrackPoint[]) || []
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
        <PublicRouteView
          routeName={shared.name}
          gpxData={gpxData}
          raceDate={metrics.raceDate}
          runnerName={metrics.runnerName || shared.userName || undefined}
        />
      </main>
    </div>
  )
}
