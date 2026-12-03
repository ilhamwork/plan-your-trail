import type { TrackPoint, Segment, SegmentType, Waypoint, WaypointSegment } from "./types";
import { classifyChartGradient } from "./terrain-colors";

// ─── Segment type labels ───────────────────────────────────────────
const SEGMENT_LABELS: Record<SegmentType, string> = {
  climb: "Climb",
  uphill: "Uphill",
  flat: "Flat",
  downhill: "Downhill",
  descent: "Descent",
};

interface RawSegment {
  type: SegmentType;
  startIndex: number;
  endIndex: number;
}

function mergeShortSegments(
  segments: RawSegment[],
  points: TrackPoint[],
  minDistance: number
): RawSegment[] {
  const merged: RawSegment[] = [{ ...segments[0] }];
  for (let i = 1; i < segments.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = segments[i];
    const currDist =
      points[curr.endIndex].distance - points[curr.startIndex].distance;

    if (currDist < minDistance) {
      prev.endIndex = curr.endIndex;
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function findClosestPointIndex(points: TrackPoint[], targetDistance: number): number {
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].distance < targetDistance) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (
    lo > 0 &&
    Math.abs(points[lo - 1].distance - targetDistance) <=
      Math.abs(points[lo].distance - targetDistance)
  ) {
    return lo - 1;
  }
  return lo;
}

// ─── Minimum segment length (1km strictly enforced) ────────────────
const MIN_SEGMENT_LENGTH = 1000;

// ─── Analyze segments ──────────────────────────────────────────────
export function analyzeSegments(
  points: TrackPoint[]
): Segment[] {
  if (points.length < 2) return [];

  const minLength = MIN_SEGMENT_LENGTH;

  // Step 1: Calculate rolling average gradient over a window
  const windowSize = Math.max(5, Math.floor(points.length / 200));
  const avgGradients: number[] = [];

  for (let i = 0; i < points.length; i++) {
    const start = Math.max(0, i - windowSize);
    const end = Math.min(points.length - 1, i + windowSize);
    const distSpan = points[end].distance - points[start].distance;
    const eleSpan = points[end].ele - points[start].ele;
    avgGradients.push(distSpan > 0 ? (eleSpan / distSpan) * 100 : 0);
  }

  // Step 2: Build raw segments
  const rawSegments: RawSegment[] = [];
  let currentType = classifyChartGradient(avgGradients[0]);
  let segStart = 0;

  for (let i = 1; i < points.length; i++) {
    const type = classifyChartGradient(avgGradients[i]);
    if (type !== currentType) {
      rawSegments.push({ type: currentType, startIndex: segStart, endIndex: i - 1 });
      currentType = type;
      segStart = i;
    }
  }
  rawSegments.push({
    type: currentType,
    startIndex: segStart,
    endIndex: points.length - 1,
  });

  // Step 3 & 4: Merge short segments into neighbors (two-pass threshold)
  const merged = mergeShortSegments(rawSegments, points, minLength);
  const finalMerged = mergeShortSegments(merged, points, minLength * 0.5);

  // Step 5: Recalculate types based on exact start/end elevation
  const preFinalSegments = finalMerged.map((raw) => {
    const startPt = points[raw.startIndex];
    const endPt = points[raw.endIndex];
    const distance = endPt.distance - startPt.distance;
    const elevationChange = endPt.ele - startPt.ele;
    const avgGrad = distance > 0 ? (elevationChange / distance) * 100 : 0;

    return {
      type: classifyChartGradient(avgGrad),
      startIndex: raw.startIndex,
      endIndex: raw.endIndex,
    };
  });

  // Step 6: Merge adjacent segments of the identical exact type
  const mergedSameType: { type: SegmentType; startIndex: number; endIndex: number }[] = [];
  for (const seg of preFinalSegments) {
    if (mergedSameType.length === 0) {
      mergedSameType.push({ ...seg });
    } else {
      const last = mergedSameType[mergedSameType.length - 1];
      const combinedDistance = points[seg.endIndex].distance - points[last.startIndex].distance;
      if (last.type === seg.type && combinedDistance <= 10000) {
        last.endIndex = seg.endIndex;
      } else {
        mergedSameType.push({ ...seg });
      }
    }
  }

  // Step 6b: Split any individual segments that remain > 10km
  const finalSplitSegments: { type: SegmentType; startIndex: number; endIndex: number }[] = [];
  const MAX_LENGTH = 10000;
  
  for (const seg of mergedSameType) {
    let currentStart = seg.startIndex;
    
    while (true) {
      const remainingDist = points[seg.endIndex].distance - points[currentStart].distance;
      if (remainingDist <= MAX_LENGTH) {
        finalSplitSegments.push({
          type: seg.type,
          startIndex: currentStart,
          endIndex: seg.endIndex
        });
        break;
      }
      
      let splitIdx = currentStart;
      while (splitIdx < seg.endIndex && points[splitIdx].distance - points[currentStart].distance <= MAX_LENGTH) {
        splitIdx++;
      }
      splitIdx = Math.max(currentStart + 1, splitIdx - 1);
      
      finalSplitSegments.push({
        type: seg.type,
        startIndex: currentStart,
        endIndex: splitIdx
      });
      currentStart = splitIdx;
    }
  }

  // Step 7: Build final Segment objects with full stats
  return finalSplitSegments.map((raw, idx) => {
    const startPt = points[raw.startIndex];
    const endPt = points[raw.endIndex];
    const distance = endPt.distance - startPt.distance;

    let gain = 0;
    let loss = 0;
    for (let i = raw.startIndex + 1; i <= raw.endIndex; i++) {
      const diff = points[i].ele - points[i - 1].ele;
      if (diff > 0) gain += diff;
      else loss += Math.abs(diff);
    }

    const elevationChange = endPt.ele - startPt.ele;
    const avgGrad = distance > 0 ? (elevationChange / distance) * 100 : 0;

    return {
      id: idx,
      type: raw.type,
      label: SEGMENT_LABELS[raw.type],
      startKm: startPt.distance / 1000,
      endKm: endPt.distance / 1000,
      distance,
      elevationChange: Math.round(elevationChange),
      elevationGain: Math.round(gain),
      elevationLoss: Math.round(loss),
      avgGradient: Math.round(avgGrad * 10) / 10,
      startElevation: Math.round(startPt.ele),
      endElevation: Math.round(endPt.ele),
      startIndex: raw.startIndex,
      endIndex: raw.endIndex,
    };
  });
}

// ─── Waypoint-based segments ───────────────────────────────────────
export function buildWaypointSegments(
  points: TrackPoint[],
  waypoints: Waypoint[]
): WaypointSegment[] {
  if (waypoints.length === 0) return [];

  // Build boundaries: Start → WP1 → WP2 → ... → Finish
  const boundaries: { name: string; index: number }[] = [];

  // Find closest point index for each waypoint using binary search (O(W log N))
  for (const wp of waypoints) {
    boundaries.push({
      name: wp.name,
      index: findClosestPointIndex(points, wp.distance),
    });
  }

  // Add finish
  boundaries.push({ name: "Finish", index: points.length - 1 });

  const segments: WaypointSegment[] = [];
  let prevIndex = 0;
  let prevName = "Start";

  for (let i = 0; i < boundaries.length; i++) {
    const b = boundaries[i];
    const startPt = points[prevIndex];
    const endPt = points[b.index];
    const distance = endPt.distance - startPt.distance;

    let gain = 0;
    let loss = 0;
    for (let j = prevIndex + 1; j <= b.index; j++) {
      const diff = points[j].ele - points[j - 1].ele;
      if (diff > 0) gain += diff;
      else loss += Math.abs(diff);
    }

    const elevationChange = endPt.ele - startPt.ele;
    const avgGrad = distance > 0 ? (elevationChange / distance) * 100 : 0;

    segments.push({
      id: i,
      name: `${prevName} - ${b.name}`,
      startKm: startPt.distance / 1000,
      endKm: endPt.distance / 1000,
      distance,
      startElevation: Math.round(startPt.ele),
      endElevation: Math.round(endPt.ele),
      elevationGain: Math.round(gain),
      elevationLoss: Math.round(loss),
      avgGradient: Math.round(avgGrad * 10) / 10,
      startIndex: prevIndex,
      endIndex: b.index,
    });

    prevIndex = b.index;
    prevName = b.name;
  }

  return segments;
}
