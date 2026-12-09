export interface TrackPoint {
  lat: number;
  lon: number;
  ele: number;
  distance: number; // cumulative distance in meters
  gradient: number; // gradient in percent
  time?: number; // optional UTC epoch ms from GPX <time>
}

export type WaypointIconType =
  | "pin"
  | "flag"
  | "water"
  | "food"
  | "camp"
  | "summit"
  | "alert"
  | "medical"

export type FlyoverEnvMode =
  | "auto"
  | "day"
  | "sunrise"
  | "sunset"
  | "night"
  | "rain"
  | "storm"

export interface FlyoverWaypointStyle {
  color?: string
  icon?: WaypointIconType
}

export interface Waypoint {
  id?: string;
  isFromGpx?: boolean;
  name: string;
  lat: number;
  lon: number;
  ele: number;
  distance: number; // cumulative distance along the track in meters
  // Race planning metadata (Pro)
  isCop?: boolean; // whether this waypoint is an official Cut Off Point (COP)
  cutoffTime?: string; // "HH:MM"
  stopMinutes?: number; // planned aid station stop duration in minutes
}

export interface RouteStats {
  totalDistance: number; // meters
  elevationGain: number; // meters
  elevationLoss: number; // meters
  highestPoint: number; // meters
  lowestPoint: number; // meters
  averageElevation?: number; // meters
  waypointCount: number;
}

export type SegmentType =
  | "climb"
  | "uphill"
  | "flat"
  | "downhill"
  | "descent";

export interface Segment {
  id: number;
  type: SegmentType;
  label: string;
  startKm: number;
  endKm: number;
  distance: number; // meters
  elevationChange: number; // meters (positive = gain)
  elevationGain: number;
  elevationLoss: number;
  avgGradient: number; // percent
  startElevation: number;
  endElevation: number;
  startIndex: number;
  endIndex: number;
}

export interface WaypointSegment {
  id: number;
  name: string;
  startKm: number;
  endKm: number;
  distance: number; // meters
  startElevation: number;
  endElevation: number;
  elevationGain: number;
  elevationLoss: number;
  avgGradient: number; // percent
  startIndex: number;
  endIndex: number;
}

export interface GPXData {
  trackPoints: TrackPoint[];
  stats: RouteStats;
  segments: Segment[];
  waypointSegments: WaypointSegment[];
  waypoints: Waypoint[];
  bounds: [[number, number], [number, number]]; // [[south, west], [north, east]]
  center: [number, number]; // [lat, lon]
}
export interface HighlightRange {
  startIndex: number;
  endIndex: number;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };
