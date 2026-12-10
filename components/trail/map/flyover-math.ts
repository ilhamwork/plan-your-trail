import type { TrackPoint } from "@/lib/types"

export interface FlyoverProfile {
  points: TrackPoint[]
  /** Gaussian-smoothed camera rail coordinates [lat, lon, ele] filtering out GPS jitter & tight zig-zags */
  cameraLats: number[]
  cameraLons: number[]
  cameraEles: number[]
  startDistance: number
  endDistance: number
  totalDistance: number
  cumulativeGains: number[]
  simulatedTimesMs: number[]
  hasRealTimestamps: boolean
}

export interface InterpolatedFlyoverState {
  point: TrackPoint
  /** Smoothed [lon, lat] camera target along the Gaussian rail */
  cameraCenter: [number, number]
  /** Smoothed elevation (meters) along the Gaussian rail */
  cameraEle: number
  /** Relative distance covered within the active slice (meters) */
  sliceDistance: number
  /** Progress ratio [0..1] within the active slice */
  progress: number
  /** Cumulative elevation gain within the active slice (meters) */
  cumulativeGain: number
  /** Elapsed time within the active slice (milliseconds) */
  elapsedMs: number
  /** Rolling pace in seconds per kilometer */
  paceSecPerKm: number
  /** Whether elapsedMs and paceSecPerKm are estimated rather than from GPX <time> */
  isSimulatedTime: boolean
  /** Index of the lower bounding point in `profile.points` */
  lowerIndex: number
}

const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI

/**
 * Checks whether a slice of track points contains valid monotonically increasing GPX timestamps.
 */
export function hasValidTimestamps(points: TrackPoint[]): boolean {
  if (points.length < 2) return false
  const first = points[0].time
  const last = points[points.length - 1].time
  if (typeof first !== "number" || typeof last !== "number") return false
  if (!Number.isFinite(first) || !Number.isFinite(last) || last <= first) {
    return false
  }
  return true
}

/**
 * Estimates trail running pace (seconds per km) at a given gradient (%).
 * Base flat trail pace ~6:30/km (390s), adjusted for uphill climb & technical descent.
 */
export function estimateTrailPaceSecPerKm(gradientPct: number): number {
  const clamped = Math.max(-45, Math.min(45, gradientPct))
  const baseFlatSec = 390 // 6:30 /km
  if (clamped >= 0) {
    // Uphill: ~18s slower per +1% gradient
    return baseFlatSec + clamped * 18
  }
  if (clamped >= -12) {
    // Gentle downhill: up to ~45s/km faster around -8%
    return Math.max(300, baseFlatSec + clamped * 5)
  }
  // Steep technical descent (<-12%): slows back down for braking
  return 330 + (Math.abs(clamped) - 12) * 12
}

/**
 * Applies a 3-pass O(n) spatial sliding-window box filter (approximating a smooth Gaussian kernel)
 * over track coordinates by distance so high-frequency GPS jitter and tight switchbacks never shake the camera.
 */
function smoothSpatialSeries(
  values: number[],
  distances: number[],
  radiusMeters: number
): number[] {
  const n = values.length
  if (n <= 2 || radiusMeters <= 0) return values.slice()

  let current = values.slice()
  for (let pass = 0; pass < 3; pass++) {
    const next = new Array<number>(n)

    for (let i = 0; i < n; i++) {
      if (i === 0 || i === n - 1) {
        next[i] = current[i]
        continue
      }

      // Taper both spatial radius and minimum index window smoothly to 0 at start and end
      const distFromStart = distances[i] - distances[0]
      const distFromEnd = distances[n - 1] - distances[i]
      const localRadius = Math.min(radiusMeters, distFromStart, distFromEnd)
      const minNeighbors = Math.min(2, i, n - 1 - i)

      const minD = distances[i] - localRadius
      const maxD = distances[i] + localRadius

      let lo = i - minNeighbors
      while (lo > 0 && distances[lo - 1] >= minD) {
        lo--
      }

      let hi = i + minNeighbors
      while (hi < n - 1 && distances[hi + 1] <= maxD) {
        hi++
      }

      // Triangular distance/index weighting (tent kernel) for extra-smooth spline behavior
      let weightedSum = 0
      let weightTotal = 0
      const halfSpan = Math.max(1, Math.max(i - lo, hi - i))
      for (let j = lo; j <= hi; j++) {
        const w = halfSpan + 1 - Math.abs(j - i)
        weightedSum += current[j] * w
        weightTotal += w
      }

      next[i] = weightTotal > 0 ? weightedSum / weightTotal : current[i]
    }
    current = next
  }

  current[0] = values[0]
  current[n - 1] = values[n - 1]
  return current
}

