import type { FlyoverEnvMode } from "@/lib/types"
import type { HourlyWeatherData } from "@/lib/weather"
import { addDaysToIsoDate, DEFAULT_RACE_START_TIME } from "@/lib/weather/window"

export type SolarPhase = "night" | "sunrise" | "day" | "sunset"
export type WeatherEffectKind = "clear" | "fog" | "rain" | "storm"

export interface FlyoverLightConfig {
  anchor: "viewport" | "map"
  color: string
  intensity: number
  position: [number, number, number]
}

export interface FlyoverSkyConfig {
  "sky-color": string
  "horizon-color": string
  "fog-color": string
  "sky-horizon-blend": number
  "horizon-fog-blend": number
  "fog-ground-blend": number
}

export interface FlyoverEnvironmentState {
  mode: FlyoverEnvMode
  solarPhase: SolarPhase
  weatherEffect: WeatherEffectKind
  weatherCode: number | null
  temperatureC: number | null
  rainIntensity: number // 0..1
  fogIntensity: number // 0..1
  nightFactor: number // 0 (day) .. 1 (deep night)
  twilightFactor: number // 0 .. 1 (peak at sunrise/sunset)
  isMorningTwilight: boolean
  clockTimeLabel: string // "HH:MM"
  dayOffset: number
  needsCotInput: boolean
  skyTopColor: string
  skyHorizonColor: string
  skyOpacity: number
  ambientTintColor: string
  ambientTintOpacity: number
  rasterBrightnessMax: number
  rasterSaturation: number
  lightConfig: FlyoverLightConfig
  skyConfig: FlyoverSkyConfig
}

export interface ResolveEnvironmentParams {
  mode: FlyoverEnvMode
  progress: number // 0..1 along route
  lat: number
  lon: number
  raceDate?: string
  startTime?: string
  cutoffHours?: number | null
  hasGpxTime?: boolean
  elapsedSeconds?: number | null
  gpxStartEpochMs?: number | null
  hourlyWeather?: HourlyWeatherData | null
  /** 0 = neutral default daylight/clear (used for flat-lay intro/outro), 1 = full effect */
  effectIntensity?: number
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1)
}

function parseStartTimeMinutes(startTime?: string | null): number {
  if (typeof startTime === "string") {
    const m = /^(\d{1,2}):(\d{2})$/.exec(startTime.trim())
    if (m) {
      const h = Number(m[1])
      const min = Number(m[2])
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        return h * 60 + min
      }
    }
  }
  const [dh, dm] = DEFAULT_RACE_START_TIME.split(":").map(Number)
  return dh * 60 + dm
}

function getFallbackTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/**
 * Computes local clock time at the current flyover position.
 * Uses GPX <time> if present, otherwise maps route progress across [startTime, startTime + cutoffHours].
 */
