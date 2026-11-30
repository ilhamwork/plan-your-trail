import type { RouteStats, TrackPoint, Waypoint } from "../types"

export type RunnerLevel = "beginner" | "intermediate" | "competitive"

export type EffortLevel = "low" | "medium" | "high"

export interface HeartRateInput {
  age?: number | null
  maxHr?: number | null
  restingHr?: number | null
}

export type HrCalculationMethod =
  | "none"
  | "tanaka_age"
  | "max_hr_pct"
  | "karvonen_hrr"

export interface HeartRateGuidance {
  method: HrCalculationMethod
  effectiveMaxHr: number | null
  tanakaMaxHr: number | null
  zoneCode: "Z2" | "Z2-Z3" | "Z3-Z4"
  avgBpmRange: { min: number; max: number } | null
  climbCapBpm: number | null
}

export interface RunnerLevelConfig {
  /** Equivalent sustainable 10K flat pace in decimal min/km */
  ref10kPaceMinPerKm: number
  /** Modified Riegel endurance exponent applied across route effort distance */
  riegelExponent: number
  /** Braking caution multiplier on steep descents (< -12%) */
  steepDescentBraking: number
}

export const RUNNER_LEVEL_CONFIGS: Record<RunnerLevel, RunnerLevelConfig> = {
  beginner: {
    ref10kPaceMinPerKm: 7.1,
    riegelExponent: 1.11,
    steepDescentBraking: 1.25,
  },
  intermediate: {
    ref10kPaceMinPerKm: 5.65,
    riegelExponent: 1.09,
    steepDescentBraking: 0.9,
  },
  competitive: {
    ref10kPaceMinPerKm: 4.2,
    riegelExponent: 1.065,
    steepDescentBraking: 0.65,
  },
}

interface EffortConfig {
  zoneCode: "Z2" | "Z2-Z3" | "Z3-Z4"
  /** Initial moving pace multiplier (< 1 is faster, > 1 is more conservative) */
  paceMultiplier: number
  /** Late-race progressive fatigue onset (fraction of route distance) */
  fatigueOnsetRatio: number
  /** Base max slowdown ratio at 100% route completion */
  baseMaxSlowdownRatio: number
  /** Extra slowdown added on long ultra efforts (> 45 km-effort) */
  ultraExtraSlowdownRatio: number
  pctMaxHr: { min: number; max: number; climbCap: number }
  pctHrr: { min: number; max: number; climbCap: number }
}

export const EFFORT_CONFIGS: Record<EffortLevel, EffortConfig> = {
  low: {
    zoneCode: "Z2",
    paceMultiplier: 1.09,
    fatigueOnsetRatio: 0.55,
    baseMaxSlowdownRatio: 0.06,
    ultraExtraSlowdownRatio: 0.02,
    pctMaxHr: { min: 0.65, max: 0.75, climbCap: 0.8 },
    pctHrr: { min: 0.6, max: 0.7, climbCap: 0.76 },
  },
  medium: {
    zoneCode: "Z2-Z3",
    paceMultiplier: 1.0,
    fatigueOnsetRatio: 0.45,
    baseMaxSlowdownRatio: 0.12,
    ultraExtraSlowdownRatio: 0.04,
    pctMaxHr: { min: 0.75, max: 0.83, climbCap: 0.87 },
    pctHrr: { min: 0.7, max: 0.8, climbCap: 0.85 },
  },
  high: {
    zoneCode: "Z3-Z4",
    paceMultiplier: 0.92,
    fatigueOnsetRatio: 0.35,
    baseMaxSlowdownRatio: 0.16,
    ultraExtraSlowdownRatio: 0.1,
    pctMaxHr: { min: 0.83, max: 0.9, climbCap: 0.92 },
    pctHrr: { min: 0.8, max: 0.88, climbCap: 0.91 },
  },
}

export interface FinishTimeEstimateOptions {
  trackPoints?: TrackPoint[]
  stats: RouteStats
  waypoints?: Waypoint[]
  runnerLevel: RunnerLevel
  effortLevel: EffortLevel
  defaultStopMinutes?: number
  hrInput?: HeartRateInput
  /** Optional overall race Cut Off Time (COT) in total minutes from start */
  raceCotMinutes?: number | null
}

