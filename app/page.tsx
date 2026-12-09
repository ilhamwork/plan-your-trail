"use client"

import { useState, useCallback, useMemo } from "react"
import dynamic from "next/dynamic"
import { motion, AnimatePresence } from "framer-motion"

import { WaypointPanel } from "@/components/trail/WaypointPanel"
import type { TrackPoint, Segment, WaypointSegment } from "@/lib/types"
import { calculateHeartRateGuidance } from "@/lib/pace/finish-time"
import { calculateCutoffSchedule } from "@/lib/pace/cutoff"
import { downloadRacePlanPdf } from "@/lib/pdf/race-plan-pdf"
import { useGPXParser } from "@/lib/use-gpx-parser"
import { useHighlightRange } from "@/lib/use-highlight-range"
import { Pencil, Share2 } from "lucide-react"
import { DEFAULT_RACE_START_TIME } from "@/lib/weather/window"

import { Header } from "@/components/trail/Header"
// import { TierBanner } from "@/components/trail/TierBanner"
import { UploadCard } from "@/components/trail/UploadCard"
import { HeaderInfo } from "@/components/trail/HeaderInfo"
import { SegmentList, type SegmentTabType } from "@/components/trail/SegmentList"
import { EmptyState } from "@/components/trail/EmptyState"
import { UnsavedChangesBar } from "@/components/trail/UnsavedChangesBar"
import { updateRouteAction } from "@/app/actions/routes"

import { useWaypoints } from "@/components/trail/hooks/useWaypoints"
import { useRunnerSession } from "@/components/trail/hooks/useRunnerSession"
import { useRunnerEstimatorPrefs } from "@/components/trail/hooks/useRunnerEstimatorPrefs"
import { useRouteUpload } from "@/components/trail/hooks/useRouteUpload"
import {
  usePendingRouteSave,
  type PendingRouteData,
} from "@/components/trail/hooks/usePendingRouteSave"
import { useSegmentNavigation } from "@/components/trail/hooks/useSegmentNavigation"
import { useGuidedTour } from "@/components/trail/hooks/useGuidedTour"
import { GuidedTour } from "@/components/trail/GuidedTour"
import Link from "next/link"
import { useI18n } from "@/lib/i18n/context"
import { useEntitlements } from "@/lib/entitlements"
import { trackEvent } from "@/lib/analytics/events"

function MapLoadingFallback() {
  const { t } = useI18n()
  return (
    <div className="flex h-87.5 items-center justify-center rounded-xl bg-muted lg:h-112.5">
      <div className="text-sm text-muted-foreground">{t("home.loadingMap")}</div>
    </div>
  )
}

// ─── Dynamic Component Imports ─────────────────────────────────────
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

const ModalFormInfo = dynamic(
  () =>
    import("@/components/trail/ModalFormInfo").then((mod) => mod.ModalFormInfo),
  { ssr: false }
)

const SessionNameModal = dynamic(
  () =>
    import("@/components/trail/SessionNameModal").then(
      (mod) => mod.SessionNameModal
    ),
  { ssr: false }
)

const ShareModal = dynamic(
  () => import("@/components/trail/ShareModal").then((mod) => mod.ShareModal),
  { ssr: false }
)

const Footer = dynamic(
  () => import("@/components/trail/Footer").then((mod) => mod.Footer),
  { ssr: false }
)

