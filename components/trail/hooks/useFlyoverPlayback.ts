"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type {
  FlyoverEnvMode,
  HighlightRange,
  TrackPoint,
} from "@/lib/types"
import type { HourlyWeatherData } from "@/lib/weather"
import type { FlyoverFramePayload } from "../map/useMaplibreMap"
import {
  resolveFlyoverEnvironment,
  type FlyoverEnvironmentState,
} from "../map/flyover-environment"
import {
  analyzeFlyoverCameraPlan,
  buildCompletedCoords,
  buildFlyoverProfile,
  computeFlyoverDurationMs,
  computeLookAheadBearing,
  interpolateFlyoverAtDistance,
  lerpBearing,
  resolveFlyoverTimeline,
  type FlyoverProfile,
  type InterpolatedFlyoverState,
} from "../map/flyover-math"
import { trackEvent } from "@/lib/analytics/events"

export type FlyoverSpeed = 1 | 2 | 3
export type FlyoverCameraMode = "follow" | "orbit"
export type FlyoverScope = "full" | "segment"
export type FlyoverAspectRatio = "16:9" | "9:16"

interface UseFlyoverPlaybackOptions {
  trackPoints: TrackPoint[]
  highlightRange?: HighlightRange | null
  totalElevationGain?: number
  raceDate?: string
  startTime?: string
  cutoffHours?: number | null
  hourlyWeather?: HourlyWeatherData | null
  envEnabled?: boolean
  mapReady: boolean
  is3D: boolean
  setFlyoverFrame: (frame: FlyoverFramePayload) => void
  clearFlyover: (restoreIs3D: boolean) => void
  waitForMapIdle?: (timeoutMs?: number) => Promise<void>
  onFrameRendered?: (
    state: InterpolatedFlyoverState,
    environment?: FlyoverEnvironmentState
  ) => void
  onPlaybackEnded?: () => void
}