export type CutoffStatus = "safe" | "warning" | "caution_range" | "missed"

export interface RaceCotComparison {
  cotMinutes: number
  /** Positive = buffer ahead of COT, negative = over COT */
  bufferMinutes: number
  /** Worst-case buffer using upper bound of likelyRangeMinutes */
  worstCaseBufferMinutes: number
  status: CutoffStatus
}

export interface FinishTimeEstimateResult {
  totalMinutes: number
  movingMinutes: number
  stopMinutes: number
  likelyRangeMinutes: {
    min: number
    max: number
  }
  kmEffort: number
  hasAltitudePenalty: boolean
  maxElevationM: number
  highEffortLongRouteWarning: boolean
  hrGuidance: HeartRateGuidance
  cotComparison: RaceCotComparison | null
}

/**
 * Estimate Max HR from age using the Tanaka et al. (2001) equation: 208 - 0.7 * age.
 */
export function estimateTanakaMaxHr(age: number): number | null {
  if (!Number.isFinite(age) || age < 12 || age > 95) return null
  return Math.round(208 - 0.7 * age)
}

/**
 * Compute target Heart Rate range (average + steep-climb ceiling) for the chosen effort.
 * Upgrades automatically from Tanaka -> %MaxHR -> Karvonen HRR as more inputs are provided.
 */
export function calculateHeartRateGuidance(
  effortLevel: EffortLevel,
  hrInput?: HeartRateInput
): HeartRateGuidance {
  const cfg = EFFORT_CONFIGS[effortLevel]
  const rawAge = hrInput?.age ?? null
  const rawMax = hrInput?.maxHr ?? null
  const rawRest = hrInput?.restingHr ?? null

  const tanakaMaxHr =
    rawAge !== null && Number.isFinite(rawAge) ? estimateTanakaMaxHr(rawAge) : null

  const validManualMax =
    rawMax !== null && Number.isFinite(rawMax) && rawMax >= 110 && rawMax <= 230
      ? Math.round(rawMax)
      : null

  const effectiveMaxHr = validManualMax ?? tanakaMaxHr

  if (effectiveMaxHr === null) {
    return {
      method: "none",
      effectiveMaxHr: null,
      tanakaMaxHr,
      zoneCode: cfg.zoneCode,
      avgBpmRange: null,
      climbCapBpm: null,
    }
  }

  const validRestingHr =
    rawRest !== null &&
    Number.isFinite(rawRest) &&
    rawRest >= 30 &&
    rawRest <= 110 &&
    rawRest <= effectiveMaxHr - 25
      ? Math.round(rawRest)
      : null

  if (validRestingHr !== null) {
    const reserve = effectiveMaxHr - validRestingHr
    return {
      method: "karvonen_hrr",
      effectiveMaxHr,
      tanakaMaxHr,
      zoneCode: cfg.zoneCode,
      avgBpmRange: {
        min: Math.round(validRestingHr + cfg.pctHrr.min * reserve),
        max: Math.round(validRestingHr + cfg.pctHrr.max * reserve),
      },
      climbCapBpm: Math.round(validRestingHr + cfg.pctHrr.climbCap * reserve),
    }
  }

  return {
    method: validManualMax !== null ? "max_hr_pct" : "tanaka_age",
    effectiveMaxHr,
    tanakaMaxHr,
    zoneCode: cfg.zoneCode,
    avgBpmRange: {
      min: Math.round(effectiveMaxHr * cfg.pctMaxHr.min),
      max: Math.round(effectiveMaxHr * cfg.pctMaxHr.max),
    },
    climbCapBpm: Math.round(effectiveMaxHr * cfg.pctMaxHr.climbCap),
  }
}

/**
 * Empirical trail slope pace multiplier M_slope(g), where g is decimal grade (e.g. +0.10 = +10%).
 * Combines empirical GAP (gentle downhill assist, steep downhill braking) with power-hiking on steep climbs.
 */
