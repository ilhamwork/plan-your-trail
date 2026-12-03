import type { TrackPoint, Waypoint } from "../types"
import {
  computeLegMovingMinutes,
  type EffortLevel,
  type RunnerLevel,
} from "./finish-time"

export type FatigueLevel = "none" | "moderate" | "ultra"

export interface RunnerEstimatorProfile {
  runnerLevel: RunnerLevel
  effortLevel: EffortLevel
}

const FATIGUE_PRESETS: Record<
  FatigueLevel,
  { maxSlowdownRatio: number; onsetRatio: number }
> = {
  // Constant effort pace from start to finish
  none: { maxSlowdownRatio: 0, onsetRatio: 1 },
  // +10% progressive slowdown starting at 50% of route
  moderate: { maxSlowdownRatio: 0.1, onsetRatio: 0.5 },
  // +20% progressive slowdown starting at 30% of route
  ultra: { maxSlowdownRatio: 0.2, onsetRatio: 0.3 },
}

export interface CheckpointEstimate {
  waypointId: string | undefined
  isFinish: boolean
  isCop: boolean
  name: string
  distanceKm: number // cumulative km
  legDistanceKm: number // distance from previous checkpoint (or Start)
  elevationM: number // elevation at this checkpoint
  legElevationGainM: number
  legElevationLossM: number
  legAvgGradient: number
  legEffectiveKm: number
  legDurationMinutes: number // moving time for this leg
  stopMinutes: number // planned stop time at this checkpoint (0 for finish)
  cumulativeStopMinutes: number // total stops taken BEFORE arriving at this CP + this CP's stop for next legs
  projectedElapsedTimeMinutes: number // elapsed minutes on arrival at this checkpoint
  projectedClockTime: string // HH:MM
  dayOffset: number // 0 = same day, 1 = next day (+1d), etc.
  isNight: boolean // true if arrival falls after sunset or before sunrise
  officialCutoffClockTime: string | null
  bufferMinutes: number | null
  maxPaceForCutoffMinPerKm: number | null // max km-effort pace (min/km) needed on this leg to hit cutoff
  status: "safe" | "warning" | "missed" | "no_cutoff"
}

export interface CutoffScheduleOptions {
  waypoints: Waypoint[]
  trackPoints: TrackPoint[]
  basePaceMinPerKm?: number
  runnerProfile?: RunnerEstimatorProfile
  startTimeStr: string
  /** Optional total race Cut Off Time (COT) in minutes from start, applied to Finish if Finish has no explicit cutoffTime */
  raceCotMinutes?: number | null
  fatigueLevel?: FatigueLevel
  defaultStopMinutes?: number
  raceDate?: string
  useKmEffort?: boolean
  finishLabel?: string
}

export interface CutoffSummary {
  configuredCount: number
  missedCount: number
  warningCount: number
  tightestPoint: {
    name: string
    isFinish: boolean
    bufferMinutes: number
    status: "safe" | "warning" | "missed"
  } | null
}

/**
 * Compute elevation gain and loss between two cumulative distances on the track.
 */
function computeSegmentElevationStats(
  trackPoints: TrackPoint[],
  startDistanceM: number,
  endDistanceM: number
): { gain: number; loss: number; startEle: number; endEle: number } {
  if (trackPoints.length < 2) {
    const ele = Math.round(trackPoints[0]?.ele ?? 0)
    return { gain: 0, loss: 0, startEle: ele, endEle: ele }
  }

  // Binary search for the first index i >= 1 where trackPoints[i].distance > startDistanceM
  let lo = 1
  let hi = trackPoints.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (trackPoints[mid].distance <= startDistanceM) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }

  let gain = 0
  let loss = 0
  let startEle = trackPoints[0].ele
  let endEle = trackPoints[trackPoints.length - 1].ele
  let foundStart = false

  for (let i = lo; i < trackPoints.length; i++) {
    const prev = trackPoints[i - 1]
    const curr = trackPoints[i]

    if (!foundStart) {
      startEle = prev.ele
      foundStart = true
    }

    if (prev.distance >= endDistanceM) {
      endEle = prev.ele
      break
    }

    const diff = curr.ele - prev.ele
    if (diff > 0) gain += diff
    else loss += Math.abs(diff)
    endEle = curr.ele
  }

  return {
    gain: Math.round(gain),
    loss: Math.round(loss),
    startEle: Math.round(startEle),
    endEle: Math.round(endEle),
  }
}

