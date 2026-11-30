import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  getHourlyWeatherForecast,
  setWeatherFetchForTesting,
} from "@/lib/weather"
import { fetchHourlyWeatherAction } from "@/app/actions/weather"
import { setDbForTesting } from "@/lib/db/client"
import { setSessionForTesting } from "@/lib/auth"
import { _setProLaunchedForTesting } from "@/lib/entitlements/can"

describe("P2-T3/T4: Hourly Weather Forecast (Pro)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setWeatherFetchForTesting(null)
    setSessionForTesting(null)
    setDbForTesting(null)
    _setProLaunchedForTesting(null)
  })

  afterEach(() => {
    _setProLaunchedForTesting(null)
  })

  it("rejects anonymous user with UNAUTHORIZED", async () => {
    setSessionForTesting(null)
    const result = await getHourlyWeatherForecast(-7.25, 110.4, "2026-10-30")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe("UNAUTHORIZED")
    }
  })

  it("rejects free user with FORBIDDEN even when Pro is launched", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "usr-free-1", email: "free@example.com", plan: "free" },
    })

    const result = await getHourlyWeatherForecast(-7.25, 110.4, "2026-10-30")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe("FORBIDDEN")
    }
  })

  it("rejects pro user with FORBIDDEN when PRO_LAUNCHED is false", async () => {
    _setProLaunchedForTesting(false)
    setSessionForTesting({
      user: { id: "usr-pro-1", email: "pro@example.com", plan: "pro" },
    })

    const result = await getHourlyWeatherForecast(-7.25, 110.4, "2026-10-30")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe("FORBIDDEN")
    }
  })

  it("serves from weather_cache for pro user when cache is valid", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "usr-pro-2", email: "pro2@example.com", plan: "pro" },
    })

    const cachedPayload = {
      date: "2026-10-30",
      hours: Array.from({ length: 24 }, (_, h) => ({
        hour: h,
        temperature: 15 + (h % 10),
        weatherCode: 1,
        precipitationProbability: 20,
        windSpeed: 8,
      })),
    }

    const mockSelect = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              key: "weather:hourly:-7.25:110.40:2026-10-30",
              payload: cachedPayload,
              expiresAt: new Date(Date.now() + 3600 * 1000),
            },
          ]),
        }),
      }),
    })

    setDbForTesting({
      select: mockSelect,
    } as unknown as Parameters<typeof setDbForTesting>[0])

    const fetchSpy = vi.fn()
    setWeatherFetchForTesting(fetchSpy as unknown as typeof fetch)

    const result = await getHourlyWeatherForecast(-7.25, 110.4, "2026-10-30")
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.hours).toHaveLength(24)
      expect(result.data).toEqual(cachedPayload)
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("fetches 24 hours from Open-Meteo on cache miss for pro user", async () => {
    _setProLaunchedForTesting(true)
    setSessionForTesting({
      user: { id: "usr-pro-3", email: "pro3@example.com", plan: "pro" },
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

    const mockResponse = {
      ok: true,
      json: async () => ({
        hourly: {
          temperature_2m: Array.from({ length: 24 }, (_, h) => 12.4 + h * 0.5),
          weather_code: Array.from({ length: 24 }, (_, h) => (h >= 14 ? 61 : 1)),
          precipitation_probability: Array.from({ length: 24 }, (_, h) => (h >= 14 ? 75 : 10)),
          wind_speed_10m: Array.from({ length: 24 }, () => 11.6),
        },
      }),
    }

    const mockFetch = vi.fn().mockResolvedValue(mockResponse)
    setWeatherFetchForTesting(mockFetch as unknown as typeof fetch)

    const todayStr = new Date().toISOString().split("T")[0]
    const result = await getHourlyWeatherForecast(-7.25, 110.4, todayStr)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.hours).toHaveLength(24)
      expect(result.data.hours[0]).toEqual({
        hour: 0,
        temperature: 12,
        weatherCode: 1,
        precipitationProbability: 10,
        windSpeed: 12,
      })
      expect(result.data.hours[14]).toEqual({
        hour: 14,
        temperature: 19,
        weatherCode: 61,
        precipitationProbability: 75,
        windSpeed: 12,
      })
    }
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockInsert).toHaveBeenCalled()
  })

  it("fetchHourlyWeatherAction validates input with Zod", async () => {
    const res = await fetchHourlyWeatherAction({
      lat: 120,
      lon: 110.4,
      date: "2026-10-30",
    })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR")
    }
  })
})