/**
 * Precomputes cumulative elevation gain, simulated elapsed time, and a Gaussian-smoothed camera rail.
 */
export function buildFlyoverProfile(
  points: TrackPoint[],
  targetTotalGain?: number
): FlyoverProfile {
  if (points.length === 0) {
    return {
      points: [],
      cameraLats: [],
      cameraLons: [],
      cameraEles: [],
      startDistance: 0,
      endDistance: 0,
      totalDistance: 0,
      cumulativeGains: [],
      simulatedTimesMs: [],
      hasRealTimestamps: false,
    }
  }

  const n = points.length
  const rawGains = new Array<number>(n).fill(0)
  const simulatedTimesMs = new Array<number>(n).fill(0)

  let accGain = 0
  let accSimMs = 0

  for (let i = 1; i < n; i++) {
    const prev = points[i - 1]
    const curr = points[i]
    const dEle = curr.ele - prev.ele
    if (dEle > 0) {
      accGain += dEle
    }
    rawGains[i] = accGain

    const stepDistMeters = Math.max(0, curr.distance - prev.distance)
    const paceSecPerKm = estimateTrailPaceSecPerKm(curr.gradient)
    accSimMs += (stepDistMeters / 1000) * paceSecPerKm * 1000
    simulatedTimesMs[i] = accSimMs
  }

  // Scale positive cumulative gains to align with RouteStats/Segment elevationGain when provided
  let cumulativeGains = rawGains
  if (typeof targetTotalGain === "number" && targetTotalGain >= 0) {
    if (accGain > 0) {
      const scale = targetTotalGain / accGain
      cumulativeGains = rawGains.map((g) => g * scale)
    } else if (targetTotalGain > 0) {
      const startDist = points[0].distance
      const span = Math.max(1e-6, points[n - 1].distance - startDist)
      cumulativeGains = points.map(
        (pt) => ((pt.distance - startDist) / span) * targetTotalGain
      )
    }
  }

  const startDistance = points[0].distance
  const endDistance = points[n - 1].distance
  const totalDistance = Math.max(0, endDistance - startDistance)

  // Spatial smoothing radius (~1.8% of route length, clamped to 90m..350m)
  const smoothRadiusMeters = Math.max(90, Math.min(350, totalDistance * 0.018))
  const distances = points.map((p) => p.distance)
  const cameraLats = smoothSpatialSeries(
    points.map((p) => p.lat),
    distances,
    smoothRadiusMeters
  )
  const cameraLons = smoothSpatialSeries(
    points.map((p) => p.lon),
    distances,
    smoothRadiusMeters
  )
  const cameraEles = smoothSpatialSeries(
    points.map((p) => p.ele),
    distances,
    smoothRadiusMeters * 1.5
  )

  return {
    points,
    cameraLats,
    cameraLons,
    cameraEles,
    startDistance,
    endDistance,
    totalDistance,
    cumulativeGains,
    simulatedTimesMs,
    hasRealTimestamps: hasValidTimestamps(points),
  }
}

/**
 * Binary search for the segment [i, i+1] containing `absoluteDistance`.
 */
function findLowerIndex(points: TrackPoint[], absoluteDistance: number): number {
  let low = 0
  let high = points.length - 2
  while (low <= high) {
    const mid = (low + high) >>> 1
    if (points[mid + 1].distance < absoluteDistance) {
      low = mid + 1
    } else if (points[mid].distance > absoluteDistance) {
      high = mid - 1
    } else {
      return mid
    }
  }
  return Math.max(0, Math.min(points.length - 2, low))
}

function getElapsedMsAt(
  profile: FlyoverProfile,
  idx: number,
  t: number
): number {
  const { points, simulatedTimesMs, hasRealTimestamps } = profile
  const nextIdx = Math.min(points.length - 1, idx + 1)

  if (hasRealTimestamps) {
    const t0 = points[0].time ?? 0
    const a = points[idx].time ?? t0
    const b = points[nextIdx].time ?? a
    return Math.max(0, a + (b - a) * t - t0)
  }

  const a = simulatedTimesMs[idx] ?? 0
  const b = simulatedTimesMs[nextIdx] ?? a
  return a + (b - a) * t
}

