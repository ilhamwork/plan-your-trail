import type { Segment, TrackPoint, WaypointSegment } from "./types"

export type TipStrategyTag =
  | "summit_over"
  | "valley_crossing"
  | "power_hike"
  | "sustained_climb"
  | "tempo_uphill"
  | "steep_descent"
  | "fatigued_descent"
  | "runnable_descent"
  | "rolling_effort"
  | "pace_control"
  | "recovery_transition"
  | "final_push"
  | "cruise"

export interface SegmentProTip {
  tag: TipStrategyTag
  tagLabel: string
  headline: string
  bullets: string[]
  maxGradient: number
  minGradient: number
  maxElevation: number
  /** Accurate dominant peak grade string for UI header (e.g. "+24.5%", "-38.0%", or "+22% / -19%"). */
  peakGradeDisplay: string
  /** ITRA-style effort distance in km-effort (distanceKm + elevationGain / 100). */
  kmEffort: number
}

interface SegmentLike {
  startKm: number
  endKm: number
  distance: number
  elevationGain: number
  elevationLoss: number
  avgGradient: number
  startElevation: number
  endElevation: number
  startIndex: number
  endIndex: number
}

type SegmentShape =
  | "summit_over"
  | "valley_dip"
  | "back_loaded_climb"
  | "front_loaded_climb"
  | "oscillating_rolling"
  | "steady"

interface SegmentProfile {
  distKm: number
  gain: number
  loss: number
  gainPerKm: number
  lossPerKm: number
  verticalDensity: number
  kmEffort: number
  steepClimbDistM: number
  steepClimbShare: number
  uphillDistM: number
  uphillShare: number
  flatDistM: number
  flatShare: number
  downhillDistM: number
  downhillShare: number
  steepDescentDistM: number
  steepDescentShare: number
  peakClimbGrad: number
  peakClimbKm: number
  peakDescentGrad: number
  peakDescentKm: number
  maxElevation: number
  maxEleKm: number
  minElevation: number
  minEleKm: number
  avgElevation: number
  shape: SegmentShape
  summitRiseM: number
  summitDropM: number
  valleyDropM: number
  valleyRiseM: number
}

interface RouteContext {
  totalDistKm: number
  totalGain: number
  totalLoss: number
  totalKmEffort: number
  maxSegGain: number
  maxSegGainIdx: number
  maxSegLoss: number
  maxSegLossIdx: number
  priorGainByIdx: number[]
  priorLossByIdx: number[]
  priorKmEffortByIdx: number[]
}

type SecondaryTopic =
  | "altitude"
  | "localized_steep_climb"
  | "localized_steep_descent"
  | "fueling"
  | "next_big_climb"
  | "prev_transition"
  | "late_fatigue"
  | "crux_share"

interface SecondaryCandidate {
  topic: SecondaryTopic
  score: number
  text: string
}

