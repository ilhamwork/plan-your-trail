import type { Waypoint } from "../types"

export interface RaceWeatherWindow {
  startDate: string
  endDate: string
  dates: string[]
  isMultiDay: boolean
  startTime: string // normalized "HH:MM"
  cutoffHours: number | null
  hasCutoffWindow: boolean
  startMinutesFromDay0: number
  endMinutesFromDay0: number | null
  endClockTime: string | null // "HH:MM"
  endDayOffset: number // 0 = same calendar day, >=1 = +Nd
}

export const DEFAULT_RACE_START_TIME = "06:00"
export const MAX_CUTOFF_HOURS = 168 // 7 days max

/**
 * Split decimal cutoffHours into exact { hours, minutes } components.
 */
export function splitCutoffHoursToHhMm(cutoffHours?: number | null): {
  hours: number
  minutes: number
} | null {
  if (
    typeof cutoffHours !== "number" ||
    !Number.isFinite(cutoffHours) ||
    cutoffHours <= 0
  ) {
    return null
  }
  const totalMinutes = Math.min(
    MAX_CUTOFF_HOURS * 60,
    Math.max(1, Math.round(cutoffHours * 60))
  )
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  }
}

/**
 * Format decimal cutoffHours as "HH:MM" (e.g. 8.5 -> "08:30", 14 -> "14:00", 36.25 -> "36:15").
 */
export function formatCutoffHoursHhMm(cutoffHours?: number | null): string {
  const parts = splitCutoffHoursToHhMm(cutoffHours)
  if (!parts) return "00:00"
  return `${String(parts.hours).padStart(2, "0")}:${String(parts.minutes).padStart(2, "0")}`
}

/**
 * Format decimal cutoffHours as a human-readable duration (never like clock time),
 * e.g. 15 -> "15 jam" (id) / "15h" (en), 15.5 -> "15 jam 30 mnt" (id) / "15h 30m" (en).
 */
export function formatCutoffDuration(
  cutoffHours?: number | null,
  locale: string = "id"
): string {
  const parts = splitCutoffHoursToHhMm(cutoffHours)
  if (!parts) return locale === "id" ? "0 jam" : "0h"
  if (locale === "id") {
    return parts.minutes > 0
      ? `${parts.hours} jam ${parts.minutes} mnt`
      : `${parts.hours} jam`
  }
  return parts.minutes > 0 ? `${parts.hours}h ${parts.minutes}m` : `${parts.hours}h`
}