/**
 * Interpolates position, elevation, cumulative gain, elapsed time, and rolling pace at `sliceDistance` (meters from slice start).
 */
export function interpolateFlyoverAtDistance(
  profile: FlyoverProfile,
  sliceDistance: number
): InterpolatedFlyoverState | null {
  const {
    points,
    cameraLats,
    cameraLons,
    cameraEles,
    startDistance,
    totalDistance,
    cumulativeGains,
    hasRealTimestamps,
  } = profile
  if (points.length === 0) return null
  if (points.length === 1 || totalDistance <= 0) {
    return {
      point: points[0],
      cameraCenter: [points[0].lon, points[0].lat],
      cameraEle: points[0].ele,
      sliceDistance: 0,
      progress: 1,
      cumulativeGain: 0,
      elapsedMs: 0,
      paceSecPerKm: estimateTrailPaceSecPerKm(points[0].gradient),
      isSimulatedTime: !hasRealTimestamps,
      lowerIndex: 0,
    }
  }

  const clampedSliceDist = Math.max(0, Math.min(totalDistance, sliceDistance))
  const absDist = startDistance + clampedSliceDist
  const idx = findLowerIndex(points, absDist)
  const p0 = points[idx]
  const p1 = points[idx + 1] ?? p0

  const segLen = p1.distance - p0.distance
  const t = segLen > 1e-6 ? Math.max(0, Math.min(1, (absDist - p0.distance) / segLen)) : 0

  const lat = p0.lat + (p1.lat - p0.lat) * t
  const lon = p0.lon + (p1.lon - p0.lon) * t
  const ele = p0.ele + (p1.ele - p0.ele) * t
  const gradient = p0.gradient + (p1.gradient - p0.gradient) * t

  const cLat0 = cameraLats[idx] ?? p0.lat
  const cLat1 = cameraLats[idx + 1] ?? p1.lat
  const cLon0 = cameraLons[idx] ?? p0.lon
  const cLon1 = cameraLons[idx + 1] ?? p1.lon
  const cEle0 = cameraEles[idx] ?? p0.ele
  const cEle1 = cameraEles[idx + 1] ?? p1.ele
  const cameraLat = cLat0 + (cLat1 - cLat0) * t
  const cameraLon = cLon0 + (cLon1 - cLon0) * t
  const cameraEle = cEle0 + (cEle1 - cEle0) * t
  const time =
    hasRealTimestamps && p0.time !== undefined && p1.time !== undefined
      ? p0.time + (p1.time - p0.time) * t
      : undefined

  const g0 = cumulativeGains[idx] ?? 0
  const g1 = cumulativeGains[idx + 1] ?? g0
  const cumulativeGain = g0 + (g1 - g0) * t
  const elapsedMs = getElapsedMsAt(profile, idx, t)

  // Compute rolling pace over a ~200m window around current position to avoid GPS jitter
  const windowHalf = Math.min(100, Math.max(25, totalDistance * 0.02))
  const winStartSlice = Math.max(0, clampedSliceDist - windowHalf)
  const winEndSlice = Math.min(totalDistance, clampedSliceDist + windowHalf)
  const winDistMeters = winEndSlice - winStartSlice

  let paceSecPerKm = estimateTrailPaceSecPerKm(gradient)
  if (winDistMeters >= 10) {
    const startAbs = startDistance + winStartSlice
    const endAbs = startDistance + winEndSlice
    const iStart = findLowerIndex(points, startAbs)
    const iEnd = findLowerIndex(points, endAbs)
    const lenStart = (points[iStart + 1]?.distance ?? points[iStart].distance) - points[iStart].distance
    const lenEnd = (points[iEnd + 1]?.distance ?? points[iEnd].distance) - points[iEnd].distance
    const tStart = lenStart > 1e-6 ? (startAbs - points[iStart].distance) / lenStart : 0
    const tEnd = lenEnd > 1e-6 ? (endAbs - points[iEnd].distance) / lenEnd : 0
    const dtMs =
      getElapsedMsAt(profile, iEnd, Math.max(0, Math.min(1, tEnd))) -
      getElapsedMsAt(profile, iStart, Math.max(0, Math.min(1, tStart)))
    if (dtMs > 0) {
      const rawPace = dtMs / 1000 / (winDistMeters / 1000)
      // Clamp to realistic movement bounds (2:00/km .. 45:00/km)
      paceSecPerKm = Math.max(120, Math.min(2700, rawPace))
    }
  }

  return {
    point: {
      lat,
      lon,
      ele,
      distance: absDist,
      gradient,
      ...(time !== undefined ? { time } : {}),
    },
    cameraCenter: [cameraLon, cameraLat],
    cameraEle,
    sliceDistance: clampedSliceDist,
    progress: totalDistance > 0 ? clampedSliceDist / totalDistance : 1,
    cumulativeGain,
    elapsedMs,
    paceSecPerKm,
    isSimulatedTime: !hasRealTimestamps,
    lowerIndex: idx,
  }
}