/**
 * Parse "HH:MM" into minutes since midnight. Returns null if invalid.
 */
function parseTimeToMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return h * 60 + m
}

/**
 * Convert minutes-since-midnight (possibly >= 1440 for overnight) to "HH:MM" + dayOffset.
 */
function minutesToClockTimeWithDay(totalMinutes: number): {
  clock: string
  dayOffset: number
} {
  const rounded = Math.round(totalMinutes)
  const dayOffset = Math.floor(rounded / 1440)
  const wrapped = ((rounded % 1440) + 1440) % 1440
  const h = Math.floor(wrapped / 60)
  const m = wrapped % 60
  return {
    clock: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
    dayOffset,
  }
}

/**
 * Format decimal pace (min/km) as "M:SS".
 */
export function formatPaceMinPerKm(paceDecimal: number): string {
  if (!Number.isFinite(paceDecimal) || paceDecimal <= 0) return "—"
  const totalSeconds = Math.round(paceDecimal * 60)
  const min = Math.floor(totalSeconds / 60)
  const sec = totalSeconds % 60
  return `${min}:${sec.toString().padStart(2, "0")}`
}

/**
 * Format minutes as human-readable duration (e.g., "1j 25m" or "1h 25m").
 */
export function formatDurationCompact(
  totalMinutes: number,
  hourUnit = "j",
  minUnit = "m"
): string {
  const rounded = Math.max(0, Math.round(totalMinutes))
  const h = Math.floor(rounded / 60)
  const m = rounded % 60
  if (h === 0) return `${m}${minUnit}`
  if (m === 0) return `${h}${hourUnit}`
  return `${h}${hourUnit} ${m}${minUnit}`
}

/**
 * Format signed cutoff/COP buffer minutes (e.g., +195 -> "+3j 15m", -25 -> "-25m").
 */
export function formatSignedBuffer(
  bufferMinutes: number,
  hourUnit = "j",
  minUnit = "m"
): string {
  const rounded = Math.round(bufferMinutes)
  const sign = rounded >= 0 ? "+" : "-"
  return `${sign}${formatDurationCompact(Math.abs(rounded), hourUnit, minUnit)}`
}

/**
 * Summarize COP / COT buffer statuses across a schedule to highlight the tightest cutoff point.
 */
export function summarizeCutoffSchedule(
  estimates: CheckpointEstimate[]
): CutoffSummary {
  const withCutoff = estimates.filter(
    (
      e
    ): e is CheckpointEstimate & {
      bufferMinutes: number
      status: "safe" | "warning" | "missed"
    } => e.bufferMinutes !== null && e.status !== "no_cutoff"
  )

  if (withCutoff.length === 0) {
    return {
      configuredCount: 0,
      missedCount: 0,
      warningCount: 0,
      tightestPoint: null,
    }
  }

  let missedCount = 0
  let warningCount = 0
  let tightest = withCutoff[0]

  for (const est of withCutoff) {
    if (est.status === "missed") missedCount++
    else if (est.status === "warning") warningCount++
    if (est.bufferMinutes < tightest.bufferMinutes) {
      tightest = est
    }
  }

  return {
    configuredCount: withCutoff.length,
    missedCount,
    warningCount,
    tightestPoint: {
      name: tightest.name,
      isFinish: tightest.isFinish,
      bufferMinutes: tightest.bufferMinutes,
      status: tightest.status,
    },
  }
}

/**
 * Lightweight NOAA-style sunrise & sunset estimation in local solar minutes-since-midnight.
 * Accurate within ~5-10 min for trail headlamp planning without external APIs.
 */
