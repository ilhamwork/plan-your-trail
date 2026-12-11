"use client"

import { useEffect, useRef, useState, useCallback, RefObject } from "react"
import type {
  TrackPoint,
  Waypoint,
  HighlightRange,
  WaypointIconType,
  FlyoverWaypointStyle,
} from "@/lib/types"
import type { FlyoverEnvironmentState } from "./flyover-environment"
import { escapeHtml } from "@/lib/html"
import { formatKmLabel, formatElevation } from "@/lib/format"
import { getGradientHexColor } from "@/lib/terrain-colors"
import { createMarkerSvg3D } from "./markers"
import {
  TILE_URLS,
  ATTRIBUTIONS,
  ROUTE_LINE_COLORS,
  FLYOVER_DEFAULT_LINE_COLOR,
} from "./map-constants"

export interface FlyoverFramePayload {
  center: [number, number]
  /** Optional runner head marker position (defaults to `center` when omitted) */
  markerLngLat?: [number, number]
  /** Absolute route distance (meters) of the runner dot for progressive marker reveal */
  currentDistance?: number
  bearing: number
  pitch: number
  zoom: number
  topPaddingRatio?: number
  /** 0 = camera centered on overall route (flat-lay), 1 = camera locked on the runner dot */
  centerBlend?: number
  completedCoords: [number, number, number][]
  /** Dynamic solar + weather lighting state for Flyover */
  environment?: FlyoverEnvironmentState
}

interface RouteMarkerEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  marker: any
  key: string
  defaultColor: string
  defaultIcon: WaypointIconType
  size: number
  el: HTMLDivElement
  inner: HTMLDivElement
  labelEl: HTMLSpanElement
  svgWrap: HTMLDivElement
  distance: number
  revealed: boolean
}

interface UseMaplibreMapOptions {
  containerRef: RefObject<HTMLDivElement | null>
  is3D?: boolean
  active?: boolean
  trackPoints: TrackPoint[]
  waypoints: Waypoint[]
  bounds: [[number, number], [number, number]]
  isSatellite: boolean
  isDark?: boolean
  hoveredPoint?: TrackPoint | null
  highlightRange?: HighlightRange | null
  useGradientHighlight?: boolean
  showMarkers?: boolean
  flyoverLineColor?: string
  flyoverWaypointStyles?: Record<string, FlyoverWaypointStyle>
}