export function getSlopePaceMultiplier(
  decimalGrade: number,
  steepDescentBraking: number
): number {
  const g = Math.max(-0.45, Math.min(0.45, decimalGrade))

  if (g >= 0) {
    if (g <= 0.2) {
      return 1 + 8.5 * g + 22 * Math.pow(g, 1.65)
    }
    // Above +20%, runners transition fully to steady power-hiking
    const atTwentyPct = 1 + 8.5 * 0.2 + 22 * Math.pow(0.2, 1.65)
    return atTwentyPct + (g - 0.2) * 19.5
  }

  // Gentle-to-moderate downhill (-12% to 0%): optimal gravity assist near -6%
  if (g >= -0.12) {
    const normalized = (g + 0.06) / 0.06
    return 0.89 + 0.11 * normalized * normalized
  }

  // Steep technical downhill (< -12%): eccentric quad braking slows pace down
  const excessSteepness = Math.abs(g) - 0.12
  const rawPenalty =
    excessSteepness * 4.2 + Math.pow(excessSteepness, 1.5) * 8.0
  return 1 + steepDescentBraking * rawPenalty
}

/**
 * Hypoxic altitude slowdown above 1,200 m (~5% slower per 1,000 m above 1,200 m).
 */
export function getAltitudeMultiplier(elevationM: number): number {
  if (!Number.isFinite(elevationM) || elevationM <= 1200) return 1
  return 1 + 0.05 * ((elevationM - 1200) / 1000)
}

/**
 * Progressive fatigue multiplier at a given fractional position [0..1] along the route.
 */
export function getEffortFatigueMultiplier(
  routeProgressRatio: number,
  effortLevel: EffortLevel,
  totalKmEffort: number
): number {
  const cfg = EFFORT_CONFIGS[effortLevel]
  if (routeProgressRatio <= cfg.fatigueOnsetRatio) return 1

  const ultraScale = Math.max(0, Math.min(1, (totalKmEffort - 25) / 45))
  const maxSlowdown =
    cfg.baseMaxSlowdownRatio + cfg.ultraExtraSlowdownRatio * ultraScale

  const progress = Math.min(
    1,
    (routeProgressRatio - cfg.fatigueOnsetRatio) /
      Math.max(0.01, 1 - cfg.fatigueOnsetRatio)
  )
  return 1 + maxSlowdown * Math.pow(progress, 1.25)
}

/**
 * Compute sustainable flat-equivalent base pace (min/km) scaled for total route effort
 * via modified Riegel endurance decay, adjusted by chosen Effort level.
 */
export function getEnduranceScaledBasePace(
  runnerLevel: RunnerLevel,
  effortLevel: EffortLevel,
  totalKmEffort: number
): number {
  const levelCfg = RUNNER_LEVEL_CONFIGS[runnerLevel]
  const effortCfg = EFFORT_CONFIGS[effortLevel]
  const effectiveEffortKm = Math.max(10, totalKmEffort)
  const enduranceDecay = Math.pow(
    effectiveEffortKm / 10,
    levelCfg.riegelExponent - 1
  )
  return (
    levelCfg.ref10kPaceMinPerKm * enduranceDecay * effortCfg.paceMultiplier
  )
}

/**
 * Interpolate elevation at an exact cumulative distance along trackPoints.
 */
function interpolateElevationAtDistance(
  trackPoints: TrackPoint[],
  targetDistM: number
): number {
  if (trackPoints.length === 0) return 0
  if (targetDistM <= trackPoints[0].distance) return trackPoints[0].ele
  const last = trackPoints[trackPoints.length - 1]
  if (targetDistM >= last.distance) return last.ele

  let lo = 0
  let hi = trackPoints.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (trackPoints[mid].distance <= targetDistM) lo = mid
    else hi = mid
  }

  const p0 = trackPoints[lo]
  const p1 = trackPoints[hi]
  const span = p1.distance - p0.distance
  if (span <= 0) return p0.ele
  const t = (targetDistM - p0.distance) / span
  return p0.ele + t * (p1.ele - p0.ele)
}

/**
 * Integrate realistic moving duration (in unrounded minutes) between [startDistanceM, endDistanceM]
 * using ~150m smoothed chunks so GPS vertical jitter is filtered out while preserving real climbs/descents.
 */
