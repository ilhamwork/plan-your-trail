/**
 * Shared formatting utilities for trail distances, elevations, and numbers.
 */

export function formatKm(meters: number, digits: number = 1): string {
  return (meters / 1000).toFixed(digits)
}

export function formatKmLabel(meters: number, digits: number = 1): string {
  return `${formatKm(meters, digits)} km`
}

export function formatElevation(meters: number): string {
  return `${Math.round(meters)}m`
}

export function formatElevationLabel(meters: number): string {
  return `${Math.round(meters)} m`
}

const ID_DATE_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Jakarta",
})

export function formatIndonesianDate(d: Date): string {
  return ID_DATE_FORMATTER.format(d)
}