function parseStartMinutes(startTime?: string | null): {
  hours: number
  minutes: number
  totalMinutes: number
  normalized: string
} {
  if (typeof startTime === "string") {
    const match = /^(\d{1,2}):(\d{2})$/.exec(startTime.trim())
    if (match) {
      const h = Number(match[1])
      const m = Number(match[2])
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        return {
          hours: h,
          minutes: m,
          totalMinutes: h * 60 + m,
          normalized: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
        }
      }
    }
  }
  return {
    hours: 6,
    minutes: 0,
    totalMinutes: 360,
    normalized: DEFAULT_RACE_START_TIME,
  }
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return isoDate
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utc = new Date(Date.UTC(year, month - 1, day + days))
  const y = utc.getUTCFullYear()
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0")
  const d = String(utc.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function listDatesBetween(
  startDate: string,
  endDate: string,
  maxDays = 8
): string[] {
  if (!endDate || endDate <= startDate) {
    return [startDate]
  }
  const dates: string[] = [startDate]
  for (let i = 1; i < maxDays; i++) {
    const next = addDaysToIsoDate(startDate, i)
    dates.push(next)
    if (next >= endDate) break
  }
  return dates
}

export interface HourlyCopBadge {
  copNumber: number
  waypointName: string
  cutoffClockTime: string
  dayIndex: number
  hour: number
}

function parseClockStrict(clockStr?: string | null): {
  totalMinutes: number
  normalized: string
} | null {
  if (typeof clockStr !== "string") return null
  const match = /^(\d{1,2}):(\d{2})$/.exec(clockStr.trim())
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return {
    totalMinutes: h * 60 + m,
    normalized: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
  }
}

/**
 * Map active COP waypoints (with valid HH:MM cutoffTime) to sequential COP numbers (COP 1, COP 2, ...)
 * and resolve their (dayIndex, hour) slot relative to startMinutesFromDay0 (handling overnight races).
 */
export function computeHourlyCopBadges(
  startMinutesFromDay0: number,
  waypoints?: Waypoint[]
): HourlyCopBadge[] {
  if (!waypoints || waypoints.length === 0) return []

  const sortedCops = [...waypoints]
    .filter((wp) => wp.distance > 50 && (wp.isCop ?? Boolean(wp.cutoffTime)))
    .sort((a, b) => a.distance - b.distance)

  const badges: HourlyCopBadge[] = []
  let prevAbsMinutes = startMinutesFromDay0

  sortedCops.forEach((wp, idx) => {
    const copNumber = idx + 1
    const parsed = parseClockStrict(wp.cutoffTime)
    if (!parsed) return

    let absMinutes = parsed.totalMinutes
    if (absMinutes < startMinutesFromDay0) {
      absMinutes += 1440
    }
    while (absMinutes < prevAbsMinutes) {
      absMinutes += 1440
    }
    prevAbsMinutes = absMinutes

    const totalSlotHour = Math.floor(absMinutes / 60)
    badges.push({
      copNumber,
      waypointName: wp.name,
      cutoffClockTime: parsed.normalized,
      dayIndex: Math.floor(totalSlotHour / 24),
      hour: totalSlotHour % 24,
    })
  })

  return badges
}

export function computeRaceWeatherWindow(
  raceDate: string,
  startTime?: string | null,
  cutoffHours?: number | null,
  waypoints?: Waypoint[]
): RaceWeatherWindow {
  const parsedStart = parseStartMinutes(startTime)
  const validCutoff =
    typeof cutoffHours === "number" &&
    Number.isFinite(cutoffHours) &&
    cutoffHours > 0
      ? Math.min(MAX_CUTOFF_HOURS, cutoffHours)
      : null

  if (validCutoff === null || !raceDate) {
    const copBadges = raceDate
      ? computeHourlyCopBadges(parsedStart.totalMinutes, waypoints)
      : []
    const maxCopDayIndex = copBadges.reduce(
      (max, b) => Math.max(max, b.dayIndex),
      0
    )
    const fallbackDayCount = raceDate ? Math.min(7, maxCopDayIndex + 1) : 0
    const dates = Array.from({ length: fallbackDayCount }, (_, idx) =>
      addDaysToIsoDate(raceDate, idx)
    )
    return {
      startDate: raceDate,
      endDate: dates[dates.length - 1] ?? raceDate,
      dates,
      isMultiDay: dates.length > 1,
      startTime: parsedStart.normalized,
      cutoffHours: null,
      hasCutoffWindow: false,
      startMinutesFromDay0: parsedStart.totalMinutes,
      endMinutesFromDay0: null,
      endClockTime: null,
      endDayOffset: 0,
    }
  }

  const durationMinutes = Math.round(validCutoff * 60)
  const startMin = parsedStart.totalMinutes
  const endMin = startMin + durationMinutes

  // A race ending strictly after 24:00 of Day 0 spills into subsequent calendar days
  const lastDayIndex = Math.floor(Math.max(startMin, endMin - 1) / 1440)
  const dates = Array.from({ length: lastDayIndex + 1 }, (_, idx) =>
    addDaysToIsoDate(raceDate, idx)
  )
  const endDate = dates[dates.length - 1] ?? raceDate

  const endClockMinOfDay = ((endMin % 1440) + 1440) % 1440
  const endClockH = String(Math.floor(endClockMinOfDay / 60)).padStart(2, "0")
  const endClockM = String(endClockMinOfDay % 60).padStart(2, "0")

  return {
    startDate: raceDate,
    endDate,
    dates,
    isMultiDay: dates.length > 1,
    startTime: parsedStart.normalized,
    cutoffHours: validCutoff,
    hasCutoffWindow: true,
    startMinutesFromDay0: startMin,
    endMinutesFromDay0: endMin,
    endClockTime: `${endClockH}:${endClockM}`,
    endDayOffset: Math.floor(endMin / 1440),
  }
}

export function isHourSlotInRaceWindow(
  window: RaceWeatherWindow,
  dayIndex: number,
  hour: number
): {
  inWindow: boolean
  isStartSlot: boolean
  isEndSlot: boolean
} {
  if (!window.hasCutoffWindow || window.endMinutesFromDay0 === null) {
    return { inWindow: false, isStartSlot: false, isEndSlot: false }
  }

  const totalRenderedSlots = Math.max(1, window.dates.length) * 24
  const startSlotIndex = Math.floor(window.startMinutesFromDay0 / 60)
  const endSlotIndex = Math.min(
    Math.floor(window.endMinutesFromDay0 / 60),
    totalRenderedSlots - 1
  )

  const slotIndex = dayIndex * 24 + hour
  const inWindow = slotIndex >= startSlotIndex && slotIndex <= endSlotIndex

  return {
    inWindow,
    isStartSlot: slotIndex === startSlotIndex,
    isEndSlot: slotIndex === endSlotIndex,
  }
}