export function useFlyoverPlayback({
  trackPoints,
  highlightRange,
  totalElevationGain,
  raceDate,
  startTime,
  cutoffHours,
  hourlyWeather,
  envEnabled = false,
  mapReady,
  is3D,
  setFlyoverFrame,
  clearFlyover,
  waitForMapIdle,
  onFrameRendered,
  onPlaybackEnded,
}: UseFlyoverPlaybackOptions) {
  const [isActive, setIsActive] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isPreparing, setIsPreparing] = useState(false)
  const [speed, setSpeed] = useState<FlyoverSpeed>(1)
  const [cameraMode, setCameraMode] = useState<FlyoverCameraMode>("follow")
  const [aspectRatio, setAspectRatio] = useState<FlyoverAspectRatio>("16:9")
  const [scope, setScopeState] = useState<FlyoverScope>("full")
  const [envMode, setEnvMode] = useState<FlyoverEnvMode>("auto")
  const [timelineProgress, setTimelineProgress] = useState(0)
  const [currentState, setCurrentState] =
    useState<InterpolatedFlyoverState | null>(null)
  const [currentEnvironment, setCurrentEnvironment] =
    useState<FlyoverEnvironmentState | null>(null)

  const hasValidSegment = Boolean(
    highlightRange &&
      highlightRange.endIndex > highlightRange.startIndex &&
      highlightRange.startIndex >= 0 &&
      highlightRange.endIndex < trackPoints.length
  )

  const effectiveScope: FlyoverScope =
    scope === "segment" && hasValidSegment ? "segment" : "full"

  const profile: FlyoverProfile = useMemo(() => {
    const activePoints =
      effectiveScope === "segment" && highlightRange
        ? trackPoints.slice(
            highlightRange.startIndex,
            highlightRange.endIndex + 1
          )
        : trackPoints

    return buildFlyoverProfile(
      activePoints,
      effectiveScope === "full" ? totalElevationGain : undefined
    )
  }, [trackPoints, highlightRange, effectiveScope, totalElevationGain])

  const cameraPlan = useMemo(
    () => analyzeFlyoverCameraPlan(profile, aspectRatio, cameraMode),
    [profile, aspectRatio, cameraMode]
  )

  const progressRef = useRef(0)
  const bearingRef = useRef(0)
  const smoothedZoomRef = useRef<number | null>(null)
  const smoothedCenterRef = useRef<[number, number] | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastTimestampRef = useRef<number | null>(null)
  const lastUiSyncRef = useRef(0)
  const warmupSessionIdRef = useRef(0)
  const is3DBeforeFlyoverRef = useRef(is3D)

  const onFrameRenderedRef = useRef(onFrameRendered)
  onFrameRenderedRef.current = onFrameRendered
  const onPlaybackEndedRef = useRef(onPlaybackEnded)
  onPlaybackEndedRef.current = onPlaybackEnded

  const applyProgressFrame = useCallback(
    (progress0to1: number, dtSec: number, snapBearing = false) => {
      if (!mapReady || profile.points.length < 2 || profile.totalDistance <= 0) {
        return
      }

      const clamped = Math.max(0, Math.min(1, progress0to1))
      progressRef.current = clamped
      const timeline = resolveFlyoverTimeline(clamped)
      const sliceDist = timeline.trailProgress * profile.totalDistance
      const state = interpolateFlyoverAtDistance(profile, sliceDist)
      if (!state) return

      // Determine target 3D aerial bearing using route-specific look-ahead & turn damping
      let aerialBearing = bearingRef.current
      if (timeline.phase === "intro") {
        aerialBearing = computeLookAheadBearing(
          profile,
          0,
          cameraPlan.lookAheadMeters
        )
        bearingRef.current = aerialBearing
      } else if (timeline.phase === "outro") {
        aerialBearing = snapBearing
          ? computeLookAheadBearing(
              profile,
              profile.totalDistance,
              cameraPlan.lookAheadMeters
            )
          : bearingRef.current
      } else if (cameraMode === "follow") {
        const targetBearing = computeLookAheadBearing(
          profile,
          sliceDist,
          cameraPlan.lookAheadMeters
        )
        const bearingAlpha =
          1 - Math.exp(-Math.max(0, dtSec) * cameraPlan.bearingSmoothRate)
        aerialBearing = snapBearing
          ? targetBearing
          : lerpBearing(bearingRef.current, targetBearing, bearingAlpha)
        bearingRef.current = aerialBearing
      } else {
        aerialBearing = snapBearing
          ? computeLookAheadBearing(
              profile,
              sliceDist,
              cameraPlan.lookAheadMeters
            )
          : (bearingRef.current + dtSec * cameraPlan.orbitDegPerSec) % 360
        bearingRef.current = aerialBearing
      }

      const blend = timeline.aerialBlend
      // Exact GPX point for the orange runner dot; Gaussian-smoothed rail for the drone camera!
      const dotLngLat: [number, number] = [state.point.lon, state.point.lat]
      const overviewCenter = cameraPlan.overview.center
      const targetCenter: [number, number] = [
        overviewCenter[0] +
          (state.cameraCenter[0] - overviewCenter[0]) * blend,
        overviewCenter[1] +
          (state.cameraCenter[1] - overviewCenter[1]) * blend,
      ]

      // Frame-rate-independent exponential gimbal damping on camera position & zoom
      let cameraCenter: [number, number] = targetCenter
      if (snapBearing || !smoothedCenterRef.current || dtSec <= 0) {
        smoothedCenterRef.current = targetCenter
      } else {
        const posAlpha = 1 - Math.exp(-dtSec * 10)
        cameraCenter = [
          smoothedCenterRef.current[0] +
            (targetCenter[0] - smoothedCenterRef.current[0]) * posAlpha,
          smoothedCenterRef.current[1] +
            (targetCenter[1] - smoothedCenterRef.current[1]) * posAlpha,
        ]
        smoothedCenterRef.current = cameraCenter
      }

      // Use smoothed cameraEle so elevation-based zoom pullback never micro-jitters
      const localAltGainKm =
        Math.max(0, state.cameraEle - cameraPlan.metrics.minEle) / 1000
      const targetFlightZoom = Math.max(
        9.5,
        cameraPlan.flightBaseZoom -
          localAltGainKm * cameraPlan.elevationZoomFactor
      )
      const rawCameraZoom =
        cameraPlan.flatLayZoom +
        (targetFlightZoom - cameraPlan.flatLayZoom) * blend

      let cameraZoom = rawCameraZoom
      if (snapBearing || smoothedZoomRef.current === null || dtSec <= 0) {
        smoothedZoomRef.current = rawCameraZoom
      } else {
        const zoomAlpha = 1 - Math.exp(-dtSec * 4)
        cameraZoom =
          smoothedZoomRef.current +
          (rawCameraZoom - smoothedZoomRef.current) * zoomAlpha
        smoothedZoomRef.current = cameraZoom
      }

      const cameraPitch = cameraPlan.pitch * blend
      const cameraBearing = lerpBearing(0, aerialBearing, blend)

      const completedCoords = buildCompletedCoords(profile, state)
      const gpxStartEpochMs = profile.points[0]?.time ?? null
      const environment = envEnabled
        ? resolveFlyoverEnvironment({
            mode: envMode,
            progress: timeline.trailProgress,
            lat: state.point.lat,
            lon: state.point.lon,
            raceDate,
            startTime,
            cutoffHours,
            hasGpxTime: profile.hasRealTimestamps,
            elapsedSeconds: state.elapsedMs / 1000,
            gpxStartEpochMs,
            hourlyWeather,
            effectIntensity: blend,
          })
        : undefined

      setFlyoverFrame({
        center: cameraCenter,
        markerLngLat: dotLngLat,
        currentDistance: state.point.distance,
        bearing: cameraBearing,
        pitch: cameraPitch,
        zoom: cameraZoom,
        topPaddingRatio: 0,
        centerBlend: blend,
        completedCoords,
        environment,
      })

      // Composite video frames at full uncapped 60fps before throttling React HUD state updates
      onFrameRenderedRef.current?.(state, environment)

      const now = performance.now()
      if (
        snapBearing ||
        clamped <= 0 ||
        clamped >= 1 ||
        now - lastUiSyncRef.current >= 50
      ) {
        lastUiSyncRef.current = now
        setTimelineProgress(clamped)
        setCurrentState(state)
        setCurrentEnvironment(environment ?? null)
      }
    },
    [
      cameraMode,
      cameraPlan,
      cutoffHours,
      envEnabled,
      envMode,
      hourlyWeather,
      mapReady,
      profile,
      raceDate,
      setFlyoverFrame,
      startTime,
    ]
  )

  // Animation loop
  useEffect(() => {
    if (!isActive || !isPlaying || !mapReady || profile.totalDistance <= 0) {
      lastTimestampRef.current = null
      return
    }

    const baseDurationMs = computeFlyoverDurationMs(
      profile.totalDistance,
      effectiveScope
    )

    const tick = (now: number) => {
      const prev = lastTimestampRef.current ?? now
      const rawDtMs = Math.min(45, Math.max(0, now - prev))
      lastTimestampRef.current = now

      const progressDelta = (rawDtMs * speed) / baseDurationMs
      const nextProgress = Math.min(1, progressRef.current + progressDelta)

      applyProgressFrame(nextProgress, rawDtMs / 1000, false)

      if (nextProgress >= 1) {
        setIsPlaying(false)
        lastTimestampRef.current = null
        onPlaybackEndedRef.current?.()
        return
      }

      rafRef.current = window.requestAnimationFrame(tick)
    }

    rafRef.current = window.requestAnimationFrame(tick)

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [
    applyProgressFrame,
    effectiveScope,
    isActive,
    isPlaying,
    mapReady,
    profile.totalDistance,
    speed,
  ])

  // Immediately re-render lighting/weather when envMode, startTime, COT, or weather changes while paused
  useEffect(() => {
    if (!isActive || isPlaying || !mapReady) return
    applyProgressFrame(progressRef.current, 0, true)
  }, [applyProgressFrame, isActive, isPlaying, mapReady])

  const warmupAndAutoplay = useCallback(() => {
    const token = ++warmupSessionIdRef.current
    if (!waitForMapIdle) {
      setIsPreparing(false)
      setIsPlaying(true)
      return
    }
    setIsPlaying(false)
    setIsPreparing(true)

    // Allow React fullscreen layout + ResizeObserver + initial frame 0 jumpTo to settle before waiting on tiles
    setTimeout(() => {
      if (warmupSessionIdRef.current !== token) return
      void waitForMapIdle(4500).then(() => {
        if (warmupSessionIdRef.current !== token) return
        setIsPreparing(false)
        lastTimestampRef.current = null
        setIsPlaying(true)
      })
    }, 80)
  }, [waitForMapIdle])

  const startFlyover = useCallback(
    (requestedScope?: FlyoverScope, source = "map_controls") => {
      if (trackPoints.length < 2) return
      is3DBeforeFlyoverRef.current = is3D
      const nextScope: FlyoverScope =
        requestedScope ?? (hasValidSegment ? "segment" : "full")
      setScopeState(nextScope)
      progressRef.current = 0
      lastTimestampRef.current = null
      lastUiSyncRef.current = 0
      setTimelineProgress(0)
      setIsActive(true)
      warmupAndAutoplay()

      trackEvent("flyover_started", {
        source,
        scope: nextScope === "segment" && hasValidSegment ? "segment" : "full",
        hasTimestamps: profile.hasRealTimestamps,
        pointCount: trackPoints.length,
      })
    },
    [
      hasValidSegment,
      is3D,
      profile.hasRealTimestamps,
      trackPoints.length,
      warmupAndAutoplay,
    ]
  )

  // Snap initial camera frame right when Flyover activates, scope changes, or aspect ratio toggles
  useEffect(() => {
    if (!isActive || !mapReady) return
    applyProgressFrame(progressRef.current, 0, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, effectiveScope, aspectRatio, mapReady])

  const stopFlyover = useCallback(() => {
    warmupSessionIdRef.current++
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    setIsPreparing(false)
    setIsPlaying(false)
    setIsActive(false)
    setTimelineProgress(0)
    setCurrentState(null)
    setCurrentEnvironment(null)
    progressRef.current = 0
    smoothedZoomRef.current = null
    smoothedCenterRef.current = null
    lastTimestampRef.current = null
    clearFlyover(is3DBeforeFlyoverRef.current)
  }, [clearFlyover])

  const togglePlay = useCallback(() => {
    if (!isActive) return
    warmupSessionIdRef.current++
    setIsPreparing(false)
    if (progressRef.current >= 1) {
      progressRef.current = 0
      applyProgressFrame(0, 0, true)
      setIsPlaying(true)
      return
    }
    setIsPlaying((prev) => !prev)
  }, [applyProgressFrame, isActive])

  const seekProgress = useCallback(
    (progress0to1: number) => {
      if (!isActive) return
      warmupSessionIdRef.current++
      setIsPreparing(false)
      applyProgressFrame(progress0to1, 0.1, false)
    },
    [applyProgressFrame, isActive]
  )

  const snapToStartAndPause = useCallback(() => {
    if (!isActive) return
    warmupSessionIdRef.current++
    setIsPreparing(false)
    setIsPlaying(false)
    progressRef.current = 0
    lastTimestampRef.current = null
    applyProgressFrame(0, 0, true)
  }, [applyProgressFrame, isActive])

  const restartAndPlay = useCallback(() => {
    if (!isActive) return
    warmupSessionIdRef.current++
    setIsPreparing(false)
    progressRef.current = 0
    lastTimestampRef.current = null
    applyProgressFrame(0, 0, true)
    setIsPlaying(true)
  }, [applyProgressFrame, isActive])

  const setScope = useCallback(
    (nextScope: FlyoverScope) => {
      setScopeState(nextScope)
      progressRef.current = 0
      lastTimestampRef.current = null
      lastUiSyncRef.current = 0
      setTimelineProgress(0)
      warmupAndAutoplay()
    },
    [warmupAndAutoplay]
  )

  return {
    isActive,
    isPlaying,
    isPreparing,
    speed,
    setSpeed,
    cameraMode,
    setCameraMode,
    aspectRatio,
    setAspectRatio,
    envMode,
    setEnvMode,
    scope: effectiveScope,
    setScope,
    hasValidSegment,
    profile,
    timelineProgress,
    currentState,
    currentEnvironment,
    startFlyover,
    stopFlyover,
    togglePlay,
    seekProgress,
    snapToStartAndPause,
    restartAndPlay,
  }
}
