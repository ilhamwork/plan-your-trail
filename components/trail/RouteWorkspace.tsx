"use client"

import { useState, useMemo, useCallback, useEffect } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { motion } from "framer-motion"
import {
  Download,
  Trash2,
  Pencil,
  Check,
  Share2,
  MoreHorizontal,
  X,
} from "lucide-react"

import type { GPXData, TrackPoint, Segment, WaypointSegment, Waypoint } from "@/lib/types"
import type { RouteDetailsData } from "@/components/trail/ModalFormInfo"
import { DEFAULT_RACE_START_TIME } from "@/lib/weather/window"
import { calculateHeartRateGuidance } from "@/lib/pace/finish-time"
import { calculateCutoffSchedule } from "@/lib/pace/cutoff"
import { downloadRacePlanPdf } from "@/lib/pdf/race-plan-pdf"
import { downloadGPX } from "@/lib/gpx-export"
import { useEntitlements } from "@/lib/entitlements"
import { useHighlightRange } from "@/lib/use-highlight-range"
import { trackEvent } from "@/lib/analytics/events"
import { useWaypoints } from "@/components/trail/hooks/useWaypoints"
import { useRunnerEstimatorPrefs } from "@/components/trail/hooks/useRunnerEstimatorPrefs"
import { useSegmentNavigation } from "@/components/trail/hooks/useSegmentNavigation"
import { HeaderInfo } from "@/components/trail/HeaderInfo"
import { UploadCard } from "@/components/trail/UploadCard"
import { SegmentList, type SegmentTabType } from "@/components/trail/SegmentList"
import { UnsavedChangesBar } from "@/components/trail/UnsavedChangesBar"
import { DeleteRouteModal } from "@/components/routes/DeleteRouteModal"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { updateRouteAction, deleteRouteAction } from "@/app/actions/routes"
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

const WeatherForecast = dynamic(
  () =>
    import("@/components/trail/WeatherForecast").then(
      (mod) => mod.WeatherForecast
    ),
  { ssr: false }
)