export function computeClockTimeAtProgress(params: {
  progress: number
  raceDate?: string
  startTime?: string
  cutoffHours?: number | null
  hasGpxTime?: boolean
  elapsedSeconds?: number | null
  gpxStartEpochMs?: number | null
}): {
  dateIso: string
  dayOffset: number
  localMinutes: number
  hour: number
  clockTimeLabel: string
  needsCotInput: boolean
} {
  const baseDate =
    params.raceDate && /^\d{4}-\d{2}-\d{2}$/.test(params.raceDate)
      ? params.raceDate
      : getFallbackTodayIso()

  // 1. Real GPX timestamps
  if (
    params.hasGpxTime &&
    typeof params.gpxStartEpochMs === "number" &&
    typeof params.elapsedSeconds === "number" &&
    Number.isFinite(params.gpxStartEpochMs) &&
    Number.isFinite(params.elapsedSeconds)
  ) {
    const currentDate = new Date(
      params.gpxStartEpochMs + Math.max(0, params.elapsedSeconds) * 1000
    )
    const startDate = new Date(params.gpxStartEpochMs)
    const startMidnight = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate()
    ).getTime()
    const currMidnight = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth(),
      currentDate.getDate()
    ).getTime()
    const dayOffset = Math.max(
      0,
      Math.round((currMidnight - startMidnight) / (1000 * 60 * 60 * 24))
    )
    const hour = currentDate.getHours()
    const minute = currentDate.getMinutes()
    const localMinutes = hour * 60 + minute
    const y = currentDate.getFullYear()
    const m = String(currentDate.getMonth() + 1).padStart(2, "0")
    const d = String(currentDate.getDate()).padStart(2, "0")
    return {
      dateIso: `${y}-${m}-${d}`,
      dayOffset,
      localMinutes,
      hour,
      clockTimeLabel: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      needsCotInput: false,
    }
  }

  // 2. Start time + COT (cutoffHours)
  const startMinutes = parseStartTimeMinutes(params.startTime)
  const hasCot =
    typeof params.cutoffHours === "number" &&
    Number.isFinite(params.cutoffHours) &&
    params.cutoffHours > 0

  const totalDurationMinutes = hasCot ? (params.cutoffHours as number) * 60 : 0
  const absoluteMinutes =
    startMinutes + clamp(params.progress, 0, 1) * totalDurationMinutes
  const dayOffset = Math.floor(absoluteMinutes / 1440)
  const localMinutes = Math.floor(absoluteMinutes % 1440)
  const hour = Math.floor(localMinutes / 60)
  const minute = localMinutes % 60

  return {
    dateIso: dayOffset > 0 ? addDaysToIsoDate(baseDate, dayOffset) : baseDate,
    dayOffset,
    localMinutes,
    hour,
    clockTimeLabel: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    needsCotInput: !hasCot,
  }
}

/**
 * Computes approximate solar elevation angle (degrees) for a given lat/lon, date, and local solar minutes.
 * Uses local solar time approximation from longitude offset (15 deg = 1 hour) + equation of time.
 */
export function computeSolarElevationDeg(
  lat: number,
  lon: number,
  dateIso: string,
  localMinutes: number
): { elevationDeg: number; isMorning: boolean } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso)
  let dayOfYear = 172
  if (match) {
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const d = new Date(Date.UTC(year, month - 1, day))
    const start = new Date(Date.UTC(year, 0, 0))
    dayOfYear = Math.floor((d.getTime() - start.getTime()) / 86400000)
  }

  // Standard solar declination (radians)
  const declDeg =
    23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81))
  const declRad = (declDeg * Math.PI) / 180
  const latRad = (clamp(lat, -89.9, 89.9) * Math.PI) / 180

  // Approximate timezone meridian from longitude (15° per hour)
  const tzOffsetHours = Math.round(lon / 15)
  const lstm = tzOffsetHours * 15
  const b = ((2 * Math.PI) / 365) * (dayOfYear - 81)
  const eotMinutes =
    9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
  const solarTimeMinutes = localMinutes + 4 * (lon - lstm) + eotMinutes
  const hourAngleDeg = (solarTimeMinutes / 60 - 12) * 15
  const hourAngleRad = (hourAngleDeg * Math.PI) / 180

  const sinAlt =
    Math.sin(latRad) * Math.sin(declRad) +
    Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad)
  const elevationDeg = (Math.asin(clamp(sinAlt, -1, 1)) * 180) / Math.PI

  return {
    elevationDeg,
    isMorning: hourAngleDeg < 0,
  }
}

export function mapWmoToWeatherEffect(code: number | null | undefined): {
  effect: WeatherEffectKind
  rainIntensity: number
  fogIntensity: number
} {
  if (typeof code !== "number" || !Number.isFinite(code)) {
    return { effect: "clear", rainIntensity: 0, fogIntensity: 0 }
  }
  if (code === 45 || code === 48) {
    return { effect: "fog", rainIntensity: 0, fogIntensity: 0.72 }
  }
  if (code >= 51 && code <= 55) {
    return { effect: "rain", rainIntensity: 0.35, fogIntensity: 0.25 }
  }
  if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) {
    const heavy = code === 65 || code === 82
    return {
      effect: "rain",
      rainIntensity: heavy ? 0.85 : 0.6,
      fogIntensity: heavy ? 0.35 : 0.2,
    }
  }
  if (code >= 95) {
    return { effect: "storm", rainIntensity: 1.0, fogIntensity: 0.45 }
  }
  if (code === 3) {
    return { effect: "clear", rainIntensity: 0, fogIntensity: 0.12 }
  }
  return { effect: "clear", rainIntensity: 0, fogIntensity: 0 }
}

