"use client"

import { useState, useMemo, useCallback } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { motion } from "framer-motion"
import {
  Download,
  Trash2,
  Pencil,
  Check,
  Share2,
  MoreHorizontal,
} from "lucide-react"

import type { GPXData, TrackPoint, Segment, WaypointSegment } from "@/lib/types"
import type { RouteDetailsData } from "@/components/trail/ModalFormInfo"
import { DEFAULT_RACE_START_TIME } from "@/lib/weather/window"
import { calculateHeartRateGuidance } from "@/lib/pace/finish-time"
import { calculateCutoffSchedule } from "@/lib/pace/cutoff"
import { downloadRacePlanPdf } from "@/lib/pdf/race-plan-pdf"
import { useEntitlements } from "@/lib/entitlements"
import { useHighlightRange } from "@/lib/use-highlight-range"
import { trackEvent } from "@/lib/analytics/events"
import { useWaypoints } from "@/components/trail/hooks/useWaypoints"
import { useRunnerEstimatorPrefs } from "@/components/trail/hooks/useRunnerEstimatorPrefs"
import { useSegmentNavigation } from "@/components/trail/hooks/useSegmentNavigation"
import { HeaderInfo } from "@/components/trail/HeaderInfo"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SegmentList, type SegmentTabType } from "@/components/trail/SegmentList"
import { UnsavedChangesBar } from "@/components/trail/UnsavedChangesBar"
import { deleteRouteAction, updateRouteAction } from "@/app/actions/routes"
import { DeleteRouteModal } from "./DeleteRouteModal"
import { useI18n } from "@/lib/i18n/context"
import { downloadGPX } from "@/lib/gpx-export"

function MapLoadingFallback() {
  const { t } = useI18n()
  return (
    <div className="flex h-87.5 items-center justify-center rounded-xl bg-muted lg:h-112.5">
      <div className="text-sm text-muted-foreground">{t("home.loadingMap")}</div>
    </div>
  )
}

// ─── Dynamic Trail Analysis Components ──────────────────────────────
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

const WeatherForecast = dynamic(
  () =>
    import("@/components/trail/WeatherForecast").then(
      (mod) => mod.WeatherForecast
    ),
  { ssr: false }
)

const FinishTimeEstimator = dynamic(
  () =>
    import("@/components/trail/FinishTimeEstimator").then(
      (mod) => mod.FinishTimeEstimator
    ),
  { ssr: false }
)

const ProFeaturesTeaser = dynamic(
  () =>
    import("@/components/trail/ProFeaturesTeaser").then(
      (mod) => mod.ProFeaturesTeaser
    ),
  { ssr: false }
)

const Footer = dynamic(
  () => import("@/components/trail/Footer").then((mod) => mod.Footer),
  { ssr: false }
)

const ShareModal = dynamic(
  () => import("@/components/trail/ShareModal").then((mod) => mod.ShareModal),
  { ssr: false }
)

const ModalFormInfo = dynamic(
  () =>
    import("@/components/trail/ModalFormInfo").then((mod) => mod.ModalFormInfo),
  { ssr: false }
)

interface RouteDetailViewProps {
  routeId: string
  routeName: string
  gpxData: GPXData
  raceDate?: string
  startTime?: string
  cutoffHours?: number | null
  runnerName?: string
  createdAt?: string
}

