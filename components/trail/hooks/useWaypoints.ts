"use client"

import { useState, useCallback, useMemo } from "react"
import type { GPXData, Waypoint } from "@/lib/types"
import { interpolateCoordinatesForDistance } from "@/lib/gpx/interpolate"
import { buildWaypointSegments } from "@/lib/segment-analysis"
import { trackEvent } from "@/lib/analytics/events"
import { generateUUID } from "@/lib/utils"

export function useWaypoints(
  gpxData: GPXData | null,
  initialWaypoints: Waypoint[] = []
) {
  const [waypoints, setWaypoints] = useState<Waypoint[]>(initialWaypoints)

  const handleAddWaypoint = useCallback(
    (
      name: string,
      distanceKm: number,
      extra?: { cutoffTime?: string; stopMinutes?: number }
    ) => {
      if (!gpxData) return
      const distMeters = distanceKm * 1000
      const coords = interpolateCoordinatesForDistance(
        gpxData.trackPoints,
        distMeters
      )
      const newWp: Waypoint = {
        id: generateUUID(),
        name,
        distance: distMeters,
        isFromGpx: false,
        ...coords,
        ...(extra?.cutoffTime ? { cutoffTime: extra.cutoffTime } : {}),
        ...(extra?.stopMinutes !== undefined
          ? { stopMinutes: extra.stopMinutes }
          : {}),
      }
      setWaypoints((prev) => [...prev, newWp])
      trackEvent("waypoint_added", { source: "manual" })
    },
    [gpxData]
  )

  const handleEditWaypoint = useCallback(
    (
      id: string,
      name: string,
      distanceKm: number,
      extra?: { cutoffTime?: string; stopMinutes?: number }
    ) => {
      if (!gpxData) return
      const distMeters = distanceKm * 1000
      setWaypoints((prev) =>
        prev.map((wp) => {
          if (wp.id === id) {
            const distChanged = Math.abs(wp.distance - distMeters) > 1
            const coords = distChanged
              ? interpolateCoordinatesForDistance(
                  gpxData.trackPoints,
                  distMeters
                )
              : { lat: wp.lat, lon: wp.lon, ele: wp.ele }
            return {
              ...wp,
              name,
              distance: distMeters,
              ...coords,
              ...(extra !== undefined
                ? {
                    cutoffTime: extra.cutoffTime,
                    stopMinutes: extra.stopMinutes,
                  }
                : {}),
            }
          }
          return wp
        })
      )
      trackEvent("waypoint_edited", { source: "manual" })
    },
    [gpxData]
  )

  const handleUpdateWaypointMeta = useCallback(
    (
      id: string,
      meta: { isCop?: boolean; cutoffTime?: string; stopMinutes?: number }
    ) => {
      setWaypoints((prev) =>
        prev.map((wp) => {
          if (wp.id !== id) return wp
          const next: Waypoint = { ...wp }
          if ("isCop" in meta) {
            next.isCop = Boolean(meta.isCop)
          }
          if ("cutoffTime" in meta) {
            if (meta.cutoffTime) next.cutoffTime = meta.cutoffTime
            else delete next.cutoffTime
          }
          if ("stopMinutes" in meta) {
            if (meta.stopMinutes !== undefined) next.stopMinutes = meta.stopMinutes
            else delete next.stopMinutes
          }
          return next
        })
      )
    },
    []
  )

  const handleRemoveWaypoint = useCallback((id: string) => {
    setWaypoints((prev) => prev.filter((wp) => wp.id !== id))
  }, [])

  // Sort waypoints by distance
  const sortedWaypoints = useMemo(() => {
    return [...waypoints].sort((a, b) => a.distance - b.distance)
  }, [waypoints])

  // Rebuild waypoint segments from merged waypoints
  const mergedWaypointSegments = useMemo(() => {
    if (!gpxData) return []
    return buildWaypointSegments(gpxData.trackPoints, sortedWaypoints)
  }, [gpxData, sortedWaypoints])

  return {
    waypoints,
    setWaypoints,
    handleAddWaypoint,
    handleEditWaypoint,
    handleUpdateWaypointMeta,
    handleRemoveWaypoint,
    sortedWaypoints,
    mergedWaypointSegments,
  }
}