/**
 * Computes forward azimuth bearing in degrees [0, 360) from point A to point B.
 */
export function computeBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = lat1 * DEG_TO_RAD
  const phi2 = lat2 * DEG_TO_RAD
  const dLambda = (lon2 - lon1) * DEG_TO_RAD

  const y = Math.sin(dLambda) * Math.cos(phi2)
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda)

  if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) return 0
  return (Math.atan2(y, x) * RAD_TO_DEG + 360) % 360
}

/**
 * Shortest-arc angular linear interpolation between two bearings in degrees [0, 360).
 */
export function lerpBearing(
  currentDeg: number,
  targetDeg: number,
  alpha: number
): number {
  const clampedAlpha = Math.max(0, Math.min(1, alpha))
  const delta = ((((targetDeg - currentDeg) % 360) + 540) % 360) - 180
  return (currentDeg + delta * clampedAlpha + 360) % 360
}

/**
 * Computes a smoothed look-ahead camera bearing so sharp trail switchbacks do not whip the camera.
 */
export function computeLookAheadBearing(
  profile: FlyoverProfile,
  sliceDistance: number,
  lookAheadMeters?: number
): number {
  const { totalDistance } = profile
  if (totalDistance <= 0) return 0

  const horizon =
    lookAheadMeters ?? Math.max(120, Math.min(450, totalDistance * 0.04))

  const fromSlice =
    sliceDistance + horizon <= totalDistance
      ? sliceDistance
      : Math.max(0, totalDistance - horizon)
  const toSlice = Math.min(totalDistance, fromSlice + horizon)

  const fromState = interpolateFlyoverAtDistance(profile, fromSlice)
  const toState = interpolateFlyoverAtDistance(profile, toSlice)
  if (!fromState || !toState) return 0

  if (
    Math.abs(fromState.cameraCenter[1] - toState.cameraCenter[1]) < 1e-7 &&
    Math.abs(fromState.cameraCenter[0] - toState.cameraCenter[0]) < 1e-7
  ) {
    return 0
  }

  return computeBearing(
    fromState.cameraCenter[1],
    fromState.cameraCenter[0],
    toState.cameraCenter[1],
    toState.cameraCenter[0]
  )
}

/**
 * Selects a wide cinematic aerial zoom level tailored to the route or segment length
 * (pulled higher so surrounding mountain ridges, valleys, and craters remain visible on 3D terrain).
 */
export function computeFlyoverZoom(totalSliceDistanceMeters: number): number {
  if (totalSliceDistanceMeters <= 1500) return 14.4
  if (totalSliceDistanceMeters <= 5000) return 13.8
  if (totalSliceDistanceMeters <= 15000) return 13.3
  if (totalSliceDistanceMeters <= 35000) return 12.8
  if (totalSliceDistanceMeters <= 75000) return 12.4
  return 12.1
}

export interface FlyoverCameraPreset {
  zoom: number
  pitch: number
  /** Ratio of viewport height added as top camera padding to shift runner down and prevent top ridge cropping */
  topPaddingRatio: number
}

/**
 * Returns dedicated camera presets for Vertical (9:16) vs Horizontal (16:9) viewports.
 * - Vertical (9:16): tall portrait height naturally frames ridges above the center point.
 * - Horizontal (16:9): shorter viewport height pulls zoom back further, lowers pitch slightly,
 *   and shifts the vanishing center downward (`topPaddingRatio`) so mountain peaks at the top are not cropped.
 */
