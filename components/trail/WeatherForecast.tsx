"use client"

import { memo, useState, useCallback, useEffect, useMemo, useRef } from "react"
import {
  CloudSun,
  Sun,
  CloudFog,
  CloudDrizzle,
  CloudRain,
  CloudSnow,
  CloudLightning,
  MapPin,
  Calendar,
  Clock,
  Droplets,
  Wind,
  RefreshCw,
} from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"
import {
  fetchWeatherAction,
  fetchHourlyWeatherAction,
} from "@/app/actions/weather"
import type { Waypoint } from "@/lib/types"
import type { WeatherData, HourlyWeatherData } from "@/lib/weather"
import {
  computeHourlyCopBadges,
  computeRaceWeatherWindow,
  formatCutoffHoursHhMm,
  isHourSlotInRaceWindow,
} from "@/lib/weather/window"

interface WeatherForecastProps {
  center: [number, number] // [lat, lon] — route coordinates
  raceDate?: string
  initialDate?: string
  startTime?: string
  cutoffHours?: number | null
  waypoints?: Waypoint[]
}

// WMO Weather codes → i18n keys
const WMO_KEY_MAP: Record<number, string> = {
  0: "weatherPanel.wmo.c0",
  1: "weatherPanel.wmo.c1",
  2: "weatherPanel.wmo.c2",
  3: "weatherPanel.wmo.c3",
  45: "weatherPanel.wmo.c45",
  48: "weatherPanel.wmo.c48",
  51: "weatherPanel.wmo.c51",
  53: "weatherPanel.wmo.c53",
  55: "weatherPanel.wmo.c55",
  61: "weatherPanel.wmo.c61",
  63: "weatherPanel.wmo.c63",
  65: "weatherPanel.wmo.c65",
  71: "weatherPanel.wmo.c71",
  73: "weatherPanel.wmo.c73",
  75: "weatherPanel.wmo.c75",
  77: "weatherPanel.wmo.c77",
  80: "weatherPanel.wmo.c80",
  81: "weatherPanel.wmo.c81",
  82: "weatherPanel.wmo.c82",
  85: "weatherPanel.wmo.c85",
  86: "weatherPanel.wmo.c86",
  95: "weatherPanel.wmo.c95",
  96: "weatherPanel.wmo.c96",
  99: "weatherPanel.wmo.c99",
}

function WeatherIcon({
  code,
  className = "h-5 w-5",
}: {
  code: number
  className?: string
}) {
  if (code === 0) return <Sun className={className} aria-hidden="true" />
  if (code <= 3) return <CloudSun className={className} aria-hidden="true" />
  if (code <= 48) return <CloudFog className={className} aria-hidden="true" />
  if (code <= 55) return <CloudDrizzle className={className} aria-hidden="true" />
  if (code <= 65) return <CloudRain className={className} aria-hidden="true" />
  if (code <= 77) return <CloudSnow className={className} aria-hidden="true" />
  if (code <= 82) return <CloudDrizzle className={className} aria-hidden="true" />
  if (code <= 86) return <CloudSnow className={className} aria-hidden="true" />
  return <CloudLightning className={className} aria-hidden="true" />
}

function getPeriodLabel(name: string, t: (key: string) => string): string {
  switch (name.toLowerCase()) {
    case "morning":
      return t("weather.morning")
    case "afternoon":
      return t("weather.afternoon")
    case "evening":
      return t("weather.evening")
    case "night":
      return t("weather.night")
    default:
      return name
  }
}

function shortName(display_name: string): string {
  const parts = display_name.split(",").map((s) => s.trim())
  if (parts.length >= 4) {
    const relevantParts = parts.slice(
      Math.max(0, parts.length - 6),
      parts.length - 3
    )
    if (relevantParts.length >= 2) {
      return relevantParts.join(", ")
    }
  }
  if (parts.length >= 2) return `${parts[0]}, ${parts[1]}`
  return parts[0]
}