export function computeLegMovingMinutes(params: {
  trackPoints: TrackPoint[]
  startDistanceM: number
  endDistanceM: number
  totalDistanceM: number
  totalKmEffort: number
  runnerLevel: RunnerLevel
  effortLevel: EffortLevel
}): number {
  const {
    trackPoints,
    startDistanceM,
    endDistanceM,
    totalDistanceM,
    totalKmEffort,
    runnerLevel,
    effortLevel,
  } = params

  const spanM = endDistanceM - startDistanceM
  if (spanM <= 0 || trackPoints.length === 0) return 0

  const basePace = getEnduranceScaledBasePace(
    runnerLevel,
    effortLevel,
    totalKmEffort
  )
  const steepBraking = RUNNER_LEVEL_CONFIGS[runnerLevel].steepDescentBraking

  // Slice into uniform ~150m chunks (at least 1 chunk) to suppress point-to-point GPS noise
  const targetChunkM = 150
  const chunkCount = Math.max(1, Math.round(spanM / targetChunkM))
  const stepM = spanM / chunkCount

  let totalMinutes = 0
  let prevDist = startDistanceM
  let prevEle = interpolateElevationAtDistance(trackPoints, startDistanceM)

  for (let c = 1; c <= chunkCount; c++) {
    const nextDist = c === chunkCount ? endDistanceM : startDistanceM + c * stepM
    const nextEle = interpolateElevationAtDistance(trackPoints, nextDist)
    const dM = nextDist - prevDist

    if (dM > 0) {
      const grade = (nextEle - prevEle) / dM
      const avgEle = (prevEle + nextEle) / 2
      const midpointRatio =
        totalDistanceM > 0 ? (prevDist + dM / 2) / totalDistanceM : 0

      const slopeMult = getSlopePaceMultiplier(grade, steepBraking)
      const altMult = getAltitudeMultiplier(avgEle)
      const fatigueMult = getEffortFatigueMultiplier(
        midpointRatio,
        effortLevel,
        totalKmEffort
      )

      const chunkPaceMinPerKm = basePace * slopeMult * altMult * fatigueMult
      totalMinutes += (dM / 1000) * chunkPaceMinPerKm
    }

    prevDist = nextDist
    prevEle = nextEle
  }

  return totalMinutes
}

/**
 * Sum total planned aid station stop minutes across waypoints (excluding Start and Finish).
 */
export function computeTotalWaypointStopMinutes(
  waypoints: Waypoint[] | undefined,
  totalDistanceM: number,
  defaultStopMinutes: number
): number {
  if (!waypoints || waypoints.length === 0) return 0
  const sorted = [...waypoints]
    .filter((wp) => wp.distance > 50)
    .sort((a, b) => a.distance - b.distance)

  let totalStop = 0
  sorted.forEach((wp, idx) => {
    const isNearFinish =
      idx === sorted.length - 1 && Math.abs(totalDistanceM - wp.distance) <= 100
    if (isNearFinish) return
    const mins =
      wp.stopMinutes !== undefined
        ? Math.max(0, wp.stopMinutes)
        : Math.max(0, defaultStopMinutes)
    totalStop += mins
  })
  return totalStop
}

/**
 * Unified Trail Finish Time Estimator.
 * Uses chunk-level GPX simulation when trackPoints are available, or macro stats fallback otherwise.
 */
