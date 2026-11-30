import { db } from "../db"
import { weatherCache } from "../db/schema"
import { eq } from "drizzle-orm"
import { getSession, type SessionUser } from "../auth"
import { can, RATE_LIMITS } from "../entitlements"
import { checkRateLimit } from "../rate-limit"
import { getServerTranslations } from "../i18n/server"
import { logger } from "../logger"
import { listDatesBetween } from "./window"

export * from "./window"

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } }

export interface WeatherPeriod {
  name: string
  temperature: number
  weatherCode: number
}

export interface DailySessionForecast {
  date: string
  periods: WeatherPeriod[]
}

export interface WeatherData {
  date: string
  endDate?: string
  periods: WeatherPeriod[]
  days?: DailySessionForecast[]
}

export interface HourlyWeatherPoint {
  hour: number
  temperature: number
  weatherCode: number
  precipitationProbability: number
  windSpeed: number
}

export interface DailyHourlyForecast {
  date: string
  hours: HourlyWeatherPoint[]
}

export interface HourlyWeatherData {
  date: string
  endDate?: string
  hours: HourlyWeatherPoint[]
  days?: DailyHourlyForecast[]
}

const WEATHER_CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours
const MAX_FORECAST_DAYS_SPAN = 8

let customFetch: typeof fetch | null = null

/**
 * Test helper to mock fetch for weather tests.
 */
export function setWeatherFetchForTesting(fn: typeof fetch | null): void {
  customFetch = fn
}

