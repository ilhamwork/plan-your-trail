"use server"

import { z } from "zod"
import {
  getWeatherForecast,
  getHourlyWeatherForecast,
  addDaysToIsoDate,
  type ActionResult,
  type WeatherData,
  type HourlyWeatherData,
} from "@/lib/weather"
import { getServerTranslations } from "@/lib/i18n/server"

const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD")

const WeatherInputSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    date: IsoDateSchema,
    endDate: IsoDateSchema.optional(),
  })
  .strict()
  .refine(
    (val) => {
      if (!val.endDate) return true
      if (val.endDate < val.date) return false
      const maxAllowedEnd = addDaysToIsoDate(val.date, 7)
      return val.endDate <= maxAllowedEnd
    },
    { message: "Rentang tanggal cuaca tidak valid (maksimal 8 hari)" }
  )

export async function fetchWeatherAction(
  rawInput: unknown
): Promise<ActionResult<WeatherData>> {
  const { t } = await getServerTranslations()
  const parsed = WeatherInputSchema.safeParse(rawInput)

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: t("actions.weatherInvalidParams"),
      },
    }
  }

  const { lat, lon, date, endDate } = parsed.data
  return await getWeatherForecast(lat, lon, date, undefined, endDate)
}

export async function fetchHourlyWeatherAction(
  rawInput: unknown
): Promise<ActionResult<HourlyWeatherData>> {
  const { t } = await getServerTranslations()
  const parsed = WeatherInputSchema.safeParse(rawInput)

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: t("actions.weatherInvalidParams"),
      },
    }
  }

  const { lat, lon, date, endDate } = parsed.data
  return await getHourlyWeatherForecast(lat, lon, date, undefined, endDate)
}
