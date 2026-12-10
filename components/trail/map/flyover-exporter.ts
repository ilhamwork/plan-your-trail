"use client"

import type { FlyoverEnvMode } from "@/lib/types"
import type { HourlyWeatherData } from "@/lib/weather"
import type {
  FlyoverAspectRatio,
  FlyoverCameraMode,
  FlyoverScope,
  FlyoverSpeed,
} from "../hooks/useFlyoverPlayback"
import {
  resolveFlyoverEnvironment,
  type FlyoverEnvironmentState,
} from "./flyover-environment"
import {
  analyzeFlyoverCameraPlan,
  buildCompletedCoords,
  computeFlyoverDurationMs,
  computeLookAheadBearing,
  interpolateFlyoverAtDistance,
  lerpBearing,
  resolveFlyoverTimeline,
  type FlyoverProfile,
  type InterpolatedFlyoverState,
} from "./flyover-math"
import {
  FlyoverRecorderError,
  isFlyoverVideoSupported,
  startFlyoverRecorder,
  type FlyoverOverlayLabels,
  type FlyoverRecorderSession,
  type FlyoverVideoMarker,
} from "./flyover-recorder"
import {
  ATTRIBUTIONS,
  FLYOVER_DEFAULT_LINE_COLOR,
  TILE_URLS,
} from "./map-constants"

export interface ExportFlyoverVideoOptions {
  profile: FlyoverProfile
  scope?: FlyoverScope
  aspectRatio: FlyoverAspectRatio
  cameraMode: FlyoverCameraMode
  speed: FlyoverSpeed
  lineColor: string
  labels: FlyoverOverlayLabels
  markers: FlyoverVideoMarker[]
  showMarkers: boolean
  envOptions: {
    enabled: boolean
    mode: FlyoverEnvMode
    raceDate?: string
    startTime: string
    cutoffHours?: number | null
    hourlyWeather?: HourlyWeatherData | null
  }
  onProgress?: (percent: number) => void
  signal?: AbortSignal
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException("Flyover export cancelled", "AbortError")
  }
}

/**
 * Exports a Flyover video offscreen at fixed native resolution (1280x720 for 16:9,
 * 720x1280 for 9:16) without playing back the visible on-screen map.
 */