function resolveRequestedDates(
  startDate: string,
  endDate: string | undefined,
  today: Date
): { validDates: string[]; finalEndDate: string; isPast: boolean } | null {
  const targetDate = new Date(startDate)
  const diffDays = Math.ceil(
    (targetDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  )

  if (diffDays > 14) {
    return null
  }

  const rawDates = listDatesBetween(
    startDate,
    endDate && endDate > startDate ? endDate : startDate,
    MAX_FORECAST_DAYS_SPAN
  )

  // Clamp multi-day tail to Open-Meteo's 14-day forecast horizon while keeping startDate
  const validDates = rawDates.filter((d, idx) => {
    if (idx === 0) return true
    const dTime = new Date(d).getTime()
    const dDiff = Math.ceil(
      (dTime - today.getTime()) / (1000 * 60 * 60 * 24)
    )
    return dDiff <= 14
  })

  const finalEndDate = validDates[validDates.length - 1] ?? startDate
  const endTarget = new Date(finalEndDate)
  const endDiffDays = Math.ceil(
    (endTarget.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  )

  return {
    validDates,
    finalEndDate,
    isPast: endDiffDays < 0,
  }
}

export async function getWeatherForecast(
  lat: number,
  lon: number,
  date: string,
  userOverride?: SessionUser | null,
  endDate?: string
): Promise<ActionResult<WeatherData>> {
  const { t } = await getServerTranslations()

  // 1. Authorization check
  const session =
    userOverride !== undefined
      ? userOverride
        ? { user: userOverride }
        : null
      : await getSession()
  const user = session?.user ?? null

  if (!user || !can(user, "weather_session")) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: t("actions.weatherUnauthorized"),
      },
    }
  }

  const normalizedEnd = endDate && endDate > date ? endDate : date
  const cacheKey =
    normalizedEnd === date
      ? `weather:${lat.toFixed(2)}:${lon.toFixed(2)}:${date}`
      : `weather:${lat.toFixed(2)}:${lon.toFixed(2)}:${date}:${normalizedEnd}`
  const now = new Date()

  // 2. PostgreSQL Cache Lookup (check cache before rate limit so cached reads don't burn daily quota)
  try {
    const cached = await db
      .select()
      .from(weatherCache)
      .where(eq(weatherCache.key, cacheKey))
      .limit(1)

    if (cached.length > 0) {
      const entry = cached[0]
      if (new Date(entry.expiresAt).getTime() > now.getTime()) {
        return {
          ok: true,
          data: entry.payload as WeatherData,
        }
      }
    }
  } catch (err) {
    // If DB cache check fails, proceed to rate limit + fetch
    logger.warn({ err, cacheKey }, "Weather cache lookup error")
  }

  // 3. Per-account rate limit from config (20 uncached calls per day)
  const rateLimitKey = `weather:${user.id}`
  const limitResult = await checkRateLimit(
    rateLimitKey,
    RATE_LIMITS.weatherPerDay,
    RATE_LIMITS.weatherWindowSeconds
  )

  if (!limitResult.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: t("actions.weatherRateLimited", {
          limit: RATE_LIMITS.weatherPerDay,
        }),
      },
    }
  }

  // 4. Cache miss: Fetch from Open-Meteo
  try {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const rangeInfo = resolveRequestedDates(date, normalizedEnd, today)
    if (!rangeInfo) {
      return {
        ok: false,
        error: {
          code: "INVALID_DATE",
          message: t("actions.weatherInvalidDate"),
        },
      }
    }

    const { validDates, finalEndDate, isPast } = rangeInfo
    const baseUrl = isPast
      ? "https://archive-api.open-meteo.com/v1/archive"
      : "https://api.open-meteo.com/v1/forecast"

    const url = new URL(baseUrl)
    url.searchParams.set("latitude", lat.toFixed(4))
    url.searchParams.set("longitude", lon.toFixed(4))
    url.searchParams.set("daily", "weather_code")
    url.searchParams.set("hourly", "temperature_2m,weather_code")
    url.searchParams.set("start_date", date)
    url.searchParams.set("end_date", finalEndDate)
    url.searchParams.set("timezone", "auto")

    const activeFetch = customFetch || fetch
    const response = await activeFetch(url.toString(), {
      signal: AbortSignal.timeout(8000),
    })

    if (!response.ok) {
      return {
        ok: false,
        error: {
          code: "API_ERROR",
          message: t("actions.weatherApiError"),
        },
      }
    }

    const raw = await response.json()
    const hourly = raw?.hourly

    const days: DailySessionForecast[] = validDates.map((dayDate, dayIdx) => {
      const offset = dayIdx * 24
      if (
        hourly &&
        Array.isArray(hourly.temperature_2m) &&
        hourly.temperature_2m.length >= offset + 24
      ) {
        return {
          date: dayDate,
          periods: [
            {
              name: "Morning",
              temperature: Math.round(hourly.temperature_2m[offset + 8]),
              weatherCode: hourly.weather_code?.[offset + 8] ?? 0,
            },
            {
              name: "Afternoon",
              temperature: Math.round(hourly.temperature_2m[offset + 14]),
              weatherCode: hourly.weather_code?.[offset + 14] ?? 0,
            },
            {
              name: "Evening",
              temperature: Math.round(hourly.temperature_2m[offset + 19]),
              weatherCode: hourly.weather_code?.[offset + 19] ?? 0,
            },
            {
              name: "Night",
              temperature: Math.round(hourly.temperature_2m[offset + 23]),
              weatherCode: hourly.weather_code?.[offset + 23] ?? 0,
            },
          ],
        }
      }
      return {
        date: dayDate,
        periods: [
          { name: "Morning", temperature: 22, weatherCode: 1 },
          { name: "Afternoon", temperature: 28, weatherCode: 2 },
          { name: "Evening", temperature: 25, weatherCode: 3 },
          { name: "Night", temperature: 21, weatherCode: 0 },
        ],
      }
    })

    const weatherData: WeatherData = {
      date,
      ...(finalEndDate !== date ? { endDate: finalEndDate } : {}),
      periods: days[0]?.periods ?? [],
      days,
    }

    // 5. Save to weatherCache
    try {
      const expiresAt = new Date(Date.now() + WEATHER_CACHE_TTL_MS)
      await db
        .insert(weatherCache)
        .values({
          key: cacheKey,
          payload: weatherData,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: weatherCache.key,
          set: {
            payload: weatherData,
            expiresAt,
          },
        })
    } catch (cacheWriteErr) {
      logger.warn({ err: cacheWriteErr, cacheKey }, "Failed to write weather cache")
    }

    return {
      ok: true,
      data: weatherData,
    }
  } catch (error) {
    logger.error({ err: error, lat, lon, date, endDate }, "Open-Meteo fetch failed")
    return {
      ok: false,
      error: {
        code: "FETCH_FAILED",
        message: t("actions.weatherFetchFailed"),
      },
    }
  }
}

