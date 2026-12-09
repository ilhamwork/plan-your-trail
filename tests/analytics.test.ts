import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import {
  trackEvent,
  sanitizeEventProps,
  setAnalyticsListenerForTesting,
  type AnalyticsEventName,
} from "@/lib/analytics/events"

describe("lib/analytics/events", () => {
  const eventsReceived: Array<{
    event: AnalyticsEventName
    props: Record<string, unknown>
  }> = []

  beforeEach(() => {
    eventsReceived.length = 0
    setAnalyticsListenerForTesting((event, props) => {
      eventsReceived.push({ event, props })
    })
  })

  afterEach(() => {
    setAnalyticsListenerForTesting(null)
  })

  it("sanitizes PII keys from event payload", () => {
    const raw = {
      source: "upload_button",
      email: "runner@example.com",
      name: "Runner John",
      user_name: "john_doe",
      distanceKm: 42.195,
      safeFlag: true,
    }

    const sanitized = sanitizeEventProps(raw)

    expect(sanitized).toEqual({
      source: "upload_button",
      distanceKm: 42.195,
      safeFlag: true,
    })
    expect(sanitized).not.toHaveProperty("email")
    expect(sanitized).not.toHaveProperty("name")
    expect(sanitized).not.toHaveProperty("user_name")
  })

  it("sanitizes email strings found in generic properties", () => {
    const raw = {
      source: "runner@test.org",
      validSource: "home_page",
    }

    const sanitized = sanitizeEventProps(raw)
    expect(sanitized).toEqual({
      validSource: "home_page",
    })
  })

  it("successfully tracks upload_started and analysis_completed", () => {
    trackEvent("upload_started", {
      fileName: "test_trail.gpx",
      fileSizeBytes: 1024,
      source: "upload",
    })

    trackEvent("analysis_completed", {
      source: "upload",
      distanceKm: 25.5,
      elevationGainM: 1200,
      pointCount: 3500,
    })

    expect(eventsReceived).toHaveLength(2)
    expect(eventsReceived[0].event).toBe("upload_started")
    expect(eventsReceived[0].props).toEqual({
      fileName: "test_trail.gpx",
      fileSizeBytes: 1024,
      source: "upload",
    })

    expect(eventsReceived[1].event).toBe("analysis_completed")
    expect(eventsReceived[1].props).toEqual({
      source: "upload",
      distanceKm: 25.5,
      elevationGainM: 1200,
      pointCount: 3500,
    })
  })

  it("supports all fixed and priority funnel event names", () => {
    const fixedEvents: AnalyticsEventName[] = [
      "upload_started",
      "analysis_completed",
      "locked_feature_viewed",
      "register_clicked",
      "register_completed",
      "login_completed",
      "route_saved",
      "route_shared",
      "route_deleted",
      "gpx_downloaded",
      "pdf_exported",
      "feedback_submitted",
      "checkout_started",
      "waypoint_added",
      "waypoint_edited",
      "flyover_started",
      "flyover_video_exported",
    ]

    for (const evt of fixedEvents) {
      if (evt === "locked_feature_viewed") {
        trackEvent(evt, { feature: "weather_hourly", source: "weather_card" })
      } else if (evt === "register_clicked") {
        trackEvent(evt, { source: "banner" })
      } else if (evt === "register_completed") {
        trackEvent(evt, { method: "google" })
      } else if (evt === "login_completed") {
        trackEvent(evt, { method: "google" })
      } else if (evt === "flyover_started") {
        trackEvent(evt, {
          source: "map_controls",
          scope: "full",
          hasTimestamps: true,
          pointCount: 1200,
        })
      } else if (evt === "flyover_video_exported") {
        trackEvent(evt, {
          source: "map_flyover",
          scope: "full",
          aspectRatio: "16:9",
          format: "mp4",
        })
      } else {
        trackEvent(evt, { source: "test" })
      }
    }

    expect(eventsReceived).toHaveLength(fixedEvents.length)
  })

  it("forwards sanitized events to window.umami.track when available", () => {
    const umamiTrack = vi.fn()
    const originalWindow = globalThis.window
    Object.defineProperty(globalThis, "window", {
      value: { umami: { track: umamiTrack } },
      configurable: true,
      writable: true,
    })

    try {
      trackEvent("route_saved", {
        source: "save_dialog",
        routeId: "route-123",
        email: "secret@example.com",
      } as unknown as Parameters<typeof trackEvent>[1])

      expect(umamiTrack).toHaveBeenCalledTimes(1)
      expect(umamiTrack).toHaveBeenCalledWith("route_saved", {
        source: "save_dialog",
        routeId: "route-123",
      })
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
        writable: true,
      })
    }
  })

  it("does not throw when window.umami is undefined", () => {
    const originalWindow = globalThis.window
    Object.defineProperty(globalThis, "window", {
      value: {},
      configurable: true,
      writable: true,
    })

    try {
      expect(() =>
        trackEvent("waypoint_added", { source: "elevation_chart" })
      ).not.toThrow()
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
        writable: true,
      })
    }
  })
})