export function getFlyoverCameraPreset(
  aspectRatio: "16:9" | "9:16",
  cameraMode: "follow" | "orbit",
  totalSliceDistanceMeters: number
): FlyoverCameraPreset {
  const rawZoom = computeFlyoverZoom(totalSliceDistanceMeters)

  if (aspectRatio === "9:16") {
    const verticalBaseZoom = Math.max(11.2, rawZoom - 0.35)
    if (cameraMode === "follow") {
      return {
        zoom: verticalBaseZoom,
        pitch: 58,
        topPaddingRatio: 0,
      }
    }
    return {
      zoom: Math.max(11.2, verticalBaseZoom - 0.45),
      pitch: 53,
      topPaddingRatio: 0,
    }
  }

  // Horizontal (16:9) dedicated camera configuration (dot stays dead-center; wider zoom & lower pitch prevent top ridge cropping)
  const horizontalBaseZoom = Math.max(10.6, rawZoom - 0.85)
  if (cameraMode === "follow") {
    return {
      zoom: horizontalBaseZoom,
      pitch: 48,
      topPaddingRatio: 0,
    }
  }
  return {
    zoom: Math.max(10.6, horizontalBaseZoom - 0.45),
    pitch: 44,
    topPaddingRatio: 0,
  }
}

export interface FlatLayOverview {
  center: [number, number]
  zoom: number
}

export interface FlyoverRouteMetrics {
  minEle: number
  maxEle: number
  elevationSpan: number
  bboxDiagonalMeters: number
  sinuosity: number
}

export interface FlyoverCameraPlan {
  metrics: FlyoverRouteMetrics
  overview: FlatLayOverview
  flatLayZoom: number
  flightBaseZoom: number
  pitch: number
  lookAheadMeters: number
  bearingSmoothRate: number
  orbitDegPerSec: number
  /** Extra zoom pullback per 1,000 m of local altitude above minEle */
  elevationZoomFactor: number
}

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000
  const dLat = (lat2 - lat1) * DEG_TO_RAD
  const dLon = (lon2 - lon1) * DEG_TO_RAD
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function mercatorY(latDeg: number): number {
  const clampedLat = Math.max(-85, Math.min(85, latDeg))
  const rad = clampedLat * DEG_TO_RAD
  return 0.5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI)
}

export interface FlyoverViewportSize {
  width: number
  height: number
}

/**
 * Computes a top-down flat-lay camera center and zoom that fits all points of the active route/segment
 * cleanly inside either a 16:9 or 9:16 viewport with margin for the logo and bottom stats.
 */
export function computeFlatLayOverview(
  points: TrackPoint[],
  aspectRatio: "16:9" | "9:16",
  viewportSize?: FlyoverViewportSize
): FlatLayOverview {
  if (points.length === 0) {
    return { center: [0, 0], zoom: 11 }
  }

  let minLat = Infinity
  let maxLat = -Infinity
  let minLon = Infinity
  let maxLon = -Infinity

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat
    if (p.lat > maxLat) maxLat = p.lat
    if (p.lon < minLon) minLon = p.lon
    if (p.lon > maxLon) maxLon = p.lon
  }

  const center: [number, number] = [
    (minLon + maxLon) / 2,
    (minLat + maxLat) / 2,
  ]

  // Per-aspect frame size + safe margins (logo/title at the top, stats at the bottom).
  // Horizontal has a wide frame with a single stats row; vertical is narrow with a wrapped title
  // and a 2-row stats grid, so it reserves more vertical and horizontal margin.
  // When actual container pixel dimensions are provided, scale zoom to the real viewport
  // so mobile 16:9 (e.g. 390x219) does not over-zoom using desktop dimensions.
  const defaultFrame =
    aspectRatio === "9:16"
      ? { w: 324, h: 576, marginX: 0.1, marginTop: 0.15, marginBottom: 0.2 }
      : { w: 896, h: 504, marginX: 0.07, marginTop: 0.14, marginBottom: 0.16 }
  const frameW =
    viewportSize && viewportSize.width > 0 ? viewportSize.width : defaultFrame.w
  const frameH =
    viewportSize && viewportSize.height > 0 ? viewportSize.height : defaultFrame.h
  const usableW = frameW * (1 - defaultFrame.marginX * 2)
  const usableH = frameH * (1 - defaultFrame.marginTop - defaultFrame.marginBottom)

  const dx = Math.max(1e-6, (maxLon - minLon) / 360)
  const dy = Math.max(1e-6, Math.abs(mercatorY(minLat) - mercatorY(maxLat)))

  const zoomX = Math.log2(usableW / (512 * dx))
  const zoomY = Math.log2(usableH / (512 * dy))
  const zoom = Math.min(14.0, Math.max(4, Math.min(zoomX, zoomY)))

  return { center, zoom }
}