export function estimateSunWindowMinutes(
  lat: number,
  lon: number,
  dateStr?: string
): { sunriseMin: number; sunsetMin: number } {
  // Default Indonesia / tropical fallback if coordinates are invalid
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { sunriseMin: 5 * 60 + 45, sunsetMin: 18 * 60 }
  }

  let dayOfYear = 172 // ~June 21 default if no race date
  if (dateStr) {
    const parsed = new Date(`${dateStr}T00:00:00Z`)
    if (!Number.isNaN(parsed.getTime())) {
      const startOfYear = new Date(Date.UTC(parsed.getUTCFullYear(), 0, 1))
      dayOfYear =
        Math.floor((parsed.getTime() - startOfYear.getTime()) / 86_400_000) + 1
    }
  }

  const deg2rad = Math.PI / 180
  const rad2deg = 180 / Math.PI

  // Solar declination angle (radians)
  const declination =
    23.44 * deg2rad * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81))
  const latRad = Math.max(-65, Math.min(65, lat)) * deg2rad

  // Zenith angle 90.833° for official sunrise/sunset
  const cosHourAngle =
    (Math.cos(90.833 * deg2rad) - Math.sin(latRad) * Math.sin(declination)) /
    (Math.cos(latRad) * Math.cos(declination))

  const clampedCos = Math.max(-0.99, Math.min(0.99, cosHourAngle))
  const halfDayMinutes = (Math.acos(clampedCos) * rad2deg) * 4

  // Estimate standard timezone offset from longitude (rounded to nearest hour)
  const tzOffsetHours = Math.round(lon / 15)
  const solarNoonMin = 720 + (tzOffsetHours * 15 - lon) * 4

  return {
    sunriseMin: Math.round(solarNoonMin - halfDayMinutes),
    sunsetMin: Math.round(solarNoonMin + halfDayMinutes),
  }
}

/**
 * Determine whether a clock time (minutes since midnight, possibly >= 1440) is during night.
 */
function isClockTimeNight(
  clockMinutes: number,
  sunriseMin: number,
  sunsetMin: number
): boolean {
  const timeOfDay = ((Math.round(clockMinutes) % 1440) + 1440) % 1440
  return timeOfDay < sunriseMin || timeOfDay >= sunsetMin
}

/**
 * Progressive fatigue multiplier for a leg based on its midpoint along the route.
 */
function getLegFatigueMultiplier(
  midpointRatio: number,
  fatigueLevel: FatigueLevel
): number {
  const { maxSlowdownRatio, onsetRatio } = FATIGUE_PRESETS[fatigueLevel]
  if (maxSlowdownRatio <= 0 || midpointRatio <= onsetRatio) return 1
  const progress = Math.min(
    1,
    (midpointRatio - onsetRatio) / Math.max(0.01, 1 - onsetRatio)
  )
  return 1 + maxSlowdownRatio * progress
}

/**
 * Resolve cutoff clock time into absolute minutes from midnight of start day,
 * handling overnight races where cutoff clock (e.g. 02:00) is earlier than start (e.g. 22:00)
 * or previous checkpoint elapsed time.
 */
function resolveCutoffAbsoluteMinutes(
  cutoffMinOfDay: number,
  startTimeMinutes: number,
  minExpectedClockMinutes: number
): number {
  let candidate = cutoffMinOfDay
  // Ensure cutoff is after start time
  if (candidate < startTimeMinutes) {
    candidate += 1440
  }
  // If race spans >24h and previous CP is already past candidate by >12h, advance a day
  while (candidate < minExpectedClockMinutes - 720) {
    candidate += 1440
  }
  return candidate
}

/**
 * Calculate detailed per-leg race pacing & cutoff schedule across all waypoints + Finish.
 *
 * Thresholds:
 *   - missed:    buffer < 0
 *   - warning:   buffer < 30
 *   - safe:      buffer >= 30
 *   - no_cutoff: no cutoff time set
 */