export async function exportFlyoverVideo(
  options: ExportFlyoverVideoOptions
): Promise<{ blob: Blob; extension: "mp4" | "webm"; mimeType: string }> {
  const {
    profile,
    scope = "full",
    aspectRatio,
    cameraMode,
    speed,
    lineColor,
    labels,
    markers,
    showMarkers,
    envOptions,
    onProgress,
    signal,
  } = options

  if (!isFlyoverVideoSupported()) {
    throw new FlyoverRecorderError(
      "UNSUPPORTED",
      "Canvas captureStream or MediaRecorder is not supported"
    )
  }

  throwIfAborted(signal)

  const outW = aspectRatio === "9:16" ? 720 : 1280
  const outH = aspectRatio === "9:16" ? 1280 : 720

  const container = document.createElement("div")
  container.style.position = "fixed"
  container.style.top = "0"
  container.style.left = "0"
  container.style.width = `${outW}px`
  container.style.height = `${outH}px`
  container.style.opacity = "0.001"
  container.style.pointerEvents = "none"
  container.style.zIndex = "-1"
  document.body.appendChild(container)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let map: any = null
  let recorder: FlyoverRecorderSession | null = null

  try {
    const maplibreglModule = await import("maplibre-gl")
    const maplibregl = maplibreglModule.default || maplibreglModule
    throwIfAborted(signal)

    const cameraPlan = analyzeFlyoverCameraPlan(
      profile,
      aspectRatio,
      cameraMode,
      { width: outW, height: outH }
    )

    const activeColor = lineColor || FLYOVER_DEFAULT_LINE_COLOR

    map = new maplibregl.Map({
      container,
      pixelRatio: 1,
      interactive: false,
      attributionControl: false,
      maxPitch: 85,
      pitch: 0,
      bearing: 0,
      zoom: cameraPlan.flatLayZoom,
      center: cameraPlan.overview.center,
      canvasContextAttributes: {
        preserveDrawingBuffer: true,
      },
      style: {
        version: 8,
        sources: {
          satellite: {
            type: "raster",
            tiles: [TILE_URLS.satellite],
            tileSize: 256,
            maxzoom: 18,
            attribution: ATTRIBUTIONS.satellite,
          },
          terrain: {
            type: "raster-dem",
            tiles: [TILE_URLS.terrainDem],
            tileSize: 256,
            maxzoom: 10,
            encoding: "terrarium",
          },
        },
        layers: [
          {
            id: "map-background",
            type: "background",
            paint: { "background-color": "#091820" },
          },
          {
            id: "satellite",
            type: "raster",
            source: "satellite",
            layout: { visibility: "visible" },
          },
        ],
        terrain: { source: "terrain", exaggeration: 1.5 },
      },
    })

    await new Promise<void>((resolve, reject) => {
      const onAbort = () => reject(new DOMException("Aborted", "AbortError"))
      signal?.addEventListener("abort", onAbort, { once: true })
      map.once("load", () => {
        signal?.removeEventListener("abort", onAbort)
        resolve()
      })
      map.once("error", () => {
        signal?.removeEventListener("abort", onAbort)
        resolve()
      })
    })

    throwIfAborted(signal)

    map.addSource("flyover-progress", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: [] },
      },
    })

    map.addLayer({
      id: "flyover-progress-line",
      type: "line",
      source: "flyover-progress",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": activeColor,
        "line-width": 5,
        "line-opacity": 1,
      },
    })

    map.addSource("flyover-head", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    })

    map.addLayer({
      id: "flyover-head-glow",
      type: "circle",
      source: "flyover-head",
      paint: {
        "circle-radius": 15,
        "circle-color": activeColor,
        "circle-opacity": 0.32,
        "circle-pitch-alignment": "viewport",
      },
    })

    map.addLayer({
      id: "flyover-head-dot",
      type: "circle",
      source: "flyover-head",
      paint: {
        "circle-radius": 8,
        "circle-color": activeColor,
        "circle-stroke-width": 3,
        "circle-stroke-color": "#FFFFFF",
        "circle-pitch-alignment": "viewport",
      },
    })

    const gpxStartEpochMs = profile.points[0]?.time ?? null

    const applyMapFrame = (
      progress0to1: number,
      bearingState: { current: number },
      dtSec: number,
      snapBearing: boolean
    ): {
      state: InterpolatedFlyoverState
      environment?: FlyoverEnvironmentState
    } | null => {
      const clamped = Math.max(0, Math.min(1, progress0to1))
      const timeline = resolveFlyoverTimeline(clamped)
      const sliceDist = timeline.trailProgress * profile.totalDistance
      const state = interpolateFlyoverAtDistance(profile, sliceDist)
      if (!state) return null

      let aerialBearing = bearingState.current
      if (timeline.phase === "intro") {
        aerialBearing = computeLookAheadBearing(
          profile,
          0,
          cameraPlan.lookAheadMeters
        )
        bearingState.current = aerialBearing
      } else if (timeline.phase === "outro") {
        aerialBearing = snapBearing
          ? computeLookAheadBearing(
              profile,
              profile.totalDistance,
              cameraPlan.lookAheadMeters
            )
          : bearingState.current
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
          : lerpBearing(bearingState.current, targetBearing, bearingAlpha)
        bearingState.current = aerialBearing
      } else {
        aerialBearing = snapBearing
          ? computeLookAheadBearing(
              profile,
              sliceDist,
              cameraPlan.lookAheadMeters
            )
          : (bearingState.current + dtSec * cameraPlan.orbitDegPerSec) % 360
        bearingState.current = aerialBearing
      }

      const blend = timeline.aerialBlend
      const overviewCenter = cameraPlan.overview.center
      const cameraCenter: [number, number] = [
        overviewCenter[0] + (state.cameraCenter[0] - overviewCenter[0]) * blend,
        overviewCenter[1] + (state.cameraCenter[1] - overviewCenter[1]) * blend,
      ]

      const localAltGainKm =
        Math.max(0, state.cameraEle - cameraPlan.metrics.minEle) / 1000
      const targetFlightZoom = Math.max(
        7.8,
        cameraPlan.flightBaseZoom -
          localAltGainKm * cameraPlan.elevationZoomFactor
      )
      const cameraZoom =
        cameraPlan.flatLayZoom +
        (targetFlightZoom - cameraPlan.flatLayZoom) * blend
      const cameraPitch = cameraPlan.pitch * blend
      const cameraBearing = lerpBearing(0, aerialBearing, blend)

      const completedCoords = buildCompletedCoords(profile, state)
      const environment = envOptions.enabled
        ? resolveFlyoverEnvironment({
            mode: envOptions.mode,
            progress: timeline.trailProgress,
            lat: state.point.lat,
            lon: state.point.lon,
            raceDate: envOptions.raceDate,
            startTime: envOptions.startTime,
            cutoffHours: envOptions.cutoffHours,
            hasGpxTime: profile.hasRealTimestamps,
            elapsedSeconds: state.elapsedMs / 1000,
            gpxStartEpochMs,
            hourlyWeather: envOptions.hourlyWeather,
            effectIntensity: blend,
          })
        : undefined

      const progressSource = map.getSource("flyover-progress")
      if (progressSource && completedCoords.length >= 2) {
        progressSource.setData({
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: completedCoords },
        })
      }

      const headSource = map.getSource("flyover-head")
      if (headSource) {
        headSource.setData({
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: {},
              geometry: {
                type: "Point",
                coordinates: [state.point.lon, state.point.lat],
              },
            },
          ],
        })
      }

      if (environment) {
        if (map.getLayer("satellite")) {
          map.setPaintProperty(
            "satellite",
            "raster-brightness-max",
            environment.rasterBrightnessMax
          )
          map.setPaintProperty(
            "satellite",
            "raster-saturation",
            environment.rasterSaturation
          )
        }
        try {
          map.setLight?.(environment.lightConfig)
          map.setSky?.(
            environment.skyOpacity > 0.02 ? environment.skyConfig : undefined
          )
        } catch {
          // Ignore if unsupported
        }
      }

      map.jumpTo({
        center: cameraCenter,
        zoom: cameraZoom,
        pitch: cameraPitch,
        bearing: cameraBearing,
      })

      return { state, environment }
    }

    const bearingState = { current: 0 }
    const initialFrame = applyMapFrame(0, bearingState, 0, true)

    // Wait for initial satellite + DEM tiles to settle before recording
    await new Promise<void>((resolve) => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        resolve()
      }
      const timer = setTimeout(done, 4500)
      map.once("idle", () => {
        clearTimeout(timer)
        done()
      })
    })

    throwIfAborted(signal)

    recorder = await startFlyoverRecorder(
      map.getCanvas(),
      labels,
      aspectRatio,
      initialFrame?.state ?? null,
      {
        enabled: showMarkers,
        markers,
        projectLngLat: (lngLat) => {
          try {
            const pt = map.project(lngLat)
            return { x: pt.x, y: pt.y }
          } catch {
            return null
          }
        },
      },
      initialFrame?.environment ?? null
    )

    onProgress?.(0)

    const durationMs =
      computeFlyoverDurationMs(profile.totalDistance, scope) / speed

    await new Promise<void>((resolve, reject) => {
      let startTs: number | null = null
      let lastTs: number | null = null
      let rafId = 0

      const onAbort = () => {
        window.cancelAnimationFrame(rafId)
        reject(new DOMException("Aborted", "AbortError"))
      }
      signal?.addEventListener("abort", onAbort, { once: true })

      const step = (ts: number) => {
        if (signal?.aborted) {
          signal.removeEventListener("abort", onAbort)
          reject(new DOMException("Aborted", "AbortError"))
          return
        }

        if (startTs === null) startTs = ts
        const dtSec = lastTs === null ? 0 : Math.min(0.1, (ts - lastTs) / 1000)
        lastTs = ts

        const elapsed = ts - startTs
        const progress = Math.min(1, elapsed / durationMs)
        const frame = applyMapFrame(progress, bearingState, dtSec, false)
        if (frame && recorder) {
          recorder.renderFrame(frame.state, frame.environment)
        }
        onProgress?.(Math.min(100, Math.round(progress * 100)))

        if (progress >= 1) {
          signal?.removeEventListener("abort", onAbort)
          resolve()
          return
        }
        rafId = window.requestAnimationFrame(step)
      }

      rafId = window.requestAnimationFrame(step)
    })

    throwIfAborted(signal)
    const activeRecorder = recorder
    recorder = null
    return await activeRecorder.finish()
  } finally {
    if (recorder) {
      recorder.cancel()
    }
    if (map) {
      try {
        map.remove()
      } catch {
        // Ignore cleanup errors
      }
    }
    container.remove()
  }
}