/**
 * Analyzes the GPX route's bounding-box span, elevation relief, and switchback sinuosity
 * before playback to tailor camera zoom, pitch, look-ahead horizon, and turn smoothing per GPX.
 */
export function analyzeFlyoverCameraPlan(
  profile: FlyoverProfile,
  aspectRatio: "16:9" | "9:16",
  cameraMode: "follow" | "orbit",
  viewportSize?: FlyoverViewportSize
): FlyoverCameraPlan {
  const { points, totalDistance } = profile
  const overview = computeFlatLayOverview(points, aspectRatio, viewportSize)

  if (points.length === 0) {
    return {
      metrics: {
        minEle: 0,
        maxEle: 0,
        elevationSpan: 0,
        bboxDiagonalMeters: 0,
        sinuosity: 1,
      },
      overview,
      flatLayZoom: overview.zoom,
      flightBaseZoom: 12,
      pitch: aspectRatio === "16:9" ? 46 : 54,
      lookAheadMeters: 200,
      bearingSmoothRate: 2.2,
      orbitDegPerSec: 16,
      elevationZoomFactor: 0,
    }
  }

  let minLat = Infinity
  let maxLat = -Infinity
  let minLon = Infinity
  let maxLon = -Infinity
  let minEle = Infinity
  let maxEle = -Infinity

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat
    if (p.lat > maxLat) maxLat = p.lat
    if (p.lon < minLon) minLon = p.lon
    if (p.lon > maxLon) maxLon = p.lon
    if (p.ele < minEle) minEle = p.ele
    if (p.ele > maxEle) maxEle = p.ele
  }

  const elevationSpan = Math.max(0, maxEle - minEle)
  const bboxDiagonalMeters = haversineMeters(minLat, minLon, maxLat, maxLon)
  const sinuosity = totalDistance / Math.max(250, bboxDiagonalMeters)

  // Zoom delta relative to the route's own geographic footprint
  const spanKm = Math.max(0.5, bboxDiagonalMeters / 1000)
  const zoomDeltaFromOverview = Math.max(
    0.35,
    Math.min(1.65, 0.35 + Math.log10(Math.max(1, spanKm)) * 0.75)
  )

  // Steep / high-relief mountains pull camera higher so 3D terrain relief never crowds the lens
  const reliefPullback = Math.min(0.85, (elevationSpan / 1000) * 0.28)
  const aspectAdjust = aspectRatio === "16:9" ? -0.45 : 0
  const orbitAdjust = cameraMode === "orbit" ? -0.45 : 0

  const maxFlightZoom = aspectRatio === "16:9" ? 13.0 : 13.5
  const flightBaseZoom = Math.min(
    maxFlightZoom,
    Math.max(
      8.0,
      overview.zoom +
        zoomDeltaFromOverview -
        reliefPullback +
        aspectAdjust +
        orbitAdjust
    )
  )

  // Flat-lay overview zooms out noticeably higher so the surrounding landscape frames the entire route
  const flatLayZoom = Math.min(
    flightBaseZoom - 1.1,
    Math.max(4, overview.zoom - 0.85)
  )

  // Adaptive pitch: slightly gentler on massive alpine peaks, slightly steeper on rolling trails
  const reliefNorm = Math.min(1, elevationSpan / 1800)
  const basePitch =
    aspectRatio === "16:9"
      ? 48 - reliefNorm * 6
      : 56 - reliefNorm * 6
  const pitch =
    cameraMode === "orbit" ? Math.max(38, basePitch - 4) : basePitch

  // Adaptive look-ahead & bearing damping: dense switchbacks get wider look-ahead + gentler turning
  const sinuosityNorm = Math.max(0, Math.min(1, (sinuosity - 1.3) / 3.2))
  const lookAheadMeters = Math.max(
    140,
    Math.min(800, totalDistance * (0.035 + sinuosityNorm * 0.045))
  )
  const bearingSmoothRate = 2.8 - sinuosityNorm * 1.4
  const orbitDegPerSec = 18 - sinuosityNorm * 5
  const elevationZoomFactor = Math.min(0.28, (elevationSpan / 2000) * 0.25)

  return {
    metrics: {
      minEle,
      maxEle,
      elevationSpan,
      bboxDiagonalMeters,
      sinuosity,
    },
    overview,
    flatLayZoom,
    flightBaseZoom,
    pitch,
    lookAheadMeters,
    bearingSmoothRate,
    orbitDegPerSec,
    elevationZoomFactor,
  }
}