export function RouteDetailView({
  routeId,
  routeName,
  gpxData,
  raceDate,
  startTime: initialStartTime,
  cutoffHours: initialCutoffHours,
  runnerName,
}: RouteDetailViewProps) {
  const router = useRouter()
  const { t, locale } = useI18n()
  const { can } = useEntitlements()
  const canExportPdf = can("export_pdf")
  const canPaceBasic = can("pace_basic")
  const [hoveredPoint, setHoveredPoint] = useState<TrackPoint | null>(null)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [showShareModal, setShowShareModal] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [isEditingDetails, setIsEditingDetails] = useState(false)

  // Unified Finish Time Estimator state synced with Pro Checkpoint Schedule & Race Plan PDF
  const {
    runnerLevel,
    setRunnerLevel,
    effortLevel,
    setEffortLevel,
    hrInput,
    setHrInput,
    defaultStopMinutes,
    setDefaultStopMinutes,
  } = useRunnerEstimatorPrefs()

  // Route details state (editable)
  const [routeDetails, setRouteDetails] = useState<RouteDetailsData>({
    raceName: routeName,
    raceDate: raceDate || "",
    startTime: initialStartTime || DEFAULT_RACE_START_TIME,
    cutoffHours: initialCutoffHours ?? null,
  })

  const effectiveStartTime = routeDetails.startTime || DEFAULT_RACE_START_TIME
  const effectiveCotMinutes =
    typeof routeDetails.cutoffHours === "number" &&
    Number.isFinite(routeDetails.cutoffHours) &&
    routeDetails.cutoffHours > 0
      ? Math.round(routeDetails.cutoffHours * 60)
      : null

  // Waypoints management state
  const {
    waypoints,
    setWaypoints,
    handleAddWaypoint,
    handleEditWaypoint,
    handleUpdateWaypointMeta,
    handleRemoveWaypoint,
    sortedWaypoints,
    mergedWaypointSegments,
  } = useWaypoints(gpxData, gpxData.waypoints || [])

  const handleExportPdf = useCallback(async () => {
    if (!canExportPdf || isExportingPdf || gpxData.trackPoints.length === 0) return
    setIsExportingPdf(true)
    try {
      await downloadRacePlanPdf({
        gpxData,
        waypoints: sortedWaypoints,
        raceName: routeDetails.raceName || routeName,
        runnerName,
        raceDate: routeDetails.raceDate || undefined,
        startTime: effectiveStartTime,
        runnerProfile: { runnerLevel, effortLevel },
        hrGuidance: calculateHeartRateGuidance(effortLevel, hrInput),
        raceCotMinutes: effectiveCotMinutes,
        defaultStopMinutes,
        locale: locale === "en" ? "en" : "id",
      })
      trackEvent("pdf_exported", { source: "route_detail" })
    } finally {
      setIsExportingPdf(false)
    }
  }, [
    canExportPdf,
    isExportingPdf,
    gpxData,
    sortedWaypoints,
    routeDetails.raceName,
    routeDetails.raceDate,
    routeName,
    runnerName,
    effectiveStartTime,
    runnerLevel,
    effortLevel,
    hrInput,
    effectiveCotMinutes,
    defaultStopMinutes,
    locale,
  ])

  // Highlight range for segments and points
  const {
    highlightRange,
    clearHighlight,
    toggleHighlight,
    selectHighlight,
  } = useHighlightRange()

  // Saving state
  const [isSavingChanges, setIsSavingChanges] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Track if changes have been made
  const [savedWaypointsJson, setSavedWaypointsJson] = useState(() =>
    JSON.stringify(gpxData.waypoints || [])
  )
  const [savedDetails, setSavedDetails] = useState<RouteDetailsData>({
    raceName: routeName,
    raceDate: raceDate || "",
    startTime: initialStartTime || DEFAULT_RACE_START_TIME,
    cutoffHours: initialCutoffHours ?? null,
  })

  const currentWaypointsJson = useMemo(
    () => JSON.stringify(waypoints),
    [waypoints]
  )

  const hasUnsavedChanges = useMemo(() => {
    const nameChanged = routeDetails.raceName !== savedDetails.raceName
    const dateChanged = (routeDetails.raceDate || "") !== (savedDetails.raceDate || "")
    const startChanged =
      (routeDetails.startTime || DEFAULT_RACE_START_TIME) !==
      (savedDetails.startTime || DEFAULT_RACE_START_TIME)
    const cotChanged =
      (routeDetails.cutoffHours ?? null) !== (savedDetails.cutoffHours ?? null)
    const waypointsChanged = currentWaypointsJson !== savedWaypointsJson
    return nameChanged || dateChanged || startChanged || cotChanged || waypointsChanged
  }, [
    routeDetails.raceName,
    savedDetails.raceName,
    routeDetails.raceDate,
    savedDetails.raceDate,
    routeDetails.startTime,
    savedDetails.startTime,
    routeDetails.cutoffHours,
    savedDetails.cutoffHours,
    currentWaypointsJson,
    savedWaypointsJson,
  ])

  const [segmentTab, setSegmentTab] = useState<SegmentTabType | null>(null)

  const handleSegmentTabChange = useCallback(
    (nextTab: SegmentTabType) => {
      setSegmentTab(nextTab)
      clearHighlight()
    },
    [clearHighlight]
  )

  const handleSegmentClick = useCallback(
    (segment: Segment) => {
      toggleHighlight(segment)
    },
    [toggleHighlight]
  )

  const handleWaypointSegmentClick = useCallback(
    (segment: WaypointSegment) => {
      toggleHighlight(segment)
    },
    [toggleHighlight]
  )

  const hasWaypointSegments = mergedWaypointSegments.length > 0
  const effectiveSegmentTab: SegmentTabType =
    segmentTab ?? (hasWaypointSegments ? "waypoints" : "gradient")

  const hasCutoffAccess = can("cutoff_estimator")
  const cutoffEstimates = useMemo(() => {
    if (!hasCutoffAccess || gpxData.trackPoints.length === 0) return []
    return calculateCutoffSchedule({
      waypoints: sortedWaypoints,
      trackPoints: gpxData.trackPoints,
      basePaceMinPerKm: 7.5,
      runnerProfile: { runnerLevel, effortLevel },
      raceCotMinutes: effectiveCotMinutes,
      startTimeStr: effectiveStartTime,
      defaultStopMinutes,
      raceDate: routeDetails.raceDate || undefined,
      useKmEffort: true,
      finishLabel: t("cutoff.finishLabel"),
    })
  }, [
    hasCutoffAccess,
    gpxData.trackPoints,
    sortedWaypoints,
    runnerLevel,
    effortLevel,
    effectiveCotMinutes,
    effectiveStartTime,
    defaultStopMinutes,
    routeDetails.raceDate,
    t,
  ])

  const handleViewCheckpoints = useCallback(() => {
    setSegmentTab("waypoints")
    document
      .getElementById("waypoint-management")
      ?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [])

  // Determine current active segments list based on the selected SegmentList tab
  const activeSegmentsList = useMemo(() => {
    if (effectiveSegmentTab === "waypoints") {
      return mergedWaypointSegments
    }
    return gpxData.segments || []
  }, [effectiveSegmentTab, mergedWaypointSegments, gpxData.segments])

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

  const handleDelete = async () => {
    const res = await deleteRouteAction({ routeId })
    if (!res.ok) {
      throw new Error(res.error.message)
    }
    trackEvent("route_deleted", { source: "route_detail" })
    router.push("/routes")
  }

  const handleSaveChanges = async () => {
    setIsSavingChanges(true)
    setSaveError(null)
    setSaveMessage(null)

    try {
      const res = await updateRouteAction({
        routeId,
        name: routeDetails.raceName,
        raceDate: routeDetails.raceDate || null,
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
        waypoints,
      })

      if (!res.ok) {
        setSaveError(res.error.message)
        return
      }

      setSavedWaypointsJson(JSON.stringify(waypoints))
      setSavedDetails({
        raceName: routeDetails.raceName,
        raceDate: routeDetails.raceDate || "",
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
      })
      setSaveMessage(t("routeDetail.saveSuccess"))
      setTimeout(() => setSaveMessage(null), 4000)
    } catch {
      setSaveError(t("routeDetail.saveError"))
    } finally {
      setIsSavingChanges(false)
    }
  }

  const handleCancelChanges = useCallback(() => {
    try {
      const originalWaypoints = JSON.parse(savedWaypointsJson)
      setWaypoints(originalWaypoints)
    } catch {
      setWaypoints(gpxData.waypoints || [])
    }
    setRouteDetails({
      raceName: savedDetails.raceName,
      raceDate: savedDetails.raceDate,
      startTime: savedDetails.startTime || DEFAULT_RACE_START_TIME,
      cutoffHours: savedDetails.cutoffHours ?? null,
    })
    setSaveError(null)
  }, [savedWaypointsJson, savedDetails, gpxData.waypoints, setWaypoints])

  const handleDetailsSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setIsEditingDetails(false)
  }

  const mapProps = useMemo(() => {
    return {
      trackPoints: gpxData.trackPoints,
      waypoints: sortedWaypoints,
      bounds: gpxData.bounds,
      stats: gpxData.stats,
      routeName: routeDetails.raceName || routeName,
      raceDate: routeDetails.raceDate,
      startTime: effectiveStartTime,
      cutoffHours: routeDetails.cutoffHours,
    }
  }, [
    gpxData,
    sortedWaypoints,
    routeDetails.raceName,
    routeDetails.raceDate,
    routeDetails.cutoffHours,
    effectiveStartTime,
    routeName,
  ])

  return (
    <div>
      <div>
      {/* 1. Hero Stage: Route Map + Elevation Chart (No margin, no padding, no card) */}
      {mapProps && (
        <MapView
          {...mapProps}
          hoveredPoint={hoveredPoint}
          highlightRange={highlightRange}
          onHover={setHoveredPoint}
          onClearHighlight={clearHighlight}
          onPrevSegment={handlePrevSegment}
          onNextSegment={handleNextSegment}
          hasPrevSegment={hasPrevSegment}
          hasNextSegment={hasNextSegment}
          currentSegmentLabel={currentSegmentLabel}
          onShare={() => setShowShareModal(true)}
          onSave={hasUnsavedChanges ? handleSaveChanges : () => setShowDeleteModal(true)}
          isSaving={isSavingChanges}
          isSaved={!hasUnsavedChanges}
          saveError={saveError}
          onDismissSaveError={() => setSaveError(null)}
        />
      )}

      {/* 2. Two-Column Airbnb/AllTrails Editorial Layout */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {saveMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm font-medium text-emerald-900 shadow-xs dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{saveMessage}</span>
            </div>
            <Link
              href="/routes"
              className="inline-flex min-h-10 items-center rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90"
            >
              {t("routeDetail.toMyRoutes")}
            </Link>
          </motion.div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 lg:items-start lg:gap-10">
          {/* Left Main Editorial Column */}
          <div
            className={
              canPaceBasic
                ? "contents lg:col-span-7 lg:flex lg:flex-col xl:col-span-8"
                : "flex flex-col lg:col-span-7 xl:col-span-8"
            }
          >
            <div className="order-1 pb-5 lg:order-none lg:pb-6">
              <HeaderInfo
                raceName={routeDetails.raceName}
                userName={runnerName || ""}
                raceDate={routeDetails.raceDate}
                startTime={effectiveStartTime}
                cutoffHours={routeDetails.cutoffHours}
                stats={gpxData.stats}
                waypointCount={sortedWaypoints.length}
                actionSlot={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        downloadGPX(
                          gpxData.trackPoints,
                          sortedWaypoints,
                          (routeDetails.raceName || routeName).replace(/\.gpx$/i, "")
                        )
                        trackEvent("gpx_downloaded", { source: "route_detail" })
                      }}
                      disabled={gpxData.trackPoints.length === 0}
                      className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40"
                      title={t("routeDetail.downloadTitle")}
                      aria-label={t("routeDetail.downloadGpx")}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>GPX</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowShareModal(true)}
                      className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px"
                      title={t("shareLink.title")}
                      aria-label={t("shareLink.actionBtn")}
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Share</span>
                    </button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:border-primary hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px"
                          aria-label={t("routeDetail.moreActionsAria")}
                          title={t("routeDetail.moreActionsAria")}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-44">
                        <DropdownMenuItem
                          onSelect={() => setIsEditingDetails(true)}
                          className="cursor-pointer py-2 text-xs font-medium"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("routeDetail.editBtn")}</span>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => setShowDeleteModal(true)}
                          className="cursor-pointer py-2 text-xs font-medium"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("routeDetail.deleteBtn")}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                }
              />
            </div>

            {/* 3. Unified Waypoints, Segments & COP Schedule */}
            <div
              id="waypoint-management"
              className="order-3 border-t border-border py-6 sm:py-8 lg:order-none"
            >
              <SegmentList
                key={routeId}
                segments={gpxData.segments}
                waypointSegments={mergedWaypointSegments}
                trackPoints={gpxData.trackPoints}
                highlightRange={highlightRange}
                activeTab={effectiveSegmentTab}
                onSegmentClick={handleSegmentClick}
                onWaypointSegmentClick={handleWaypointSegmentClick}
                onTabChange={handleSegmentTabChange}
                totalDistanceKm={gpxData.stats.totalDistance / 1000}
                waypoints={waypoints}
                onAddWaypoint={handleAddWaypoint}
                onEditWaypoint={handleEditWaypoint}
                onRemoveWaypoint={handleRemoveWaypoint}
                cutoffEstimates={cutoffEstimates}
                onUpdateWaypointMeta={handleUpdateWaypointMeta}
              />
            </div>

            {/* 5. Gradient Distribution */}
            <div className="order-5 border-t border-border py-6 sm:py-8 lg:order-none">
              <GradientDistribution points={gpxData.trackPoints} />
            </div>
          </div>

          {/* Right Sticky Planning Sidebar */}
          <aside
            className={
              canPaceBasic
                ? "contents lg:sticky lg:top-20 lg:col-span-5 lg:flex lg:flex-col lg:gap-5 xl:col-span-4"
                : "flex flex-col gap-5 lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4"
            }
          >
            <div
              className={
                canPaceBasic
                  ? "contents lg:flex lg:flex-col lg:gap-5"
                  : "flex flex-col gap-5 border-t border-border pt-6 lg:border-t-0 lg:pt-0"
              }
            >
              <div
                className={
                  canPaceBasic
                    ? "order-4 border-t border-border py-6 sm:py-8 lg:order-none lg:border-t-0 lg:py-0"
                    : undefined
                }
              >
                <FinishTimeEstimator
                  stats={gpxData.stats}
                  trackPoints={gpxData.trackPoints}
                  waypoints={sortedWaypoints}
                  runnerLevel={runnerLevel}
                  onRunnerLevelChange={setRunnerLevel}
                  effortLevel={effortLevel}
                  onEffortLevelChange={setEffortLevel}
                  hrInput={hrInput}
                  onHrInputChange={setHrInput}
                  raceCotMinutes={effectiveCotMinutes}
                  raceDate={routeDetails.raceDate || undefined}
                  startTime={effectiveStartTime}
                  defaultStopMinutes={defaultStopMinutes}
                  onDefaultStopMinutesChange={setDefaultStopMinutes}
                  onViewCheckpoints={handleViewCheckpoints}
                  onExportPdf={handleExportPdf}
                  isExportingPdf={isExportingPdf}
                />
              </div>
              <div
                className={
                  canPaceBasic
                    ? "order-6 border-t border-border pt-6 lg:order-none lg:border-t-0 lg:pt-0"
                    : undefined
                }
              >
                <WeatherForecast
                  center={gpxData.center}
                  raceDate={routeDetails.raceDate || undefined}
                  startTime={effectiveStartTime}
                  cutoffHours={routeDetails.cutoffHours}
                  waypoints={sortedWaypoints}
                />
              </div>
            </div>

            {/* Pro Features Teaser (Cutoff Estimator + Hourly Weather) */}
            <div className="order-7 border-t border-border pt-6 lg:order-none lg:border-t-0 lg:pt-0">
              <ProFeaturesTeaser waypoints={sortedWaypoints} />
            </div>
          </aside>
        </div>

        <Footer runnerName={runnerName} />
      </div>

      {/* Sticky Save Bar when changes are unsaved (e.g. adding waypoints) */}
      <UnsavedChangesBar
        visible={hasUnsavedChanges}
        isSaving={isSavingChanges}
        onSave={handleSaveChanges}
        onCancel={handleCancelChanges}
      />

      {/* ── Modals ────────────────────────────────────────── */}
      <DeleteRouteModal
        isOpen={showDeleteModal}
        routeName={routeDetails.raceName}
        routeId={routeId}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDelete}
      />

      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        route={gpxData}
        routeId={routeId}
        raceName={routeDetails.raceName}
        userName={runnerName || "Anonymous"}
        raceDate={routeDetails.raceDate}
      />

      <ModalFormInfo
        isOpen={isEditingDetails}
        routeDetails={routeDetails}
        onChange={setRouteDetails}
        onSubmit={handleDetailsSubmit}
        onCancel={() => {
          setIsEditingDetails(false)
          setRouteDetails({
            raceName: savedDetails.raceName,
            raceDate: savedDetails.raceDate,
            startTime: savedDetails.startTime || DEFAULT_RACE_START_TIME,
            cutoffHours: savedDetails.cutoffHours ?? null,
          })
        }}
      />
      </div>
    </div>
  )
}