export function calculateCutoffSchedule(
  options: CutoffScheduleOptions
): CheckpointEstimate[] {
  const {
    waypoints,
    trackPoints,
    basePaceMinPerKm = 7.5,
    runnerProfile,
    startTimeStr,
    raceCotMinutes = null,
    fatigueLevel = "none",
    defaultStopMinutes = 3,
    raceDate,
    useKmEffort = true,
    finishLabel = "Finish",
  } = options

  if (trackPoints.length === 0) return []

  const startTimeMinutes = parseTimeToMinutes(startTimeStr) ?? 360 // default 06:00
  const totalTrackDistanceM = trackPoints[trackPoints.length - 1].distance || 1
  const finishEle = Math.round(trackPoints[trackPoints.length - 1].ele)
  const fullTrackEleStats = runnerProfile
    ? computeSegmentElevationStats(trackPoints, 0, totalTrackDistanceM)
    : null
  const totalEffortDistanceForScaling = fullTrackEleStats
    ? totalTrackDistanceM / 1000 +
      fullTrackEleStats.gain / 100 +
      fullTrackEleStats.loss / 300
    : 0

  // Estimate sunrise/sunset at midpoint of track
  const midPt = trackPoints[Math.floor(trackPoints.length / 2)]
  const { sunriseMin, sunsetMin } = estimateSunWindowMinutes(
    midPt.lat,
    midPt.lon,
    raceDate
  )

  // Sort waypoints by cumulative distance and filter out Start (distance ~ 0)
  const sorted = [...waypoints]
    .filter((wp) => wp.distance > 50)
    .sort((a, b) => a.distance - b.distance)

  // Build list of stops ending with Finish
  interface StopNode {
    waypointId: string | undefined
    name: string
    distanceM: number
    elevationM: number
    isCop: boolean
    cutoffTime?: string
    stopMinutes: number
    isFinish: boolean
  }

  const nodes: StopNode[] = sorted.map((wp, idx) => {
    const isNearFinish =
      idx === sorted.length - 1 &&
      Math.abs(totalTrackDistanceM - wp.distance) <= 100
    const effectiveIsCop = wp.isCop ?? Boolean(wp.cutoffTime)
    return {
      waypointId: wp.id,
      name: wp.name,
      distanceM: wp.distance,
      elevationM: Math.round(wp.ele),
      isCop: effectiveIsCop,
      cutoffTime: effectiveIsCop ? wp.cutoffTime : undefined,
      stopMinutes: isNearFinish
        ? 0
        : wp.stopMinutes !== undefined
          ? Math.max(0, wp.stopMinutes)
          : defaultStopMinutes,
      isFinish: isNearFinish,
    }
  })

  if (nodes.length === 0 || !nodes[nodes.length - 1].isFinish) {
    nodes.push({
      waypointId: "__finish__",
      name: finishLabel,
      distanceM: totalTrackDistanceM,
      elevationM: finishEle,
      isCop: Boolean(raceCotMinutes && raceCotMinutes > 0),
      cutoffTime: undefined,
      stopMinutes: 0,
      isFinish: true,
    })
  }

  const estimates: CheckpointEstimate[] = []
  let prevDistanceM = 0
  let cumulativeMovingMinutes = 0
  let cumulativeStopMinutesBefore = 0
  let prevDepartureClockMinutes = startTimeMinutes

  for (const node of nodes) {
    const segStats = computeSegmentElevationStats(
      trackPoints,
      prevDistanceM,
      node.distanceM
    )

    const legDistanceM = Math.max(0, node.distanceM - prevDistanceM)
    const legDistanceKm = legDistanceM / 1000
    const legAvgGradient =
      legDistanceM > 0
        ? Math.round(((segStats.endEle - segStats.startEle) / legDistanceM) * 1000) / 10
        : 0

    const legEffectiveKm = useKmEffort
      ? legDistanceKm + segStats.gain * 0.01
      : legDistanceKm

    const midpointRatio =
      totalTrackDistanceM > 0
        ? (prevDistanceM + legDistanceM / 2) / totalTrackDistanceM
        : 0
    const fatigueMult = getLegFatigueMultiplier(midpointRatio, fatigueLevel)

    const legDurationMinutes = runnerProfile
      ? Math.max(
          1,
          Math.round(
            computeLegMovingMinutes({
              trackPoints,
              startDistanceM: prevDistanceM,
              endDistanceM: node.distanceM,
              totalDistanceM: totalTrackDistanceM,
              totalKmEffort: totalEffortDistanceForScaling,
              runnerLevel: runnerProfile.runnerLevel,
              effortLevel: runnerProfile.effortLevel,
            })
          )
        )
      : Math.round(legEffectiveKm * basePaceMinPerKm * fatigueMult)

    cumulativeMovingMinutes += legDurationMinutes
    const arrivalElapsedMinutes =
      cumulativeMovingMinutes + cumulativeStopMinutesBefore
    const arrivalClockMinutes = startTimeMinutes + arrivalElapsedMinutes
    const { clock: projectedClockTime, dayOffset } =
      minutesToClockTimeWithDay(arrivalClockMinutes)
    const isNight = isClockTimeNight(arrivalClockMinutes, sunriseMin, sunsetMin)

    let officialCutoffClockTime: string | null = null
    let bufferMinutes: number | null = null
    let maxPaceForCutoffMinPerKm: number | null = null
    let status: CheckpointEstimate["status"] = "no_cutoff"

    const parsedCutoff = node.cutoffTime
      ? parseTimeToMinutes(node.cutoffTime)
      : null

    if (parsedCutoff !== null && node.cutoffTime) {
      officialCutoffClockTime = node.cutoffTime.trim()
      const cutoffAbsMinutes = resolveCutoffAbsoluteMinutes(
        parsedCutoff,
        startTimeMinutes,
        prevDepartureClockMinutes
      )
      bufferMinutes = cutoffAbsMinutes - arrivalClockMinutes

      // Max pace allowed on this leg (from previous CP departure to this CP cutoff)
      const availableLegMinutes = cutoffAbsMinutes - prevDepartureClockMinutes
      if (legEffectiveKm > 0.05 && availableLegMinutes > 0) {
        maxPaceForCutoffMinPerKm = availableLegMinutes / legEffectiveKm
      }

      if (bufferMinutes < 0) {
        status = "missed"
      } else if (bufferMinutes < 30) {
        status = "warning"
      } else {
        status = "safe"
      }
    } else if (
      node.isFinish &&
      raceCotMinutes !== null &&
      Number.isFinite(raceCotMinutes) &&
      raceCotMinutes > 0
    ) {
      const cleanCot = Math.round(raceCotMinutes)
      const cutoffAbsMinutes = startTimeMinutes + cleanCot
      const { clock, dayOffset: cotDayOffset } =
        minutesToClockTimeWithDay(cutoffAbsMinutes)
      officialCutoffClockTime =
        cotDayOffset > 0 ? `${clock} (+${cotDayOffset}d)` : clock
      bufferMinutes = cleanCot - arrivalElapsedMinutes

      const availableLegMinutes = cutoffAbsMinutes - prevDepartureClockMinutes
      if (legEffectiveKm > 0.05 && availableLegMinutes > 0) {
        maxPaceForCutoffMinPerKm = availableLegMinutes / legEffectiveKm
      }

      if (bufferMinutes < 0) {
        status = "missed"
      } else if (bufferMinutes < 30) {
        status = "warning"
      } else {
        status = "safe"
      }
    }

    estimates.push({
      waypointId: node.waypointId,
      isFinish: node.isFinish,
      isCop: node.isCop || (node.isFinish && officialCutoffClockTime !== null),
      name: node.name,
      distanceKm: node.distanceM / 1000,
      legDistanceKm,
      elevationM: node.elevationM,
      legElevationGainM: segStats.gain,
      legElevationLossM: segStats.loss,
      legAvgGradient,
      legEffectiveKm,
      legDurationMinutes,
      stopMinutes: node.stopMinutes,
      cumulativeStopMinutes: cumulativeStopMinutesBefore,
      projectedElapsedTimeMinutes: arrivalElapsedMinutes,
      projectedClockTime,
      dayOffset,
      isNight,
      officialCutoffClockTime,
      bufferMinutes,
      maxPaceForCutoffMinPerKm,
      status,
    })

    // Add stop time AFTER arriving at this checkpoint (for departure to next leg)
    cumulativeStopMinutesBefore += node.stopMinutes
    prevDepartureClockMinutes = arrivalClockMinutes + node.stopMinutes
    prevDistanceM = node.distanceM
  }

  return estimates
}
