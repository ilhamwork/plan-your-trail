"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type {
  TrackPoint,
  Waypoint,
  HighlightRange,
  RouteStats,
} from "@/lib/types"
import {
  LocateFixed,
  Layers,
  Maximize2,
  Minimize2,
  X,
  ChevronUp,
  BarChart3,
  Heart,
  Loader2,
  Play,
  Lock,
  Video,
} from "lucide-react"
import "maplibre-gl/dist/maplibre-gl.css"
import { useTheme } from "next-themes"
import { ElevationChart } from "./ElevationChart"
import { FlyoverControls, FlyoverViewportOverlay } from "./FlyoverControls"
import { ProFeatureLock } from "./ProFeatureLock"
import { useMaplibreMap } from "./map/useMaplibreMap"
import {
  FlyoverRecorderError,
  isFlyoverVideoSupported,
  startFlyoverRecorder,
  triggerVideoDownload,
  type FlyoverRecorderSession,
  type FlyoverVideoMarker,
} from "./map/flyover-recorder"
import { useFlyoverPlayback } from "./hooks/useFlyoverPlayback"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"

interface MapViewProps {
  trackPoints: TrackPoint[]
  waypoints: Waypoint[]
  bounds: [[number, number], [number, number]]
  stats?: RouteStats
  routeName?: string
  hoveredPoint?: TrackPoint | null
  highlightRange?: HighlightRange | null
  onHover?: (point: TrackPoint | null) => void
  onClearHighlight?: () => void
  onPrevSegment?: () => void
  onNextSegment?: () => void
  hasPrevSegment?: boolean
  hasNextSegment?: boolean
  currentSegmentLabel?: string
  onSave?: () => void
  isSaving?: boolean
  isSaved?: boolean
  saveError?: string | null
  onDismissSaveError?: () => void
  onShare?: () => void
  isSharing?: boolean
  topLeftSlot?: React.ReactNode
  betweenMapAndChartSlot?: React.ReactNode
  hideGradientControls?: boolean
}

const emptySubscribe = () => () => {}

