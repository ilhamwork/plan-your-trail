import { describe, it, expect } from "vitest"
import {
  computeClockTimeAtProgress,
  computeSolarElevationDeg,
  mapWmoToWeatherEffect,
  resolveFlyoverEnvironment,
} from "@/components/trail/map/flyover-environment"
import { createMarkerSvg3D } from "@/components/trail/map/markers"
import { FLYOVER_WAYPOINT_ICONS } from "@/components/trail/map/map-constants"

describe("flyover-environment", () => {
  it("computes clock time from startTime and COT across midnight", () => {
    const start = computeClockTimeAtProgress({
      progress: 0,
      raceDate: "2026-08-15",
      startTime: "18:00",
      cutoffHours: 12,
    })
    expect(start.clockTimeLabel).toBe("18:00")
    expect(start.dayOffset).toBe(0)
    expect(start.needsCotInput).toBe(false)

    const mid = computeClockTimeAtProgress({
      progress: 0.5,
      raceDate: "2026-08-15",
      startTime: "18:00",
      cutoffHours: 12,
    })
    expect(mid.clockTimeLabel).toBe("00:00")
    expect(mid.dayOffset).toBe(1)
    expect(mid.dateIso).toBe("2026-08-16")
  })

  it("flags needsCotInput when neither GPX time nor cutoffHours is provided", () => {
    const res = computeClockTimeAtProgress({
      progress: 0.5,
      raceDate: "2026-08-15",
      startTime: "06:00",
      cutoffHours: null,
    })
    expect(res.needsCotInput).toBe(true)
    expect(res.clockTimeLabel).toBe("06:00")
  })

  it("uses GPX recorded timestamps when available", () => {
    const startMs = new Date(2026, 7, 15, 5, 30, 0).getTime()
    const res = computeClockTimeAtProgress({
      progress: 0.5,
      hasGpxTime: true,
      gpxStartEpochMs: startMs,
      elapsedSeconds: 3600 * 3,
    })
    expect(res.needsCotInput).toBe(false)
    expect(res.clockTimeLabel).toBe("08:30")
  })

  it("computes solar elevation for night, sunrise, day, and sunset in Indonesia", () => {
    // Mt Rinjani approx (-8.41, 116.46)
    const night = computeSolarElevationDeg(-8.41, 116.46, "2026-08-15", 2 * 60)
    expect(night.elevationDeg).toBeLessThan(-10)

    const sunrise = computeSolarElevationDeg(-8.41, 116.46, "2026-08-15", 6 * 60 + 15)
    expect(sunrise.elevationDeg).toBeGreaterThan(-6)
    expect(sunrise.elevationDeg).toBeLessThan(15)
    expect(sunrise.isMorning).toBe(true)

    const noon = computeSolarElevationDeg(-8.41, 116.46, "2026-08-15", 12 * 60 + 15)
    expect(noon.elevationDeg).toBeGreaterThan(50)

    const sunset = computeSolarElevationDeg(-8.41, 116.46, "2026-08-15", 18 * 60)
    expect(sunset.elevationDeg).toBeGreaterThan(-8)
    expect(sunset.elevationDeg).toBeLessThan(12)
    expect(sunset.isMorning).toBe(false)
  })

  it("maps WMO weather codes to fog, rain, and storm", () => {
    expect(mapWmoToWeatherEffect(0).effect).toBe("clear")
    expect(mapWmoToWeatherEffect(45).effect).toBe("fog")
    expect(mapWmoToWeatherEffect(63).effect).toBe("rain")
    expect(mapWmoToWeatherEffect(95).effect).toBe("storm")
  })

  it("resolves hourly weather and manual mode overrides", () => {
    const autoRain = resolveFlyoverEnvironment({
      mode: "auto",
      progress: 0.5,
      lat: -8.41,
      lon: 116.46,
      raceDate: "2026-08-15",
      startTime: "06:00",
      cutoffHours: 12,
      hourlyWeather: {
        date: "2026-08-15",
        hours: [
          {
            hour: 12,
            temperature: 19.4,
            weatherCode: 65,
            precipitationProbability: 90,
            windSpeed: 20,
          },
        ],
      },
    })
    expect(autoRain.weatherEffect).toBe("rain")
    expect(autoRain.temperatureC).toBe(19)
    expect(autoRain.solarPhase).toBe("day")

    const nightOverride = resolveFlyoverEnvironment({
      mode: "night",
      progress: 0.5,
      lat: -8.41,
      lon: 116.46,
    })
    expect(nightOverride.solarPhase).toBe("night")
    expect(nightOverride.nightFactor).toBeGreaterThan(0.8)
    expect(nightOverride.rasterBrightnessMax).toBeLessThan(0.45)

    // Flat-lay intro/outro (effectIntensity: 0) stays in neutral default daylight/clear
    const flatLayDefault = resolveFlyoverEnvironment({
      mode: "storm",
      progress: 0,
      lat: -8.41,
      lon: 116.46,
      effectIntensity: 0,
    })
    expect(flatLayDefault.rasterBrightnessMax).toBe(1)
    expect(flatLayDefault.rasterSaturation).toBe(0)
    expect(flatLayDefault.skyOpacity).toBe(0)
    expect(flatLayDefault.rainIntensity).toBe(0)
    expect(flatLayDefault.weatherEffect).toBe("clear")
  })

  it("renders valid SVG for all 8 waypoint icons and custom colors", () => {
    for (const icon of FLYOVER_WAYPOINT_ICONS) {
      const svg = createMarkerSvg3D("#10B981", 32, icon)
      expect(svg).toContain("<svg")
      expect(svg).toContain('fill="#10B981"')
    }
  })
})