function lookupHourlyPoint(
  hourlyWeather: HourlyWeatherData | null | undefined,
  dateIso: string,
  hour: number
): { weatherCode: number; temperature: number } | null {
  if (!hourlyWeather) return null
  const dayMatch =
    hourlyWeather.days?.find((d) => d.date === dateIso) ??
    (hourlyWeather.date === dateIso ? { hours: hourlyWeather.hours } : null) ??
    hourlyWeather.days?.[0]
  const hours = dayMatch?.hours ?? hourlyWeather.hours
  if (!hours || hours.length === 0) return null

  const exact = hours.find((h) => h.hour === hour)
  if (exact) {
    return { weatherCode: exact.weatherCode, temperature: exact.temperature }
  }
  // Nearest hour fallback
  let nearest = hours[0]
  let bestDiff = Math.abs(nearest.hour - hour)
  for (const pt of hours) {
    const diff = Math.abs(pt.hour - hour)
    if (diff < bestDiff) {
      bestDiff = diff
      nearest = pt
    }
  }
  return { weatherCode: nearest.weatherCode, temperature: nearest.temperature }
}

/**
 * Resolves full Flyover lighting, solar phase, and weather state for a frame.
 */
export function resolveFlyoverEnvironment(
  params: ResolveEnvironmentParams
): FlyoverEnvironmentState {
  const clock = computeClockTimeAtProgress({
    progress: params.progress,
    raceDate: params.raceDate,
    startTime: params.startTime,
    cutoffHours: params.cutoffHours,
    hasGpxTime: params.hasGpxTime,
    elapsedSeconds: params.elapsedSeconds,
    gpxStartEpochMs: params.gpxStartEpochMs,
  })

  const hourlyPoint = lookupHourlyPoint(
    params.hourlyWeather,
    clock.dateIso,
    clock.hour
  )

  let solar = computeSolarElevationDeg(
    params.lat,
    params.lon,
    clock.dateIso,
    clock.localMinutes
  )
  let weatherMapped = mapWmoToWeatherEffect(hourlyPoint?.weatherCode)
  let clockLabel = clock.clockTimeLabel

  // Apply manual environment overrides for previewing any atmosphere
  switch (params.mode) {
    case "day":
      solar = { elevationDeg: 55, isMorning: false }
      weatherMapped = { effect: "clear", rainIntensity: 0, fogIntensity: 0 }
      break
    case "sunrise":
      solar = { elevationDeg: 2.5, isMorning: true }
      weatherMapped = { effect: "clear", rainIntensity: 0, fogIntensity: 0.1 }
      if (clock.needsCotInput) clockLabel = "05:50"
      break
    case "sunset":
      solar = { elevationDeg: 2.0, isMorning: false }
      weatherMapped = { effect: "clear", rainIntensity: 0, fogIntensity: 0.1 }
      if (clock.needsCotInput) clockLabel = "17:45"
      break
    case "night":
      solar = { elevationDeg: -22, isMorning: false }
      weatherMapped = { effect: "clear", rainIntensity: 0, fogIntensity: 0 }
      if (clock.needsCotInput) clockLabel = "21:30"
      break
    case "rain":
      solar = { elevationDeg: 24, isMorning: false }
      weatherMapped = { effect: "rain", rainIntensity: 0.72, fogIntensity: 0.28 }
      break
    case "storm":
      solar = { elevationDeg: 10, isMorning: false }
      weatherMapped = { effect: "storm", rainIntensity: 1.0, fogIntensity: 0.45 }
      break
    case "auto":
    default:
      break
  }

  const elev = solar.elevationDeg
  let solarPhase: SolarPhase = "day"
  if (elev < -6) {
    solarPhase = "night"
  } else if (elev < 10) {
    solarPhase = solar.isMorning ? "sunrise" : "sunset"
  } else {
    solarPhase = "day"
  }

  // Smooth factors:
  // nightFactor: 1 below -10 deg, fades to 0 at +2 deg
  const nightFactor = clamp((-elev + 2) / 12, 0, 1)
  // twilightFactor: peaks at 1 around 0 deg, fades to 0 below -10 or above +12
  const twilightFactor =
    elev >= -10 && elev <= 12
      ? 1 - Math.abs(elev - 1) / 11
      : 0

  const isStorm = weatherMapped.effect === "storm"
  const isRain = weatherMapped.effect === "rain"
  const stormDarken = isStorm ? 0.34 : isRain ? 0.18 : 0

  const rasterBrightnessMax = clamp(
    lerp(1.0, 0.34, nightFactor) - twilightFactor * 0.14 - stormDarken,
    0.24,
    1.0
  )

  const rasterSaturation = clamp(
    lerp(0.0, -0.45, nightFactor) +
      twilightFactor * 0.16 -
      (isStorm ? 0.35 : isRain ? 0.2 : 0),
    -0.7,
    0.25
  )

  // Sky & ambient tint (hex colors so both canvas alpha-fades and MapLibre setSky stay seamless)
  let skyTopColor = "#1e3a5f"
  let skyHorizonColor = "#60a5fa"
  let skyOpacity = 0
  let ambientTintColor = "#09142b"
  let ambientTintOpacity = 0

  if (nightFactor > 0.05) {
    skyTopColor = "#020617"
    skyHorizonColor = "#0b1528"
    skyOpacity = clamp(nightFactor * 0.52, 0, 0.52)
    ambientTintColor = "#071024"
    ambientTintOpacity = clamp(nightFactor * 0.34, 0, 0.34)
  } else if (twilightFactor > 0.05) {
    if (solar.isMorning) {
      skyTopColor = "#1e293b"
      skyHorizonColor = "#f59e0b"
      ambientTintColor = "#f97316"
    } else {
      skyTopColor = "#311042"
      skyHorizonColor = "#fb7185"
      ambientTintColor = "#e11d48"
    }
    skyOpacity = clamp(twilightFactor * 0.44, 0, 0.44)
    ambientTintOpacity = clamp(twilightFactor * 0.16, 0, 0.16)
  }

  if (isStorm || isRain) {
    if (nightFactor > 0.35) {
      // Keep night rain/storm dark navy-slate so top sky never creates a bright seam over night terrain
      skyTopColor = "#030712"
      skyHorizonColor = isStorm ? "#0b1324" : "#111c32"
      skyOpacity = Math.max(skyOpacity, isStorm ? 0.56 : 0.46)
      ambientTintColor = "#071024"
      ambientTintOpacity = Math.max(ambientTintOpacity, isStorm ? 0.38 : 0.32)
    } else {
      skyTopColor = isStorm ? "#1e293b" : "#334155"
      skyHorizonColor = isStorm ? "#334155" : "#475569"
      skyOpacity = Math.max(skyOpacity, isStorm ? 0.48 : 0.34)
      ambientTintColor = "#1e293b"
      ambientTintOpacity = Math.max(ambientTintOpacity, isStorm ? 0.24 : 0.14)
    }
  }

  // MapLibre 3D terrain light
  const lightColor =
    nightFactor > 0.5
      ? "#7da2d6"
      : twilightFactor > 0.2
        ? solar.isMorning
          ? "#ffb36b"
          : "#ff7e6b"
        : isStorm
          ? "#94a3b8"
          : "#ffffff"
  const lightIntensity = clamp(
    lerp(0.5, 0.25, nightFactor) + twilightFactor * 0.2,
    0.2,
    0.75
  )
  const sunAzimuth = solar.isMorning ? 90 : 270
  const polar = clamp(90 - Math.max(5, elev), 15, 82)
  const fx = clamp(params.effectIntensity ?? 1, 0, 1)

  const finalBrightnessMax = lerp(1.0, rasterBrightnessMax, fx)
  const finalSaturation = lerp(0.0, rasterSaturation, fx)
  const finalSkyOpacity = skyOpacity * fx
  const finalAmbientOpacity = ambientTintOpacity * fx
  const finalRainIntensity = weatherMapped.rainIntensity * fx
  const finalFogIntensity = weatherMapped.fogIntensity * fx
  const finalNightFactor = nightFactor * fx
  const finalTwilightFactor = twilightFactor * fx
  const finalWeatherEffect: WeatherEffectKind =
    fx > 0.05 ? weatherMapped.effect : "clear"

  return {
    mode: params.mode,
    solarPhase: fx > 0.05 ? solarPhase : "day",
    weatherEffect: finalWeatherEffect,
    weatherCode: hourlyPoint?.weatherCode ?? null,
    temperatureC:
      typeof hourlyPoint?.temperature === "number"
        ? Math.round(hourlyPoint.temperature)
        : null,
    rainIntensity: finalRainIntensity,
    fogIntensity: finalFogIntensity,
    nightFactor: finalNightFactor,
    twilightFactor: finalTwilightFactor,
    isMorningTwilight: solar.isMorning,
    clockTimeLabel: clockLabel,
    dayOffset: clock.dayOffset,
    needsCotInput: params.mode === "auto" && clock.needsCotInput,
    skyTopColor,
    skyHorizonColor,
    skyOpacity: finalSkyOpacity,
    ambientTintColor,
    ambientTintOpacity: finalAmbientOpacity,
    rasterBrightnessMax: finalBrightnessMax,
    rasterSaturation: finalSaturation,
    lightConfig: {
      anchor: "viewport",
      color: fx > 0.05 ? lightColor : "#ffffff",
      intensity: lerp(0.5, lightIntensity, fx),
      position:
        fx > 0.05
          ? [1.5, sunAzimuth, polar]
          : [1.15, 210, 30],
    },
    skyConfig: {
      "sky-color": skyTopColor,
      "horizon-color": skyHorizonColor,
      "fog-color": skyHorizonColor,
      "sky-horizon-blend": 0.85,
      "horizon-fog-blend": 0.9,
      "fog-ground-blend": 0.75,
    },
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "")
  if (clean.length !== 6) return `rgba(15, 23, 42, ${alpha})`
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`
}

/**
 * Shared 2D Canvas renderer for Flyover atmospheric effects (sky/horizon, stars, fog, rain, lightning).
 * Used identically by both the live preview canvas overlay and the 60fps video exporter.
 */
export function drawFlyoverEnvironmentOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  env: FlyoverEnvironmentState,
  timeMs: number
): void {
  // 1. Ambient atmospheric tint
  if (env.ambientTintOpacity > 0.01) {
    ctx.save()
    ctx.globalAlpha = env.ambientTintOpacity
    ctx.fillStyle = env.ambientTintColor
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  // 2. Seamless top horizon sky / sunrise / sunset / night / storm gradient
  // Uses multi-stop cosine ease-out to same-RGB alpha=0 so there is zero visible horizontal band/seam.
  if (env.skyOpacity > 0.01) {
    ctx.save()
    const gradH = height * 0.76
    const grad = ctx.createLinearGradient(0, 0, 0, gradH)
    const a = env.skyOpacity
    grad.addColorStop(0, hexToRgba(env.skyTopColor, a))
    grad.addColorStop(0.22, hexToRgba(env.skyHorizonColor, a * 0.76))
    grad.addColorStop(0.45, hexToRgba(env.skyHorizonColor, a * 0.42))
    grad.addColorStop(0.68, hexToRgba(env.skyHorizonColor, a * 0.16))
    grad.addColorStop(0.86, hexToRgba(env.skyHorizonColor, a * 0.04))
    grad.addColorStop(1, hexToRgba(env.skyHorizonColor, 0))
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, gradH)
    ctx.restore()
  }

  // 3. Subtle stars in the upper sky at night
  if (env.nightFactor > 0.35 && env.rainIntensity < 0.3) {
    ctx.save()
    const starAlpha = (env.nightFactor - 0.35) * 0.85
    ctx.fillStyle = "#FFFFFF"
    const count = 42
    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random positions
      const sx = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1
      const sy = ((Math.sin(i * 78.233) * 19341.123) % 1 + 1) % 1
      const twinkle = 0.45 + 0.55 * Math.sin(timeMs * 0.0025 + i * 1.7)
      ctx.globalAlpha = starAlpha * twinkle * (1 - sy * 0.8)
      const r = i % 5 === 0 ? 1.5 : 0.9
      ctx.beginPath()
      ctx.arc(sx * width, sy * height * 0.24, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // 4. Fog / mist layer (tinted to match day vs night so it never creates a harsh grey wash)
  if (env.fogIntensity > 0.05) {
    ctx.save()
    const fogRgb =
      env.nightFactor > 0.35 ? "15, 23, 42" : "203, 213, 225"
    const fogPeak =
      env.nightFactor > 0.35 ? env.fogIntensity * 0.28 : env.fogIntensity * 0.32
    const fogGrad = ctx.createLinearGradient(0, 0, 0, height)
    fogGrad.addColorStop(0, `rgba(${fogRgb}, ${fogPeak})`)
    fogGrad.addColorStop(0.35, `rgba(${fogRgb}, ${fogPeak * 0.55})`)
    fogGrad.addColorStop(0.7, `rgba(${fogRgb}, ${fogPeak * 0.18})`)
    fogGrad.addColorStop(1, `rgba(${fogRgb}, 0)`)
    ctx.fillStyle = fogGrad
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  // 5. Animated rain streaks
  if (env.rainIntensity > 0.05) {
    ctx.save()
    const dropCount = Math.round(45 + env.rainIntensity * 110)
    const speedPxPerMs = 0.95 + env.rainIntensity * 0.65
    const windDx = env.weatherEffect === "storm" ? -6 : -3
    const dropLen = 14 + env.rainIntensity * 14
    ctx.strokeStyle =
      env.nightFactor > 0.4
        ? "rgba(186, 210, 245, 0.38)"
        : "rgba(226, 238, 252, 0.48)"
    ctx.lineWidth = env.weatherEffect === "storm" ? 1.5 : 1.15
    ctx.lineCap = "round"
    ctx.beginPath()
    for (let i = 0; i < dropCount; i++) {
      const seedX = ((Math.sin(i * 41.13) * 9187.31) % 1 + 1) % 1
      const seedY = ((Math.sin(i * 93.71) * 5129.17) % 1 + 1) % 1
      const fall = (seedY * height + timeMs * speedPxPerMs * (0.8 + (i % 5) * 0.08)) % (height + 40)
      const drift = (seedX * width + timeMs * (windDx * 0.05)) % width
      const x = drift < 0 ? drift + width : drift
      const y = fall - 20
      ctx.moveTo(x, y)
      ctx.lineTo(x + windDx, y + dropLen)
    }
    ctx.stroke()
    ctx.restore()
  }

  // 6. Thunderstorm lightning flash (periodic brief pulse)
  if (env.weatherEffect === "storm") {
    const cycle = timeMs % 4200
    let flashAlpha = 0
    if (cycle > 1800 && cycle < 1890) {
      flashAlpha = 0.34
    } else if (cycle > 1940 && cycle < 2010) {
      flashAlpha = 0.22
    }
    if (flashAlpha > 0) {
      ctx.save()
      ctx.fillStyle = `rgba(224, 242, 254, ${flashAlpha})`
      ctx.fillRect(0, 0, width, height)
      ctx.restore()
    }
  }
}