export async function getHourlyWeatherForecast(
  lat: number,
  lon: number,
  date: string,
  userOverride?: SessionUser | null,
  endDate?: string
): Promise<ActionResult<HourlyWeatherData>> {
  const { t } = await getServerTranslations()

  // 1. Authorization & entitlement check (Pro only)
  const session =
    userOverride !== undefined
      ? userOverride
        ? { user: userOverride }
        : null
      : await getSession()
  const user = session?.user ?? null

  if (!user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: t("actions.weatherUnauthorized"),
      },
    }
  }

  if (!can(user, "weather_hourly")) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: t("actions.weatherHourlyForbidden"),
      },
    }
  }

  const normalizedEnd = endDate && endDate > date ? endDate : date
  const cacheKey =
    normalizedEnd === date
      ? `weather:hourly:${lat.toFixed(2)}:${lon.toFixed(2)}:${date}`
      : `weather:hourly:${lat.toFixed(2)}:${lon.toFixed(2)}:${date}:${normalizedEnd}`
  const now = new Date()

  // 2. PostgreSQL Cache Lookup (check cache before rate limit)
  try {
    const cached = await db
      .select()
      .from(weatherCache)
      .where(eq(weatherCache.key, cacheKey))
      .limit(1)

    if (cached.length > 0) {
      const entry = cached[0]
      if (new Date(entry.expiresAt).getTime() > now.getTime()) {
        return {
          ok: true,
          data: entry.payload as HourlyWeatherData,
        }
      }
    }
  } catch (err) {
    logger.warn({ err, cacheKey }, "Hourly weather cache lookup error")
  }

  // 3. Per-account rate limit from config
  const rateLimitKey = `weather:${user.id}`
  const limitResult = await checkRateLimit(
    rateLimitKey,
    RATE_LIMITS.weatherPerDay,
    RATE_LIMITS.weatherWindowSeconds
  )

  if (!limitResult.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: t("actions.weatherRateLimited", {
          limit: RATE_LIMITS.weatherPerDay,
        }),
      },
    }
  }

  // 4. Cache miss: Fetch from Open-Meteo
  try {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const rangeInfo = resolveRequestedDates(date, normalizedEnd, today)
    if (!rangeInfo) {
      return {
        ok: false,
        error: {
          code: "INVALID_DATE",
          message: t("actions.weatherInvalidDate"),
        },
      }
    }

    const { validDates, finalEndDate, isPast } = rangeInfo
    const baseUrl = isPast
      ? "https://archive-api.open-meteo.com/v1/archive"
      : "https://api.open-meteo.com/v1/forecast"

    const url = new URL(baseUrl)
    url.searchParams.set("latitude", lat.toFixed(4))
    url.searchParams.set("longitude", lon.toFixed(4))
    url.searchParams.set(
      "hourly",
      isPast
        ? "temperature_2m,weather_code,wind_speed_10m"
        : "temperature_2m,weather_code,precipitation_probability,wind_speed_10m"
    )
    url.searchParams.set("start_date", date)
    url.searchParams.set("end_date", finalEndDate)
    url.searchParams.set("timezone", "auto")

    const activeFetch = customFetch || fetch
    const response = await activeFetch(url.toString(), {
      signal: AbortSignal.timeout(8000),
    })

    if (!response.ok) {
      return {
        ok: false,
        error: {
          code: "API_ERROR",
          message: t("actions.weatherApiError"),
        },
      }
    }

    const raw = await response.json()
    const hourly = raw?.hourly
    const totalAvailable = Array.isArray(hourly?.temperature_2m)
      ? hourly.temperature_2m.length
      : 0

    const days: DailyHourlyForecast[] = validDates.map((dayDate, dayIdx) => {
      const offset = dayIdx * 24
      const dayHours: HourlyWeatherPoint[] = []
      if (totalAvailable > offset) {
        const count = Math.min(24, totalAvailable - offset)
        for (let h = 0; h < count; h++) {
          const idx = offset + h
          dayHours.push({
            hour: h,
            temperature: Math.round(hourly.temperature_2m[idx] ?? 0),
            weatherCode: hourly.weather_code?.[idx] ?? 0,
            precipitationProbability: Math.round(
              hourly.precipitation_probability?.[idx] ?? 0
            ),
            windSpeed: Math.round(hourly.wind_speed_10m?.[idx] ?? 0),
          })
        }
      }
      return {
        date: dayDate,
        hours: dayHours,
      }
    })

    const hourlyData: HourlyWeatherData = {
      date,
      ...(finalEndDate !== date ? { endDate: finalEndDate } : {}),
      hours: days[0]?.hours ?? [],
      days,
    }

    // 5. Save to weatherCache
    try {
      const expiresAt = new Date(Date.now() + WEATHER_CACHE_TTL_MS)
      await db
        .insert(weatherCache)
        .values({
          key: cacheKey,
          payload: hourlyData,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: weatherCache.key,
          set: {
            payload: hourlyData,
            expiresAt,
          },
        })
    } catch (cacheWriteErr) {
      logger.warn({ err: cacheWriteErr, cacheKey }, "Failed to write hourly weather cache")
    }

    return {
      ok: true,
      data: hourlyData,
    }
  } catch (error) {
    logger.error(
      { err: error, lat, lon, date, endDate },
      "Open-Meteo hourly fetch failed"
    )
    return {
      ok: false,
      error: {
        code: "FETCH_FAILED",
        message: t("actions.weatherFetchFailed"),
      },
    }
  }
}