export function estimateFinishTime(
  options: FinishTimeEstimateOptions
): FinishTimeEstimateResult {
  const {
    trackPoints = [],
    stats,
    waypoints = [],
    runnerLevel,
    effortLevel,
    defaultStopMinutes = 3,
    hrInput,
    raceCotMinutes = null,
  } = options

  const distanceM = Math.max(
    0,
    trackPoints.length > 0
      ? trackPoints[trackPoints.length - 1].distance
      : stats.totalDistance
  )
  const distanceKm = distanceM / 1000
  const gainM = Math.max(0, stats.elevationGain)
  const lossM = Math.max(0, stats.elevationLoss)
  const maxElevationM = Math.round(stats.highestPoint || 0)

  // Macro effort distance including climbing (+1 km / 100m D+) and eccentric descent load (+1 km / 300m D-)
  const effortDistanceForScaling = distanceKm + gainM / 100 + lossM / 300
  const classicKmEffort = Math.round((distanceKm + gainM / 100) * 10) / 10

  const hrGuidance = calculateHeartRateGuidance(effortLevel, hrInput)

  if (distanceKm <= 0) {
    return {
      totalMinutes: 0,
      movingMinutes: 0,
      stopMinutes: 0,
      likelyRangeMinutes: { min: 0, max: 0 },
      kmEffort: 0,
      hasAltitudePenalty: false,
      maxElevationM,
      highEffortLongRouteWarning: false,
      hrGuidance,
      cotComparison: null,
    }
  }

  let rawMovingMinutes = 0

  if (trackPoints.length >= 2) {
    // Split along the exact same stop nodes as calculateCutoffSchedule so rounded leg sums match!
    const sortedWps = [...waypoints]
      .filter((wp) => wp.distance > 50 && wp.distance < distanceM - 100)
      .sort((a, b) => a.distance - b.distance)

    const boundaries = [0, ...sortedWps.map((w) => w.distance), distanceM]
    for (let i = 1; i < boundaries.length; i++) {
      const legMin = computeLegMovingMinutes({
        trackPoints,
        startDistanceM: boundaries[i - 1],
        endDistanceM: boundaries[i],
        totalDistanceM: distanceM,
        totalKmEffort: effortDistanceForScaling,
        runnerLevel,
        effortLevel,
      })
      rawMovingMinutes += Math.round(legMin)
    }
  } else {
    // Fallback when only summary RouteStats are provided
    const basePace = getEnduranceScaledBasePace(
      runnerLevel,
      effortLevel,
      effortDistanceForScaling
    )
    const avgEle =
      stats.averageElevation ?? (stats.highestPoint + stats.lowestPoint) / 2
    const altMult = getAltitudeMultiplier(avgEle)
    const avgFatigue = getEffortFatigueMultiplier(
      0.7,
      effortLevel,
      effortDistanceForScaling
    )
    rawMovingMinutes = Math.round(
      (distanceKm + gainM * 0.01 + lossM * 0.002) *
        basePace *
        altMult *
        avgFatigue
    )
  }

  const movingMinutes = Math.max(1, Math.round(rawMovingMinutes))
  const stopMinutes = computeTotalWaypointStopMinutes(
    waypoints,
    distanceM,
    defaultStopMinutes
  )
  const totalMinutes = movingMinutes + stopMinutes

  // Uncertainty band: 6% baseline + up to 4% extra for steep/high-altitude/ultra courses
  const vertDensity = distanceKm > 0 ? gainM / distanceKm : 0 // m/km
  const steepSpread = Math.min(0.025, (vertDensity / 100) * 0.025)
  const ultraSpread = Math.min(0.015, (movingMinutes / 600) * 0.015)
  const spreadRatio = 0.06 + steepSpread + ultraSpread // 6% to 10%

  const minMinutes = Math.max(
    1,
    Math.round(movingMinutes * (1 - spreadRatio * 0.85)) + stopMinutes
  )
  const maxMinutes = Math.max(
    minMinutes + 1,
    Math.round(movingMinutes * (1 + spreadRatio * 1.15)) + stopMinutes
  )

  let cotComparison: RaceCotComparison | null = null
  if (
    raceCotMinutes !== null &&
    Number.isFinite(raceCotMinutes) &&
    raceCotMinutes > 0
  ) {
    const cleanCot = Math.round(raceCotMinutes)
    const bufferMinutes = cleanCot - totalMinutes
    const worstCaseBufferMinutes = cleanCot - maxMinutes
    // Warning threshold scales slightly (min 30m, or ~5% of race COT up to 45m)
    const warnThreshold = Math.min(45, Math.max(30, Math.round(cleanCot * 0.05)))

    let status: CutoffStatus
    if (bufferMinutes < 0) {
      status = "missed"
    } else if (bufferMinutes < warnThreshold) {
      status = "warning"
    } else if (worstCaseBufferMinutes < 0) {
      status = "caution_range"
    } else {
      status = "safe"
    }

    cotComparison = {
      cotMinutes: cleanCot,
      bufferMinutes,
      worstCaseBufferMinutes,
      status,
    }
  }

  return {
    totalMinutes,
    movingMinutes,
    stopMinutes,
    likelyRangeMinutes: {
      min: minMinutes,
      max: maxMinutes,
    },
    kmEffort: classicKmEffort,
    hasAltitudePenalty: maxElevationM > 1200,
    maxElevationM,
    highEffortLongRouteWarning: effortLevel === "high" && movingMinutes >= 240,
    hrGuidance,
    cotComparison,
  }
}