const TAG_LABELS: Record<"id" | "en", Record<TipStrategyTag, string>> = {
  id: {
    summit_over: "Naik-Turun Puncak",
    valley_crossing: "Turun-Naik Lembah",
    power_hike: "Power Hike",
    sustained_climb: "Tanjakan Panjang",
    tempo_uphill: "Tanjakan Runnable",
    steep_descent: "Jaga Lutut & Paha",
    fatigued_descent: "Turunan Kaki Lelah",
    runnable_descent: "Curi Waktu",
    rolling_effort: "Rolling — Atur Effort",
    pace_control: "Tahan Pace Awal",
    recovery_transition: "Transisi Recovery",
    final_push: "Menuju Finish",
    cruise: "Ritme Stabil",
  },
  en: {
    summit_over: "Summit Over",
    valley_crossing: "Valley Crossing",
    power_hike: "Power Hike",
    sustained_climb: "Sustained Climb",
    tempo_uphill: "Runnable Uphill",
    steep_descent: "Protect Quads",
    fatigued_descent: "Tired-Legs Descent",
    runnable_descent: "Bank Time",
    rolling_effort: "Rolling Effort",
    pace_control: "Hold Back Early",
    recovery_transition: "Recovery Window",
    final_push: "Final Push",
    cruise: "Steady Cruise",
  },
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function formatElev(value: number, isId: boolean): string {
  return Math.round(value).toLocaleString(isId ? "id-ID" : "en-US")
}

function pickVariant<T>(variants: readonly T[], seed: number): T {
  const index = ((seed % variants.length) + variants.length) % variants.length
  return variants[index]
}

/**
 * Layer 1: Scan smoothed distance windows (~150 m, fallback 50 m for short segments)
 * inside [startIndex, endIndex] to compute gradient-zone shares, robust peak slopes
 * with KM locations, and internal elevation geometry without GPS spike distortion.
 */
function analyzeSegmentProfile(
  segment: SegmentLike,
  trackPoints: TrackPoint[]
): SegmentProfile {
  const distM = Math.max(1, segment.distance)
  const distKm = distM / 1000
  const gain = Math.max(0, segment.elevationGain)
  const loss = Math.max(0, segment.elevationLoss)
  const kmEffort = distKm + gain / 100

  if (trackPoints.length === 0) {
    const fallbackGrad = round1(segment.avgGradient)
    return {
      distKm,
      gain,
      loss,
      gainPerKm: gain / distKm,
      lossPerKm: loss / distKm,
      verticalDensity: (gain + loss) / distKm,
      kmEffort,
      steepClimbDistM: fallbackGrad > 15 ? distM : 0,
      steepClimbShare: fallbackGrad > 15 ? 1 : 0,
      uphillDistM: fallbackGrad > 5 && fallbackGrad <= 15 ? distM : 0,
      uphillShare: fallbackGrad > 5 && fallbackGrad <= 15 ? 1 : 0,
      flatDistM: Math.abs(fallbackGrad) <= 5 ? distM : 0,
      flatShare: Math.abs(fallbackGrad) <= 5 ? 1 : 0,
      downhillDistM: fallbackGrad < -5 && fallbackGrad >= -15 ? distM : 0,
      downhillShare: fallbackGrad < -5 && fallbackGrad >= -15 ? 1 : 0,
      steepDescentDistM: fallbackGrad < -15 ? distM : 0,
      steepDescentShare: fallbackGrad < -15 ? 1 : 0,
      peakClimbGrad: fallbackGrad,
      peakClimbKm: round1(segment.startKm),
      peakDescentGrad: fallbackGrad,
      peakDescentKm: round1(segment.startKm),
      maxElevation: Math.round(Math.max(segment.startElevation, segment.endElevation)),
      maxEleKm: round1(segment.startKm),
      minElevation: Math.round(Math.min(segment.startElevation, segment.endElevation)),
      minEleKm: round1(segment.startKm),
      avgElevation: Math.round((segment.startElevation + segment.endElevation) / 2),
      shape: "steady",
      summitRiseM: 0,
      summitDropM: 0,
      valleyDropM: 0,
      valleyRiseM: 0,
    }
  }

  const sIdx = Math.max(0, Math.min(segment.startIndex, trackPoints.length - 1))
  const eIdx = Math.max(sIdx, Math.min(segment.endIndex, trackPoints.length - 1))

  let maxEle = -Infinity
  let maxEleKm = segment.startKm
  let minEle = Infinity
  let minEleKm = segment.startKm
  let eleSum = 0
  let eleCount = 0

  let peakClimbGrad = -Infinity
  let peakClimbKm = segment.startKm
  let peakDescentGrad = Infinity
  let peakDescentKm = segment.startKm

  let steepClimbDistM = 0
  let uphillDistM = 0
  let flatDistM = 0
  let downhillDistM = 0
  let steepDescentDistM = 0

  let first40Gain = 0
  let last40Gain = 0
  const startDistM = trackPoints[sIdx].distance
  const split40Dist = startDistM + distM * 0.4
  const split60Dist = startDistM + distM * 0.6

  const windowTargetM = distM < 350 ? 50 : 150
  const minSpanM = distM < 350 ? 25 : 80

  let left = sIdx
  for (let right = sIdx; right <= eIdx; right++) {
    const pt = trackPoints[right]
    eleSum += pt.ele
    eleCount++

    if (pt.ele > maxEle) {
      maxEle = pt.ele
      maxEleKm = pt.distance / 1000
    }
    if (pt.ele < minEle) {
      minEle = pt.ele
      minEleKm = pt.distance / 1000
    }

    if (right > sIdx) {
      const prev = trackPoints[right - 1]
      const stepDist = Math.max(0, pt.distance - prev.distance)
      const stepEle = pt.ele - prev.ele

      if (stepEle > 0) {
        if (pt.distance <= split40Dist) first40Gain += stepEle
        if (pt.distance >= split60Dist) last40Gain += stepEle
      }

      while (left < right && pt.distance - trackPoints[left].distance > windowTargetM) {
        left++
      }

      const span = pt.distance - trackPoints[left].distance
      const localGrad =
        span >= minSpanM
          ? Math.max(-45, Math.min(45, ((pt.ele - trackPoints[left].ele) / span) * 100))
          : stepDist > 1
            ? Math.max(-45, Math.min(45, (stepEle / stepDist) * 100))
            : segment.avgGradient

      if (span >= minSpanM) {
        if (localGrad > peakClimbGrad) {
          peakClimbGrad = localGrad
          peakClimbKm = (pt.distance + trackPoints[left].distance) / 2000
        }
        if (localGrad < peakDescentGrad) {
          peakDescentGrad = localGrad
          peakDescentKm = (pt.distance + trackPoints[left].distance) / 2000
        }
      }

      if (localGrad > 15) steepClimbDistM += stepDist
      else if (localGrad > 5) uphillDistM += stepDist
      else if (localGrad < -15) steepDescentDistM += stepDist
      else if (localGrad < -5) downhillDistM += stepDist
      else flatDistM += stepDist
    }
  }

  if (peakClimbGrad === -Infinity) {
    const fallbackDist = Math.max(1, trackPoints[eIdx].distance - trackPoints[sIdx].distance)
    const fallback = Math.max(
      -45,
      Math.min(45, ((trackPoints[eIdx].ele - trackPoints[sIdx].ele) / fallbackDist) * 100)
    )
    peakClimbGrad = fallback
    peakDescentGrad = fallback
  }

  const startEle = trackPoints[sIdx].ele
  const endEle = trackPoints[eIdx].ele
  const summitRiseM = Math.max(0, maxEle - startEle)
  const summitDropM = Math.max(0, maxEle - endEle)
  const valleyDropM = Math.max(0, startEle - minEle)
  const valleyRiseM = Math.max(0, endEle - minEle)

  const maxElePos = (maxEleKm - segment.startKm) / Math.max(0.01, distKm)
  const minElePos = (minEleKm - segment.startKm) / Math.max(0.01, distKm)

  const gainPerKm = gain / distKm
  const lossPerKm = loss / distKm
  const verticalDensity = (gain + loss) / distKm

  let shape: SegmentShape = "steady"
  if (
    summitRiseM >= 100 &&
    summitDropM >= 100 &&
    maxElePos >= 0.15 &&
    maxElePos <= 0.85
  ) {
    shape = "summit_over"
  } else if (
    valleyDropM >= 100 &&
    valleyRiseM >= 100 &&
    minElePos >= 0.15 &&
    minElePos <= 0.85
  ) {
    shape = "valley_dip"
  } else if (gain >= 150 && gain > loss * 1.4) {
    if (last40Gain / Math.max(1, gain) >= 0.55) {
      shape = "back_loaded_climb"
    } else if (first40Gain / Math.max(1, gain) >= 0.55) {
      shape = "front_loaded_climb"
    }
  } else if (gain >= 50 && loss >= 50 && verticalDensity >= 50) {
    shape = "oscillating_rolling"
  }

  return {
    distKm,
    gain,
    loss,
    gainPerKm,
    lossPerKm,
    verticalDensity,
    kmEffort,
    steepClimbDistM,
    steepClimbShare: steepClimbDistM / distM,
    uphillDistM,
    uphillShare: uphillDistM / distM,
    flatDistM,
    flatShare: flatDistM / distM,
    downhillDistM,
    downhillShare: downhillDistM / distM,
    steepDescentDistM,
    steepDescentShare: steepDescentDistM / distM,
    peakClimbGrad: round1(peakClimbGrad),
    peakClimbKm: round1(peakClimbKm),
    peakDescentGrad: round1(peakDescentGrad),
    peakDescentKm: round1(peakDescentKm),
    maxElevation: Math.round(maxEle === -Infinity ? 0 : maxEle),
    maxEleKm: round1(maxEleKm),
    minElevation: Math.round(minEle === Infinity ? 0 : minEle),
    minEleKm: round1(minEleKm),
    avgElevation: Math.round(eleCount > 0 ? eleSum / eleCount : 0),
    shape,
    summitRiseM: Math.round(summitRiseM),
    summitDropM: Math.round(summitDropM),
    valleyDropM: Math.round(valleyDropM),
    valleyRiseM: Math.round(valleyRiseM),
  }
}

/**
 * Layer 2: Precompute route-wide totals and cumulative effort / quad-load prefixes
 * once per route so each segment knows where it sits in the full race arc.
 */
function computeRouteContext(allSegments: readonly SegmentLike[]): RouteContext {
  let totalDistKm = 0
  let totalGain = 0
  let totalLoss = 0
  let totalKmEffort = 0
  let maxSegGain = 0
  let maxSegGainIdx = -1
  let maxSegLoss = 0
  let maxSegLossIdx = -1

  const priorGainByIdx: number[] = []
  const priorLossByIdx: number[] = []
  const priorKmEffortByIdx: number[] = []

  for (let i = 0; i < allSegments.length; i++) {
    const seg = allSegments[i]
    priorGainByIdx.push(totalGain)
    priorLossByIdx.push(totalLoss)
    priorKmEffortByIdx.push(totalKmEffort)

    const segDistKm = Math.max(0, seg.distance) / 1000
    const segGain = Math.max(0, seg.elevationGain)
    const segLoss = Math.max(0, seg.elevationLoss)
    const segKmEffort = segDistKm + segGain / 100

    totalDistKm += segDistKm
    totalGain += segGain
    totalLoss += segLoss
    totalKmEffort += segKmEffort

    if (segGain > maxSegGain) {
      maxSegGain = segGain
      maxSegGainIdx = i
    }
    if (segLoss > maxSegLoss) {
      maxSegLoss = segLoss
      maxSegLossIdx = i
    }
  }

  return {
    totalDistKm,
    totalGain,
    totalLoss,
    totalKmEffort,
    maxSegGain,
    maxSegGainIdx,
    maxSegLoss,
    maxSegLossIdx,
    priorGainByIdx,
    priorLossByIdx,
    priorKmEffortByIdx,
  }
}

interface GenerationState {
  prevSecondaryTopics: Set<SecondaryTopic>
  tagOccurrenceCount: Partial<Record<TipStrategyTag, number>>
}

function generateTipWithContext(
  segment: Segment | WaypointSegment,
  trackPoints: TrackPoint[],
  allSegments: readonly SegmentLike[],
  segmentIndex: number,
  locale: "id" | "en",
  routeCtx: RouteContext,
  state?: GenerationState
): SegmentProTip {
  const isId = locale === "id"
  const p = analyzeSegmentProfile(segment, trackPoints)

  const safeIdx = Math.max(0, Math.min(segmentIndex, Math.max(0, allSegments.length - 1)))
  const priorLoss = routeCtx.priorLossByIdx[safeIdx] ?? 0
  const priorKmEffort = routeCtx.priorKmEffortByIdx[safeIdx] ?? 0

  const effortProgressStart =
    routeCtx.totalKmEffort > 0 ? priorKmEffort / routeCtx.totalKmEffort : 0
  const effortProgressEnd =
    routeCtx.totalKmEffort > 0
      ? (priorKmEffort + p.kmEffort) / routeCtx.totalKmEffort
      : 0

  const gainShare = routeCtx.totalGain > 0 ? p.gain / routeCtx.totalGain : 0
  const lossShare = routeCtx.totalLoss > 0 ? p.loss / routeCtx.totalLoss : 0
  const isCruxClimb =
    safeIdx === routeCtx.maxSegGainIdx &&
    gainShare >= 0.25 &&
    allSegments.length >= 3
  const isCruxDescent =
    safeIdx === routeCtx.maxSegLossIdx &&
    lossShare >= 0.3 &&
    allSegments.length >= 3
  const isFinalSegment =
    allSegments.length >= 2 && safeIdx === allSegments.length - 1

  // Eccentric quad fatigue index (0..1) from accumulated prior descending + effort
  const quadFatigue = Math.min(
    1,
    (priorLoss / 1600) * 0.65 + (priorKmEffort / 40) * 0.35
  )

  const prevSeg = safeIdx > 0 ? allSegments[safeIdx - 1] : null
  const nextSeg =
    safeIdx + 1 < allSegments.length ? allSegments[safeIdx + 1] : null

  const heaviestUpcomingClimb = allSegments
    .slice(safeIdx + 1)
    .reduce<SegmentLike | null>((best, s) => {
      if (s.elevationGain < 250) return best
      if (!best || s.elevationGain > best.elevationGain) return s
      return best
    }, null)

  const nextIsBigClimb =
    nextSeg !== null &&
    (nextSeg.elevationGain >= 300 ||
      (nextSeg.avgGradient >= 10 && nextSeg.elevationGain >= 180))
  const prevWasHeavy =
    prevSeg !== null &&
    (prevSeg.elevationGain >= 400 || prevSeg.elevationLoss >= 400)

  // Dominance check: prevents mixed or downhill segments from being misclassified as climbs
  const isClimbDominant =
    p.gain > p.loss * 1.35 && (segment.avgGradient >= 3.5 || p.gainPerKm >= 55)
  const isDescentDominant =
    p.loss > p.gain * 1.35 && (segment.avgGradient <= -3.5 || p.lossPerKm >= 55)

  let tag: TipStrategyTag = "cruise"
  let headline = ""
  const bullets: string[] = []
  let mentionedPeakClimbKm = false
  let mentionedPeakDescentKm = false
  let mentionedCruxShare = false

  const nextTagCount = (t: TipStrategyTag): number => {
    const prev = state?.tagOccurrenceCount[t] ?? 0
    if (state) state.tagOccurrenceCount[t] = prev + 1
    return prev + safeIdx
  }

  // ─── Layer 3: Primary Archetype Classification & Tailored Copy ───
  if (p.shape === "summit_over" && p.summitRiseM >= 150 && p.summitDropM >= 150) {
    tag = "summit_over"
    mentionedPeakClimbKm = true
    mentionedPeakDescentKm = true
    headline = isId
      ? `Naik +${p.summitRiseM} m ke puncak KM ${p.maxEleKm.toFixed(1)} (${formatElev(p.maxElevation, true)} mdpl), lalu turun -${p.summitDropM} m.`
      : `Climbs +${p.summitRiseM} m to the high point at KM ${p.maxEleKm.toFixed(1)} (${formatElev(p.maxElevation, false)} m), then drops -${p.summitDropM} m.`

    bullets.push(
      p.steepClimbShare >= 0.2 || p.peakClimbGrad >= 18
        ? isId
          ? `Paruh naik menuju KM ${p.maxEleKm.toFixed(1)} cukup terjal (puncak +${p.peakClimbGrad.toFixed(0)}%) — pakai power hike ritmis agar kaki masih punya kontrol saat mulai turun.`
          : `The ascent to KM ${p.maxEleKm.toFixed(1)} pitches up to +${p.peakClimbGrad.toFixed(0)}% — power hike steadily so your legs stay responsive for the drop.`
        : isId
          ? `Atur napas stabil menuju titik tertinggi di KM ${p.maxEleKm.toFixed(1)}; simpan sedikit tenaga sebelum melewati puncak.`
          : `Hold a steady aerobic rhythm to the crest at KM ${p.maxEleKm.toFixed(1)} without redlining before the top.`
    )
    bullets.push(
      p.steepDescentShare >= 0.15 || p.peakDescentGrad <= -18
        ? isId
          ? `Selepas puncak langsung turun tajam (hingga ${p.peakDescentGrad.toFixed(0)}%); pendekkan langkah dan jaga pijakan saat otot baru beralih dari menanjak.`
          : `It drops sharply off the top (down to ${p.peakDescentGrad.toFixed(0)}%); shorten your stride and stay light-footed during the climb-to-descent transition.`
        : isId
          ? `Manfaatkan paruh turunan selepas KM ${p.maxEleKm.toFixed(1)} untuk melepas ketegangan betis secara terkontrol.`
          : `Use the descent past KM ${p.maxEleKm.toFixed(1)} to shake out your calves and roll smoothly.`
    )
  } else if (p.shape === "valley_dip" && p.valleyDropM >= 150 && p.valleyRiseM >= 150) {
    tag = "valley_crossing"
    mentionedPeakClimbKm = true
    mentionedPeakDescentKm = true
    headline = isId
      ? `Turun -${p.valleyDropM} m ke dasar lembah KM ${p.minEleKm.toFixed(1)}, lalu langsung mendaki +${p.valleyRiseM} m.`
      : `Drops -${p.valleyDropM} m into the valley at KM ${p.minEleKm.toFixed(1)}, then immediately climbs +${p.valleyRiseM} m.`

    bullets.push(
      isId
        ? `Tahan keinginan mengebut di turunan awal menuju KM ${p.minEleKm.toFixed(1)} — jaga paha depan tetap segar untuk tanjakan balasan setelahnya.`
        : `Resist hammering the opening drop to KM ${p.minEleKm.toFixed(1)} — keep your quads fresh for the immediate climb back out.`
    )
    bullets.push(
      p.peakClimbGrad >= 16
        ? isId
          ? `Tanjakan keluar lembah mencapai +${p.peakClimbGrad.toFixed(0)}%; segera beralih ke langkah power hike begitu jalur mulai menanjak.`
          : `The climb out hits +${p.peakClimbGrad.toFixed(0)}%; switch smoothly to power hiking as soon as the trail tilts up.`
        : isId
          ? `Isi minum di dasar lembah KM ${p.minEleKm.toFixed(1)} sebelum mulai menanjak keluar.`
          : `Take a quick drink at the valley floor near KM ${p.minEleKm.toFixed(1)} before starting the climb out.`
    )
  } else if (isClimbDominant) {
    const isSteepClimb =
      segment.avgGradient >= 14 ||
      (p.steepClimbShare >= 0.25 && p.steepClimbDistM >= 200) ||
      (p.peakClimbGrad >= 20 && p.steepClimbDistM >= 350 && p.gainPerKm >= 110)

    if (isSteepClimb) {
      tag = "power_hike"
      mentionedPeakClimbKm = true
      const variant = nextTagCount(tag)
      const steepKm = (p.steepClimbDistM / 1000).toFixed(1)
      const steepPct = Math.round(p.steepClimbShare * 100)

      if (isCruxClimb) {
        mentionedCruxShare = true
        headline = isId
          ? `Tanjakan terberat rute: +${p.gain} m (${Math.round(gainShare * 100)}% total D+) dalam ${p.distKm.toFixed(1)} km — full power hike.`
          : `Course crux climb: +${p.gain} m (${Math.round(gainShare * 100)}% of total D+) over ${p.distKm.toFixed(1)} km — commit to power hiking.`
        bullets.push(
          isId
            ? `${steepKm} km (${steepPct}% segmen) bergradien >15% dengan puncak +${p.peakClimbGrad.toFixed(0)}% di KM ${p.peakClimbKm.toFixed(1)}; pakai trekking pole atau tangan di paha dengan langkah pendek konstan.`
            : `${steepKm} km (${steepPct}% of segment) exceeds 15% grade, peaking at +${p.peakClimbGrad.toFixed(0)}% near KM ${p.peakClimbKm.toFixed(1)}; lock into short, steady steps with poles or hands on quads.`
        )
      } else if (p.distKm < 2.0) {
        headline = isId
          ? `Tanjakan tajam ${p.distKm.toFixed(1)} km (+${p.gain} m, puncak +${p.peakClimbGrad.toFixed(0)}% di KM ${p.peakClimbKm.toFixed(1)}) — hemat napas dengan power hike.`
          : `Punchy steep climb of ${p.distKm.toFixed(1)} km (+${p.gain} m, peak +${p.peakClimbGrad.toFixed(0)}% at KM ${p.peakClimbKm.toFixed(1)}) — power hike to cap effort.`
        bullets.push(
          isId
            ? `Jangan terburu-buru memaksakan lari di tanjakan pendek curam ini; langkah mantap lebih efisien daripada lonjakan HR di zona merah.`
            : `Skip the temptation to run this short wall; brisk hiking keeps heart rate under control for far less energy cost.`
        )
      } else {
        headline = pickVariant(
          isId
            ? [
                `Tanjakan terjal ${steepKm} km bergradien >15% (puncak +${p.peakClimbGrad.toFixed(0)}% di KM ${p.peakClimbKm.toFixed(1)}) — beralih ke power hike.`,
                `Gradien berat rata-rata +${segment.avgGradient.toFixed(1)}% (+${p.gain} m) — fokus ritme power hike stabil.`,
              ]
            : [
                `Steep ${steepKm} km section above 15% grade (peak +${p.peakClimbGrad.toFixed(0)}% at KM ${p.peakClimbKm.toFixed(1)}) — switch to power hiking.`,
                `Sustained steep climb averaging +${segment.avgGradient.toFixed(1)}% (+${p.gain} m) — settle into an efficient power hike.`,
              ],
          variant
        )
        bullets.push(
          pickVariant(
            isId
              ? [
                  `Jaga langkah pendek dan punggung tetap tegak; manfaatkan trekking pole atau dorongan tangan di paha pada bagian >15%.`,
                  `Pecah tanjakan menjadi target kecil tiap +100 m elevasi agar ritme kaki dan napas tetap konsisten sampai puncak.`,
                ]
              : [
                  `Keep steps short with an upright torso; lean on trekking poles or hands-on-quads whenever grade exceeds 15%.`,
                  `Break the ascent mentally into +100 m elevation blocks to hold steady cadence and breathing to the top.`,
                ],
            variant
          )
        )
      }
    } else if (p.gain >= 180 && (p.distKm >= 2.0 || p.gainPerKm >= 75)) {
      tag = "sustained_climb"
      const variant = nextTagCount(tag)

      if (p.shape === "back_loaded_climb") {
        mentionedPeakClimbKm = true
        headline = isId
          ? `Tanjakan panjang ${p.distKm.toFixed(1)} km (+${p.gain} m D+) yang makin curam di paruh akhir.`
          : `Long ${p.distKm.toFixed(1)} km climb (+${p.gain} m D+) that steepens sharply in the final stretch.`
        bullets.push(
          isId
            ? `Jangan terpancing terlalu cepat di awal segmen; simpan tenaga untuk bagian tercuram (+${p.peakClimbGrad.toFixed(0)}%) di sekitar KM ${p.peakClimbKm.toFixed(1)}.`
            : `Hold back on the gentler lower slope; save your legs for the steepest pitch (+${p.peakClimbGrad.toFixed(0)}%) around KM ${p.peakClimbKm.toFixed(1)}.`
        )
      } else if (p.shape === "front_loaded_climb") {
        mentionedPeakClimbKm = true
        headline = isId
          ? `Tanjakan ${p.distKm.toFixed(1)} km (+${p.gain} m D+) dengan bagian terberat di awal (puncak +${p.peakClimbGrad.toFixed(0)}% di KM ${p.peakClimbKm.toFixed(1)}).`
          : `Front-loaded ${p.distKm.toFixed(1)} km climb (+${p.gain} m D+) peaking early at +${p.peakClimbGrad.toFixed(0)}% near KM ${p.peakClimbKm.toFixed(1)}.`
        bullets.push(
          isId
            ? `Jalan cepat dengan tenang melewati tanjakan pembuka, lalu kembali ke jog ringan saat gradien mulai melandai di paruh akhir.`
            : `Power hike calmly through the opening wall, then transition back into a light jog once the grade eases.`
        )
      } else {
        headline = pickVariant(
          isId
            ? [
                `Tanjakan panjang ${p.distKm.toFixed(1)} km (+${p.gain} m D+, rata-rata +${segment.avgGradient.toFixed(1)}%) — jaga HR tetap terkendali.`,
                `Pendakian konstan ${p.distKm.toFixed(1)} km (+${p.gain} m D+) — kombinasikan jog ringan dan jalan cepat.`,
              ]
            : [
                `Sustained ${p.distKm.toFixed(1)} km climb (+${p.gain} m D+, avg +${segment.avgGradient.toFixed(1)}%) — cap your heart rate.`,
                `Long steady climb of ${p.distKm.toFixed(1)} km (+${p.gain} m D+) — alternate easy jogging and brisk hiking.`,
              ],
          variant
        )
        bullets.push(
          pickVariant(
            isId
              ? [
                  `Jog langkah pendek di kemiringan <10% dan langsung beralih jalan cepat tiap gradien menajam; pecah target mental tiap +100–150 m elevasi.`,
                  `Hindari lonjakan napas di awal tanjakan; jaga effort di zona aerobik atas agar kaki tidak cepat asam laktat.`,
                ]
              : [
                  `Jog with short steps under 10% and switch to brisk hiking on steeper ramps; break it into +100–150 m elevation chunks.`,
                  `Avoid early surging; keep effort controlled in upper aerobic zone so lactate doesn't build prematurely.`,
                ],
            variant
          )
        )
      }
    } else {
      tag = "tempo_uphill"
      const variant = nextTagCount(tag)
      headline = pickVariant(
        isId
          ? [
              `Tanjakan moderat ${p.distKm.toFixed(1)} km (rata-rata +${segment.avgGradient.toFixed(1)}%) — masih runnable dengan langkah pendek.`,
              `Menanjak landai ${p.distKm.toFixed(1)} km (+${p.gain} m) — jaga ritme lari ekonomis.`,
            ]
          : [
              `Moderate ${p.distKm.toFixed(1)} km uphill (avg +${segment.avgGradient.toFixed(1)}%) — still runnable with a compact stride.`,
              `Gentle ${p.distKm.toFixed(1)} km climb (+${p.gain} m) — hold an economical uphill jog.`,
            ],
        variant
      )
      bullets.push(
        isId
          ? `Perpendek ayunan langkah dan pertahankan cadence rapat; beralih jalan cepat hanya bila menemui tanjakan pendek >12%.`
          : `Shorten your stride and keep cadence quick; only drop to a hike if a short pitch kicks above 12%.`
      )
    }
  } else if (isDescentDominant) {
    const isSteepDescent =
      segment.avgGradient <= -14 ||
      (p.steepDescentShare >= 0.25 && p.steepDescentDistM >= 200) ||
      (p.peakDescentGrad <= -20 && p.steepDescentDistM >= 350 && p.lossPerKm >= 110)

    if (isSteepDescent) {
      tag = "steep_descent"
      mentionedPeakDescentKm = true
      const variant = nextTagCount(tag)
      const steepKm = (p.steepDescentDistM / 1000).toFixed(1)

      if (isCruxDescent && p.distKm >= 4) {
        mentionedCruxShare = true
        headline = isId
          ? `Turunan panjang & curam -${p.loss} m (${Math.round(lossShare * 100)}% total D-) — rawan hantaman paha depan.`
          : `Major sustained descent of -${p.loss} m (${Math.round(lossShare * 100)}% of total D-) — heavy quad-breaker.`
        bullets.push(
          isId
            ? `${steepKm} km bergradien <-15% (tercuram ${p.peakDescentGrad.toFixed(0)}% di KM ${p.peakDescentKm.toFixed(1)}); gunakan cadence cepat, mendarat midfoot, dan hindari mengerem keras dengan tumit.`
            : `${steepKm} km drops steeper than -15% (steepest ${p.peakDescentGrad.toFixed(0)}% at KM ${p.peakDescentKm.toFixed(1)}); keep quick midfoot steps and avoid heavy heel braking.`
        )
      } else {
        headline = pickVariant(
          isId
            ? [
                `Turunan curam -${p.loss} m (rata-rata ${segment.avgGradient.toFixed(1)}%, tercuram ${p.peakDescentGrad.toFixed(0)}% di KM ${p.peakDescentKm.toFixed(1)}) — jaga lutut & paha.`,
                `Turunan tajam ${p.distKm.toFixed(1)} km (-${p.loss} m) — kontrol kecepatan untuk lindungi lutut.`,
              ]
            : [
                `Steep -${p.loss} m descent (avg ${segment.avgGradient.toFixed(1)}%, down to ${p.peakDescentGrad.toFixed(0)}% at KM ${p.peakDescentKm.toFixed(1)}) — protect your quads.`,
                `Technical steep drop of ${p.distKm.toFixed(1)} km (-${p.loss} m) — stay light and controlled.`,
              ],
          variant
        )
        bullets.push(
          pickVariant(
            isId
              ? [
                  `Perpendek langkah dengan lutut sedikit rileks untuk meredam benturan; arahkan pandangan 3–5 meter ke depan untuk memilih pijakan.`,
                  `Hindari mengerem paksa dengan tumit yang cepat memicu kram paha depan; jaga cadence rapat dan badan sedikit condong mengikuti kontur.`,
                ]
              : [
                  `Use quick, short steps with soft knees to absorb impact; scan 3–5 meters ahead to pick clean foot placements.`,
                  `Avoid heavy heel braking that trashes quads; keep fast turnover and lean slightly with the slope.`,
                ],
            variant
          )
        )
      }
    } else if (quadFatigue >= 0.65 && p.loss >= 100) {
      tag = "fatigued_descent"
      headline = isId
        ? `Turunan ${segment.avgGradient.toFixed(1)}% (-${p.loss} m) saat paha sudah menampung -${priorLoss} m turunan sebelumnya.`
        : `Downhill of ${segment.avgGradient.toFixed(1)}% (-${p.loss} m) on tired legs after -${priorLoss} m of prior descending.`
      bullets.push(
        isId
          ? `Meski gradien terlihat ramah lari, beban eksentrik paha sudah tinggi — prioritaskan kestabilan pijakan dan langkah ringan daripada memaksakan pace.`
          : `Even though the slope looks runnable, cumulative quad load is high — prioritize clean footwork and light turnover over chasing splits.`
      )
    } else {
      tag = "runnable_descent"
      const variant = nextTagCount(tag)
      headline = pickVariant(
        isId
          ? [
              `Turunan ramah lari ${p.distKm.toFixed(1)} km (${segment.avgGradient.toFixed(1)}%) — peluang aman menabung waktu.`,
              `Downhill mulus -${p.loss} m dalam ${p.distKm.toFixed(1)} km — lepas ritme secara efisien.`,
            ]
          : [
              `Runnable ${p.distKm.toFixed(1)} km downhill (${segment.avgGradient.toFixed(1)}%) — prime window to bank time.`,
              `Smooth -${p.loss} m descent over ${p.distKm.toFixed(1)} km — open your stride efficiently.`,
            ],
        variant
      )
      bullets.push(
        isId
          ? `Biarkan gravitasi menarik ritme secara rileks untuk memperlebar buffer COT tanpa memicu lonjakan detak jantung.`
          : `Relax into gravity to widen your cutoff buffer without spiking heart rate.`
      )
    }
  } else if (p.shape === "oscillating_rolling") {
    tag = "rolling_effort"
    const variant = nextTagCount(tag)
    headline = pickVariant(
      isId
        ? [
            `Profil rolling padat (+${p.gain} m / -${p.loss} m dalam ${p.distKm.toFixed(1)} km) — lari berdasarkan effort.`,
            `Jalur naik-turun beruntun (${Math.round(p.verticalDensity)} m vertikal/km) meski gradien rata-rata terlihat landai.`,
          ]
        : [
            `Dense rolling terrain (+${p.gain} m / -${p.loss} m over ${p.distKm.toFixed(1)} km) — pace by effort.`,
            `Undulating rollers (${Math.round(p.verticalDensity)} m vertical/km) hidden behind a mild average grade.`,
          ],
      variant
    )
    bullets.push(
      isId
        ? `Jangan terpaku pada angka pace konstan — jalan cepat di bukit pendek dan lepaskan ritme di turunannya agar detak jantung tetap stabil.`
        : `Ignore flat pace targets — hike short punchy rises and cruise the downslopes to keep effort even.`
    )
  } else if (isFinalSegment && routeCtx.totalKmEffort >= 12) {
    tag = "final_push"
    headline = isId
      ? `Segmen terakhir ${p.distKm.toFixed(1)} km menuju Finish — jaga ritme stabil sampai garis akhir.`
      : `Final ${p.distKm.toFixed(1)} km stretch to the Finish — bring it home smoothly.`
    bullets.push(
      isId
        ? `Tersisa ${p.distKm.toFixed(1)} km landai; jika kaki masih responsif, naikkan cadence bertahap di 1 km terakhir tanpa sprint mendadak yang memicu kram.`
        : `${p.distKm.toFixed(1)} km of runnable ground left; build cadence gradually in the final kilometer if legs feel good without risking a late cramp.`
    )
  } else if (effortProgressStart < 0.18 && safeIdx <= 1 && heaviestUpcomingClimb) {
    tag = "pace_control"
    headline = isId
      ? `Pemanasan awal ${p.distKm.toFixed(1)} km — tahan ego dan jangan terpancing pace rombongan.`
      : `Opening ${p.distKm.toFixed(1)} km stretch — hold back and ignore the early crowd surge.`
    bullets.push(
      isId
        ? `Tanjakan utama +${heaviestUpcomingClimb.elevationGain} m menanti di KM ${heaviestUpcomingClimb.startKm.toFixed(1)}–${heaviestUpcomingClimb.endKm.toFixed(1)}; simpan energi aerobik di sini.`
        : `The main +${heaviestUpcomingClimb.elevationGain} m climb awaits at KM ${heaviestUpcomingClimb.startKm.toFixed(1)}–${heaviestUpcomingClimb.endKm.toFixed(1)}; keep effort comfortably aerobic here.`
    )
  } else if ((nextIsBigClimb && nextSeg) || prevWasHeavy) {
    tag = "recovery_transition"
    if (nextIsBigClimb && nextSeg) {
      headline = isId
        ? `Segmen transisi ${p.distKm.toFixed(1)} km sebelum tanjakan berat (+${nextSeg.elevationGain} m) di depan.`
        : `Transition ${p.distKm.toFixed(1)} km stretch right before a heavy climb (+${nextSeg.elevationGain} m).`
      bullets.push(
        isId
          ? `Manfaatkan jalur landai ini untuk menurunkan napas, minum, dan makan sebelum mulai mendaki di KM ${nextSeg.startKm.toFixed(1)}.`
          : `Use this easier ground to settle breathing, hydrate, and fuel before the climb starts at KM ${nextSeg.startKm.toFixed(1)}.`
      )
    } else {
      headline = isId
        ? `Segmen pemulihan ${p.distKm.toFixed(1)} km selepas bagian berat sebelumnya.`
        : `Recovery ${p.distKm.toFixed(1)} km stretch right after the heavy section behind you.`
      bullets.push(
        isId
          ? `Lepaskan ketegangan bahu dan betis dengan jog ringan sambil mengecek asupan air serta elektrolit.`
          : `Shake out tight legs with a relaxed jog while topping up fluids and electrolytes.`
      )
    }
  } else {
    tag = "cruise"
    const variant = nextTagCount(tag)
    headline = pickVariant(
      isId
        ? [
            `Bagian datar/landai ${p.distKm.toFixed(1)} km — jaga ritme konstan dan efisien.`,
            `Jalur ramah lari ${p.distKm.toFixed(1)} km — kunci cadence ekonomis di zona aerobik.`,
          ]
        : [
            `Steady ${p.distKm.toFixed(1)} km runnable stretch — lock into an efficient rhythm.`,
            `Flat, fast-moving ${p.distKm.toFixed(1)} km section — hold an economical aerobic cadence.`,
          ],
      variant
    )
    bullets.push(
      isId
        ? `Pertahankan cadence stabil di zona aerobik nyaman untuk menjaga rata-rata pace tanpa menguras cadangan tenaga.`
        : `Hold a relaxed, steady cadence in your aerobic zone to keep moving well without burning matches.`
    )
  }

  // ─── Layer 4: Ranked, Non-Redundant Secondary Contextual Insights ───
  const candidates: SecondaryCandidate[] = []
  const prevTopics = state?.prevSecondaryTopics

  // 1. Direction-aware, tiered Altitude guidance (avoids repeating identical hypoxia copy on consecutive segments)
  const isClimbingIntoHighAlt =
    segment.endElevation >= 2600 &&
    segment.endElevation - segment.startElevation >= 200
  const isAtExtremeSummit =
    p.maxElevation >= 3000 && (p.avgElevation >= 2700 || segment.endElevation >= 2800)
  const isDescendingOutOfAlt =
    segment.startElevation >= 2400 &&
    segment.endElevation < segment.startElevation - 350

  if (isAtExtremeSummit && !isDescendingOutOfAlt) {
    if (isClimbingIntoHighAlt && segment.startElevation < 2400) {
      candidates.push({
        topic: "altitude",
        score: 94,
        text: isId
          ? `Naik menuju ${formatElev(p.maxElevation, true)} mdpl — udara makin tipis di paruh atas; atur napas lebih dalam dan siapkan windbreaker sebelum punggungan.`
          : `Climbing up to ${formatElev(p.maxElevation, false)} m — air thins noticeably on the upper half; deepen your breathing and keep a windbreaker handy.`,
      })
    } else if (!prevTopics?.has("altitude") || p.maxElevation >= 3300) {
      candidates.push({
        topic: "altitude",
        score: 92,
        text: isId
          ? `Berada di zona ketinggian ekstrem (${formatElev(p.maxElevation, true)} mdpl) — oksigen tipis & suhu terbuka cepat drop; turunkan ekspektasi pace 10–15%.`
          : `Operating at extreme altitude (${formatElev(p.maxElevation, false)} m) — thinner oxygen & rapid cooling; expect 10–15% slower pacing and keep warm layers ready.`,
      })
    }
  } else if (
    p.maxElevation >= 2000 &&
    !isDescendingOutOfAlt &&
    (segment.endElevation >= 2000 || p.avgElevation >= 2000) &&
    !prevTopics?.has("altitude")
  ) {
    candidates.push({
      topic: "altitude",
      score: 76,
      text: isId
        ? `Ketinggian mencapai ${formatElev(p.maxElevation, true)} mdpl — udara lebih sejuk & sedikit tipis; sesuaikan ekspektasi pace sekitar 4–8%.`
        : `Reaches ${formatElev(p.maxElevation, false)} m elevation — cooler air & mild altitude effect; allow 4–8% softer pacing.`,
    })
  }

  // 2. Route Crux share callout (when not already stated in primary headline)
  if (!mentionedCruxShare && isCruxClimb) {
    candidates.push({
      topic: "crux_share",
      score: 88,
      text: isId
        ? `Segmen ini menyumbang ${Math.round(gainShare * 100)}% dari total elevasi naik rute — perlakukan sebagai kunci manajemen tenaga.`
        : `This segment accounts for ${Math.round(gainShare * 100)}% of total route elevation gain — treat it as your key pacing anchor.`,
    })
  }

  // 3. Localized steep pitch warning inside non-steep segments (deduplicated against primary)
  if (
    !mentionedPeakClimbKm &&
    p.peakClimbGrad >= 18 &&
    p.gain >= 80 &&
    tag !== "power_hike"
  ) {
    candidates.push({
      topic: "localized_steep_climb",
      score: 84,
      text: isId
        ? `Waspadai tanjakan pendek tajam +${p.peakClimbGrad.toFixed(0)}% di sekitar KM ${p.peakClimbKm.toFixed(1)} — cukup power hike singkat di titik itu lalu kembali ke ritme utama.`
        : `Watch for a sharp +${p.peakClimbGrad.toFixed(0)}% kicker near KM ${p.peakClimbKm.toFixed(1)} — power hike just that pitch, then resume your rhythm.`,
    })
  } else if (
    !mentionedPeakDescentKm &&
    p.peakDescentGrad <= -18 &&
    p.loss >= 80 &&
    tag !== "steep_descent"
  ) {
    candidates.push({
      topic: "localized_steep_descent",
      score: 82,
      text: isId
        ? `Ada titik turunan curam ${p.peakDescentGrad.toFixed(0)}% di sekitar KM ${p.peakDescentKm.toFixed(1)} — perpendek langkah sementara untuk jaga pijakan.`
        : `Note a steep ${p.peakDescentGrad.toFixed(0)}% drop around KM ${p.peakDescentKm.toFixed(1)} — shorten your stride briefly to stay controlled.`,
    })
  }

  // 4. Next big climb warning
  if (nextIsBigClimb && nextSeg && tag !== "recovery_transition") {
    candidates.push({
      topic: "next_big_climb",
      score: 79,
      text: isId
        ? `Segmen berikutnya langsung menanjak +${nextSeg.elevationGain} m (rata-rata +${nextSeg.avgGradient.toFixed(1)}%) — sempatkan minum & makan sebelum KM ${nextSeg.startKm.toFixed(1)}.`
        : `Next segment climbs +${nextSeg.elevationGain} m (avg +${nextSeg.avgGradient.toFixed(1)}%) — hydrate and fuel before KM ${nextSeg.startKm.toFixed(1)}.`,
    })
  }

  // 5. Terrain-aware Fueling cue for long-effort segments (never repeated back-to-back)
  if (p.kmEffort >= 9.0 && !prevTopics?.has("fueling")) {
    const fuelText = isDescentDominant
      ? isId
        ? `Segmen panjang (${p.kmEffort.toFixed(1)} km-effort) — tetap minum & isi elektrolit meski napas terasa ringan saat turun agar paha tidak kram.`
        : `Long segment (${p.kmEffort.toFixed(1)} km-effort) — keep sipping fluids and electrolytes even though breathing feels easier downhill.`
      : isClimbDominant
        ? isId
          ? `Beban segmen besar (${p.kmEffort.toFixed(1)} km-effort) — isi gel/karbohidrat di jeda landai sebelum masuk kemiringan curam agar pencernaan tetap nyaman.`
          : `Big effort block (${p.kmEffort.toFixed(1)} km-effort) — take carbs on gentler ramps before steep pitches so your stomach stays settled.`
        : isId
          ? `Durasi kerja panjang (${p.kmEffort.toFixed(1)} km-effort) — jaga jadwal asupan karbohidrat & elektrolit tiap 30–45 menit.`
          : `Extended effort (${p.kmEffort.toFixed(1)} km-effort) — stick to a 30–45 minute fueling and hydration rhythm.`

    candidates.push({
      topic: "fueling",
      score: 74,
      text: fuelText,
    })
  }

  // 6. Muscle transition after heavy previous segment
  if (prevSeg && prevSeg.elevationGain >= 500 && isDescentDominant) {
    candidates.push({
      topic: "prev_transition",
      score: 72,
      text: isId
        ? `Baru saja menyelesaikan tanjakan berat (+${prevSeg.elevationGain} m) — mulai turunan dengan 2–3 menit langkah ekstra terkontrol agar otot paha beradaptasi.`
        : `Coming straight off a +${prevSeg.elevationGain} m climb — ease into the descent for the first 2–3 minutes while your legs reset.`,
    })
  } else if (prevSeg && prevSeg.elevationLoss >= 500 && isClimbDominant) {
    candidates.push({
      topic: "prev_transition",
      score: 72,
      text: isId
        ? `Kaki baru menahan turunan -${prevSeg.elevationLoss} m — mulai tanjakan dengan langkah ringan 2–3 menit pertama supaya otot paha tidak kaget.`
        : `Legs just absorbed -${prevSeg.elevationLoss} m of descending — start this climb gently for 2–3 minutes to let your quads unlock.`,
    })
  }

  // 7. Late-race cumulative effort fatigue
  if (
    effortProgressEnd >= 0.75 &&
    routeCtx.totalKmEffort >= 18 &&
    tag !== "fatigued_descent" &&
    tag !== "final_push" &&
    !prevTopics?.has("late_fatigue")
  ) {
    candidates.push({
      topic: "late_fatigue",
      score: 68,
      text: isId
        ? `Memasuki fase akhir rute (${Math.round(effortProgressEnd * 100)}% total effort) — jaga fokus pijakan kaki saat kelelahan mulai menurunkan konsentrasi.`
        : `Entering the late phase of the route (${Math.round(effortProgressEnd * 100)}% cumulative effort) — stay sharp on foot placement as fatigue builds.`,
    })
  }

  candidates.sort((a, b) => b.score - a.score)

  const usedTopics = new Set<SecondaryTopic>()
  const maxBullets = 3
  for (const c of candidates) {
    if (bullets.length >= maxBullets) break
    if (usedTopics.has(c.topic)) continue
    bullets.push(c.text)
    usedTopics.add(c.topic)
  }

  if (state) {
    state.prevSecondaryTopics = usedTopics
  }

  // Accurate peak grade label matching the segment's dominant direction
  let peakGradeDisplay: string
  if (
    tag === "summit_over" ||
    tag === "valley_crossing" ||
    tag === "rolling_effort"
  ) {
    const climbStr = p.peakClimbGrad >= 0 ? `+${p.peakClimbGrad.toFixed(1)}%` : `${p.peakClimbGrad.toFixed(1)}%`
    peakGradeDisplay = `${climbStr} / ${p.peakDescentGrad.toFixed(1)}%`
  } else if (isDescentDominant) {
    peakGradeDisplay = `${p.peakDescentGrad.toFixed(1)}%`
  } else if (isClimbDominant) {
    peakGradeDisplay =
      p.peakClimbGrad >= 0
        ? `+${p.peakClimbGrad.toFixed(1)}%`
        : `${p.peakClimbGrad.toFixed(1)}%`
  } else {
    peakGradeDisplay =
      Math.abs(p.peakDescentGrad) > Math.abs(p.peakClimbGrad)
        ? `${p.peakDescentGrad.toFixed(1)}%`
        : p.peakClimbGrad >= 0
          ? `+${p.peakClimbGrad.toFixed(1)}%`
          : `${p.peakClimbGrad.toFixed(1)}%`
  }

  return {
    tag,
    tagLabel: TAG_LABELS[locale][tag],
    headline,
    bullets,
    maxGradient: p.peakClimbGrad,
    minGradient: p.peakDescentGrad,
    maxElevation: p.maxElevation,
    peakGradeDisplay,
    kmEffort: round1(p.kmEffort),
  }
}

/**
 * Deterministic multi-factor tactical advice for a single gradient or waypoint segment.
 */
export function generateSegmentProTip(
  segment: Segment | WaypointSegment,
  trackPoints: TrackPoint[],
  allSegments: readonly SegmentLike[],
  segmentIndex: number,
  locale: "id" | "en" = "id"
): SegmentProTip {
  const routeCtx = computeRouteContext(allSegments)
  return generateTipWithContext(
    segment,
    trackPoints,
    allSegments,
    segmentIndex,
    locale,
    routeCtx
  )
}

/**
 * Batch generator for all segments in a route. Precomputes route context once and
 * deduplicates consecutive secondary insights (altitude, fueling, fatigue) so adjacent
 * segments never repeat identical copy.
 */
export function generateAllSegmentProTips(
  segments: readonly (Segment | WaypointSegment)[],
  trackPoints: TrackPoint[],
  locale: "id" | "en" = "id"
): SegmentProTip[] {
  if (trackPoints.length === 0 || segments.length === 0) return []
  const routeCtx = computeRouteContext(segments)
  const state: GenerationState = {
    prevSecondaryTopics: new Set<SecondaryTopic>(),
    tagOccurrenceCount: {},
  }
  return segments.map((seg, idx) =>
    generateTipWithContext(seg, trackPoints, segments, idx, locale, routeCtx, state)
  )
}
