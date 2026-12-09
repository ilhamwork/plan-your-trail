export const TILE_URLS = {
  osm: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  osm3D: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  osmDark:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  osmDarkLabels:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  satellite:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  terrainDem:
    "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
}

export const ATTRIBUTIONS = {
  osm: "&copy; OpenStreetMap",
  osmDark: "&copy; Esri &copy; OpenStreetMap",
  satellite: "&copy; Esri",
}

import type { WaypointIconType } from "@/lib/types"

export const ROUTE_LINE_COLORS = {
  default: "#1B4332",
  dark: "#52B788",
  satellite: "#E76F51",
} as const

export const FLYOVER_DEFAULT_LINE_COLOR = "#FC4C02"
export const FLYOVER_DEFAULT_WAYPOINT_COLOR = "#3B82F6"
export const FLYOVER_DEFAULT_WAYPOINT_ICON: WaypointIconType = "pin"

export const FLYOVER_COLOR_PRESETS = [
  "#FC4C02", // Strava Orange
  "#EF4444", // Trail Red
  "#F59E0B", // Amber Gold
  "#10B981", // Emerald
  "#06B6D4", // Cyan
  "#3B82F6", // Royal Blue
  "#8B5CF6", // Violet
  "#EC4899", // Magenta
  "#FFFFFF", // Crisp White
] as const

export const FLYOVER_WAYPOINT_ICONS: readonly WaypointIconType[] = [
  "pin",
  "flag",
  "water",
  "food",
  "camp",
  "summit",
  "alert",
  "medical",
] as const
