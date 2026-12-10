"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type {
  TrackPoint,
  Waypoint,
  HighlightRange,
  RouteStats,
  FlyoverWaypointStyle,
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
import {
  FlyoverControls,
  FlyoverViewportOverlay,
  type FlyoverWaypointItem,
} from "./FlyoverControls"
import { ProFeatureLock } from "./ProFeatureLock"
import { useMaplibreMap } from "./map/useMaplibreMap"
import { FLYOVER_DEFAULT_LINE_COLOR } from "./map/map-constants"
import { drawFlyoverEnvironmentOverlay } from "./map/flyover-environment"
import { fetchHourlyWeatherAction } from "@/app/actions/weather"
import type { HourlyWeatherData } from "@/lib/weather"
import { DEFAULT_RACE_START_TIME } from "@/lib/weather/window"
import {
  FlyoverRecorderError,
  isFlyoverVideoSupported,
  triggerVideoDownload,
  type FlyoverVideoMarker,
} from "./map/flyover-recorder"
import { exportFlyoverVideo } from "./map/flyover-exporter"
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
  raceDate?: string
  startTime?: string
  cutoffHours?: number | null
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
  raceDate,
  startTime,
  cutoffHours,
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
  const [flyoverLineColor, setFlyoverLineColor] = useState<string>(
    FLYOVER_DEFAULT_LINE_COLOR
  )
  const [flyoverWaypointStyles, setFlyoverWaypointStyles] = useState<
    Record<string, FlyoverWaypointStyle>
  >({})
  const [flyoverStartTime, setFlyoverStartTime] = useState<string>(
    startTime || DEFAULT_RACE_START_TIME
  )
  const [flyoverCutoffHours, setFlyoverCutoffHours] = useState<number | null>(
    cutoffHours ?? null
  )
  const [flyoverEnvEnabled, setFlyoverEnvEnabled] = useState(false)
  const [flyoverHourlyWeather, setFlyoverHourlyWeather] =
    useState<HourlyWeatherData | null>(null)
  const [isRecordingVideo, setIsRecordingVideo] = useState(false)
  const [exportProgress, setExportProgress] = useState<number | null>(null)
  const [flyoverStatusMsg, setFlyoverStatusMsg] = useState<string | null>(null)
  const [flyoverErrorMsg, setFlyoverErrorMsg] = useState<string | null>(null)
  const exportAbortRef = useRef<AbortController | null>(null)
  const envCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const wasFullscreenBeforeFlyoverRef = useRef(false)
  const wasChartVisibleBeforeFlyoverRef = useRef(false)
  const isChartVisible = !isFullscreen || showChart

  useEffect(() => {
    setFlyoverStartTime(startTime || DEFAULT_RACE_START_TIME)
  }, [startTime])

  useEffect(() => {
    setFlyoverCutoffHours(cutoffHours ?? null)
  }, [cutoffHours])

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
    flyoverLineColor,
    flyoverWaypointStyles,
  })

  const [flyoverStageSize, setFlyoverStageSize] = useState<
    { width: number; height: number } | undefined
  >(undefined)
  const flyoverRatioRef = useRef<"16:9" | "9:16">("16:9")

  useEffect(() => {
    const el = mapContainerRef.current
    if (!el) return
    const update = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (width > 0 && height > 0) {
        setFlyoverStageSize((prev) =>
          prev && prev.width === width && prev.height === height
            ? prev
            : { width, height }
        )
      }
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const flyover = useFlyoverPlayback({
    trackPoints,
    highlightRange,
    totalElevationGain: stats?.elevationGain,
    raceDate,
    startTime: flyoverStartTime,
    cutoffHours: flyoverCutoffHours,
    hourlyWeather: flyoverHourlyWeather,
    envEnabled: flyoverEnvEnabled,
    mapReady,
    is3D,
    stageSize: flyoverStageSize,
    setFlyoverFrame,
    clearFlyover,
    waitForMapIdle,
  })
  flyoverRatioRef.current = flyover.aspectRatio

  const flyoverTitle = routeName || ""

  useEffect(() => {
    setIsFlyoverActiveFlag(flyover.isActive)
  }, [flyover.isActive])

  // Fetch hourly weather forecast automatically when Flyover opens and Time & Weather is enabled
  useEffect(() => {
    if (
      !flyover.isActive ||
      !flyoverEnvEnabled ||
      !canFlyover ||
      trackPoints.length === 0
    ) {
      return
    }
    let cancelled = false
    const centerLat = (bounds[0][0] + bounds[1][0]) / 2
    const centerLon = (bounds[0][1] + bounds[1][1]) / 2
    const todayIso = new Date().toISOString().slice(0, 10)
    const targetDate =
      raceDate && /^\d{4}-\d{2}-\d{2}$/.test(raceDate) ? raceDate : todayIso

    void fetchHourlyWeatherAction({
      lat: centerLat,
      lon: centerLon,
      date: targetDate,
    }).then((res) => {
      if (!cancelled && res.ok) {
        setFlyoverHourlyWeather(res.data)
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    flyover.isActive,
    flyoverEnvEnabled,
    canFlyover,
    bounds,
    raceDate,
    trackPoints.length,
  ])

  // Render live 2D atmospheric overlay (sky/horizon, stars, fog, rain, lightning) in Flyover preview
  useEffect(() => {
    const canvas = envCanvasRef.current
    if (!flyover.isActive || !canvas) return

    if (!flyover.currentEnvironment) {
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
      return
    }

    let rafId = 0
    const env = flyover.currentEnvironment

    const draw = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const w = parent.clientWidth
      const h = parent.clientHeight
      if (w > 0 && h > 0) {
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
        }
        const ctx = canvas.getContext("2d")
        if (ctx) {
          ctx.clearRect(0, 0, w, h)
          drawFlyoverEnvironmentOverlay(ctx, w, h, env, performance.now())
        }
      }
      if (
        env.rainIntensity > 0.05 ||
        env.weatherEffect === "storm" ||
        env.nightFactor > 0.35
      ) {
        rafId = window.requestAnimationFrame(draw)
      }
    }

    draw()
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [flyover.isActive, flyover.currentEnvironment, flyover.aspectRatio])

  const flyoverWaypointItems = useMemo<FlyoverWaypointItem[]>(() => {
    const items: FlyoverWaypointItem[] = []
    if (trackPoints.length > 0) {
      items.push({
        key: "start",
        name: "Start",
        defaultColor: "#d82020ff",
        defaultIcon: "flag",
      })
      items.push({
        key: "finish",
        name: "Finish",
        defaultColor: "#34e02eff",
        defaultIcon: "flag",
      })
    }
    waypoints.forEach((wp, idx) => {
      items.push({
        key: wp.id ?? `wp-${idx}`,
        name: wp.name,
        defaultColor: "#3B82F6",
        defaultIcon: "pin",
      })
    })
    return items
  }, [trackPoints.length, waypoints])

  const cancelVideoRecording = useCallback(() => {
    if (exportAbortRef.current) {
      exportAbortRef.current.abort()
      exportAbortRef.current = null
    }
    setIsRecordingVideo(false)
    setExportProgress(null)
  }, [])

  const handleCancelVideoExport = useCallback(() => {
    cancelVideoRecording()
  }, [cancelVideoRecording])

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
    if (!isFlyoverVideoSupported()) {
      setFlyoverErrorMsg(t("flyover.exportUnsupported"))
      return
    }

    flyover.pausePlayback()

    const controller = new AbortController()
    exportAbortRef.current = controller
    setIsRecordingVideo(true)
    setExportProgress(null)

    try {
      const videoMarkers: FlyoverVideoMarker[] = []
      if (trackPoints.length > 0) {
        const startStyle = flyoverWaypointStyles["start"]
        videoMarkers.push({
          id: "start",
          label: "Start",
          color: startStyle?.color ?? "#d82020",
          icon: startStyle?.icon ?? "flag",
          size: 40,
          lngLat: [trackPoints[0].lon, trackPoints[0].lat],
          distance: trackPoints[0].distance,
        })
        const lastPt = trackPoints[trackPoints.length - 1]
        const finishStyle = flyoverWaypointStyles["finish"]
        videoMarkers.push({
          id: "finish",
          label: "Finish",
          color: finishStyle?.color ?? "#34e02e",
          icon: finishStyle?.icon ?? "flag",
          size: 32,
          lngLat: [lastPt.lon, lastPt.lat],
          distance: lastPt.distance,
        })
      }
      waypoints.forEach((wp, idx) => {
        const key = wp.id || `wp-${idx}`
        const wpStyle = flyoverWaypointStyles[key]
        videoMarkers.push({
          id: key,
          label: wp.name,
          color: wpStyle?.color ?? "#3B82F6",
          icon: wpStyle?.icon ?? "pin",
          size: 32,
          lngLat: [wp.lon, wp.lat],
          distance: wp.distance,
        })
      })

      const activeRatio = flyover.aspectRatio
      const activeScope = flyover.scope

      const { blob, extension } = await exportFlyoverVideo({
        profile: flyover.profile,
        scope: activeScope,
        aspectRatio: activeRatio,
        cameraMode: flyover.cameraMode,
        speed: flyover.speed,
        lineColor: flyoverLineColor,
        labels: {
          title: flyoverTitle,
          statDistance: t("flyover.statDistance"),
          statElevation: t("flyover.statElevation"),
          statGain: t("flyover.statGain"),
          statGrade: t("flyover.statGrade"),
          statTime: t("flyover.statTime"),
          statPace: t("flyover.statPace"),
          simulatedBadge: t("flyover.statSimulatedBadge"),
        },
        markers: videoMarkers,
        showMarkers: showFlyoverMarkers,
        envOptions: {
          enabled: flyoverEnvEnabled,
          mode: flyover.envMode,
          raceDate,
          startTime: flyoverStartTime,
          cutoffHours: flyoverCutoffHours,
          hourlyWeather: flyoverHourlyWeather,
        },
        onProgress: (percent) => {
          setExportProgress(percent)
        },
        signal: controller.signal,
      })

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
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return
      }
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
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null
      }
      setIsRecordingVideo(false)
      setExportProgress(null)
    }
  }, [
    flyover,
    flyoverCutoffHours,
    flyoverEnvEnabled,
    flyoverHourlyWeather,
    flyoverLineColor,
    flyoverStartTime,
    flyoverTitle,
    flyoverWaypointStyles,
    raceDate,
    routeName,
    showFlyoverMarkers,
    t,
    trackPoints,
    waypoints,
  ])

  // Clean up active export on unmount
  useEffect(() => {
    return () => {
      if (exportAbortRef.current) {
        exportAbortRef.current.abort()
        exportAbortRef.current = null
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

          {/* Dynamic Flyover Atmosphere Canvas (sky/horizon, stars, fog, rain, lightning) */}
          {flyover.isActive && (
            <canvas
              ref={envCanvasRef}
              className="pointer-events-none absolute inset-0 z-5 h-full w-full"
            />
          )}

          {/* Pure Transparent Outlined Overlay inside 16:9 / 9:16 Flyover Frame */}
          {flyover.isActive && (
            <FlyoverViewportOverlay
              state={flyover.currentState}
              environment={flyover.currentEnvironment}
              title={flyoverTitle}
              aspectRatio={flyover.aspectRatio}
            />
          )}

          {/* Video Export Loading Overlay with Progress % */}
          {flyover.isActive && isRecordingVideo && (
            <div
              role="status"
              aria-live="polite"
              data-testid="flyover-export-overlay"
              className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/75 px-6 text-center text-white backdrop-blur-sm"
            >
              <Loader2 className="h-8 w-8 animate-spin text-white" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold">
                {exportProgress === null
                  ? t("flyover.exportPreparing")
                  : t("flyover.exportingProgress", { percent: exportProgress })}
              </p>
              <div className="mt-3 h-2 w-full max-w-56 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-[#FC4C02] transition-[width] duration-150"
                  style={{ width: `${exportProgress ?? 0}%` }}
                />
              </div>
              <button
                type="button"
                onClick={handleCancelVideoExport}
                className="mt-4 cursor-pointer rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                {t("flyover.cancelExportBtn")}
              </button>
            </div>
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
            environment={flyover.currentEnvironment}
            timelineProgress={flyover.timelineProgress}
            isPlaying={flyover.isPlaying}
            speed={flyover.speed}
            aspectRatio={flyover.aspectRatio}
            showMarkers={showFlyoverMarkers}
            isRecording={isRecordingVideo}
            canExportVideo={mounted && isFlyoverVideoSupported()}
            statusMessage={
              flyoverStatusMsg ??
              (flyover.isPreparing ? t("flyover.preparingMap") : null)
            }
            errorMessage={flyoverErrorMsg}
            lineColor={flyoverLineColor}
            waypointItems={flyoverWaypointItems}
            waypointStyles={flyoverWaypointStyles}
            envEnabled={flyoverEnvEnabled}
            envMode={flyover.envMode}
            startTime={flyoverStartTime}
            cutoffHours={flyoverCutoffHours}
            onLineColorChange={setFlyoverLineColor}
            onWaypointStyleChange={(key, style) =>
              setFlyoverWaypointStyles((prev) => ({ ...prev, [key]: style }))
            }
            onEnvEnabledChange={setFlyoverEnvEnabled}
            onEnvModeChange={flyover.setEnvMode}
            onStartTimeChange={setFlyoverStartTime}
            onCutoffHoursChange={setFlyoverCutoffHours}
            onTogglePlay={flyover.togglePlay}
            onSeek={flyover.seekProgress}
            onSpeedChange={flyover.setSpeed}
            onAspectRatioChange={flyover.setAspectRatio}
            onToggleMarkers={() => setShowFlyoverMarkers((prev) => !prev)}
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
