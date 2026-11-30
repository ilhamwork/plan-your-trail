import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  computeRaceWeatherWindow,
  isHourSlotInRaceWindow,
  getWeatherForecast,
  getHourlyWeatherForecast,
  setWeatherFetchForTesting,
  addDaysToIsoDate,
} from "@/lib/weather"
import { fetchWeatherAction, fetchHourlyWeatherAction } from "@/app/actions/weather"
import { saveRouteAction, updateRouteAction } from "@/app/actions/routes"
import { setDbForTesting } from "@/lib/db/client"
import { setSessionForTesting } from "@/lib/auth"
import { _setProLaunchedForTesting } from "@/lib/entitlements/can"
import { createInMemoryStorage, _setStorageBackendForTesting } from "@/lib/storage"

const sampleGPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PlanYourTrail">
  <trk>
    <name>Sample Ultra</name>
    <trkseg>
      <trkpt lat="-8.34" lon="116.45"><ele>1000</ele></trkpt>
      <trkpt lat="-8.35" lon="116.46"><ele>1400</ele></trkpt>
      <trkpt lat="-8.36" lon="116.47"><ele>1800</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`

describe("Race Weather Window & COT Highlighting", () => {
  it("handles single-day race window and highlights exact Start – COT hours", () => {
    const win = computeRaceWeatherWindow("2026-11-28", "06:00", 12)
    expect(win.isMultiDay).toBe(false)
    expect(win.dates).toEqual(["2026-11-28"])
    expect(win.startTime).toBe("06:00")
    expect(win.endClockTime).toBe("18:00")
    expect(win.endDayOffset).toBe(0)
    expect(win.hasCutoffWindow).toBe(true)

    // 05:00 outside
    expect(isHourSlotInRaceWindow(win, 0, 5)).toEqual({
      inWindow: false,
      isStartSlot: false,
      isEndSlot: false,
    })
    // 06:00 START
    expect(isHourSlotInRaceWindow(win, 0, 6)).toEqual({
      inWindow: true,
      isStartSlot: true,
      isEndSlot: false,
    })
    // 12:00 middle
    expect(isHourSlotInRaceWindow(win, 0, 12)).toEqual({
      inWindow: true,
      isStartSlot: false,
      isEndSlot: false,
    })
    // 18:00 COT
    expect(isHourSlotInRaceWindow(win, 0, 18)).toEqual({
      inWindow: true,
      isStartSlot: false,
      isEndSlot: true,
    })
    // 19:00 outside
    expect(isHourSlotInRaceWindow(win, 0, 19)).toEqual({
      inWindow: false,
      isStartSlot: false,
      isEndSlot: false,
    })
  })

  it("expands to multi-day when Start Time + COT crosses midnight even if COT < 24h", () => {
    const win = computeRaceWeatherWindow("2026-11-28", "22:00", 10)
    expect(win.isMultiDay).toBe(true)
    expect(win.dates).toEqual(["2026-11-28", "2026-11-29"])
    expect(win.endClockTime).toBe("08:00")
    expect(win.endDayOffset).toBe(1)

    // Day 0: 21:00 out, 22:00 start, 23:00 in
    expect(isHourSlotInRaceWindow(win, 0, 21).inWindow).toBe(false)
    expect(isHourSlotInRaceWindow(win, 0, 22)).toEqual({
      inWindow: true,
      isStartSlot: true,
      isEndSlot: false,
    })
    expect(isHourSlotInRaceWindow(win, 0, 23).inWindow).toBe(true)

    // Day 1: 00:00..08:00 in, 09:00 out
    expect(isHourSlotInRaceWindow(win, 1, 0).inWindow).toBe(true)
    expect(isHourSlotInRaceWindow(win, 1, 8)).toEqual({
      inWindow: true,
      isStartSlot: false,
      isEndSlot: true,
    })
    expect(isHourSlotInRaceWindow(win, 1, 9).inWindow).toBe(false)
  })

  it("expands to multi-day when COT > 24 hours (e.g. 36h and 48h ultras)", () => {
    // 06:00 + 36h => Day 1 18:00 (2 days)
    const win36 = computeRaceWeatherWindow("2026-11-28", "06:00", 36)
    expect(win36.isMultiDay).toBe(true)
    expect(win36.dates).toEqual(["2026-11-28", "2026-11-29"])
    expect(win36.endClockTime).toBe("18:00")
    expect(win36.endDayOffset).toBe(1)
    expect(isHourSlotInRaceWindow(win36, 1, 18).isEndSlot).toBe(true)
    expect(isHourSlotInRaceWindow(win36, 1, 19).inWindow).toBe(false)

    // 06:00 + 48h => Day 2 06:00 (3 days)
    const win48 = computeRaceWeatherWindow("2026-11-28", "06:00", 48)
    expect(win48.isMultiDay).toBe(true)
    expect(win48.dates).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"])
    expect(win48.endClockTime).toBe("06:00")
    expect(win48.endDayOffset).toBe(2)
    expect(isHourSlotInRaceWindow(win48, 1, 12).inWindow).toBe(true)
    expect(isHourSlotInRaceWindow(win48, 2, 6).isEndSlot).toBe(true)
    expect(isHourSlotInRaceWindow(win48, 2, 7).inWindow).toBe(false)
  })

  it("returns single-day unhighlighted window when COT is unset", () => {
    const win = computeRaceWeatherWindow("2026-11-28", "05:30", null)
    expect(win.isMultiDay).toBe(false)
    expect(win.hasCutoffWindow).toBe(false)
    expect(win.dates).toEqual(["2026-11-28"])
    expect(isHourSlotInRaceWindow(win, 0, 6).inWindow).toBe(false)
  })
})

describe("Multi-day Open-Meteo Weather Service & Route Persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setWeatherFetchForTesting(null)
    setSessionForTesting(null)
    setDbForTesting(null)
    _setProLaunchedForTesting(true)
    _setStorageBackendForTesting(createInMemoryStorage())
  })

  afterEach(() => {
    _setProLaunchedForTesting(null)
  })

  it("fetches 2-day session and hourly forecasts in a single Open-Meteo range request", async () => {
    setSessionForTesting({
      user: { id: "usr-pro-multi", email: "pro@example.com", plan: "pro" },
    })

    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    })
    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue({}),
      }),
    })
    setDbForTesting({
      select: mockSelect,
      insert: mockInsert,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    // 48 hours of synthetic Open-Meteo data (Day 1 = 20°C base, Day 2 = 15°C base)
    const temps48 = Array.from({ length: 48 }, (_, idx) =>
      idx < 24 ? 20 : 15
    )
    const codes48 = Array.from({ length: 48 }, (_, idx) =>
      idx < 24 ? 1 : 61
    )
    const rain48 = Array.from({ length: 48 }, (_, idx) =>
      idx < 24 ? 10 : 80
    )
    const wind48 = Array.from({ length: 48 }, () => 12)

    const mockFetch = vi.fn().mockImplementation(async () => ({
      ok: true,
      json: async () => ({
        hourly: {
          temperature_2m: temps48,
          weather_code: codes48,
          precipitation_probability: rain48,
          wind_speed_10m: wind48,
        },
      }),
    }))
    setWeatherFetchForTesting(mockFetch as unknown as typeof fetch)

    const startDate = new Date().toISOString().split("T")[0]
    const endDate = addDaysToIsoDate(startDate, 1)

    const sessionRes = await getWeatherForecast(
      -8.4,
      116.4,
      startDate,
      undefined,
      endDate
    )
    expect(sessionRes.ok).toBe(true)
    if (sessionRes.ok) {
      expect(sessionRes.data.endDate).toBe(endDate)
      expect(sessionRes.data.days).toHaveLength(2)
      expect(sessionRes.data.days?.[0].periods[0].temperature).toBe(20)
      expect(sessionRes.data.days?.[1].periods[0].temperature).toBe(15)
    }

    const hourlyRes = await getHourlyWeatherForecast(
      -8.4,
      116.4,
      startDate,
      undefined,
      endDate
    )
    expect(hourlyRes.ok).toBe(true)
    if (hourlyRes.ok) {
      expect(hourlyRes.data.endDate).toBe(endDate)
      expect(hourlyRes.data.days).toHaveLength(2)
      expect(hourlyRes.data.days?.[0].hours).toHaveLength(24)
      expect(hourlyRes.data.days?.[1].hours).toHaveLength(24)
      expect(hourlyRes.data.days?.[1].hours[6].precipitationProbability).toBe(80)
    }

    // Verified single HTTP request per forecast type with start_date & end_date
    expect(mockFetch).toHaveBeenCalledTimes(2)
    const calledUrl = new URL(mockFetch.mock.calls[1][0] as string)
    expect(calledUrl.searchParams.get("start_date")).toBe(startDate)
    expect(calledUrl.searchParams.get("end_date")).toBe(endDate)
  })

  it("validates endDate range in weather server actions", async () => {
    // endDate before date -> rejected
    const badOrder = await fetchWeatherAction({
      lat: -8.4,
      lon: 116.4,
      date: "2026-11-28",
      endDate: "2026-11-27",
    })
    expect(badOrder.ok).toBe(false)
    if (!badOrder.ok) {
      expect(badOrder.error.code).toBe("VALIDATION_ERROR")
    }

    // Span > 7 days -> rejected
    const tooWide = await fetchHourlyWeatherAction({
      lat: -8.4,
      lon: 116.4,
      date: "2026-11-01",
      endDate: "2026-11-15",
    })
    expect(tooWide.ok).toBe(false)
    if (!tooWide.ok) {
      expect(tooWide.error.code).toBe("VALIDATION_ERROR")
    }
  })

  it("persists startTime and cutoffHours in route metrics on save and update", async () => {
    const userId = "11111111-1111-4111-8111-111111111111"
    const routeId = "22222222-2222-4222-8222-222222222222"
    setSessionForTesting({
      user: { id: userId, email: "runner@test.com", plan: "free" },
    })

    let insertedMetrics: Record<string, unknown> | null = null
    let updatedMetrics: Record<string, unknown> | null = null

    const mockSelect = vi.fn().mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockImplementation(() => {
          // Used both for countActiveRoutes (returns [{ total: 0 }]) and getRoute (returns [existingRoute])
          const resultPromise = Promise.resolve([{ total: 0 }]) as Promise<unknown> & {
            limit: (n: number) => Promise<unknown[]>
          }
          resultPromise.limit = vi.fn().mockResolvedValue([
            {
              id: routeId,
              userId,
              name: "Rinjani 100",
              metrics: insertedMetrics || {},
              gpxObjectKey: `gpx/${userId}/${routeId}.gpx.gz`,
            },
          ])
          return resultPromise
        }),
      }),
    }))

    const mockInsert = vi.fn().mockReturnValue({
      values: vi.fn().mockImplementation((val: Record<string, unknown>) => {
        if (val.metrics) {
          insertedMetrics = val.metrics as Record<string, unknown>
        }
        return {
          returning: vi.fn().mockResolvedValue([val]),
          onConflictDoUpdate: vi.fn().mockResolvedValue({}),
        }
      }),
    })

    const mockUpdate = vi.fn().mockReturnValue({
      set: vi.fn().mockImplementation((val: Record<string, unknown>) => {
        if (val.metrics) {
          updatedMetrics = val.metrics as Record<string, unknown>
        }
        return {
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([
              { id: routeId, name: "Rinjani 100 Updated" },
            ]),
          }),
        }
      }),
    })

    setDbForTesting({
      select: mockSelect,
      insert: mockInsert,
      update: mockUpdate,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const saveRes = await saveRouteAction({
      name: "Rinjani 100",
      gpxContent: sampleGPX,
      raceDate: "2026-11-28",
      startTime: "05:00",
      cutoffHours: 36,
    })
    expect(saveRes.ok).toBe(true)
    expect(insertedMetrics).toMatchObject({
      raceDate: "2026-11-28",
      startTime: "05:00",
      cutoffHours: 36,
    })

    const updateRes = await updateRouteAction({
      routeId,
      name: "Rinjani 100 Updated",
      raceDate: "2026-11-29",
      startTime: "22:00",
      cutoffHours: 42,
    })
    expect(updateRes.ok).toBe(true)
    expect(updatedMetrics).toMatchObject({
      raceDate: "2026-11-29",
      startTime: "22:00",
      cutoffHours: 42,
    })
  })
})