export function MapView({
  trackPoints,
  waypoints,
  bounds,
  stats,
  routeName,
  hoveredPoint,
  highlightRange,
  onHover,
  onClearHighlight,
  onPrevSegment,
  onNextSegment,
  hasPrevSegment = false,
  hasNextSegment = false,
  currentSegmentLabel,
  onSave,
  isSaving = false,
  isSaved = false,
  saveError,
  onDismissSaveError,
  topLeftSlot,
  betweenMapAndChartSlot,
  hideGradientControls = false,
}: MapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const { t } = useI18n()
  const { can } = useEntitlements()
  const { resolvedTheme } = useTheme()
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const isDark = mounted && resolvedTheme === "dark"
  const useGradientHighlight =
    !hideGradientControls && can("elevation_gradient_chart")
  const canFlyover = can("flyover_3d")

  const [is3D, setIs3D] = useState(false)
  const [isSatellite, setIsSatellite] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showChart, setShowChart] = useState(false)
  const [showFlyoverLockModal, setShowFlyoverLockModal] = useState(false)
  const [isFlyoverActiveFlag, setIsFlyoverActiveFlag] = useState(false)
  const [showFlyoverMarkers, setShowFlyoverMarkers] = useState(true)
  const [isRecordingVideo, setIsRecordingVideo] = useState(false)
  const [flyoverStatusMsg, setFlyoverStatusMsg] = useState<string | null>(null)
  const [flyoverErrorMsg, setFlyoverErrorMsg] = useState<string | null>(null)
  const recorderRef = useRef<FlyoverRecorderSession | null>(null)
  const wasFullscreenBeforeFlyoverRef = useRef(false)
  const wasChartVisibleBeforeFlyoverRef = useRef(false)
  const isChartVisible = !isFullscreen || showChart

  // Hover synchronization between chart and map
  const [localHoveredPoint, setLocalHoveredPoint] = useState<TrackPoint | null>(
    null
  )
  const activeHoveredPoint =
    hoveredPoint !== undefined ? hoveredPoint : localHoveredPoint

  const handleHover = useCallback(
    (point: TrackPoint | null) => {
      setLocalHoveredPoint(point)
      onHover?.(point)
    },
    [onHover]
  )

  // MapLibre map subsystem (supports both 2D and 3D with 360° rotation)
  const {
    mapReady,
    resize,
    resetView,
    setFlyoverFrame,
    clearFlyover,
    getMapCanvas,
    projectLngLat,
    waitForMapIdle,
  } = useMaplibreMap({
    containerRef: mapContainerRef,
    is3D: isFlyoverActiveFlag || is3D,
    trackPoints,
    waypoints,
    bounds,
    isSatellite: isFlyoverActiveFlag || isSatellite,
    isDark,
    hoveredPoint: isFlyoverActiveFlag ? null : activeHoveredPoint,
    highlightRange,
    useGradientHighlight,
    showMarkers: isFlyoverActiveFlag ? showFlyoverMarkers : true,
  })

  const finishRecordingIfActive = useCallback(
    async (
      activeScope: "full" | "segment",
      activeRatio: "16:9" | "9:16"
    ) => {
      const session = recorderRef.current
      if (!session) return
      recorderRef.current = null
      try {
        const { blob, extension } = await session.finish()
        const baseSlug = (routeName || "trail-flyover")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
        const ratioSlug = activeRatio === "9:16" ? "9x16" : "16x9"
        triggerVideoDownload(
          blob,
          `${baseSlug || "trail"}-flyover-${ratioSlug}.${extension}`
        )
        setFlyoverStatusMsg(t("flyover.exportReady"))
        setTimeout(() => setFlyoverStatusMsg(null), 4500)
        trackEvent("flyover_video_exported", {
          source: "map_flyover",
          scope: activeScope,
          aspectRatio: activeRatio,
          format: extension,
        })
      } catch {
        setFlyoverErrorMsg(t("flyover.exportFailed"))
      } finally {
        setIsRecordingVideo(false)
      }
    },
    [routeName, t]
  )

  const flyoverScopeRef = useRef<"full" | "segment">("full")
  const flyoverRatioRef = useRef<"16:9" | "9:16">("16:9")

  const flyover = useFlyoverPlayback({
    trackPoints,
    highlightRange,
    totalElevationGain: stats?.elevationGain,
    mapReady,
    is3D,
    setFlyoverFrame,
    clearFlyover,
    waitForMapIdle,
    onFrameRendered: (state) => {
      recorderRef.current?.renderFrame(state)
    },
    onPlaybackEnded: () => {
      void finishRecordingIfActive(
        flyoverScopeRef.current,
        flyoverRatioRef.current
      )
    },
  })
  flyoverScopeRef.current = flyover.scope
  flyoverRatioRef.current = flyover.aspectRatio

  const flyoverTitle =
    flyover.scope === "segment" && currentSegmentLabel
      ? `${routeName ? `${routeName} · ` : ""}${currentSegmentLabel}`
      : routeName || ""

  useEffect(() => {
    setIsFlyoverActiveFlag(flyover.isActive)
  }, [flyover.isActive])

  const cancelVideoRecording = useCallback(() => {
    if (recorderRef.current) {
      recorderRef.current.cancel()
      recorderRef.current = null
    }
    setIsRecordingVideo(false)
  }, [])

  const handleCancelVideoExport = useCallback(() => {
    cancelVideoRecording()
    flyover.snapToStartAndPause()
  }, [cancelVideoRecording, flyover])

  const handleExitFlyover = useCallback(() => {
    cancelVideoRecording()
    setFlyoverErrorMsg(null)
    setFlyoverStatusMsg(null)
    setIsFlyoverActiveFlag(false)
    setIsFullscreen(wasFullscreenBeforeFlyoverRef.current)
    setShowChart(wasChartVisibleBeforeFlyoverRef.current)
    flyover.stopFlyover()
  }, [cancelVideoRecording, flyover])

  const handleFlyoverTrigger = useCallback(() => {
    if (!canFlyover) {
      setShowFlyoverLockModal(true)
      return
    }
    if (flyover.isActive) {
      handleExitFlyover()
      return
    }
    wasFullscreenBeforeFlyoverRef.current = isFullscreen
    wasChartVisibleBeforeFlyoverRef.current = showChart
    setFlyoverErrorMsg(null)
    setFlyoverStatusMsg(null)
    setIsFullscreen(true)
    setShowChart(false)
    setIsFlyoverActiveFlag(true)
    flyover.startFlyover(undefined, "map_controls")
  }, [canFlyover, flyover, handleExitFlyover, isFullscreen, showChart])

  const handleStartVideoExport = useCallback(async () => {
    setFlyoverErrorMsg(null)
    setFlyoverStatusMsg(null)
    const canvas = getMapCanvas()
    if (!canvas || !isFlyoverVideoSupported()) {
      setFlyoverErrorMsg(t("flyover.exportUnsupported"))
      return
    }

    try {
      // Snap to initial flat-lay frame and wait for all 3D Satellite + DEM tiles to load before recording
      flyover.snapToStartAndPause()
      setFlyoverStatusMsg(t("flyover.preparingMap"))
      await waitForMapIdle(4500)
      setFlyoverStatusMsg(null)

      const videoMarkers: FlyoverVideoMarker[] = []
      if (trackPoints.length > 0) {
        videoMarkers.push({
          id: "start",
          label: "Start",
          color: "#d82020",
          size: 40,
          lngLat: [trackPoints[0].lon, trackPoints[0].lat],
          distance: trackPoints[0].distance,
        })
        const lastPt = trackPoints[trackPoints.length - 1]
        videoMarkers.push({
          id: "finish",
          label: "Finish",
          color: "#34e02e",
          size: 32,
          lngLat: [lastPt.lon, lastPt.lat],
          distance: lastPt.distance,
        })
      }
      waypoints.forEach((wp, idx) => {
        videoMarkers.push({
          id: wp.id || `wp-${idx}`,
          label: wp.name,
          color: "#3B82F6",
          size: 32,
          lngLat: [wp.lon, wp.lat],
          distance: wp.distance,
        })
      })

      const session = await startFlyoverRecorder(
        canvas,
        {
          title: flyoverTitle,
          statDistance: t("flyover.statDistance"),
          statElevation: t("flyover.statElevation"),
          statGain: t("flyover.statGain"),
          statGrade: t("flyover.statGrade"),
          statTime: t("flyover.statTime"),
          statPace: t("flyover.statPace"),
          simulatedBadge: t("flyover.statSimulatedBadge"),
        },
        flyover.aspectRatio,
        flyover.currentState,
        {
          enabled: showFlyoverMarkers,
          markers: videoMarkers,
          projectLngLat,
        }
      )
      recorderRef.current = session
      setIsRecordingVideo(true)
      flyover.restartAndPlay()
    } catch (err) {
      if (err instanceof FlyoverRecorderError) {
        if (err.code === "CORS_TAINTED") {
          setFlyoverErrorMsg(t("flyover.exportCorsError"))
          return
        }
        if (err.code === "UNSUPPORTED") {
          setFlyoverErrorMsg(t("flyover.exportUnsupported"))
          return
        }
      }
      setFlyoverErrorMsg(t("flyover.exportFailed"))
    }
  }, [
    flyover,
    flyoverTitle,
    getMapCanvas,
    projectLngLat,
    showFlyoverMarkers,
    t,
    trackPoints,
    waitForMapIdle,
    waypoints,
  ])

  // Clean up active recorder on unmount
  useEffect(() => {
    return () => {
      if (recorderRef.current) {
        recorderRef.current.cancel()
        recorderRef.current = null
      }
    }
  }, [])

  const handleRecenter = useCallback(() => {
    if (flyover.isActive) {
      handleExitFlyover()
    }
    if (highlightRange && onClearHighlight) {
      onClearHighlight()
    }
    resetView()
  }, [flyover.isActive, handleExitFlyover, highlightRange, onClearHighlight, resetView])

  // Handle ESC key to close lock modal, exit flyover, or exit fullscreen
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (showFlyoverLockModal) {
        setShowFlyoverLockModal(false)
      } else if (flyover.isActive) {
        handleExitFlyover()
      } else if (isFullscreen) {
        setIsFullscreen(false)
      }
    }
    window.addEventListener("keydown", handleEsc)
    return () => window.removeEventListener("keydown", handleEsc)
  }, [flyover.isActive, handleExitFlyover, isFullscreen, showFlyoverLockModal])

  // Prevent scrolling when fullscreen
  useEffect(() => {
    if (isFullscreen) {
      document.body.style.overflow = "hidden"
    } else {
      document.body.style.overflow = "unset"
    }
    return () => {
      document.body.style.overflow = "unset"
    }
  }, [isFullscreen])

  // Handle map resize on fullscreen transition, flyover activation, ratio switch & chart toggle
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      resize()
    })
    const timer = setTimeout(() => {
      resize()
    }, 350)

    return () => {
      window.cancelAnimationFrame(rafId)
      clearTimeout(timer)
    }
  }, [
    isFullscreen,
    is3D,
    flyover.isActive,
    flyover.aspectRatio,
    mapReady,
    isChartVisible,
    resize,
  ])

  return (
    <section
      aria-label={t("home.map.ariaLabel")}
      className={`w-full transition-all duration-300 ${
        isFullscreen
          ? "fixed inset-0 z-1003 flex flex-col bg-background"
          : ""
      }`}
    >
      {/* Spatial Map Stage (fullscreen cinema frame during Flyover without unmounting MapLibre) */}
      <div
        className={
          flyover.isActive
            ? "relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-neutral-950 p-0 sm:p-4"
            : isFullscreen
              ? "flex min-h-0 w-full flex-1 flex-col"
              : "w-full"
        }
      >
        <div
          data-testid="flyover-stage-frame"
          data-aspect-ratio={flyover.isActive ? flyover.aspectRatio : undefined}
          style={
            flyover.isActive
              ? flyover.aspectRatio === "9:16"
                ? { height: "min(100%, calc(100dvw * 16 / 9))" }
                : { width: "min(100%, calc((100dvh - 2rem) * 16 / 9))" }
              : undefined
          }
          className={`relative overflow-hidden ${
            flyover.isActive
              ? `[&_.maplibregl-ctrl-attrib]:hidden [&_.maplibregl-ctrl-bottom-left]:hidden [&_.maplibregl-ctrl-bottom-right]:hidden [&_.maplibregl-ctrl-top-left]:hidden ${
                  flyover.aspectRatio === "9:16"
                    ? "aspect-9/16 max-h-full max-w-full shadow-2xl sm:rounded-2xl sm:ring-1 sm:ring-white/15"
                    : "aspect-video max-h-full shadow-2xl sm:rounded-2xl sm:ring-1 sm:ring-white/15"
                }`
              : `w-full ${
                  isFullscreen
                    ? "min-h-0 flex-1"
                    : isChartVisible
                      ? "h-[360px] sm:h-[420px] lg:h-[480px]"
                      : "h-[460px] sm:h-[520px] lg:h-[560px]"
                }`
          }`}
        >
          {/* MapLibre Canvas (inline position:absolute beats unlayered .maplibregl-map { position:relative } so flex/aspect stages never collapse to 0px) */}
          <div
            ref={mapContainerRef}
            className={`h-full w-full ${flyover.isActive ? "pointer-events-none" : ""}`}
            style={{ position: "absolute", inset: 0 }}
          />

          {/* Pure Transparent Outlined Overlay inside 16:9 / 9:16 Flyover Frame */}
          {flyover.isActive && (
            <FlyoverViewportOverlay
              state={flyover.currentState}
              title={flyoverTitle}
              aspectRatio={flyover.aspectRatio}
            />
          )}

          {/* Floating Top Overlay (shown in normal map mode) */}
          {!flyover.isActive && (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 p-3 sm:p-4">
          {/* Left: Optional back/upload action + Map View Controls */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            {topLeftSlot}

            <button
              type="button"
              onClick={handleRecenter}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-md transition hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95"
              title={t("home.map.recenter")}
              aria-label={t("home.map.recenter")}
            >
              <LocateFixed className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setIs3D(!is3D)}
              className={`flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border px-3.5 text-xs font-bold shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 ${
                is3D
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/95 text-foreground hover:border-primary hover:bg-primary hover:text-primary-foreground"
              }`}
              title={is3D ? t("home.map.disable3D") : t("home.map.enable3D")}
              aria-label={is3D ? t("home.map.disable3D") : t("home.map.enable3D")}
              aria-pressed={is3D}
            >
              3D
            </button>

            <button
              type="button"
              onClick={() => setIsSatellite(!isSatellite)}
              className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 ${
                isSatellite
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/95 text-foreground hover:border-primary hover:bg-primary hover:text-primary-foreground"
              }`}
              title={isSatellite ? t("home.map.useTopography") : t("home.map.useSatellite")}
              aria-label={
                isSatellite ? t("home.map.useTopography") : t("home.map.useSatellite")
              }
              aria-pressed={isSatellite}
            >
              <Layers className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isFullscreen) {
                  setShowChart(false)
                }
                setIsFullscreen(!isFullscreen)
              }}
              className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 ${
                isFullscreen
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/95 text-foreground hover:border-primary hover:bg-primary hover:text-primary-foreground"
              }`}
              title={isFullscreen ? t("home.map.exitFullscreenTitle") : t("home.map.fullscreen")}
              aria-label={
                isFullscreen ? t("home.map.exitFullscreen") : t("home.map.fullscreen")
              }
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>

            {trackPoints.length >= 2 && (
              <button
                type="button"
                data-testid="flyover-trigger-btn"
                onClick={handleFlyoverTrigger}
                className={`flex h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 ${
                  flyover.isActive
                    ? "border-[#FC4C02] bg-[#FC4C02] text-white"
                    : "border-border bg-card/95 text-foreground hover:border-primary hover:bg-primary hover:text-primary-foreground"
                }`}
                title={t("flyover.triggerAria")}
                aria-label={t("flyover.triggerAria")}
                aria-pressed={flyover.isActive}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {!canFlyover && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                    PRO
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Right: Love (Save Route) Action (Share button hidden until feature is ready) */}
          <div className="pointer-events-auto flex items-center gap-2">
            {(onSave || isSaved) && (
              <button
                type="button"
                onClick={onSave}
                disabled={isSaving || (!onSave && isSaved)}
                className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 disabled:opacity-80 ${
                  isSaved
                    ? "border-[#E76F51]/40 bg-card text-[#E76F51]"
                    : "border-border bg-card/95 text-foreground hover:border-[#E76F51] hover:text-[#E76F51]"
                }`}
                title={isSaved ? t("routeChart.routeSaved") : t("routeChart.saveRoute")}
                aria-label={isSaved ? t("routeChart.saved") : t("routeChart.saveRoute")}
                aria-pressed={isSaved}
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <Heart
                    className={`h-4 w-4 transition-transform ${
                      isSaved ? "fill-[#E76F51] text-[#E76F51] scale-110" : ""
                    }`}
                  />
                )}
              </button>
            )}
          </div>
          </div>
        )}

        {/* Floating Save Error Alert inside map viewport */}
        {!flyover.isActive && saveError && (
          <div
            role="alert"
            className="pointer-events-auto absolute bottom-4 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/95 px-4 py-3 text-xs font-medium text-[#B91C1C] shadow-lg backdrop-blur-xs dark:border-red-800/60 dark:bg-red-950/90 dark:text-red-200"
          >
            <span className="leading-relaxed">{saveError}</span>
            {onDismissSaveError && (
              <button
                type="button"
                onClick={onDismissSaveError}
                aria-label={t("home.map.dismissError")}
                className="shrink-0 rounded-lg p-1 text-[#B91C1C]/80 transition hover:bg-red-100 hover:text-[#B91C1C] dark:text-red-300 dark:hover:bg-red-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Direct Pro Lock Modal for Anonymous / Free Users */}
        {showFlyoverLockModal && !canFlyover && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("flyover.lockTitle")}
            data-testid="flyover-pro-lock-modal"
            className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
            onClick={() => setShowFlyoverLockModal(false)}
          >
            <div
              className="relative w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setShowFlyoverLockModal(false)}
                aria-label={t("flyover.lockModalCloseAria")}
                className="absolute top-3.5 right-3.5 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border bg-muted/80 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X className="h-4 w-4" />
              </button>
              <ProFeatureLock
                feature="flyover_3d"
                title={t("flyover.lockTitle")}
                description={t("flyover.lockDesc")}
                source="map_controls"
                icon={Video}
                className="pr-12 shadow-2xl"
              />
            </div>
          </div>
        )}
        </div>

        {/* Floating 3D Flyover Controls Overlay (HTML overlay — never included in exported video) */}
        {flyover.isActive && (
          <FlyoverControls
            state={flyover.currentState}
            timelineProgress={flyover.timelineProgress}
            isPlaying={flyover.isPlaying}
            speed={flyover.speed}
            aspectRatio={flyover.aspectRatio}
            scope={flyover.scope}
            showMarkers={showFlyoverMarkers}
            hasValidSegment={flyover.hasValidSegment}
            isRecording={isRecordingVideo}
            canExportVideo={mounted && isFlyoverVideoSupported()}
            statusMessage={
              flyoverStatusMsg ??
              (flyover.isPreparing ? t("flyover.preparingMap") : null)
            }
            errorMessage={flyoverErrorMsg}
            onTogglePlay={flyover.togglePlay}
            onSeek={flyover.seekProgress}
            onSpeedChange={flyover.setSpeed}
            onAspectRatioChange={flyover.setAspectRatio}
            onToggleMarkers={() => setShowFlyoverMarkers((prev) => !prev)}
            onScopeChange={flyover.setScope}
            onStartExport={() => {
              void handleStartVideoExport()
            }}
            onCancelExport={handleCancelVideoExport}
            onExit={handleExitFlyover}
          />
        )}
      </div>

      {!flyover.isActive && betweenMapAndChartSlot}

      {/* Elevation Profile Section (hidden during fullscreen Flyover) */}
      {!flyover.isActive && (isChartVisible ? (
        <div
          className={`relative z-20 border-b border-border ${
            isFullscreen ? "mx-auto w-full max-w-5xl bg-background p-4" : "lg:bg-card/40"
          }`}
        >
          <div className={isFullscreen ? "" : "mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8"}>
            {/* Center Circular Toggle Button on the Seam (only in fullscreen) */}
            {isFullscreen && (
              <div className="absolute -top-5 left-1/2 z-30 -translate-x-1/2">
                <button
                  type="button"
                  onClick={() => setShowChart(false)}
                  className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md transition hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95"
                  title={t("routeChart.hideChart")}
                  aria-label={t("routeChart.hideChart")}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <ElevationChart
              trackPoints={trackPoints}
              waypoints={waypoints}
              stats={stats}
              routeName={routeName}
              hoveredPoint={
                flyover.isActive && flyover.currentState
                  ? flyover.currentState.point
                  : activeHoveredPoint
              }
              highlightRange={highlightRange}
              onClearHighlight={onClearHighlight}
              onPrevSegment={onPrevSegment}
              onNextSegment={onNextSegment}
              hasPrevSegment={hasPrevSegment}
              hasNextSegment={hasNextSegment}
              currentSegmentLabel={currentSegmentLabel}
              onHover={handleHover}
              embedded
              hideGradientControls={hideGradientControls}
            />
          </div>
        </div>
      ) : (
        <div className="relative z-20 flex justify-center border-b border-border py-3">
          <button
            type="button"
            onClick={() => setShowChart(true)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-bold text-primary shadow-xs transition hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            title={t("routeChart.showChart")}
            aria-label={t("routeChart.showChart")}
          >
            <BarChart3 className="h-4 w-4 text-[#E76F51]" />
            <span>{t("routeChart.showChart")}</span>
            <ChevronUp className="h-4 w-4" />
          </button>
        </div>
      ))}
    </section>
  )
}