export function useMaplibreMap({
  containerRef,
  is3D = false,
  active = true,
  trackPoints,
  waypoints,
  bounds,
  isSatellite,
  isDark = false,
  hoveredPoint,
  highlightRange,
  useGradientHighlight = false,
  showMarkers = true,
  flyoverLineColor = FLYOVER_DEFAULT_LINE_COLOR,
  flyoverWaypointStyles,
}: UseMaplibreMapOptions) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const maplibreMapRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const maplibreHoverMarkerRef = useRef<any>(null)
  const routeMarkersRef = useRef<RouteMarkerEntry[]>([])
  const isFlyoverModeRef = useRef(false)
  const flyoverCurrentDistRef = useRef(0)
  const showMarkersRef = useRef(showMarkers)
  showMarkersRef.current = showMarkers
  const flyoverLineColorRef = useRef(flyoverLineColor)
  flyoverLineColorRef.current = flyoverLineColor
  const flyoverWaypointStylesRef = useRef(flyoverWaypointStyles)
  flyoverWaypointStylesRef.current = flyoverWaypointStyles
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const maplibreModuleRef = useRef<any>(null)
  const [maplibreReady, setMaplibreReady] = useState(false)

  const pointsRef = useRef(trackPoints)
  pointsRef.current = trackPoints

  const initialIs3DRef = useRef(is3D)
  initialIs3DRef.current = is3D
  const prevIs3DRef = useRef(is3D)
  const initialSatelliteRef = useRef(isSatellite)
  initialSatelliteRef.current = isSatellite
  const initialDarkRef = useRef(isDark)
  initialDarkRef.current = isDark

  // Initialize MapLibre map (supports both 2D and 3D with 360° rotation)
  useEffect(() => {
    if (!active || !containerRef.current) return

    let cancelled = false
    let resizeObserver: ResizeObserver | null = null

    import("maplibre-gl").then((maplibregl) => {
      if (cancelled || !containerRef.current) return

      const startIn3D = initialIs3DRef.current
      const startInSatellite = initialSatelliteRef.current
      const startInDark = initialDarkRef.current

      const map = new maplibregl.Map({
        container: containerRef.current!,
        style: {
          version: 8 as const,
          sources: {
            osm: {
              type: "raster" as const,
              tiles: [TILE_URLS.osm3D],
              tileSize: 256,
              maxzoom: 19,
              attribution: ATTRIBUTIONS.osm,
            },
            satellite: {
              type: "raster" as const,
              tiles: [TILE_URLS.satellite],
              tileSize: 256,
              maxzoom: 18,
              attribution: ATTRIBUTIONS.satellite,
            },
            terrain: {
              type: "raster-dem" as const,
              tiles: [TILE_URLS.terrainDem],
              tileSize: 256,
              // Cap at z=10 (~150m grid, ~40km per tile) so slow S3 DEM tiles load in 1-2 tiles
              // covering even far-horizon tilted corners with zero mid-flight aborts or black holes
              maxzoom: 10,
              encoding: "terrarium",
            },
          },
          layers: [
            {
              id: "map-background",
              type: "background" as const,
              paint: {
                "background-color":
                  startInSatellite || startInDark ? "#091820" : "#eae8e1",
              },
            },
            {
              id: "osm",
              type: "raster" as const,
              source: "osm",
              layout: {
                visibility: !startInSatellite ? "visible" : "none",
              },
              paint: {
                "raster-brightness-max": startInDark ? 0.58 : 1,
                "raster-saturation": startInDark ? -0.25 : 0,
                "raster-contrast": startInDark ? 0.15 : 0,
              },
            },
            {
              id: "terrain-hillshade",
              type: "hillshade" as const,
              source: "terrain",
              layout: {
                visibility: !startInSatellite && startInDark ? "visible" : "none",
              },
              paint: {
                "hillshade-shadow-color": "#000000",
                "hillshade-highlight-color": "#94a3b8",
                "hillshade-accent-color": "#1e293b",
                "hillshade-exaggeration": 0.45,
              },
            },
            {
              id: "satellite",
              type: "raster" as const,
              source: "satellite",
              layout: { visibility: startInSatellite ? "visible" : "none" },
            },
          ],
          terrain: startIn3D
            ? { source: "terrain", exaggeration: 1.5 }
            : undefined,
        },
        bounds: [
          [bounds[0][1], bounds[0][0]],
          [bounds[1][1], bounds[1][0]],
        ],
        fitBoundsOptions: {
          padding: 50,
          pitch: startIn3D ? 60 : 0,
          bearing: startIn3D ? -20 : 0,
        },
        pitch: startIn3D ? 60 : 0,
        bearing: startIn3D ? -20 : 0,
        maxPitch: startIn3D ? 85 : 0,
        dragRotate: true,
        attributionControl: false,
        canvasContextAttributes: {
          preserveDrawingBuffer: true,
        },
      })

      map.addControl(
        new maplibregl.NavigationControl({ visualizePitch: true }),
        "top-left"
      )
      map.addControl(new maplibregl.ScaleControl(), "top-left")

      let overlaysInitialized = false
      const initOverlays = () => {
        if (cancelled || overlaysInitialized) return
        if (!map.getLayer("osm")) return
        overlaysInitialized = true

        if (trackPoints.length > 0) {
          map.addSource("route", {
            type: "geojson",
            data: {
              type: "Feature" as const,
              properties: {},
              geometry: {
                type: "LineString" as const,
                coordinates: trackPoints.map((p) => [p.lon, p.lat, p.ele]),
              },
            },
          })

          map.addLayer({
            id: "route-line-casing",
            type: "line",
            source: "route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: {
              "line-color":
                startInSatellite || startInDark ? "#091820" : "#FFFFFF",
              "line-width": 7,
              "line-opacity": 0.85,
            },
          })

          map.addLayer({
            id: "route-line",
            type: "line",
            source: "route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: {
              "line-color": startInSatellite
                ? ROUTE_LINE_COLORS.satellite
                : startInDark
                  ? ROUTE_LINE_COLORS.dark
                  : ROUTE_LINE_COLORS.default,
              "line-width": 4,
              "line-opacity": 0.9,
            },
          })

          // Progressive trail layer (solid orange without outer stroke) + WebGL runner dot so video export captures it
          map.addSource("flyover-progress", {
            type: "geojson",
            data: {
              type: "Feature" as const,
              properties: {},
              geometry: {
                type: "LineString" as const,
                coordinates: [],
              },
            },
          })

          map.addLayer({
            id: "flyover-progress-line",
            type: "line",
            source: "flyover-progress",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: {
              "line-color": "#FC4C02",
              "line-width": 5,
              "line-opacity": 1,
            },
          })

          map.addSource("flyover-head", {
            type: "geojson",
            data: {
              type: "FeatureCollection" as const,
              features: [],
            },
          })

          map.addLayer({
            id: "flyover-head-glow",
            type: "circle",
            source: "flyover-head",
            paint: {
              "circle-radius": 15,
              "circle-color": "#FC4C02",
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
              "circle-color": "#FC4C02",
              "circle-stroke-width": 3,
              "circle-stroke-color": "#FFFFFF",
              "circle-pitch-alignment": "viewport",
            },
          })

          routeMarkersRef.current = []

          const registerMarker = (
            key: string,
            lngLat: [number, number],
            label: string,
            defaultColor: string,
            size: number,
            defaultIcon: WaypointIconType,
            popupHtml: string,
            distance: number
          ) => {
            const el = document.createElement("div")
            el.style.cursor = "pointer"

            // Animate inner wrapper so MapLibre's positioning transform on `el` is never overwritten
            const inner = document.createElement("div")
            inner.style.display = "flex"
            inner.style.flexDirection = "column"
            inner.style.alignItems = "center"
            inner.style.transformOrigin = "bottom center"

            const labelEl = document.createElement("span")
            labelEl.textContent = label
            labelEl.style.display = "none"
            labelEl.style.marginBottom = "2px"
            labelEl.style.maxWidth = "140px"
            labelEl.style.overflow = "hidden"
            labelEl.style.textOverflow = "ellipsis"
            labelEl.style.whiteSpace = "nowrap"
            labelEl.style.fontSize = "11px"
            labelEl.style.fontWeight = "800"
            labelEl.style.lineHeight = "1.15"
            labelEl.style.color = "#FFFFFF"
            labelEl.style.paintOrder = "stroke fill"
            labelEl.style.webkitTextStroke = "2.5px rgba(0, 0, 0, 0.92)"
            labelEl.style.pointerEvents = "none"

            const svgWrap = document.createElement("div")
            svgWrap.innerHTML = createMarkerSvg3D(defaultColor, size, defaultIcon)

            inner.appendChild(labelEl)
            inner.appendChild(svgWrap)
            el.appendChild(inner)

            const popup = new maplibregl.Popup({
              offset: [0, -20],
              closeButton: false,
            })
              .setLngLat(lngLat)
              .setHTML(popupHtml)

            const marker = new maplibregl.Marker({
              element: el,
              anchor: "bottom",
            })
              .setLngLat(lngLat)
              .setPopup(popup)
              .addTo(map)

            el.addEventListener("mouseenter", () => {
              if (!popup.isOpen()) popup.addTo(map)
            })
            el.addEventListener("mouseleave", () => {
              if (popup.isOpen()) popup.remove()
            })

            routeMarkersRef.current.push({
              marker,
              key,
              defaultColor,
              defaultIcon,
              size,
              el,
              inner,
              labelEl,
              svgWrap,
              distance,
              revealed: false,
            })
          }

          // Start marker
          registerMarker(
            "start",
            [trackPoints[0].lon, trackPoints[0].lat],
            "Start",
            "#d82020ff",
            40,
            "flag",
            `<strong>Start</strong><br/>${formatKmLabel(trackPoints[0].distance)} · ${formatElevation(trackPoints[0].ele)}`,
            trackPoints[0].distance
          )

          // Finish marker
          const last = trackPoints[trackPoints.length - 1]
          registerMarker(
            "finish",
            [last.lon, last.lat],
            "Finish",
            "#34e02eff",
            32,
            "flag",
            `<strong>Finish</strong><br/>${formatKmLabel(last.distance)} · ${formatElevation(last.ele)}`,
            last.distance
          )

          // Waypoint markers
          waypoints.forEach((wp, wpIdx) => {
            const wpKey = wp.id ?? `wp-${wpIdx}`
            registerMarker(
              wpKey,
              [wp.lon, wp.lat],
              wp.name,
              "#3B82F6",
              32,
              "pin",
              `<strong>${escapeHtml(wp.name)}</strong><br/>${formatKmLabel(wp.distance)} · ${formatElevation(wp.ele)}`,
              wp.distance
            )
          })
        }

        setMaplibreReady(true)
      }

      // Initialize route, markers & ready state immediately once style JSON parses
      // so slow/throttled third-party raster tiles never block route rendering or controls
      map.on("style.load", initOverlays)
      map.on("load", initOverlays)
      if (map.isStyleLoaded()) {
        initOverlays()
      }

      maplibreMapRef.current = map
      maplibreModuleRef.current = maplibregl

      if (typeof ResizeObserver !== "undefined" && containerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (!cancelled && maplibreMapRef.current) {
            maplibreMapRef.current.resize()
          }
        })
        resizeObserver.observe(containerRef.current)
      }
    })

    return () => {
      cancelled = true
      if (resizeObserver) {
        resizeObserver.disconnect()
        resizeObserver = null
      }
      if (maplibreMapRef.current) {
        maplibreMapRef.current.remove()
        maplibreMapRef.current = null
      }
      maplibreModuleRef.current = null
      maplibreHoverMarkerRef.current = null
      routeMarkersRef.current = []
      setMaplibreReady(false)
    }
  }, [active, trackPoints, waypoints, bounds, containerRef])

  // Handle 2D <-> 3D transition smoothly without destroying map
  useEffect(() => {
    const map = maplibreMapRef.current
    if (!map || !maplibreReady) return
    if (prevIs3DRef.current === is3D) return
    prevIs3DRef.current = is3D

    if (is3D) {
      map.setMaxPitch(85)
      if (map.touchPitch) map.touchPitch.enable()
      map.setTerrain({ source: "terrain", exaggeration: 1.5 })
      map.easeTo({
        pitch: 60,
        bearing: map.getBearing() === 0 ? -20 : map.getBearing(),
        duration: 800,
      })
    } else {
      if (map.touchPitch) map.touchPitch.disable()
      map.setTerrain(null)
      map.easeTo({
        pitch: 0,
        duration: 800,
      })
      const timer = setTimeout(() => {
        if (!prevIs3DRef.current && maplibreMapRef.current) {
          maplibreMapRef.current.setMaxPitch(0)
        }
      }, 850)
      return () => clearTimeout(timer)
    }
  }, [is3D, maplibreReady])

  // Toggle satellite & dark basemap layers
  useEffect(() => {
    const map = maplibreMapRef.current
    if (!map || !maplibreReady) return

    if (map.getLayer("map-background")) {
      map.setPaintProperty(
        "map-background",
        "background-color",
        isSatellite || isDark ? "#091820" : "#eae8e1"
      )
    }
    if (map.getLayer("osm")) {
      map.setLayoutProperty(
        "osm",
        "visibility",
        !isSatellite ? "visible" : "none"
      )
      map.setPaintProperty(
        "osm",
        "raster-brightness-max",
        isDark ? 0.58 : 1
      )
      map.setPaintProperty(
        "osm",
        "raster-saturation",
        isDark ? -0.25 : 0
      )
      map.setPaintProperty(
        "osm",
        "raster-contrast",
        isDark ? 0.15 : 0
      )
    }
    if (map.getLayer("terrain-hillshade")) {
      map.setLayoutProperty(
        "terrain-hillshade",
        "visibility",
        !isSatellite && isDark ? "visible" : "none"
      )
    }
    if (map.getLayer("satellite")) {
      map.setLayoutProperty(
        "satellite",
        "visibility",
        isSatellite ? "visible" : "none"
      )
    }
    if (map.getLayer("route-line-casing")) {
      map.setPaintProperty(
        "route-line-casing",
        "line-color",
        isSatellite || isDark ? "#091820" : "#FFFFFF"
      )
    }
    if (map.getLayer("route-line")) {
      map.setPaintProperty(
        "route-line",
        "line-color",
        isSatellite
          ? ROUTE_LINE_COLORS.satellite
          : isDark
            ? ROUTE_LINE_COLORS.dark
            : ROUTE_LINE_COLORS.default
      )
    }
  }, [isSatellite, isDark, maplibreReady])

  // Toggle visibility of Start/Finish/Waypoint route markers
  useEffect(() => {
    if (!maplibreReady) return
    for (const entry of routeMarkersRef.current) {
      if (!showMarkers) {
        entry.el.style.display = "none"
      } else if (isFlyoverModeRef.current) {
        entry.el.style.display =
          flyoverCurrentDistRef.current >= entry.distance ? "" : "none"
      } else {
        entry.el.style.display = ""
      }
    }
  }, [showMarkers, maplibreReady])

  // Hover marker
  useEffect(() => {
    const map = maplibreMapRef.current
    const ml = maplibreModuleRef.current
    if (!map || !maplibreReady || !ml) return

    if (maplibreHoverMarkerRef.current) {
      maplibreHoverMarkerRef.current.remove()
      maplibreHoverMarkerRef.current = null
    }

    if (hoveredPoint) {
      const el = document.createElement("div")
      el.className = "hover-marker"
      el.style.width = "16px"
      el.style.height = "16px"
      el.style.backgroundColor = "#d82020ff"
      el.style.border = "3px solid white"
      el.style.borderRadius = "50%"
      el.style.boxShadow = "0 0 10px rgba(0,0,0,0.5)"

      const marker = new ml.Marker({ element: el })
        .setLngLat([hoveredPoint.lon, hoveredPoint.lat])
        .setPopup(
          new ml.Popup({
            offset: [0, -10],
            closeButton: false,
            className: "hover-tooltip",
          }).setHTML(
            `<div>
              ${formatKmLabel(hoveredPoint.distance)} · ${formatElevation(hoveredPoint.ele)} · ${hoveredPoint.gradient.toFixed(0)}%
            </div>`
          )
        )
        .addTo(map)

      marker.togglePopup()
      maplibreHoverMarkerRef.current = marker
    }
  }, [hoveredPoint, maplibreReady])

  // Segment highlight (keeps full route viewport without zooming in)
  useEffect(() => {
    const map = maplibreMapRef.current
    if (!map || !maplibreReady) return

    if (map.getLayer("segment-highlight")) {
      map.removeLayer("segment-highlight")
    }
    if (map.getLayer("segment-highlight-casing")) {
      map.removeLayer("segment-highlight-casing")
    }
    if (map.getSource("segment-highlight")) {
      map.removeSource("segment-highlight")
    }

    if (highlightRange) {
      const segPoints = pointsRef.current.slice(
        highlightRange.startIndex,
        highlightRange.endIndex + 1
      )
      if (segPoints.length < 2) return

      // For Pro users, color the highlighted segment line by its gradient zone
      let highlightColor = "#3B82F6"
      if (useGradientHighlight) {
        const startPt = segPoints[0]
        const endPt = segPoints[segPoints.length - 1]
        const dist = endPt.distance - startPt.distance
        const avgGrad = dist > 0 ? ((endPt.ele - startPt.ele) / dist) * 100 : 0
        highlightColor = getGradientHexColor(avgGrad)
      }

      map.addSource("segment-highlight", {
        type: "geojson",
        data: {
          type: "Feature" as const,
          properties: {},
          geometry: {
            type: "LineString" as const,
            coordinates: segPoints.map((p) => [p.lon, p.lat, p.ele]),
          },
        },
      })

      map.addLayer({
        id: "segment-highlight-casing",
        type: "line",
        source: "segment-highlight",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#FFFFFF",
          "line-width": 11,
          "line-opacity": 0.9,
        },
      })

      map.addLayer({
        id: "segment-highlight",
        type: "line",
        source: "segment-highlight",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": highlightColor,
          "line-width": 7.5,
          "line-opacity": 0.95,
        },
      })
    }
  }, [highlightRange, maplibreReady, useGradientHighlight])

  // Live-update Flyover-only line color & waypoint icons/colors while Flyover is active (even when paused)
  useEffect(() => {
    const map = maplibreMapRef.current
    if (!map || !maplibreReady || !isFlyoverModeRef.current) return

    const activeLineColor = flyoverLineColor || FLYOVER_DEFAULT_LINE_COLOR
    if (map.getLayer("flyover-progress-line")) {
      map.setPaintProperty("flyover-progress-line", "line-color", activeLineColor)
    }
    if (map.getLayer("flyover-head-dot")) {
      map.setPaintProperty("flyover-head-dot", "circle-color", activeLineColor)
    }
    if (map.getLayer("flyover-head-glow")) {
      map.setPaintProperty("flyover-head-glow", "circle-color", activeLineColor)
    }

    for (const entry of routeMarkersRef.current) {
      const override = flyoverWaypointStyles?.[entry.key]
      const color = override?.color ?? entry.defaultColor
      const icon = override?.icon ?? entry.defaultIcon
      entry.svgWrap.innerHTML = createMarkerSvg3D(color, entry.size, icon)
    }
  }, [flyoverLineColor, flyoverWaypointStyles, maplibreReady])

  const resize = useCallback(() => {
    if (maplibreMapRef.current) {
      maplibreMapRef.current.resize()
    }
  }, [])

  const resetView = useCallback(() => {
    const map = maplibreMapRef.current
    if (!map || !maplibreReady) return
    map.fitBounds(
      [
        [bounds[0][1], bounds[0][0]],
        [bounds[1][1], bounds[1][0]],
      ],
      {
        padding: 50,
        pitch: is3D ? 60 : 0,
        bearing: is3D ? -20 : 0,
        duration: 800,
      }
    )
  }, [bounds, is3D, maplibreReady])

  const setFlyoverFrame = useCallback(
    (frame: FlyoverFramePayload) => {
      const map = maplibreMapRef.current
      const ml = maplibreModuleRef.current
      if (!map || !maplibreReady || !ml) return

      // Ensure 3D terrain relief & high pitch capability during flyover
      if (map.getMaxPitch() < 85) {
        map.setMaxPitch(85)
      }
      if (!map.getTerrain()) {
        map.setTerrain({ source: "terrain", exaggeration: 1.5 })
      }

      // Hide pre-drawn route/segment lines so the trail only appears as the dot passes each coordinate
      for (const layerId of [
        "route-line",
        "route-line-casing",
        "segment-highlight",
        "segment-highlight-casing",
      ]) {
        if (
          map.getLayer(layerId) &&
          map.getLayoutProperty(layerId, "visibility") !== "none"
        ) {
          map.setLayoutProperty(layerId, "visibility", "none")
        }
      }

      const progressSource = map.getSource("flyover-progress")
      if (progressSource && frame.completedCoords.length >= 2) {
        progressSource.setData({
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: frame.completedCoords,
          },
        })
      }

      const markerPos = frame.markerLngLat ?? frame.center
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
                coordinates: markerPos,
              },
            },
          ],
        })
      }

      // Apply Flyover-only custom line color & waypoint styles
      const activeLineColor =
        flyoverLineColorRef.current || FLYOVER_DEFAULT_LINE_COLOR
      if (map.getLayer("flyover-progress-line")) {
        map.setPaintProperty(
          "flyover-progress-line",
          "line-color",
          activeLineColor
        )
      }
      if (map.getLayer("flyover-head-dot")) {
        map.setPaintProperty("flyover-head-dot", "circle-color", activeLineColor)
      }
      if (map.getLayer("flyover-head-glow")) {
        map.setPaintProperty(
          "flyover-head-glow",
          "circle-color",
          activeLineColor
        )
      }

      // Apply dynamic solar + weather environment to satellite raster & 3D terrain light (or reset when disabled)
      if (frame.environment) {
        if (map.getLayer("satellite")) {
          map.setPaintProperty(
            "satellite",
            "raster-brightness-max",
            frame.environment.rasterBrightnessMax
          )
          map.setPaintProperty(
            "satellite",
            "raster-saturation",
            frame.environment.rasterSaturation
          )
        }
        try {
          map.setLight?.(frame.environment.lightConfig)
          map.setSky?.(
            frame.environment.skyOpacity > 0.02
              ? frame.environment.skyConfig
              : undefined
          )
        } catch {
          // Ignore if test mock does not implement setLight/setSky
        }
      } else {
        if (map.getLayer("satellite")) {
          map.setPaintProperty("satellite", "raster-brightness-max", 1)
          map.setPaintProperty("satellite", "raster-saturation", 0)
        }
        try {
          map.setLight?.({
            anchor: "viewport",
            color: "#ffffff",
            intensity: 0.5,
            position: [1.15, 210, 30],
          })
          map.setSky?.(undefined)
        } catch {
          // Ignore if test mock does not implement setLight/setSky
        }
      }

      // Lock map camera interactions during Flyover so the camera cannot be dragged, panned, or zoomed
      if (!isFlyoverModeRef.current) {
        map.dragPan?.disable?.()
        map.dragRotate?.disable?.()
        map.scrollZoom?.disable?.()
        map.boxZoom?.disable?.()
        map.doubleClickZoom?.disable?.()
        map.keyboard?.disable?.()
        map.touchZoomRotate?.disable?.()
        map.touchPitch?.disable?.()
      }

      // Progressive marker reveal: markers only appear with a spring pop-up-in animation
      // once the runner dot has passed their route distance (and respect the showMarkers toggle).
      isFlyoverModeRef.current = true
      if (typeof frame.currentDistance === "number") {
        flyoverCurrentDistRef.current = frame.currentDistance
        for (const entry of routeMarkersRef.current) {
          entry.labelEl.style.display = ""
          const passed = frame.currentDistance >= entry.distance
          if (passed && !entry.revealed) {
            entry.revealed = true
            const override = flyoverWaypointStylesRef.current?.[entry.key]
            if (override) {
              entry.svgWrap.innerHTML = createMarkerSvg3D(
                override.color ?? entry.defaultColor,
                entry.size,
                override.icon ?? entry.defaultIcon
              )
            }
            if (showMarkersRef.current) {
              entry.el.style.display = ""
              entry.inner.animate?.(
                [
                  {
                    opacity: 0,
                    transform: "scale(0) translateY(8px)",
                  },
                  {
                    opacity: 1,
                    transform: "scale(1.2) translateY(-3px)",
                    offset: 0.65,
                  },
                  {
                    opacity: 1,
                    transform: "scale(1) translateY(0)",
                  },
                ],
                {
                  duration: 380,
                  easing: "cubic-bezier(0.34, 1.56, 0.64, 1)",
                  fill: "both",
                }
              )
            }
          } else if (!passed) {
            if (entry.revealed) {
              entry.revealed = false
            }
            entry.el.style.display = "none"
          } else {
            entry.el.style.display = showMarkersRef.current ? "" : "none"
          }
        }
      }

      // Single clean jumpTo per frame — MapLibre v5 natively elevates focal point onto 3D terrain at `center`,
      // eliminating the project/unproject raycast feedback loop that caused high-frequency camera shake.
      map.jumpTo({
        center: frame.center,
        bearing: frame.bearing,
        pitch: frame.pitch,
        zoom: frame.zoom,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
      })
    },
    [maplibreReady]
  )

  const clearFlyover = useCallback(
    (restoreIs3D: boolean) => {
      const map = maplibreMapRef.current
      if (!map || !maplibreReady) return

      const progressSource = map.getSource("flyover-progress")
      if (progressSource) {
        progressSource.setData({
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: [],
          },
        })
      }

      const headSource = map.getSource("flyover-head")
      if (headSource) {
        headSource.setData({
          type: "FeatureCollection",
          features: [],
        })
      }

      // Restore the regular full-route and segment highlight lines, route markers, and camera interactions
      isFlyoverModeRef.current = false
      map.dragPan?.enable?.()
      map.dragRotate?.enable?.()
      map.scrollZoom?.enable?.()
      map.boxZoom?.enable?.()
      map.doubleClickZoom?.enable?.()
      map.keyboard?.enable?.()
      map.touchZoomRotate?.enable?.()
      if (restoreIs3D) {
        map.touchPitch?.enable?.()
      }
      flyoverCurrentDistRef.current = 0
      for (const entry of routeMarkersRef.current) {
        entry.revealed = false
        entry.labelEl.style.display = "none"
        entry.el.style.display = ""
        entry.svgWrap.innerHTML = createMarkerSvg3D(
          entry.defaultColor,
          entry.size,
          entry.defaultIcon
        )
      }
      if (map.getLayer("satellite")) {
        map.setPaintProperty("satellite", "raster-brightness-max", 1)
        map.setPaintProperty("satellite", "raster-saturation", 0)
      }
      try {
        map.setLight?.({
          anchor: "viewport",
          color: "#ffffff",
          intensity: 0.5,
          position: [1.15, 210, 30],
        })
        map.setSky?.(undefined)
      } catch {
        // Ignore if test mock does not implement setLight/setSky
      }
      for (const layerId of [
        "route-line",
        "route-line-casing",
        "segment-highlight",
        "segment-highlight-casing",
      ]) {
        if (map.getLayer(layerId)) {
          map.setLayoutProperty(layerId, "visibility", "visible")
        }
      }

      prevIs3DRef.current = restoreIs3D
      if (!restoreIs3D) {
        if (map.touchPitch) map.touchPitch.disable()
        map.setTerrain(null)
        map.setMaxPitch(0)
      }

      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 })

      // Wait 1 animation frame so React exits fullscreen DOM layout before resizing & fitting bounds
      window.requestAnimationFrame(() => {
        const activeMap = maplibreMapRef.current
        if (!activeMap) return
        activeMap.resize()
        activeMap.fitBounds(
          [
            [bounds[0][1], bounds[0][0]],
            [bounds[1][1], bounds[1][0]],
          ],
          {
            padding: 50,
            pitch: restoreIs3D ? 60 : 0,
            bearing: restoreIs3D ? -20 : 0,
            duration: 600,
          }
        )
      })
    },
    [bounds, maplibreReady]
  )

  const getMapCanvas = useCallback((): HTMLCanvasElement | null => {
    return maplibreMapRef.current?.getCanvas?.() ?? null
  }, [])

  const projectLngLat = useCallback(
    (lngLat: [number, number]): { x: number; y: number } | null => {
      const map = maplibreMapRef.current
      if (!map || !maplibreReady) return null
      const pt = map.project(lngLat)
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null
      return { x: pt.x, y: pt.y }
    },
    [maplibreReady]
  )

  /**
   * Waits until current viewport Satellite + 3D Terrain DEM tiles finish downloading (or timeoutMs elapses)
   * so 60fps Flyover playback and video recording never start over unloaded black terrain tiles.
   */
  const waitForMapIdle = useCallback((timeoutMs = 3500): Promise<void> => {
    const map = maplibreMapRef.current
    if (!map) return Promise.resolve()

    return new Promise((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        clearTimeout(timer)
        map.off?.("idle", finish)
        resolve()
      }

      const timer = setTimeout(finish, timeoutMs)

      // Defer 1 frame so any pending setTerrain / layer visibility / jumpTo queues its tile requests first
      window.requestAnimationFrame(() => {
        if (done || !maplibreMapRef.current) {
          finish()
          return
        }
        map.triggerRepaint?.()
        if (map.areTilesLoaded?.() && map.loaded?.()) {
          finish()
          return
        }
        map.once("idle", finish)
      })
    })
  }, [])

  return {
    mapReady: maplibreReady,
    maplibreReady,
    resize,
    resetView,
    setFlyoverFrame,
    clearFlyover,
    getMapCanvas,
    projectLngLat,
    waitForMapIdle,
  }
}