function formatDayShort(isoDate: string, locale: string): string {
  if (!isoDate) return ""
  const parsed = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString(locale === "id" ? "id-ID" : "en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  })
}

function formatDateSummary(
  startDate: string,
  endDate: string,
  isMultiDay: boolean,
  locale: string
): string {
  if (!startDate) return ""
  const loc = locale === "id" ? "id-ID" : "en-US"
  const s = new Date(`${startDate}T00:00:00`)
  if (Number.isNaN(s.getTime())) return startDate
  if (!isMultiDay) {
    return s.toLocaleDateString(loc, {
      day: "numeric",
      month: "short",
      year: "numeric",
    })
  }
  const e = new Date(`${endDate}T00:00:00`)
  const startFmt = s.toLocaleDateString(loc, { day: "numeric", month: "short" })
  const endFmt = e.toLocaleDateString(loc, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  return `${startFmt} – ${endFmt}`
}

export const WeatherForecast = memo(function WeatherForecast({
  center,
  raceDate,
  initialDate,
  startTime,
  cutoffHours,
  waypoints,
}: WeatherForecastProps) {
  const [centerLat, centerLon] = center
  const { can, isLoading: authLoading } = useEntitlements()
  const { t, locale } = useI18n()
  const hasWeatherAccess = can("weather_session")
  const hasHourlyAccess = can("weather_hourly")
  const hasPaceAccess = can("pace_basic")

  const effectiveDate = useMemo(
    () => raceDate || initialDate || new Date().toISOString().split("T")[0],
    [raceDate, initialDate]
  )

  const window = useMemo(
    () =>
      computeRaceWeatherWindow(
        effectiveDate,
        startTime,
        cutoffHours,
        waypoints
      ),
    [effectiveDate, startTime, cutoffHours, waypoints]
  )

  const copBadges = useMemo(
    () => computeHourlyCopBadges(window.startMinutesFromDay0, waypoints),
    [window.startMinutesFromDay0, waypoints]
  )

  const [viewMode, setViewMode] = useState<"session" | "hourly">("session")
  const didInitHourlyRef = useRef(false)

  useEffect(() => {
    if (hasHourlyAccess && !didInitHourlyRef.current) {
      didInitHourlyRef.current = true
      setViewMode("hourly")
    }
  }, [hasHourlyAccess])

  const [weather, setWeather] = useState<WeatherData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [hourlyWeather, setHourlyWeather] = useState<HourlyWeatherData | null>(null)
  const [hourlyLoading, setHourlyLoading] = useState(false)
  const [hourlyError, setHourlyError] = useState<string | null>(null)

  // Reverse-geocoded route center display name (read-only)
  const [resolvedLocationName, setResolvedLocationName] = useState<string | null>(
    null
  )

  useEffect(() => {
    let cancelled = false
    async function reverseGeocode() {
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${centerLat.toFixed(5)}&lon=${centerLon.toFixed(5)}&zoom=13`
        const res = await fetch(url, { headers: { "Accept-Language": locale } })
        if (!res.ok || cancelled) return
        const data = await res.json()
        if (cancelled) return
        const name = shortName(data.display_name ?? "")
        if (name) setResolvedLocationName(name)
      } catch {
        // silent fallback to route center label
      }
    }
    reverseGeocode()
    return () => {
      cancelled = true
    }
  }, [centerLat, centerLon, locale])

  const activeLocationName =
    resolvedLocationName || t("weatherPanel.routeCenterName")

  const fetchWeather = useCallback(async () => {
    if (!window.startDate || !hasWeatherAccess) return

    setLoading(true)
    setError(null)

    try {
      const res = await fetchWeatherAction({
        lat: centerLat,
        lon: centerLon,
        date: window.startDate,
        ...(window.isMultiDay ? { endDate: window.endDate } : {}),
      })

      if (!res.ok) {
        setError(res.error.message)
        setWeather(null)
        return
      }

      setWeather(res.data)
      trackEvent("weather_fetched", { source: "weather_forecast", mode: "session" })
    } catch {
      setError(t("weatherPanel.loadError"))
    } finally {
      setLoading(false)
    }
  }, [
    window.startDate,
    window.endDate,
    window.isMultiDay,
    centerLat,
    centerLon,
    hasWeatherAccess,
    t,
  ])

  const fetchHourlyWeather = useCallback(async () => {
    if (!window.startDate || !hasHourlyAccess) return

    setHourlyLoading(true)
    setHourlyError(null)

    try {
      const res = await fetchHourlyWeatherAction({
        lat: centerLat,
        lon: centerLon,
        date: window.startDate,
        ...(window.isMultiDay ? { endDate: window.endDate } : {}),
      })

      if (!res.ok) {
        setHourlyError(res.error.message)
        setHourlyWeather(null)
        return
      }

      setHourlyWeather(res.data)
      trackEvent("weather_fetched", { source: "weather_forecast", mode: "hourly" })
    } catch {
      setHourlyError(t("weatherPanel.loadError"))
    } finally {
      setHourlyLoading(false)
    }
  }, [
    window.startDate,
    window.endDate,
    window.isMultiDay,
    centerLat,
    centerLon,
    hasHourlyAccess,
    t,
  ])

  // Clear cached UI state when date range or coordinates change
  useEffect(() => {
    setWeather(null)
    setHourlyWeather(null)
  }, [window.startDate, window.endDate, centerLat, centerLon])

  useEffect(() => {
    if (!authLoading && hasWeatherAccess && (!hasHourlyAccess || viewMode === "session")) {
      fetchWeather()
    }
  }, [authLoading, hasWeatherAccess, hasHourlyAccess, viewMode, fetchWeather])

  useEffect(() => {
    if (!authLoading && hasHourlyAccess && viewMode === "hourly") {
      fetchHourlyWeather()
    }
  }, [authLoading, hasHourlyAccess, viewMode, fetchHourlyWeather])

  const dayOffsetSuffix =
    window.endDayOffset > 0
      ? locale === "id"
        ? ` (+${window.endDayOffset}h)`
        : ` (+${window.endDayOffset}d)`
      : ""

  // If user is Anonymous: show Gated State (matches real 4-session divide-y list)
  if (!authLoading && !hasWeatherAccess) {
    const sampleSessions = [
      {
        label: t("weather.morning"),
        condition: t("weatherPanel.clearDefault"),
        temp: "14°C",
        icon: Sun,
      },
      {
        label: t("weather.afternoon"),
        condition: t("wmo.2"),
        temp: "21°C",
        icon: CloudSun,
      },
      {
        label: t("weather.evening"),
        condition: t("wmo.61"),
        temp: "16°C",
        icon: CloudRain,
      },
      {
        label: t("weather.night"),
        condition: t("wmo.45"),
        temp: "11°C",
        icon: CloudFog,
      },
    ]
    return (
      <section
        aria-label={t("weather.lockedTitle")}
        className="rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
            <CloudSun className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold leading-snug tracking-tight text-foreground">
                {t("weather.lockedTitle")}
              </h3>
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {t("authWall.exampleBadge")}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {t("authWall.weatherDesc")}
            </p>
          </div>
        </div>

        {/* Metadata pills preview */}
        <div aria-hidden="true" className="mt-3.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-primary">
            <MapPin className="h-3 w-3 shrink-0 text-primary" />
            <span className="max-w-[140px] truncate">{activeLocationName}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-foreground tabular-nums">
            <Clock className="h-3 w-3 shrink-0 text-primary" />
            <span>{window.startTime}</span>
          </span>
        </div>

        {/* 4-session divide-y list matching real WeatherForecast */}
        <ul aria-hidden="true" className="mt-2.5 divide-y divide-border">
          {sampleSessions.map((s) => (
            <li
              key={s.label}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <s.icon className="h-4 w-4 shrink-0 text-foreground" />
                <span className="text-xs font-medium text-foreground">
                  {s.label}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {s.condition}
                </span>
              </div>
              <span className="shrink-0 text-xs font-bold text-foreground tabular-nums">
                {s.temp}
              </span>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  const sessionDays =
    weather?.days && weather.days.length > 0
      ? weather.days
      : weather
        ? [{ date: weather.date, periods: weather.periods }]
        : []

  const hourlyDays =
    hourlyWeather?.days && hourlyWeather.days.length > 0
      ? hourlyWeather.days
      : hourlyWeather
        ? [{ date: hourlyWeather.date, hours: hourlyWeather.hours }]
        : []

  const dateSummary = formatDateSummary(
    window.startDate,
    window.endDate,
    window.isMultiDay,
    locale
  )

  return (
    <section
      aria-label={t("weatherPanel.title")}
      className={hasPaceAccess ? "border-t border-border pt-8" : ""}
    >
      <div>
        <h3 className="text-xl font-bold tracking-tight text-foreground">
          {t("weatherPanel.title")}
        </h3>
        <p className="mt-0.5 text-xs font-medium text-muted-foreground">
          {window.isMultiDay
            ? t("weatherPanel.subtitleMultiDay", { days: window.dates.length })
            : t("weatherPanel.subtitle")}
        </p>
      </div>

      {/* Read-only Route Location & Schedule Metadata (driven by Route Info) */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-primary">
          <MapPin className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate max-w-[180px]">{activeLocationName}</span>
        </span>

        {dateSummary && (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground tabular-nums">
            <Calendar className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
            <span>{dateSummary}</span>
          </span>
        )}

        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground tabular-nums">
          <Clock className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {window.hasCutoffWindow && window.endClockTime
              ? t("weatherPanel.raceWindowBadge", {
                  start: window.startTime,
                  end: window.endClockTime,
                  dayOffset: dayOffsetSuffix,
                  hours: formatCutoffHoursHhMm(window.cutoffHours),
                })
              : t("weatherPanel.startOnlyBadge", { start: window.startTime })}
          </span>
        </span>
      </div>

      {/* View Mode Tabs (Session vs Hourly — Pro only) */}
      {hasHourlyAccess && (
        <div
          role="tablist"
          aria-label={t("hourlyWeather.modeAria")}
          className="mt-4 inline-flex w-full rounded-full border border-border bg-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "session"}
            onClick={() => setViewMode("session")}
            className={`min-h-8 w-full cursor-pointer rounded-full px-3.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              viewMode === "session"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("hourlyWeather.sessionTabLabel")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "hourly"}
            onClick={() => setViewMode("hourly")}
            className={`min-h-8 w-full cursor-pointer rounded-full px-3.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              viewMode === "hourly"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("hourlyWeather.tabLabel")}
          </button>
        </div>
      )}

      {viewMode === "session" ? (
        <>
          {error && (
            <div
              role="alert"
              className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={fetchWeather}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-card px-2.5 py-1 text-xs font-semibold text-[#B91C1C] ring-1 ring-red-200 hover:bg-red-50 dark:text-red-300 dark:ring-red-800/60 dark:hover:bg-red-900/40"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>{t("weatherPanel.retryBtn")}</span>
              </button>
            </div>
          )}

          {loading && !weather && !error && (
            <p className="mt-4 text-sm text-muted-foreground">
              {t("weatherPanel.loadingFor", { location: activeLocationName })}
            </p>
          )}

          <AnimatePresence>
            {sessionDays.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-4 space-y-4 overflow-hidden"
              >
                {sessionDays.map((day, dayIdx) => (
                  <div
                    key={day.date}
                    className={
                      sessionDays.length > 1
                        ? "rounded-xl border border-border bg-card/80 px-3.5 py-2.5"
                        : ""
                    }
                  >
                    {sessionDays.length > 1 && (
                      <div className="mb-1 border-b border-border pb-2 text-xs font-bold text-primary">
                        {t("weatherPanel.dayHeader", {
                          day: dayIdx + 1,
                          date: formatDayShort(day.date, locale),
                        })}
                      </div>
                    )}
                    {day.periods && day.periods.length > 0 && (
                      <ul className="divide-y divide-border">
                        {day.periods.map((p, idx) => (
                          <li
                            key={idx}
                            className="flex items-center justify-between gap-4 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-3.5">
                              <WeatherIcon
                                code={p.weatherCode}
                                className="h-5 w-5 shrink-0 text-foreground"
                              />
                              <span className="text-[15px] font-medium text-foreground">
                                {getPeriodLabel(p.name, t)}
                              </span>
                              <span className="truncate text-sm text-muted-foreground">
                                {WMO_KEY_MAP[p.weatherCode]
                                  ? t(WMO_KEY_MAP[p.weatherCode])
                                  : t("weatherPanel.clearDefault")}
                              </span>
                            </div>

                            <span className="shrink-0 text-base font-bold text-foreground tabular-nums">
                              {Math.round(p.temperature)}°C
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </>
      ) : (
        <div className="mt-4">
          {hourlyError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              <span>{hourlyError}</span>
              <button
                type="button"
                onClick={fetchHourlyWeather}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-card px-2.5 py-1 text-xs font-semibold text-[#B91C1C] ring-1 ring-red-200 hover:bg-red-50 dark:text-red-300 dark:ring-red-800/60 dark:hover:bg-red-900/40"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>{t("weatherPanel.retryBtn")}</span>
              </button>
            </div>
          )}

          {hourlyLoading && !hourlyWeather && !hourlyError && (
            <p className="text-sm text-muted-foreground">
              {t("weatherPanel.loadingFor", { location: activeLocationName })}
            </p>
          )}

          {hourlyWeather &&
            hourlyDays.every((d) => d.hours.length === 0) &&
            !hourlyLoading && (
              <p className="text-sm text-muted-foreground">{t("hourlyWeather.noData")}</p>
            )}

          {hourlyDays.some((d) => d.hours.length > 0) && (
            <div className="space-y-4">
              {window.hasCutoffWindow && window.endClockTime && (
                <div className="flex items-center gap-2 text-xs font-medium text-primary">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary ring-2 ring-primary/20"
                  />
                  <span>
                    {t("hourlyWeather.raceWindowLegend", {
                      start: window.startTime,
                      end: window.endClockTime,
                      dayOffset: dayOffsetSuffix,
                    })}
                  </span>
                </div>
              )}

              {hourlyDays.map((day, dayIdx) => (
                <div key={day.date} className="space-y-2">
                  {hourlyDays.length > 1 && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-primary">
                        {t("weatherPanel.dayHeader", {
                          day: dayIdx + 1,
                          date: formatDayShort(day.date, locale),
                        })}
                      </span>
                    </div>
                  )}

                  <div
                    className="flex items-stretch gap-2 overflow-x-auto pb-2"
                    aria-label={
                      hourlyDays.length > 1
                        ? `${t("hourlyWeather.title")} - ${day.date}`
                        : t("hourlyWeather.title")
                    }
                  >
                    {day.hours.map((slot) => {
                      const isRainAlert = slot.precipitationProbability >= 50
                      const { inWindow, isStartSlot, isEndSlot } =
                        isHourSlotInRaceWindow(window, dayIdx, slot.hour)
                      const isFallbackStartSlot =
                        !window.hasCutoffWindow &&
                        dayIdx === 0 &&
                        slot.hour === Math.floor(window.startMinutesFromDay0 / 60)

                      const slotCops = copBadges.filter(
                        (b) => b.dayIndex === dayIdx && b.hour === slot.hour
                      )

                      let cardClass = "border-border bg-secondary/60"
                      if (window.hasCutoffWindow) {
                        if (isEndSlot) {
                          cardClass =
                            "border-red-300 bg-red-50/50 ring-1 ring-red-200/80 shadow-2xs dark:border-red-700/60 dark:bg-red-950/40 dark:ring-red-800/50"
                        } else if (slotCops.length > 0) {
                          cardClass =
                            "border-orange-300 bg-orange-50/50 ring-1 ring-orange-200/80 shadow-2xs dark:border-orange-700/60 dark:bg-orange-950/40 dark:ring-orange-800/50"
                        } else if (inWindow) {
                          cardClass =
                            "border-primary bg-primary/[0.08] ring-1 ring-primary/25 shadow-2xs"
                        } else {
                          cardClass = "border-border/80 bg-muted/60 opacity-50"
                        }
                      } else if (slotCops.length > 0) {
                        cardClass =
                          "border-orange-300 bg-orange-50/50 ring-1 ring-orange-200/80 dark:border-orange-700/60 dark:bg-orange-950/40 dark:ring-orange-800/50"
                      } else if (isRainAlert) {
                        cardClass = "border-amber-300 bg-amber-50/70 dark:border-amber-700/60 dark:bg-amber-950/40"
                      }

                      const showStartBadge = isStartSlot || isFallbackStartSlot
                      const showCotBadge = isEndSlot
                      const hasAnyBadge =
                        showStartBadge || showCotBadge || slotCops.length > 0

                      return (
                        <div
                          key={`${day.date}-${slot.hour}`}
                          data-in-race-window={inWindow ? "true" : "false"}
                          className={`flex min-w-[78px] shrink-0 flex-col items-center rounded-xl border px-2.5 py-2.5 text-center tabular-nums transition ${cardClass}`}
                        >
                          {hasAnyBadge ? (
                            <div className="mb-1 flex flex-wrap items-center justify-center gap-0.5">
                              {showStartBadge && (
                                <span className="rounded-full bg-primary px-1.5 py-0.2 text-[9px] font-bold tracking-wide text-primary-foreground">
                                  {t("hourlyWeather.startTag")}
                                </span>
                              )}
                              {slotCops.map((cop) => (
                                <span
                                  key={cop.copNumber}
                                  title={t("hourlyWeather.copTooltip", {
                                    num: cop.copNumber,
                                    name: cop.waypointName,
                                    time: cop.cutoffClockTime,
                                  })}
                                  className="rounded-full bg-orange-500 px-1.5 py-0.2 text-[9px] font-bold tracking-wide text-white"
                                >
                                  {t("hourlyWeather.copTag", {
                                    num: cop.copNumber,
                                  })}
                                </span>
                              ))}
                              {showCotBadge && (
                                <span className="rounded-full bg-red-600 px-1.5 py-0.2 text-[9px] font-bold tracking-wide text-white">
                                  {t("hourlyWeather.cotTag")}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="mb-1 h-[14px]" aria-hidden="true" />
                          )}

                          <span
                            className={`text-[11px] font-semibold ${
                              inWindow ? "text-primary" : "text-muted-foreground"
                            }`}
                          >
                            {slot.hour.toString().padStart(2, "0")}:00
                          </span>

                          <WeatherIcon
                            code={slot.weatherCode}
                            className={`my-1.5 h-4 w-4 ${
                              isRainAlert ? "text-amber-700 dark:text-amber-400" : "text-primary"
                            }`}
                          />

                          <span className="text-xs font-bold text-foreground">
                            {slot.temperature}°C
                          </span>

                          <span
                            className={`mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium ${
                              isRainAlert
                                ? "rounded-full bg-amber-100 px-1.5 text-amber-900 dark:bg-amber-950/80 dark:text-amber-200"
                                : "text-muted-foreground"
                            }`}
                            title={t("hourlyWeather.rainLabel")}
                          >
                            <Droplets className="h-2.5 w-2.5" aria-hidden="true" />
                            {slot.precipitationProbability}%
                          </span>

                          <span
                            className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-muted-foreground"
                            title={t("hourlyWeather.windLabel")}
                          >
                            <Wind className="h-2.5 w-2.5" aria-hidden="true" />
                            {slot.windSpeed}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
})