const GradientDistribution = dynamic(
  () =>
    import("@/components/trail/GradientDistribution").then(
      (mod) => mod.GradientDistribution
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

const GuestFeaturesTeaser = dynamic(
  () =>
    import("@/components/trail/GuestFeaturesTeaser").then(
      (mod) => mod.GuestFeaturesTeaser
    ),
  { ssr: false }
)

const ShareModal = dynamic(
  () => import("@/components/trail/ShareModal").then((mod) => mod.ShareModal),
  { ssr: false }
)

const WallpaperExportModal = dynamic(
  () =>
    import("@/components/trail/WallpaperExportModal").then(
      (mod) => mod.WallpaperExportModal
    ),
  { ssr: false }
)

const Footer = dynamic(
  () => import("@/components/trail/Footer").then((mod) => mod.Footer),
  { ssr: false }
)

export interface RouteWorkspaceUploadProps {
  onFileLoaded: (content: string, name: string) => void
  onError: (msg: string) => void
  fileName: string
  fileSizeBytes?: number
  error: string
  isLoading: boolean
  disabled?: boolean
}

export interface RouteWorkspaceProps {
  source: "analyzer" | "route_detail"
  gpxData: GPXData
  routeId?: string | null
  routeName: string
  fileName?: string
  runnerName?: string
  routeDetails: RouteDetailsData
  onRouteDetailsChange: (next: RouteDetailsData) => void
  onOpenEditDetails: () => void
  /** Initial save handler when route is not yet persisted (analyzer mode) */
  onSaveNewRoute?: (waypoints: Waypoint[]) => Promise<void> | void
  /** Called after a saved route is deleted from DB */
  onRouteDeleted?: () => void
  /** Optional external saving/banner state (e.g. from usePendingRouteSave) */
  isSavingNewRoute?: boolean
  externalSaveMessage?: string | null
  onDismissExternalSaveMessage?: () => void
  externalSaveError?: string | null
  onDismissExternalSaveError?: () => void
  /** Optional GPX switcher card props (analyzer mode) */
  uploadCardProps?: RouteWorkspaceUploadProps
  /** Optional callback when ShareModal opens/closes (used by GuidedTour) */
  onShareModalOpenChange?: (open: boolean) => void
  /** Optional callback to reset parent interactions when GPX changes */
  onResetReady?: (resetFn: () => void) => void
}

interface SavedSnapshot {
  routeId: string
  waypointsJson: string
  raceName: string
  raceDate: string
  startTime: string
  cutoffHours: number | null
}

export function RouteWorkspace({
  source,
  gpxData,
  routeId,
  routeName,
  fileName,
  runnerName,
  routeDetails,
  onRouteDetailsChange,
  onOpenEditDetails,
  onSaveNewRoute,
  onRouteDeleted,
  isSavingNewRoute = false,
  externalSaveMessage = null,
  onDismissExternalSaveMessage,
  externalSaveError = null,
  onDismissExternalSaveError,
  uploadCardProps,
  onShareModalOpenChange,
}: RouteWorkspaceProps) {
  const { t, locale } = useI18n()
  const { user, can, isLoading: authLoading } = useEntitlements()
  const canExportPdf = can("export_pdf")
  const canPaceBasic = can("pace_basic")
  const hasCutoffAccess = can("cutoff_estimator")

  const [hoveredPoint, setHoveredPoint] = useState<TrackPoint | null>(null)
  const [showShareModal, setShowShareModalState] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [showWallpaperModal, setShowWallpaperModal] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [isSavingChanges, setIsSavingChanges] = useState(false)
  const [internalSaveMessage, setInternalSaveMessage] = useState<string | null>(null)
  const [internalSaveError, setInternalSaveError] = useState<string | null>(null)

  const setShowShareModal = useCallback(
    (open: boolean) => {
      setShowShareModalState(open)
      onShareModalOpenChange?.(open)
    },
    [onShareModalOpenChange]
  )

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

  const {
    highlightRange,
    clearHighlight,
    toggleHighlight,
    selectHighlight,
  } = useHighlightRange()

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

  // Reset waypoints & interaction state when gpxData reference changes (e.g. new GPX uploaded)
  useEffect(() => {
    setWaypoints(gpxData.waypoints || [])
    clearHighlight()
    setHoveredPoint(null)
    setInternalSaveMessage(null)
    setInternalSaveError(null)
  }, [gpxData, setWaypoints, clearHighlight])

  const effectiveStartTime = routeDetails.startTime || DEFAULT_RACE_START_TIME
  const effectiveCotMinutes =
    typeof routeDetails.cutoffHours === "number" &&
    Number.isFinite(routeDetails.cutoffHours) &&
    routeDetails.cutoffHours > 0
      ? Math.round(routeDetails.cutoffHours * 60)
      : null

  const resolvedRouteName =
    routeDetails.raceName ||
    routeName ||
    (fileName ? fileName.replace(/\.gpx$/i, "") : t("home.defaultRouteName"))

  // Track saved baseline for unsaved-changes detection whenever routeId is active
  const [savedSnapshot, setSavedSnapshot] = useState<SavedSnapshot | null>(() =>
    routeId
      ? {
          routeId,
          waypointsJson: JSON.stringify(gpxData.waypoints || []),
          raceName: resolvedRouteName,
          raceDate: routeDetails.raceDate || "",
          startTime: effectiveStartTime,
          cutoffHours: routeDetails.cutoffHours ?? null,
        }
      : null
  )

  useEffect(() => {
    if (!routeId) {
      setSavedSnapshot(null)
      return
    }
    setSavedSnapshot((prev) => {
      if (prev && prev.routeId === routeId) return prev
      return {
        routeId,
        waypointsJson: JSON.stringify(waypoints),
        raceName: resolvedRouteName,
        raceDate: routeDetails.raceDate || "",
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
      }
    })
  }, [
    routeId,
    waypoints,
    resolvedRouteName,
    routeDetails.raceDate,
    effectiveStartTime,
    routeDetails.cutoffHours,
  ])

  const currentWaypointsJson = useMemo(
    () => JSON.stringify(waypoints),
    [waypoints]
  )

  const hasUnsavedChanges = useMemo(() => {
    if (!routeId || !savedSnapshot || savedSnapshot.routeId !== routeId) {
      return false
    }
    const nameChanged = resolvedRouteName !== savedSnapshot.raceName
    const dateChanged = (routeDetails.raceDate || "") !== savedSnapshot.raceDate
    const startChanged = effectiveStartTime !== savedSnapshot.startTime
    const cotChanged =
      (routeDetails.cutoffHours ?? null) !== savedSnapshot.cutoffHours
    const waypointsChanged = currentWaypointsJson !== savedSnapshot.waypointsJson
    return (
      nameChanged ||
      dateChanged ||
      startChanged ||
      cotChanged ||
      waypointsChanged
    )
  }, [
    routeId,
    savedSnapshot,
    resolvedRouteName,
    routeDetails.raceDate,
    routeDetails.cutoffHours,
    effectiveStartTime,
    currentWaypointsJson,
  ])

  const handleSaveChanges = useCallback(async () => {
    if (!routeId) return
    setIsSavingChanges(true)
    setInternalSaveError(null)
    setInternalSaveMessage(null)

    try {
      const res = await updateRouteAction({
        routeId,
        name: resolvedRouteName,
        raceDate: routeDetails.raceDate || null,
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
        waypoints,
      })

      if (!res.ok) {
        setInternalSaveError(res.error.message)
        return
      }

      setSavedSnapshot({
        routeId,
        waypointsJson: JSON.stringify(waypoints),
        raceName: resolvedRouteName,
        raceDate: routeDetails.raceDate || "",
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
      })
      setInternalSaveMessage(t("routeDetail.saveSuccess"))
      setTimeout(() => setInternalSaveMessage(null), 4000)
    } catch {
      setInternalSaveError(t("routeDetail.saveError"))
    } finally {
      setIsSavingChanges(false)
    }
  }, [
    routeId,
    resolvedRouteName,
    routeDetails.raceDate,
    routeDetails.cutoffHours,
    effectiveStartTime,
    waypoints,
    t,
  ])

  const handleCancelChanges = useCallback(() => {
    if (!savedSnapshot) return
    try {
      const originalWaypoints = JSON.parse(savedSnapshot.waypointsJson)
      setWaypoints(originalWaypoints)
    } catch {
      setWaypoints(gpxData.waypoints || [])
    }
    onRouteDetailsChange({
      raceName: savedSnapshot.raceName,
      raceDate: savedSnapshot.raceDate,
      startTime: savedSnapshot.startTime || DEFAULT_RACE_START_TIME,
      cutoffHours: savedSnapshot.cutoffHours ?? null,
    })
    setInternalSaveError(null)
  }, [savedSnapshot, gpxData.waypoints, setWaypoints, onRouteDetailsChange])

  const handleDeleteConfirm = useCallback(async () => {
    if (!routeId) return
    const res = await deleteRouteAction({ routeId })
    if (!res.ok) {
      throw new Error(res.error.message)
    }
    trackEvent("route_deleted", { source })
    setSavedSnapshot(null)
    onRouteDeleted?.()
  }, [routeId, source, onRouteDeleted])

  const handleExportPdf = useCallback(async () => {
    if (!canExportPdf || isExportingPdf || gpxData.trackPoints.length === 0) {
      return
    }
    setIsExportingPdf(true)
    try {
      await downloadRacePlanPdf({
        gpxData,
        waypoints: sortedWaypoints,
        raceName: resolvedRouteName,
        runnerName: runnerName || undefined,
        raceDate: routeDetails.raceDate || undefined,
        startTime: effectiveStartTime,
        runnerProfile: { runnerLevel, effortLevel },
        hrGuidance: calculateHeartRateGuidance(effortLevel, hrInput),
        raceCotMinutes: effectiveCotMinutes,
        defaultStopMinutes,
        locale: locale === "en" ? "en" : "id",
      })
      trackEvent("pdf_exported", { source })
    } finally {
      setIsExportingPdf(false)
    }
  }, [
    canExportPdf,
    isExportingPdf,
    gpxData,
    sortedWaypoints,
    resolvedRouteName,
    runnerName,
    routeDetails.raceDate,
    effectiveStartTime,
    runnerLevel,
    effortLevel,
    hrInput,
    effectiveCotMinutes,
    defaultStopMinutes,
    locale,
    source,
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

  const mapProps = useMemo(() => {
    return {
      trackPoints: gpxData.trackPoints,
      waypoints: sortedWaypoints,
      bounds: gpxData.bounds,
      stats: gpxData.stats,
      routeName: resolvedRouteName,
      raceDate: routeDetails.raceDate,
      startTime: effectiveStartTime,
      cutoffHours: routeDetails.cutoffHours,
    }
  }, [
    gpxData,
    sortedWaypoints,
    resolvedRouteName,
    routeDetails.raceDate,
    routeDetails.cutoffHours,
    effectiveStartTime,
  ])

  const saveMessage = internalSaveMessage ?? externalSaveMessage
  const saveError = internalSaveError ?? externalSaveError
  const isSaving = isSavingChanges || isSavingNewRoute

  const handleMapSaveClick = useCallback(() => {
    if (!routeId) {
      onSaveNewRoute?.(waypoints)
      return
    }
    if (hasUnsavedChanges) {
      handleSaveChanges()
    } else {
      setShowDeleteModal(true)
    }
  }, [routeId, onSaveNewRoute, waypoints, hasUnsavedChanges, handleSaveChanges])

  const handleDismissSaveMessage = useCallback(() => {
    setInternalSaveMessage(null)
    onDismissExternalSaveMessage?.()
  }, [onDismissExternalSaveMessage])

  const handleDismissSaveError = useCallback(() => {
    setInternalSaveError(null)
    onDismissExternalSaveError?.()
  }, [onDismissExternalSaveError])

  return (
    <motion.div
      key="loaded"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -20 }}
    >
      {/* 1. Hero Stage: Route Map + Elevation Chart */}
      <div data-tour="map-view">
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
          onSave={handleMapSaveClick}
          isSaving={isSaving}
          isSaved={Boolean(routeId) && !hasUnsavedChanges}
          saveError={saveError}
          onDismissSaveError={handleDismissSaveError}
        />
      </div>

      {/* 2. Two-Column Editorial Layout below Map & Elevation */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {saveMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm font-medium text-emerald-900 shadow-xs dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{saveMessage}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/routes"
                className="inline-flex min-h-10 items-center rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90"
              >
                {source === "analyzer" ? t("nav.myRoutes") : t("routeDetail.toMyRoutes")}
              </Link>
              <button
                type="button"
                onClick={handleDismissSaveMessage}
                aria-label={t("common.close")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-700/80 transition hover:bg-emerald-100 hover:text-emerald-900 dark:text-emerald-300 dark:hover:bg-emerald-900/50 dark:hover:text-emerald-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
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
            {/* Route Title, Metadata & Telemetry Summary */}
            <div
              data-tour="route-metrics"
              className="order-1 pb-5 lg:order-none lg:pb-6"
            >
              <HeaderInfo
                raceName={routeDetails.raceName}
                userName={runnerName || ""}
                raceDate={routeDetails.raceDate}
                startTime={effectiveStartTime}
                cutoffHours={routeDetails.cutoffHours}
                stats={gpxData.stats}
                waypointCount={sortedWaypoints.length}
                fileName={fileName}
                actionSlot={
                  <div className="flex items-center gap-2">
                    {routeId && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadGPX(
                            gpxData.trackPoints,
                            sortedWaypoints,
                            resolvedRouteName.replace(/\.gpx$/i, "")
                          )
                          trackEvent("gpx_downloaded", { source })
                        }}
                        disabled={gpxData.trackPoints.length === 0}
                        className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40"
                        title={t("routeDetail.downloadTitle")}
                        aria-label={t("routeDetail.downloadGpx")}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>GPX</span>
                      </button>
                    )}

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

                    {routeId ? (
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
                            onSelect={onOpenEditDetails}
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
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenEditDetails}
                        className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:border-primary hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px"
                        title={t("routeDetail.editDetailsAria")}
                        aria-label={t("routeDetail.editDetailsAria")}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t("routeDetail.editBtn")}</span>
                      </button>
                    )}
                  </div>
                }
              />
            </div>

            {/* Compact GPX Switcher Bar on mobile/tablet (analyzer mode) */}
            {uploadCardProps && (
              <div className="order-2 pb-7 sm:pb-8 lg:order-none lg:hidden">
                <UploadCard {...uploadCardProps} />
              </div>
            )}

            {/* 3. Unified Waypoints, Segments & COP Schedule */}
            <div
              id="waypoint-management"
              data-tour="segment-list"
              className="order-3 border-t border-border py-6 sm:py-8 lg:order-none"
            >
              <SegmentList
                key={routeId || fileName || "workspace"}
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
            <div
              data-tour="gradient-distribution"
              className="order-5 border-t border-border py-6 sm:py-8 lg:order-none"
            >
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
            {/* Compact GPX Switcher Bar on desktop (analyzer mode) */}
            {uploadCardProps && (
              <div className="hidden lg:block">
                <UploadCard {...uploadCardProps} />
              </div>
            )}

            {/* 6. Account Features Group (Pace, Weather) */}
            <div
              data-tour={!user ? "guest-locked-features" : undefined}
              className={
                canPaceBasic
                  ? "contents lg:flex lg:flex-col lg:gap-5"
                  : "flex flex-col gap-5 border-t border-border pt-6 lg:border-t-0 lg:pt-0"
              }
            >
              <div
                data-tour={user && canPaceBasic ? "finish-time-estimator" : undefined}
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
                  onExportWallpaper={
                    canExportPdf ? () => setShowWallpaperModal(true) : undefined
                  }
                />
              </div>

              <div
                data-tour={user ? "weather-forecast" : undefined}
                className={
                  canPaceBasic
                    ? "order-6 border-t border-border pt-6 lg:order-none lg:border-t-0 lg:pt-0"
                    : undefined
                }
              >
                {user ? (
                  <WeatherForecast
                    center={gpxData.center}
                    raceDate={routeDetails.raceDate || undefined}
                    startTime={effectiveStartTime}
                    cutoffHours={routeDetails.cutoffHours}
                    waypoints={sortedWaypoints}
                  />
                ) : (
                  !authLoading && (
                    <GuestFeaturesTeaser
                      center={gpxData.center}
                      raceDate={routeDetails.raceDate || undefined}
                      startTime={effectiveStartTime}
                      cutoffHours={routeDetails.cutoffHours}
                      waypoints={sortedWaypoints}
                    />
                  )
                )}
              </div>
            </div>

            {/* Pro Features Teaser (shown only to logged-in Free users; hidden for Guest and Pro) */}
            {user && !canPaceBasic && (
              <div
                data-tour="pro-features-teaser"
                className="order-7 border-t border-border pt-6 lg:order-none lg:border-t-0 lg:pt-0"
              >
                <ProFeaturesTeaser waypoints={sortedWaypoints} />
              </div>
            )}
          </aside>
        </div>

        <Footer runnerName={runnerName} />
      </div>

      {/* Sticky Save Bar when changes are unsaved */}
      <UnsavedChangesBar
        visible={hasUnsavedChanges}
        isSaving={isSavingChanges}
        onSave={handleSaveChanges}
        onCancel={handleCancelChanges}
      />

      {/* Modals */}
      {routeId && (
        <DeleteRouteModal
          isOpen={showDeleteModal}
          routeName={resolvedRouteName}
          routeId={routeId}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={handleDeleteConfirm}
        />
      )}

      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        route={gpxData}
        routeId={routeId ?? undefined}
        onSaveRoute={
          !routeId && onSaveNewRoute
            ? () => onSaveNewRoute(waypoints)
            : undefined
        }
        isSavingRoute={isSavingNewRoute}
        raceName={resolvedRouteName}
        userName={runnerName || "Anonymous"}
        raceDate={routeDetails.raceDate}
      />

      {canExportPdf && (
        <WallpaperExportModal
          open={showWallpaperModal}
          onClose={() => setShowWallpaperModal(false)}
          options={{
            gpxData,
            waypoints: sortedWaypoints,
            raceName: resolvedRouteName,
            runnerName: runnerName || undefined,
            raceDate: routeDetails.raceDate || undefined,
            startTime: effectiveStartTime,
            runnerProfile: { runnerLevel, effortLevel },
            hrGuidance: calculateHeartRateGuidance(effortLevel, hrInput),
            raceCotMinutes: effectiveCotMinutes,
            defaultStopMinutes,
            locale: locale === "en" ? "en" : "id",
          }}
          onDownloaded={(theme) =>
            trackEvent("wallpaper_exported", { source, theme })
          }
        />
      )}
    </motion.div>
  )
}
