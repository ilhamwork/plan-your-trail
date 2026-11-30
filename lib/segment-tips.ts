import type { Segment, TrackPoint, WaypointSegment } from "./types"

export type TipStrategyTag =
  | "power_hike"
  | "sustained_climb"
  | "steep_descent"
  | "runnable_descent"
  | "rolling_effort"
  | "pace_control"
  | "high_altitude"
  | "fatigue_zone"
  | "recovery_transition"
  | "cruise"

export interface SegmentProTip {
  tag: TipStrategyTag
  tagLabel: string
  headline: string
  bullets: string[]
  maxGradient: number
  minGradient: number
  maxElevation: number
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

interface SegmentExtremes {
  maxGradient: number
  minGradient: number
  maxElevation: number
}

/**
 * Scan smoothed ~100m windows inside [startIndex, endIndex] to extract realistic
 * peak climb grade, steepest descent grade, and max altitude without GPS spike noise.
 */
function computeSegmentExtremes(
  trackPoints: TrackPoint[],
  startIndex: number,
  endIndex: number
): SegmentExtremes {
  if (trackPoints.length === 0) {
    return { maxGradient: 0, minGradient: 0, maxElevation: 0 }
  }

  const sIdx = Math.max(0, Math.min(startIndex, trackPoints.length - 1))
  const eIdx = Math.max(sIdx, Math.min(endIndex, trackPoints.length - 1))

  let maxEle = -Infinity
  let maxGrad = -Infinity
  let minGrad = Infinity

  let left = sIdx
  for (let right = sIdx; right <= eIdx; right++) {
    const pt = trackPoints[right]
    if (pt.ele > maxEle) maxEle = pt.ele

    while (left < right && pt.distance - trackPoints[left].distance > 120) {
      left++
    }
    const span = pt.distance - trackPoints[left].distance
    if (span >= 40) {
      const grad = ((pt.ele - trackPoints[left].ele) / span) * 100
      const clamped = Math.max(-45, Math.min(45, grad))
      if (clamped > maxGrad) maxGrad = clamped
      if (clamped < minGrad) minGrad = clamped
    }
  }

  // Fallback for very short segments
  if (maxGrad === -Infinity) {
    const dist = Math.max(1, trackPoints[eIdx].distance - trackPoints[sIdx].distance)
    const fallbackGrad = ((trackPoints[eIdx].ele - trackPoints[sIdx].ele) / dist) * 100
    maxGrad = fallbackGrad
    minGrad = fallbackGrad
  }

  return {
    maxGradient: Math.round(maxGrad * 10) / 10,
    minGradient: Math.round(minGrad * 10) / 10,
    maxElevation: Math.round(maxEle === -Infinity ? 0 : maxEle),
  }
}

const TAG_LABELS: Record<"id" | "en", Record<TipStrategyTag, string>> = {
  id: {
    power_hike: "Power Hike",
    sustained_climb: "Tanjakan Panjang",
    steep_descent: "Jaga Lutut & Paha",
    runnable_descent: "Curi Waktu",
    rolling_effort: "Atur Effort",
    pace_control: "Tahan Pace Awal",
    high_altitude: "Zona Ketinggian",
    fatigue_zone: "Zona Akhir",
    recovery_transition: "Transisi Recovery",
    cruise: "Ritme Stabil",
  },
  en: {
    power_hike: "Power Hike",
    sustained_climb: "Sustained Climb",
    steep_descent: "Protect Quads",
    runnable_descent: "Bank Time",
    rolling_effort: "Run by Effort",
    pace_control: "Hold Back Early",
    high_altitude: "High Altitude",
    fatigue_zone: "Late Fatigue Zone",
    recovery_transition: "Recovery Window",
    cruise: "Steady Cruise",
  },
}

/**
 * Deterministic rule-based tactical advice for any gradient or waypoint segment.
 */
export function generateSegmentProTip(
  segment: Segment | WaypointSegment,
  trackPoints: TrackPoint[],
  allSegments: readonly SegmentLike[],
  segmentIndex: number,
  locale: "id" | "en" = "id"
): SegmentProTip {
  const isId = locale === "id"
  const extremes = computeSegmentExtremes(
    trackPoints,
    segment.startIndex,
    segment.endIndex
  )

  const totalRouteDistM =
    trackPoints.length > 0 ? trackPoints[trackPoints.length - 1].distance : 0
  const distKm = segment.distance / 1000
  const progressStart =
    totalRouteDistM > 0 ? (segment.startKm * 1000) / totalRouteDistM : 0
  const progressEnd =
    totalRouteDistM > 0 ? (segment.endKm * 1000) / totalRouteDistM : 0

  const nextSeg =
    segmentIndex >= 0 && segmentIndex + 1 < allSegments.length
      ? allSegments[segmentIndex + 1]
      : null

  const heaviestUpcomingClimb = allSegments
    .slice(segmentIndex + 1)
    .reduce<SegmentLike | null>((best, s) => {
      if (s.elevationGain < 250) return best
      if (!best || s.elevationGain > best.elevationGain) return s
      return best
    }, null)

  const isSteepClimb =
    segment.avgGradient > 15 ||
    (extremes.maxGradient >= 18 && segment.elevationGain >= 150)
  const isSustainedClimb =
    !isSteepClimb &&
    ((distKm >= 2.5 && segment.elevationGain >= 250) ||
      (segment.avgGradient > 5 && segment.elevationGain >= 200))
  const isSteepDescent =
    segment.avgGradient < -15 ||
    (extremes.minGradient <= -18 && segment.elevationLoss >= 200)
  const isRunnableDescent =
    !isSteepDescent &&
    segment.avgGradient < -5 &&
    segment.avgGradient >= -15 &&
    segment.elevationLoss >= 80
  const isRolling =
    Math.abs(segment.avgGradient) <= 5 &&
    segment.elevationGain >= 100 &&
    segment.elevationLoss >= 100
  const isEarlyRace = progressStart < 0.22 && segmentIndex <= 1
  const isLateRace = progressEnd >= 0.75 && totalRouteDistM >= 15000
  const isHighAltitude = extremes.maxElevation >= 2000
  const nextIsBigClimb =
    nextSeg !== null &&
    (nextSeg.elevationGain >= 300 || nextSeg.avgGradient >= 9)

  let tag: TipStrategyTag = "cruise"
  let headline = ""
  const bullets: string[] = []

  // 1. Primary tactical call based on terrain profile
  if (isSteepClimb) {
    tag = "power_hike"
    headline = isId
      ? `Tanjakan terjal (puncak +${extremes.maxGradient.toFixed(0)}%) — beralih ke power hike.`
      : `Steep climb (peak +${extremes.maxGradient.toFixed(0)}%) — switch to power hiking.`
    bullets.push(
      isId
        ? `Simpan tenaga dengan langkah pendek & ritme stabil; gunakan trekking pole atau tangan di paha pada kemiringan >15%.`
        : `Conserve energy with short, steady steps; use trekking poles or hands-on-knees on pitches above 15%.`
    )
  } else if (isSustainedClimb) {
    tag = "sustained_climb"
    headline = isId
      ? `Tanjakan panjang ${distKm.toFixed(1)} km (+${segment.elevationGain} m D+) — jaga napas & HR.`
      : `Sustained ${distKm.toFixed(1)} km climb (+${segment.elevationGain} m D+) — cap your heart rate.`
    bullets.push(
      isId
        ? `Jangan paksakan lari di awal tanjakan; pecah target mental tiap +100 m elevasi agar tenaga tidak habis sebelum puncak.`
        : `Avoid surging early on the climb; break it mentally into +100 m elevation chunks to stay strong to the top.`
    )
  } else if (isSteepDescent) {
    tag = "steep_descent"
    headline = isId
      ? `Turunan curam (hingga ${extremes.minGradient.toFixed(0)}%, -${segment.elevationLoss} m) — rawan beban lutut & paha.`
      : `Steep descent (down to ${extremes.minGradient.toFixed(0)}%, -${segment.elevationLoss} m) — quad-breaker alert.`
    bullets.push(
      isId
        ? `Perpendek langkah dengan cadence cepat dan pendaratan midfoot; hindari mengerem keras dengan tumit agar paha depan tidak cepat kram.`
        : `Use quick, short steps with midfoot landings; avoid heavy heel braking to save your quads for later segments.`
    )
  } else if (isRunnableDescent) {
    tag = "runnable_descent"
    headline = isId
      ? `Turunan ramah lari (${segment.avgGradient.toFixed(1)}%) — peluang aman untuk menabung waktu.`
      : `Runnable downhill (${segment.avgGradient.toFixed(1)}%) — prime window to bank time.`
    bullets.push(
      isId
        ? `Lepas ritme secara rileks mengikuti gravitasi untuk memperlebar buffer COT tanpa menaikkan detak jantung drastis.`
        : `Relax into gravity and open your stride smoothly to build cutoff buffer without spiking heart rate.`
    )
  } else if (isRolling) {
    tag = "rolling_effort"
    headline = isId
      ? `Profil rolling menipu (+${segment.elevationGain} m / -${segment.elevationLoss} m) meski rata-rata terlihat datar.`
      : `Deceptive rolling terrain (+${segment.elevationGain} m / -${segment.elevationLoss} m) despite flat average grade.`
    bullets.push(
      isId
        ? `Lari berdasarkan effort, bukan angka pace konstan — jalan cepat di bukit pendek dan lari santai di turunannya.`
        : `Pace by effort rather than flat split targets — hike short punchy rises and cruise the rollers.`
    )
  } else if (isEarlyRace && heaviestUpcomingClimb) {
    tag = "pace_control"
    headline = isId
      ? `Segmen awal yang cepat — tahan ego dan jangan terpancing pace rombongan.`
      : `Fast early stretch — hold back and ignore the opening crowd surge.`
    bullets.push(
      isId
        ? `Masih ada tanjakan utama +${heaviestUpcomingClimb.elevationGain} m di KM ${heaviestUpcomingClimb.startKm.toFixed(1)}–${heaviestUpcomingClimb.endKm.toFixed(1)}; simpan kaki di sini.`
        : `A major +${heaviestUpcomingClimb.elevationGain} m climb awaits at KM ${heaviestUpcomingClimb.startKm.toFixed(1)}–${heaviestUpcomingClimb.endKm.toFixed(1)}; keep effort aerobic here.`
    )
  } else if (nextIsBigClimb && nextSeg) {
    tag = "recovery_transition"
    headline = isId
      ? `Segmen transisi sebelum tanjakan berat (+${nextSeg.elevationGain} m) di depan.`
      : `Transition stretch right before a heavy climb (+${nextSeg.elevationGain} m) ahead.`
    bullets.push(
      isId
        ? `Manfaatkan bagian ini untuk menurunkan napas, minum, dan menyiapkan mental sebelum mulai mendaki di KM ${nextSeg.startKm.toFixed(1)}.`
        : `Use this section to settle breathing, hydrate, and reset before the climb begins at KM ${nextSeg.startKm.toFixed(1)}.`
    )
  } else {
    tag = "cruise"
    headline = isId
      ? `Bagian datar/landai ${distKm.toFixed(1)} km — jaga ritme konstan dan efisien.`
      : `Steady ${distKm.toFixed(1)} km runnable stretch — lock into an efficient rhythm.`
    bullets.push(
      isId
        ? `Pertahankan cadence stabil di zona aerobik nyaman untuk menjaga rata-rata pace tanpa menguras cadangan tenaga.`
        : `Hold a relaxed, economical cadence in your aerobic zone to keep moving smoothly without burning matches.`
    )
  }

  // 2. Secondary contextual callout (altitude, late-race fatigue, or upcoming climb warning)
  if (isHighAltitude) {
    if (tag === "cruise") tag = "high_altitude"
    bullets.push(
      isId
        ? `Ketinggian mencapai ${extremes.maxElevation.toLocaleString("id-ID")} mdpl — udara lebih tipis & suhu bisa turun cepat; turunkan ekspektasi pace 10–15%.`
        : `Peaks at ${extremes.maxElevation.toLocaleString("en-US")} m elevation — thinner air & cooler wind; expect 10–15% slower pacing.`
    )
  } else if (isLateRace && bullets.length < 2) {
    if (tag === "cruise") tag = "fatigue_zone"
    bullets.push(
      isId
        ? `Memasuki zona akhir rute (KM ${segment.startKm.toFixed(1)}+) — fokus pada pijakan kaki dan kestabilan langkah saat kelelahan mulai terasa.`
        : `Late-route fatigue zone (KM ${segment.startKm.toFixed(1)}+) — stay sharp on foot placement as legs tire.`
    )
  } else if (
    nextIsBigClimb &&
    nextSeg &&
    tag !== "recovery_transition" &&
    bullets.length < 2
  ) {
    bullets.push(
      isId
        ? `Siapkan tenaga: segmen berikutnya langsung menanjak +${nextSeg.elevationGain} m (rata-rata ${nextSeg.avgGradient > 0 ? "+" : ""}${nextSeg.avgGradient.toFixed(1)}%).`
        : `Save something in the tank: the next segment climbs +${nextSeg.elevationGain} m (avg ${nextSeg.avgGradient > 0 ? "+" : ""}${nextSeg.avgGradient.toFixed(1)}%).`
    )
  }

  return {
    tag,
    tagLabel: TAG_LABELS[locale][tag],
    headline,
    bullets: bullets.slice(0, 2),
    maxGradient: extremes.maxGradient,
    minGradient: extremes.minGradient,
    maxElevation: extremes.maxElevation,
  }
}
