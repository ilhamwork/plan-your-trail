import { XMLParser, XMLValidator } from "fast-xml-parser";
import { ExtractedGPX, RawPt, RawWpt, ERR_XML, ERR_MAX_POINTS } from "./types";
import { GPX_BOUNDS } from "../entitlements/config";

const ARR = new Set(["trk", "trkseg", "trkpt", "rte", "rtept", "wpt"]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
  processEntities: false,
  isArray: (name) => ARR.has(name),
});

function txt(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object" && "#text" in (v as Record<string, unknown>)) {
    const textVal = (v as Record<string, unknown>)["#text"];
    return typeof textVal === "string" ? textVal : "";
  }
  return String(v);
}

interface FxpNode {
  ele?: unknown;
  time?: unknown;
  "@_lat"?: string;
  "@_lon"?: string;
  name?: unknown;
}

function pt(n: FxpNode): RawPt {
  let ele = parseFloat(txt(Array.isArray(n.ele) ? n.ele[0] : n.ele));
  if (isNaN(ele)) ele = 0;
  const rawTime = txt(Array.isArray(n.time) ? n.time[0] : n.time).trim();
  const parsedTime = rawTime ? Date.parse(rawTime) : NaN;
  return {
    lat: parseFloat(n["@_lat"] || "0"),
    lon: parseFloat(n["@_lon"] || "0"),
    ele,
    ...(Number.isFinite(parsedTime) ? { time: parsedTime } : {}),
  };
}

interface FxpGpx {
  trk?: Array<{ trkseg?: Array<{ trkpt?: FxpNode[] }> }>;
  rte?: Array<{ rtept?: FxpNode[] }>;
  wpt?: FxpNode[];
}

export function extractFxp(text: string, validate = true): ExtractedGPX {
  if (validate && XMLValidator.validate(text) !== true) throw new Error(ERR_XML);
  let root: unknown;
  try {
    root = parser.parse(text);
  } catch {
    throw new Error(ERR_XML);
  }
  const gpx = (root as Record<string, unknown>)?.gpx as FxpGpx | undefined;
  if (!gpx || typeof gpx !== "object") throw new Error(ERR_XML);

  let totalPts = 0;
  const lines: RawPt[][] = [];
  for (const trk of gpx.trk || []) {
    for (const seg of (trk && trk.trkseg) || []) {
      const rawNodes = seg && seg.trkpt ? seg.trkpt : [];
      totalPts += rawNodes.length;
      if (totalPts > GPX_BOUNDS.maxPoints) {
        throw new Error(ERR_MAX_POINTS);
      }
      const pts: RawPt[] = rawNodes.map(pt);
      if (pts.length >= 2) lines.push(pts);
    }
  }
  for (const rte of gpx.rte || []) {
    const rawNodes = rte && rte.rtept ? rte.rtept : [];
    totalPts += rawNodes.length;
    if (totalPts > GPX_BOUNDS.maxPoints) {
      throw new Error(ERR_MAX_POINTS);
    }
    const pts: RawPt[] = rawNodes.map(pt);
    if (pts.length >= 2) lines.push(pts);
  }

  const rawWpts = gpx.wpt || [];
  if (rawWpts.length > GPX_BOUNDS.maxWaypoints) {
    throw new Error(ERR_MAX_POINTS);
  }

  const waypoints: RawWpt[] = [];
  for (const w of rawWpts) {
    const node = typeof w === "object" && w ? w : {};
    waypoints.push({
      name: txt(Array.isArray(node.name) ? node.name[0] : node.name) || "Waypoint",
      lat: parseFloat(node["@_lat"] || "0"),
      lon: parseFloat(node["@_lon"] || "0"),
      ele: parseFloat(txt(Array.isArray(node.ele) ? node.ele[0] : node.ele) || "0"),
    });
  }
  return { lines, waypoints };
}
