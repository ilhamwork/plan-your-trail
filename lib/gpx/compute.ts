import type {
  TrackPoint,
  Waypoint,
  RouteStats,
  GPXData,
} from "../types";
import { analyzeSegments, buildWaypointSegments } from "../segment-analysis";
import type { ExtractedGPX, RawPt } from "./types";
import { ERR_MIN_POINTS } from "./types";

// ─── Haversine distance ────────────────────────────────────────────
function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── Smooth elevation data (O(n) sliding window) ───────────────────
function smoothElevation(elevations: number[], windowSize: number = 5): number[] {
  const n = elevations.length;
  if (n === 0) return [];
  const half = Math.floor(windowSize / 2);
  const result = new Array<number>(n);

  let start = 0;
  let end = Math.min(n - 1, half);
  let sum = 0;
  for (let j = start; j <= end; j++) sum += elevations[j];

  for (let i = 0; i < n; i++) {
    const nextStart = Math.max(0, i - half);
    const nextEnd = Math.min(n - 1, i + half);
    while (start < nextStart) {
      sum -= elevations[start++];
    }
    while (end < nextEnd) {
      sum += elevations[++end];
    }
    result[i] = sum / (end - start + 1);
  }
  return result;
}

// ─── Compute GPX data from extracted points (DOM-free) ──────────────
export function computeGPXData(extracted: ExtractedGPX): GPXData {
  const rawPoints: RawPt[] = [];

  for (const line of extracted.lines) {
    for (const p of line) {
      rawPoints.push(p);
    }
  }

  if (rawPoints.length < 2) {
    throw new Error(ERR_MIN_POINTS);
  }

  // Smooth elevation data
  const smoothedEle = smoothElevation(rawPoints.map((p) => p.ele), 10);

  // Build track points, elevation stats, and bounding box in a single pass
  const ELEVATION_NOISE_THRESHOLD = 5; // meters
  const trackPoints: TrackPoint[] = new Array(rawPoints.length);
  let cumulativeDistance = 0;
  let elevationGain = 0;
  let elevationLoss = 0;
  let highestPoint = -Infinity;
  let lowestPoint = Infinity;
  let elevationSum = 0;
  let pendingEle = smoothedEle[0] ?? 0;
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;

  for (let i = 0; i < rawPoints.length; i++) {
    const p = rawPoints[i];
    const ele = smoothedEle[i];
    let gradient = 0;

    if (i > 0) {
      const prev = rawPoints[i - 1];
      const stepDist = haversineDistance(prev.lat, prev.lon, p.lat, p.lon);
      cumulativeDistance += stepDist;
      if (stepDist >= 0.1) {
        gradient = ((ele - smoothedEle[i - 1]) / stepDist) * 100;
      }

      const diff = ele - pendingEle;
      if (Math.abs(diff) >= ELEVATION_NOISE_THRESHOLD) {
        if (diff > 0) elevationGain += diff;
        else elevationLoss += Math.abs(diff);
        pendingEle = ele;
      }
    }

    elevationSum += ele;
    if (ele > highestPoint) highestPoint = ele;
    if (ele < lowestPoint) lowestPoint = ele;
    if (p.lat < south) south = p.lat;
    if (p.lat > north) north = p.lat;
    if (p.lon < west) west = p.lon;
    if (p.lon > east) east = p.lon;

    trackPoints[i] = {
      lat: p.lat,
      lon: p.lon,
      ele,
      distance: cumulativeDistance,
      gradient: Math.max(-50, Math.min(50, gradient)), // clamp to ±50%
      ...(p.time !== undefined ? { time: p.time } : {}),
    };
  }

  // Extract named waypoints from GPX
  const rawWaypoints = extracted.waypoints;

  // Deduplicate raw waypoints (same name and very close physical location)
  const uniqueRawWaypoints: typeof rawWaypoints = [];
  for (const rw of rawWaypoints) {
    const isDuplicate = uniqueRawWaypoints.some(
      (urw) => urw.name === rw.name && haversineDistance(urw.lat, urw.lon, rw.lat, rw.lon) < 50
    );
    if (!isDuplicate) {
      uniqueRawWaypoints.push(rw);
    }
  }

  const waypoints: Waypoint[] = [];
  const THRESHOLD_ENTER = 500;  // meters
  const THRESHOLD_EXIT = 500;   // meters
  const MIN_TRACK_DIST_BETWEEN_PASSES = 1000; // meters

  for (const wpt of uniqueRawWaypoints) {
    // Cheap degree bounding box (~660m margin) to skip haversine when clearly outside 500m
    const latDelta = 0.006;
    const lonDelta = 0.006 / Math.max(0.1, Math.cos((wpt.lat * Math.PI) / 180));
    let inPass = false;
    let currentPassMinDist = Infinity;
    let currentPassIdx = -1;
    const passes: { idx: number; dist: number }[] = [];

    for (let i = 0; i < trackPoints.length; i++) {
      const tp = trackPoints[i];
      if (
        !inPass &&
        (Math.abs(tp.lat - wpt.lat) > latDelta ||
          Math.abs(tp.lon - wpt.lon) > lonDelta)
      ) {
        continue;
      }

      const d = haversineDistance(wpt.lat, wpt.lon, tp.lat, tp.lon);

      if (!inPass && d < THRESHOLD_ENTER) {
        inPass = true;
        currentPassMinDist = d;
        currentPassIdx = i;
      } else if (inPass) {
        if (d < currentPassMinDist) {
          currentPassMinDist = d;
          currentPassIdx = i;
        }
        if (d > THRESHOLD_EXIT) {
          passes.push({ idx: currentPassIdx, dist: currentPassMinDist });
          inPass = false;
        }
      }
    }

    if (inPass) {
      passes.push({ idx: currentPassIdx, dist: currentPassMinDist });
    }

    if (passes.length === 0) {
      continue;
    }

    // Filter passes that are too close along the track to prevent GPS drift duplicates
    const filteredPasses: { idx: number; dist: number }[] = [];
    for (const pass of passes) {
      if (filteredPasses.length === 0) {
        filteredPasses.push(pass);
      } else {
        const lastPass = filteredPasses[filteredPasses.length - 1];
        const distDiff = Math.abs(
          trackPoints[pass.idx].distance - trackPoints[lastPass.idx].distance
        );
        if (distDiff > MIN_TRACK_DIST_BETWEEN_PASSES) {
          filteredPasses.push(pass);
        } else if (pass.dist < lastPass.dist) {
          // If they are close on the track, keep the one physically closer to the waypoint
          filteredPasses[filteredPasses.length - 1] = pass;
        }
      }
    }

    // Add a waypoint for each valid pass
    for (const pass of filteredPasses) {
      waypoints.push({
        id: `gpx-wpt-${pass.idx}`,
        name: wpt.name,
        lat: wpt.lat,
        lon: wpt.lon,
        ele: wpt.ele,
        distance: trackPoints[pass.idx].distance,
        isFromGpx: true,
      });
    }
  }

  // Sort waypoints by distance
  waypoints.sort((a, b) => a.distance - b.distance);

  const stats: RouteStats = {
    totalDistance: cumulativeDistance,
    elevationGain: Math.round(elevationGain),
    elevationLoss: Math.round(elevationLoss),
    highestPoint: Math.round(highestPoint),
    lowestPoint: Math.round(lowestPoint),
    averageElevation: Math.round(elevationSum / trackPoints.length),
    waypointCount: waypoints.length,
  };

  const segments = analyzeSegments(trackPoints);
  const waypointSegments = buildWaypointSegments(trackPoints, waypoints);

  return {
    trackPoints,
    stats,
    segments,
    waypointSegments,
    waypoints,
    bounds: [
      [south, west],
      [north, east],
    ],
    center: [(south + north) / 2, (west + east) / 2],
  };
}