/**
 * Computes base playback duration (at 1x) sublinearly with route distance so longer routes
 * automatically fly faster in ground speed (km/s), and 2x/4x/8x scale proportionally.
 */
export function computeFlyoverDurationMs(
  totalDistanceMeters: number,
  scope: "full" | "segment"
): number {
  const km = Math.max(0.2, totalDistanceMeters / 1000)
  if (scope === "segment") {
    return Math.round(
      Math.min(18_000, Math.max(9_000, 8_000 + Math.sqrt(km) * 2_400))
    )
  }
  return Math.round(
    Math.min(28_000, Math.max(12_000, 10_000 + Math.sqrt(km) * 2_100))
  )
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2
}

export type FlyoverPhase = "intro" | "flight" | "outro"

export interface FlyoverTimelineSample {
  phase: FlyoverPhase
  /** Trail distance progress [0..1] */
  trailProgress: number
  /** Blend factor [0..1]: 0 = full flat-lay overview, 1 = full 3D aerial chase camera */
  aerialBlend: number
}

const INTRO_HOLD = 0.02
const INTRO_END = 0.1
const OUTRO_START = 0.89
const OUTRO_HOLD = 0.97

/**
 * Maps overall Flyover timeline progress [0..1] into:
 * - Intro (0..0.10): flat-lay top-down hold -> smooth dive into 3D start
 * - Flight (0.10..0.89): full 3D aerial route playback (0..1 trail distance)
 * - Outro (0.89..1.00): smooth pull-out back to flat-lay top-down overview -> brief hold
 */
export function resolveFlyoverTimeline(
  timelineProgress: number
): FlyoverTimelineSample {
  const p = Math.max(0, Math.min(1, timelineProgress))

  if (p < INTRO_END) {
    if (p <= INTRO_HOLD) {
      return { phase: "intro", trailProgress: 0, aerialBlend: 0 }
    }
    const raw = (p - INTRO_HOLD) / (INTRO_END - INTRO_HOLD)
    return {
      phase: "intro",
      trailProgress: 0,
      aerialBlend: easeInOutCubic(raw),
    }
  }

  if (p > OUTRO_START) {
    if (p >= OUTRO_HOLD) {
      return { phase: "outro", trailProgress: 1, aerialBlend: 0 }
    }
    const raw = (p - OUTRO_START) / (OUTRO_HOLD - OUTRO_START)
    return {
      phase: "outro",
      trailProgress: 1,
      aerialBlend: 1 - easeInOutCubic(raw),
    }
  }

  const trailProgress = (p - INTRO_END) / (OUTRO_START - INTRO_END)
  return {
    phase: "flight",
    trailProgress: Math.max(0, Math.min(1, trailProgress)),
    aerialBlend: 1,
  }
}

/**
 * Builds [lon, lat, ele][] coordinates for the progressively completed trail line up to the current interpolated head.
 */
export function buildCompletedCoords(
  profile: FlyoverProfile,
  state: InterpolatedFlyoverState
): [number, number, number][] {
  const { points } = profile
  if (points.length === 0) return []

  const coords: [number, number, number][] = []
  const endIdx = Math.min(points.length - 1, state.lowerIndex)
  for (let i = 0; i <= endIdx; i++) {
    const p = points[i]
    coords.push([p.lon, p.lat, p.ele])
  }
  coords.push([state.point.lon, state.point.lat, state.point.ele])
  return coords
}

/**
 * Formats milliseconds into MM:SS or H:MM:SS for HUD display.
 */
export function formatElapsedDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60

  const mm = String(minutes).padStart(2, "0")
  const ss = String(seconds).padStart(2, "0")
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`
  }
  return `${mm}:${ss}`
}

/**
 * Formats pace (seconds per km) into M:SS /km.
 */
export function formatPaceMinPerKm(paceSecPerKm: number): string {
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0) return "--:-- /km"
  const rounded = Math.round(paceSecPerKm)
  const mins = Math.floor(rounded / 60)
  const secs = rounded % 60
  return `${mins}:${String(secs).padStart(2, "0")} /km`
}
