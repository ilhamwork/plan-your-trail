import type { SessionUser } from "../auth"
import { PRO_LAUNCHED, TIER_LIMITS } from "./config"

export type Tier = "anonymous" | "free" | "pro"

export type Feature =
  | "weather_session"
  | "waypoint_gpx_chart"
  | "pace_basic"
  | "save_route"
  | "download_gpx"
  | "waypoint_management"
  | "waypoint_user_chart"
  | "weather_hourly"
  | "cutoff_estimator"
  | "export_pdf"
  | "share_link"
  | "compare_routes"
  | "elevation_gradient_chart"
  | "segment_pro_tips"
  | "flyover_3d"

let proLaunchedOverride: boolean | null = null

/**
 * Test helper to toggle PRO_LAUNCHED status.
 */
export function _setProLaunchedForTesting(value: boolean | null): void {
  proLaunchedOverride = value
}

function isProLaunched(): boolean {
  return proLaunchedOverride !== null ? proLaunchedOverride : PRO_LAUNCHED
}

/**
 * Access decision matrix implemented per AGENTS.md Section 5.
 * Free & Pro registered users have access to waypoint_management (with tier-specific limits).
 *
 * @param user Current session user or null for Anonymous
 * @param feature Feature name
 */
export function can(user: SessionUser | null, feature: Feature): boolean {
  if (!user) {
    // Anonymous has no access to gated features
    return false
  }

  const proLaunched = isProLaunched()
  const isPro = user.plan === "pro"

  switch (feature) {
    // Features for all registered accounts (Free and Pro)
    case "weather_session":
    case "waypoint_gpx_chart":
    case "waypoint_user_chart":
    case "waypoint_management":
    case "save_route":
    case "download_gpx":
      return true

    // Pro-only features: locked until Pro launch, then requires pro plan
    case "pace_basic":
    case "weather_hourly":
    case "cutoff_estimator":
    case "export_pdf":
    case "share_link":
    case "compare_routes":
    case "elevation_gradient_chart":
    case "segment_pro_tips":
    case "flyover_3d":
      return proLaunched && isPro

    default:
      return false
  }
}

/**
 * Upload size limits, route count limits, and custom waypoint limits per tier.
 */
export function limits(user: SessionUser | null): {
  maxUploadBytes: number
  maxSavedRoutes: number | null
  maxCustomWaypoints: number | null
} {
  if (!user) {
    return {
      maxUploadBytes: TIER_LIMITS.anonymous.maxUploadBytes,
      maxSavedRoutes: TIER_LIMITS.anonymous.maxSavedRoutes,
      maxCustomWaypoints: TIER_LIMITS.anonymous.maxCustomWaypoints,
    }
  }

  if (user.plan === "pro") {
    return {
      maxUploadBytes: TIER_LIMITS.pro.maxUploadBytes,
      maxSavedRoutes: TIER_LIMITS.pro.maxSavedRoutes,
      maxCustomWaypoints: TIER_LIMITS.pro.maxCustomWaypoints,
    }
  }

  return {
    maxUploadBytes: TIER_LIMITS.free.maxUploadBytes,
    maxSavedRoutes: TIER_LIMITS.free.maxSavedRoutes,
    maxCustomWaypoints: TIER_LIMITS.free.maxCustomWaypoints,
  }
}