export default function Home() {
  const { t, locale } = useI18n()
  const { user, can, isLoading: authLoading } = useEntitlements()
  const canExportPdf = can("export_pdf")
  const canPaceBasic = can("pace_basic")
  const { parse: parseGPX } = useGPXParser()
  const [hoveredPoint, setHoveredPoint] = useState<TrackPoint | null>(null)
  const [showShareModal, setShowShareModal] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)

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

  // Subsystem hooks
  const {
    sessionRunnerName,
    showSessionModal,
    canUpload,
    handleSessionNameSubmit,
  } = useRunnerSession()

  const {
    highlightRange,
    clearHighlight,
    toggleHighlight,
    selectHighlight,
  } = useHighlightRange()

  // Forward ref dummy for route upload state; linked with useWaypoints
  const [tempGpxForWaypoints, setTempGpxForWaypoints] = useState<
    Parameters<typeof useWaypoints>[0]
  >(null)

  const {
    waypoints,
    setWaypoints,
    handleAddWaypoint,
    handleEditWaypoint,
    handleUpdateWaypointMeta,
    handleRemoveWaypoint,
    sortedWaypoints,
    mergedWaypointSegments,
  } = useWaypoints(tempGpxForWaypoints)

  const handleResetInteractions = useCallback(() => {
    clearHighlight()
    setHoveredPoint(null)
  }, [clearHighlight])

  const {
    gpxData,
    fileName,
    rawGpxContent,
    error,
    setError,
    routeDetails,
    setRouteDetails,
    showDetailsModal,
    openEditDetailsModal,
    isSubmittingDetails,
    isParsingGPX,
    handleFileLoaded,
    handleDetailsSubmit,
    handleDetailsCancel,
  } = useRouteUpload({
    parseGPX,
    sessionRunnerName,
    canUpload,
    onWaypointsLoaded: (wps) => setWaypoints(wps),
    onResetInteractions: handleResetInteractions,
  })

  const effectiveStartTime = routeDetails.startTime || DEFAULT_RACE_START_TIME
  const effectiveCotMinutes =
    typeof routeDetails.cutoffHours === "number" &&
    Number.isFinite(routeDetails.cutoffHours) &&
    routeDetails.cutoffHours > 0
      ? Math.round(routeDetails.cutoffHours * 60)
      : null

  const {
    isSaving,
    savedRouteId,
    saveMessage,
    saveError,
    setSaveError,
    setSaveMessage,
    saveRoute,
    unsaveRoute,
  } = usePendingRouteSave({
    onAutoSaved: useCallback((routeId: string, data: PendingRouteData) => {
      setSavedSnapshot({
        routeId,
        waypointsJson: JSON.stringify(data.waypoints || []),
        raceName: data.raceName || data.fileName || t("pendingSave.defaultRouteName"),
        raceDate: data.raceDate || "",
        startTime: data.startTime || DEFAULT_RACE_START_TIME,
        cutoffHours: data.cutoffHours ?? null,
      })
    }, [t]),
  })

  const [isSavingChanges, setIsSavingChanges] = useState(false)
  const [savedSnapshot, setSavedSnapshot] = useState<{
    routeId: string
    waypointsJson: string
    raceName: string
    raceDate: string
    startTime: string
    cutoffHours: number | null
  } | null>(null)

  const currentWaypointsJson = useMemo(
    () => JSON.stringify(waypoints),
    [waypoints]
  )

  const resolvedRouteName =
    routeDetails.raceName || fileName || t("pendingSave.defaultRouteName")

  const hasUnsavedChanges = useMemo(() => {
    if (!savedRouteId || !savedSnapshot || savedSnapshot.routeId !== savedRouteId) {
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
    savedRouteId,
    savedSnapshot,
    resolvedRouteName,
    routeDetails.raceDate,
    routeDetails.cutoffHours,
    effectiveStartTime,
    currentWaypointsJson,
  ])

  const handleSaveRoute = useCallback(async () => {
    if (savedRouteId) {
      const res = await unsaveRoute()
      if (res?.ok) {
        setSavedSnapshot(null)
      }
      return
    }
    if (!rawGpxContent) return
    const res = await saveRoute({
      gpxContent: rawGpxContent,
      fileName: fileName || "route.gpx",
      raceName: resolvedRouteName,
      raceDate: routeDetails.raceDate,
      startTime: effectiveStartTime,
      cutoffHours: routeDetails.cutoffHours,
      runnerName: sessionRunnerName,
      waypoints,
    })

    if (res?.ok && res.routeId) {
      setSavedSnapshot({
        routeId: res.routeId,
        waypointsJson: JSON.stringify(waypoints),
        raceName: resolvedRouteName,
        raceDate: routeDetails.raceDate || "",
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
      })
    } else if (res?.needsAuth) {
      window.location.href = "/login"
    }
  }, [
    savedRouteId,
    unsaveRoute,
    rawGpxContent,
    fileName,
    resolvedRouteName,
    routeDetails.raceDate,
    routeDetails.cutoffHours,
    effectiveStartTime,
    sessionRunnerName,
    waypoints,
    saveRoute,
  ])

  const handleSaveChanges = useCallback(async () => {
    if (!savedRouteId) return
    setIsSavingChanges(true)
    setSaveError(null)
    setSaveMessage(null)

    try {
      const res = await updateRouteAction({
        routeId: savedRouteId,
        name: resolvedRouteName,
        raceDate: routeDetails.raceDate || null,
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
        waypoints,
      })

      if (!res.ok) {
        setSaveError(res.error.message)
        return
      }

      setSavedSnapshot({
        routeId: savedRouteId,
        waypointsJson: JSON.stringify(waypoints),
        raceName: resolvedRouteName,
        raceDate: routeDetails.raceDate || "",
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours ?? null,
      })
      setSaveMessage(t("routeDetail.saveSuccess"))
    } catch {
      setSaveError(t("routeDetail.saveError"))
    } finally {
      setIsSavingChanges(false)
    }
  }, [
    savedRouteId,
    resolvedRouteName,
    routeDetails.raceDate,
    routeDetails.cutoffHours,
    effectiveStartTime,
    waypoints,
    setSaveError,
    setSaveMessage,
    t,
  ])

  const handleCancelChanges = useCallback(() => {
    if (!savedSnapshot) return
    try {
      const originalWaypoints = JSON.parse(savedSnapshot.waypointsJson)
      setWaypoints(originalWaypoints)
    } catch {
      // ignore parse failure
    }
    setRouteDetails({
      raceName: savedSnapshot.raceName,
      raceDate: savedSnapshot.raceDate,
      startTime: savedSnapshot.startTime || DEFAULT_RACE_START_TIME,
      cutoffHours: savedSnapshot.cutoffHours ?? null,
    })
    setSaveError(null)
  }, [savedSnapshot, setWaypoints, setRouteDetails, setSaveError])

  // Synchronize gpxData with waypoint hook
  if (tempGpxForWaypoints !== gpxData) {
    setTempGpxForWaypoints(gpxData)
  }

  const tour = useGuidedTour({
    audience: user ? "registered" : "guest",
    phase: gpxData ? "analysis" : "empty",
    hasPaceAccess: canPaceBasic,
    enabled:
      !authLoading &&
      !showSessionModal &&
      !showDetailsModal &&
      !showShareModal,
  })

  const handleShare = useCallback(() => {
    setShowShareModal(true)
  }, [])

  const handleExportPdf = useCallback(async () => {
    if (!canExportPdf || isExportingPdf || !gpxData || gpxData.trackPoints.length === 0) {
      return
    }
    setIsExportingPdf(true)
    try {
      await downloadRacePlanPdf({
        gpxData,
        waypoints: sortedWaypoints,
        raceName:
          routeDetails.raceName ||
          (fileName ? fileName.replace(/\.gpx$/i, "") : t("home.defaultRouteName")),
        runnerName: sessionRunnerName || undefined,
        raceDate: routeDetails.raceDate || undefined,
        startTime: effectiveStartTime,
        runnerProfile: { runnerLevel, effortLevel },
        hrGuidance: calculateHeartRateGuidance(effortLevel, hrInput),
        raceCotMinutes: effectiveCotMinutes,
        defaultStopMinutes,
        locale: locale === "en" ? "en" : "id",
      })
      trackEvent("pdf_exported", { source: "analyzer" })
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
    fileName,
    sessionRunnerName,
    effectiveStartTime,
    runnerLevel,
    effortLevel,
    hrInput,
    effectiveCotMinutes,
    defaultStopMinutes,
    locale,
    t,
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
    if (!hasCutoffAccess || !gpxData || gpxData.trackPoints.length === 0) return []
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
    gpxData,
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
    return gpxData?.segments || []
  }, [effectiveSegmentTab, mergedWaypointSegments, gpxData?.segments])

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
    if (!gpxData) return null
    return {
      trackPoints: gpxData.trackPoints,
      waypoints: sortedWaypoints,
      bounds: gpxData.bounds,
      stats: gpxData.stats,
      routeName:
        routeDetails.raceName ||
        (fileName ? fileName.replace(/\.gpx$/i, "") : t("home.defaultRouteName")),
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
    fileName,
    t,
  ])

  return (
    <div className="min-h-screen bg-background pb-14 sm:pb-4">
      <Header />
      {/* <TierBanner /> */}

      <main>
        <AnimatePresence mode="wait">
          {!gpxData ? (
            <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-14">
              <EmptyState
                sessionRunnerName={sessionRunnerName}
                onFileLoaded={handleFileLoaded}
                onError={setError}
                fileName={fileName}
                error={error}
                isLoading={isParsingGPX || isSubmittingDetails}
                uploadDisabled={!canUpload}
              />
            </div>
          ) : (
            /* ── Loaded Route Analytic State (Airbnb Editorial Reference) ── */
            <motion.div
              key="loaded"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -20 }}
            >
              {/* 1. Hero Stage: Route Map + Elevation Chart (No margin, no padding, no card) */}
              {mapProps && (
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
                    onShare={handleShare}
                    onSave={handleSaveRoute}
                    isSaving={isSaving}
                    isSaved={!!savedRouteId}
                    saveError={saveError}
                    onDismissSaveError={() => setSaveError(null)}
                  />
                </div>
              )}

              {/* 2. Two-Column Airbnb/AllTrails Editorial Layout below Map & Elevation */}
              <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
                {saveMessage && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mb-6 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm font-medium text-emerald-900 shadow-xs dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                  >
                    <span>{saveMessage}</span>
                    <Link
                      href="/routes"
                      className="inline-flex min-h-10 items-center rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90"
                    >
                      {t("nav.myRoutes")}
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
                    {/* Route Title, Metadata & Telemetry Summary */}
                    <div className="order-1 pb-5 lg:order-none lg:pb-6">
                      <HeaderInfo
                        raceName={routeDetails.raceName}
                        userName={sessionRunnerName}
                        raceDate={routeDetails.raceDate}
                        startTime={effectiveStartTime}
                        cutoffHours={routeDetails.cutoffHours}
                        stats={gpxData.stats}
                        waypointCount={sortedWaypoints.length}
                        fileName={fileName}
                        actionSlot={
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleShare}
                              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px"
                              title={t("shareLink.title")}
                              aria-label={t("shareLink.actionBtn")}
                            >
                              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Share</span>
                            </button>

                            <button
                              type="button"
                              onClick={openEditDetailsModal}
                              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:border-primary hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px"
                              title={t("routeDetail.editDetailsAria")}
                              aria-label={t("routeDetail.editDetailsAria")}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{t("routeDetail.editBtn")}</span>
                            </button>
                          </div>
                        }
                      />
                    </div>

                    {/* Compact GPX Switcher Bar on mobile/tablet (moves to sidebar on desktop) */}
                    <div className="order-2 pb-7 sm:pb-8 lg:order-none lg:hidden">
                      <UploadCard
                        onFileLoaded={handleFileLoaded}
                        onError={setError}
                        fileName={fileName}
                        fileSizeBytes={
                          rawGpxContent ? new Blob([rawGpxContent]).size : undefined
                        }
                        error={error}
                        isLoading={isParsingGPX || isSubmittingDetails}
                        disabled={!canUpload}
                      />
                    </div>

                    {/* 3. Unified Waypoints, Segments & COP Schedule */}
                    <div
                      id="waypoint-management"
                      data-tour="segment-list"
                      className="order-3 border-t border-border py-6 sm:py-8 lg:order-none"
                    >
                      <SegmentList
                        key={fileName}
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

                  {/* Right Sticky Planning Sidebar (Airbnb Listing Sidebar Pattern) */}
                  <aside
                    className={
                      canPaceBasic
                        ? "contents lg:sticky lg:top-20 lg:col-span-5 lg:flex lg:flex-col lg:gap-5 xl:col-span-4"
                        : "flex flex-col gap-5 lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4"
                    }
                  >
                    {/* Compact GPX Switcher Bar on desktop */}
                    <div className="hidden lg:block">
                      <UploadCard
                        onFileLoaded={handleFileLoaded}
                        onError={setError}
                        fileName={fileName}
                        fileSizeBytes={
                          rawGpxContent ? new Blob([rawGpxContent]).size : undefined
                        }
                        error={error}
                        isLoading={isParsingGPX || isSubmittingDetails}
                        disabled={!canUpload}
                      />
                    </div>

                    {/* 6. Account Features Group (Pace, Waypoints when locked, Weather) — 1 unified section with 1 CTA when locked */}
                    <div
                      data-tour={!user ? "guest-locked-features" : undefined}
                      className={
                        canPaceBasic
                          ? "contents lg:flex lg:flex-col lg:gap-5"
                          : "flex flex-col gap-5 border-t border-border pt-6 lg:border-t-0 lg:pt-0"
                      }
                    >
                      {!authLoading && !user && (
                        <div className="mb-1">
                          <h2 className="text-lg font-bold tracking-tight text-foreground">
                            {t("authWall.heading")}
                          </h2>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {t("authWall.subheading")}
                          </p>
                        </div>
                      )}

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
                        />
                      </div>

                      {/* Waypoint Management when anonymous (stays in locked group with login CTA) */}
                      {!user && (
                        <WaypointPanel
                          totalDistanceKm={gpxData.stats.totalDistance / 1000}
                          waypoints={waypoints}
                          trackPoints={gpxData.trackPoints}
                          fileName={fileName}
                          onAdd={handleAddWaypoint}
                          onEdit={handleEditWaypoint}
                          onRemove={handleRemoveWaypoint}
                        />
                      )}

                      <div
                        data-tour={user ? "weather-forecast" : undefined}
                        className={
                          canPaceBasic
                            ? "order-6 border-t border-border pt-6 lg:order-none lg:border-t-0 lg:pt-0"
                            : undefined
                        }
                      >
                        <WeatherForecast
                          center={gpxData.center}
                          raceDate={routeDetails.raceDate}
                          startTime={effectiveStartTime}
                          cutoffHours={routeDetails.cutoffHours}
                          waypoints={sortedWaypoints}
                        />
                      </div>

                      {!authLoading && !user && (
                        <>
                          <p className="rounded-xl border border-border bg-secondary/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                            {t("authWall.alsoIncluded")}
                          </p>
                          <div className="pt-1 text-center">
                          <Link
                            href="/login"
                            className="flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            {t("authWall.ctaPrimary")}
                          </Link>
                          <p className="mt-3 text-xs font-medium text-muted-foreground">
                            {t("authWall.ctaSecondaryPrompt")}{" "}
                            <Link
                              href="/register"
                              className="font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                              {t("authWall.ctaSecondaryLink")}
                            </Link>
                          </p>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Pro Features Teaser (Finish Time + Cutoff Estimator + Hourly Weather) — only when logged in */}
                    {user && (
                      <div
                        data-tour={!canPaceBasic ? "pro-features-teaser" : undefined}
                        className="border-t border-border pt-6 lg:border-t-0 lg:pt-0"
                      >
                        <ProFeaturesTeaser waypoints={sortedWaypoints} />
                      </div>
                    )}
                  </aside>
                </div>

                {/* Footer */}
                <Footer runnerName={sessionRunnerName} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Route Details Modal ────────────────────── */}
        <ModalFormInfo
          isOpen={showDetailsModal}
          routeDetails={routeDetails}
          onChange={setRouteDetails}
          onSubmit={handleDetailsSubmit}
          isSubmitting={isSubmittingDetails}
          onCancel={handleDetailsCancel}
        />

        <SessionNameModal
          isOpen={showSessionModal}
          onSubmit={handleSessionNameSubmit}
        />

        <ShareModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          route={gpxData}
          routeId={savedRouteId ?? undefined}
          onSaveRoute={handleSaveRoute}
          isSavingRoute={isSaving}
          raceName={routeDetails.raceName}
          userName={sessionRunnerName}
          raceDate={routeDetails.raceDate}
        />

        <GuidedTour
          isOpen={tour.isOpen}
          audience={tour.audience}
          stepIndex={tour.stepIndex}
          totalSteps={tour.steps.length}
          currentStep={tour.currentStep}
          onNext={tour.nextStep}
          onPrev={tour.prevStep}
          onClose={tour.closeTour}
        />

        <UnsavedChangesBar
          visible={hasUnsavedChanges}
          isSaving={isSavingChanges}
          onSave={handleSaveChanges}
          onCancel={handleCancelChanges}
        />
      </main>
    </div>
  )
}
