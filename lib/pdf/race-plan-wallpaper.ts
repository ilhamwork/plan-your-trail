import type { GPXData, TrackPoint, Waypoint } from "@/lib/types"
import {
  calculateCutoffSchedule,
  formatDurationCompact,
  formatPaceMinPerKm,
  formatSignedBuffer,
  type CheckpointEstimate,
  type FatigueLevel,
  type RunnerEstimatorProfile,
} from "@/lib/pace/cutoff"
import type {
  EffortLevel,
  HeartRateGuidance,
  RunnerLevel,
} from "@/lib/pace/finish-time"
import {
  GRADIENT_CHART_COLORS,
  computeSmoothedGradientStops,
} from "@/lib/terrain-colors"

export type WallpaperTheme = "dark" | "light"

export const WALLPAPER_WIDTH = 1080
export const WALLPAPER_HEIGHT = 2340

export interface RacePlanWallpaperOptions {
  gpxData: GPXData
  waypoints: Waypoint[]
  raceName: string
  runnerName?: string
  raceDate?: string
  startTime: string
  runnerProfile?: RunnerEstimatorProfile
  hrGuidance?: HeartRateGuidance
  raceCotMinutes?: number | null
  basePaceMinPerKm?: number
  fatigueLevel?: FatigueLevel
  defaultStopMinutes: number
  locale: "id" | "en"
  theme?: WallpaperTheme
}

interface WallpaperStrings {
  badge: string
  start: string
  finish: string
  cot: string
  hrZone: string
  pace: string
  dist: string
  gain: string
  loss: string
  peak: string
  elevationTitle: string
  scheduleTitle: string
  colCheckpoint: string
  colEta: string
  colCutoffBuffer: string
  finishLabel: string
  nightTag: string
  stopPrefix: string
  hourUnit: string
  minUnit: string
  omittedMore: (count: number) => string
  footer: string
  levelLabels: Record<RunnerLevel, string>
  effortLabels: Record<EffortLevel, string>
  fatigueLabels: Record<FatigueLevel, string>
}

interface ThemePalette {
  bgTop: string
  bgBottom: string
  glowColor: string
  cardBg: string
  cardBorder: string
  pillBg: string
  pillBorder: string
  rowAltBg: string
  divider: string
  textPrimary: string
  textSecondary: string
  textMuted: string
  accent: string
  accentText: string
  chartBg: string
  chartGrid: string
  chartFillTopAlpha: number
  chartFillBottomAlpha: number
  safe: string
  warning: string
  missed: string
  nightBg: string
  nightText: string
}

const DARK_PALETTE: ThemePalette = {
  bgTop: "#06100C",
  bgBottom: "#0B1D15",
  glowColor: "rgba(52, 211, 153, 0.14)",
  cardBg: "rgba(16, 35, 26, 0.92)",
  cardBorder: "rgba(52, 211, 153, 0.22)",
  pillBg: "rgba(10, 23, 17, 0.85)",
  pillBorder: "rgba(255, 255, 255, 0.08)",
  rowAltBg: "rgba(255, 255, 255, 0.03)",
  divider: "rgba(255, 255, 255, 0.09)",
  textPrimary: "#F9FAFB",
  textSecondary: "#D1D5DB",
  textMuted: "#9CA3AF",
  accent: "#34D399",
  accentText: "#06281B",
  chartBg: "#0A1812",
  chartGrid: "rgba(255, 255, 255, 0.08)",
  chartFillTopAlpha: 0.42,
  chartFillBottomAlpha: 0.06,
  safe: "#34D399",
  warning: "#FBBF24",
  missed: "#F87171",
  nightBg: "rgba(99, 102, 241, 0.24)",
  nightText: "#C7D2FE",
}

const LIGHT_PALETTE: ThemePalette = {
  bgTop: "#EFE8DC",
  bgBottom: "#FAF6F1",
  glowColor: "rgba(27, 67, 50, 0.08)",
  cardBg: "rgba(255, 255, 255, 0.96)",
  cardBorder: "#E5E7EB",
  pillBg: "#FAF6F1",
  pillBorder: "#E5E7EB",
  rowAltBg: "#F9FAFB",
  divider: "#E5E7EB",
  textPrimary: "#111827",
  textSecondary: "#374151",
  textMuted: "#6B7280",
  accent: "#1B4332",
  accentText: "#FFFFFF",
  chartBg: "#FFFFFF",
  chartGrid: "#E5E7EB",
  chartFillTopAlpha: 0.26,
  chartFillBottomAlpha: 0.04,
  safe: "#059669",
  warning: "#D97706",
  missed: "#DC2626",
  nightBg: "#EEF2FF",
  nightText: "#3730A3",
}

function getWallpaperStrings(locale: "id" | "en"): WallpaperStrings {
  if (locale === "en") {
    return {
      badge: "PLANYOURTRAIL.RUN  ·  RACE WALLPAPER",
      start: "Start",
      finish: "Est. Finish",
      cot: "COT",
      hrZone: "HR",
      pace: "Pace",
      dist: "Distance",
      gain: "Gain (D+)",
      loss: "Loss (D-)",
      peak: "Peak",
      elevationTitle: "Elevation & Checkpoints",
      scheduleTitle: "Checkpoint Schedule",
      colCheckpoint: "CHECKPOINT",
      colEta: "ETA / STOP",
      colCutoffBuffer: "COT / BUFFER",
      finishLabel: "Finish",
      nightTag: "NIGHT",
      stopPrefix: "stop",
      hourUnit: "h",
      minUnit: "m",
      omittedMore: (count: number) => `+${count} intermediate checkpoints omitted`,
      footer: "PlanYourTrail.run",
      levelLabels: {
        beginner: "Beginner",
        intermediate: "Intermediate",
        competitive: "Competitive",
      },
      effortLabels: {
        low: "Low Z2",
        medium: "Med Z2-3",
        high: "High Z3-4",
      },
      fatigueLabels: {
        none: "Steady",
        moderate: "Mod +10%",
        ultra: "Ultra +20%",
      },
    }
  }

  return {
    badge: "PLANYOURTRAIL.RUN  ·  RACE WALLPAPER",
    start: "Start",
    finish: "Est. Finish",
    cot: "COT",
    hrZone: "HR",
    pace: "Pace",
    dist: "Jarak",
    gain: "Naik (D+)",
    loss: "Turun (D-)",
    peak: "Puncak",
    elevationTitle: "Profil Elevasi & Pos",
    scheduleTitle: "Jadwal Checkpoint",
    colCheckpoint: "POS / CHECKPOINT",
    colEta: "EST. TIBA",
    colCutoffBuffer: "COT / SISA",
    finishLabel: "Finish",
    nightTag: "MALAM",
    stopPrefix: "stop",
    hourUnit: "j",
    minUnit: "m",
    omittedMore: (count: number) => `+${count} pos lainnya tidak ditampilkan`,
    footer: "PlanYourTrail.run",
    levelLabels: {
      beginner: "Pemula",
      intermediate: "Menengah",
      competitive: "Kompetitif",
    },
    effortLabels: {
      low: "Low Z2",
      medium: "Med Z2-3",
      high: "High Z3-4",
    },
    fatigueLabels: {
      none: "Konstan",
      moderate: "Normal +10%",
      ultra: "Ultra +20%",
    },
  }
}

export function sanitizeWallpaperSlug(name: string): string {
  const cleaned = name
    .replace(/\.gpx$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return cleaned || "trail-route"
}

export function buildWallpaperFilename(
  raceName: string,
  theme: WallpaperTheme = "dark"
): string {
  return `${sanitizeWallpaperSlug(raceName)}-wallpaper-${theme}.png`
}

/**
 * Select checkpoints to fit within `maxRows` while always preserving the Finish row.
 * If the route has more checkpoints than `maxRows`, intermediate non-COP rows are
 * evenly sampled (or truncated) so the Finish row and key COPs remain visible.
 */
export function selectWallpaperCheckpoints(
  estimates: CheckpointEstimate[],
  maxRows: number
): { rows: CheckpointEstimate[]; omittedCount: number } {
  if (maxRows <= 0) {
    return { rows: [], omittedCount: estimates.length }
  }
  if (estimates.length <= maxRows) {
    return { rows: estimates, omittedCount: 0 }
  }
  if (maxRows === 1) {
    const last = estimates[estimates.length - 1]
    return { rows: last ? [last] : [], omittedCount: Math.max(0, estimates.length - 1) }
  }

  const finishRow = estimates[estimates.length - 1]
  const middle = estimates.slice(0, -1)
  const keepCount = maxRows - 1

  // Prioritize COP checkpoints first, then evenly spaced checkpoints
  const copIndices = new Set<number>()
  middle.forEach((cp, idx) => {
    if (cp.isCop || cp.officialCutoffClockTime) {
      copIndices.add(idx)
    }
  })

  const chosen = new Set<number>()
  for (const idx of copIndices) {
    if (chosen.size < keepCount) chosen.add(idx)
  }

  if (chosen.size < keepCount) {
    const remaining = keepCount - chosen.size
    const step = middle.length / remaining
    for (let i = 0; i < middle.length && chosen.size < keepCount; i++) {
      const target = Math.min(middle.length - 1, Math.floor(i * step))
      chosen.add(target)
    }
    for (let i = 0; i < middle.length && chosen.size < keepCount; i++) {
      chosen.add(i)
    }
  }

  const sortedIndices = Array.from(chosen).sort((a, b) => a - b)
  const rows = [...sortedIndices.map((i) => middle[i]), finishRow]
  return {
    rows,
    omittedCount: Math.max(0, estimates.length - rows.length),
  }
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const ellipsis = "…"
  let low = 0
  let high = text.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxWidth) {
      low = mid
    } else {
      high = mid - 1
    }
  }
  return text.slice(0, Math.max(1, low)) + ellipsis
}

function wrapTitleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ["Trail Route"]

  const lines: string[] = []
  let current = words[0]

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`
    if (ctx.measureText(next).width <= maxWidth) {
      current = next
    } else {
      lines.push(current)
      current = words[i]
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(" ")
        lines.push(truncateTextToWidth(ctx, rest, maxWidth))
        return lines
      }
    }
  }
  lines.push(truncateTextToWidth(ctx, current, maxWidth))
  return lines.slice(0, maxLines)
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "")
  if (clean.length !== 6) return hex
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function drawElevationChart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  trackPoints: TrackPoint[],
  estimates: CheckpointEstimate[],
  palette: ThemePalette
): void {
  if (trackPoints.length < 2) return

  const padLeft = 68
  const padRight = 24
  const padTop = 34
  const padBottom = 34
  const plotW = w - padLeft - padRight
  const plotH = h - padTop - padBottom

  const totalDist = trackPoints[trackPoints.length - 1].distance || 1
  const totalKm = totalDist / 1000

  let minE = Infinity
  let maxE = -Infinity
  for (const p of trackPoints) {
    if (p.ele < minE) minE = p.ele
    if (p.ele > maxE) maxE = p.ele
  }
  const elePad = Math.max(20, (maxE - minE) * 0.1)
  const yMin = Math.floor((minE - elePad) / 10) * 10
  const yMax = Math.ceil((maxE + elePad) / 10) * 10
  const yRange = Math.max(20, yMax - yMin)

  const toX = (distM: number) => x + padLeft + (distM / totalDist) * plotW
  const toY = (eleM: number) =>
    y + padTop + plotH - ((eleM - yMin) / yRange) * plotH

  // Chart inner background
  ctx.fillStyle = palette.chartBg
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 18)
  ctx.fill()

  // Horizontal grid lines (3 ticks)
  ctx.font = "600 18px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.textBaseline = "middle"
  const yTicks = 3
  for (let t = 0; t <= yTicks; t++) {
    const val = yMin + (yRange * t) / yTicks
    const gy = toY(val)
    ctx.strokeStyle = palette.chartGrid
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x + padLeft, gy)
    ctx.lineTo(x + w - padRight, gy)
    ctx.stroke()

    ctx.fillStyle = palette.textMuted
    ctx.textAlign = "right"
    ctx.fillText(`${Math.round(val)}`, x + padLeft - 10, gy)
  }

  // Sample track points for smooth rendering
  const maxSamples = 320
  const step = Math.max(1, Math.floor(trackPoints.length / maxSamples))
  const sampled: TrackPoint[] = []
  for (let i = 0; i < trackPoints.length; i += step) {
    sampled.push(trackPoints[i])
  }
  const lastPt = trackPoints[trackPoints.length - 1]
  if (sampled[sampled.length - 1] !== lastPt) sampled.push(lastPt)

  const stops = computeSmoothedGradientStops(sampled)
  const buildGradient = (alphaTop?: number, alphaBottom?: number) => {
    const grad = ctx.createLinearGradient(x + padLeft, 0, x + w - padRight, 0)
    if (stops.length === 0) {
      grad.addColorStop(0, GRADIENT_CHART_COLORS.flat)
      grad.addColorStop(1, GRADIENT_CHART_COLORS.flat)
      return grad
    }
    for (const s of stops) {
      const pct = Math.min(1, Math.max(0, s.offsetPct / 100))
      if (alphaTop !== undefined && alphaBottom !== undefined) {
        const avgAlpha = (alphaTop + alphaBottom) / 2
        grad.addColorStop(pct, hexToRgba(s.color, avgAlpha))
      } else {
        grad.addColorStop(pct, s.color)
      }
    }
    return grad
  }

  // Area fill
  ctx.beginPath()
  ctx.moveTo(toX(sampled[0].distance), y + padTop + plotH)
  for (const p of sampled) {
    ctx.lineTo(toX(p.distance), toY(p.ele))
  }
  ctx.lineTo(toX(lastPt.distance), y + padTop + plotH)
  ctx.closePath()
  ctx.fillStyle = buildGradient(
    palette.chartFillTopAlpha,
    palette.chartFillBottomAlpha
  )
  ctx.fill()

  // Stroke line
  ctx.beginPath()
  ctx.moveTo(toX(sampled[0].distance), toY(sampled[0].ele))
  for (let i = 1; i < sampled.length; i++) {
    ctx.lineTo(toX(sampled[i].distance), toY(sampled[i].ele))
  }
  ctx.strokeStyle = buildGradient()
  ctx.lineWidth = 4.5
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  ctx.stroke()

  // Checkpoint vertical dashed markers
  for (const cp of estimates) {
    if (cp.isFinish) continue
    const cx = toX(cp.distanceKm * 1000)
    const dotColor =
      cp.status === "missed"
        ? palette.missed
        : cp.status === "warning"
          ? palette.warning
          : palette.accent

    ctx.save()
    ctx.setLineDash([5, 5])
    ctx.strokeStyle = hexToRgba(dotColor, 0.65)
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx, y + padTop)
    ctx.lineTo(cx, y + padTop + plotH)
    ctx.stroke()
    ctx.restore()

    // Small dot at top of line
    ctx.fillStyle = dotColor
    ctx.beginPath()
    ctx.arc(cx, y + padTop + 4, 5, 0, Math.PI * 2)
    ctx.fill()
  }

  // X-axis labels (0 km, mid km, total km)
  ctx.fillStyle = palette.textMuted
  ctx.font = "600 17px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.textBaseline = "top"
  const xTicks = [0, 0.25, 0.5, 0.75, 1]
  xTicks.forEach((ratio, idx) => {
    const km = totalKm * ratio
    const tx = toX(totalDist * ratio)
    ctx.textAlign =
      idx === 0 ? "left" : idx === xTicks.length - 1 ? "right" : "center"
    const label = idx === xTicks.length - 1 ? `${km.toFixed(1)} km` : `${Math.round(km)}`
    ctx.fillText(label, tx, y + padTop + plotH + 8)
  })
}

/**
 * Render a 1080x2340 (9:19.5) phone lock-screen wallpaper race plan onto an HTMLCanvasElement.
 * Leaves top ~22% and bottom ~7% clear for lock-screen clock, widgets, and shortcuts.
 */
export function renderRacePlanWallpaper(
  options: RacePlanWallpaperOptions
): HTMLCanvasElement | null {
  if (
    typeof document === "undefined" ||
    options.gpxData.trackPoints.length < 2
  ) {
    return null
  }

  const theme: WallpaperTheme = options.theme ?? "dark"
  const palette = theme === "light" ? LIGHT_PALETTE : DARK_PALETTE
  const strings = getWallpaperStrings(options.locale)

  const canvas = document.createElement("canvas")
  canvas.width = WALLPAPER_WIDTH
  canvas.height = WALLPAPER_HEIGHT
  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  const estimates = calculateCutoffSchedule({
    waypoints: options.waypoints,
    trackPoints: options.gpxData.trackPoints,
    runnerProfile: options.runnerProfile,
    raceCotMinutes: options.raceCotMinutes,
    basePaceMinPerKm: options.basePaceMinPerKm,
    startTimeStr: options.startTime,
    fatigueLevel: options.fatigueLevel,
    defaultStopMinutes: options.defaultStopMinutes,
    raceDate: options.raceDate,
    useKmEffort: true,
    finishLabel: strings.finishLabel,
  })
  const finishEst = estimates[estimates.length - 1]

  // 1. Background gradient + subtle radial glow
  const bgGrad = ctx.createLinearGradient(0, 0, 0, WALLPAPER_HEIGHT)
  bgGrad.addColorStop(0, palette.bgTop)
  bgGrad.addColorStop(1, palette.bgBottom)
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, WALLPAPER_WIDTH, WALLPAPER_HEIGHT)

  const radial = ctx.createRadialGradient(
    WALLPAPER_WIDTH / 2,
    780,
    80,
    WALLPAPER_WIDTH / 2,
    980,
    760
  )
  radial.addColorStop(0, palette.glowColor)
  radial.addColorStop(1, "rgba(0,0,0,0)")
  ctx.fillStyle = radial
  ctx.fillRect(0, 0, WALLPAPER_WIDTH, WALLPAPER_HEIGHT)

  // Safe zone layout constants:
  // Top 0..480px is reserved for phone lock-screen clock & date.
  // Bottom 2170..2340px is reserved for lock-screen shortcuts & home bar.
  const marginX = 52
  const contentW = WALLPAPER_WIDTH - marginX * 2
  let cursorY = 485

  // Subtle badge just above the main card
  ctx.font = "700 18px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.fillStyle = palette.accent
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.fillText(strings.badge, marginX + 4, cursorY)
  cursorY += 26

  // 2. Header Card (Race Name, Meta, 4 Metric Pills)
  ctx.font = "800 40px system-ui, -apple-system, Segoe UI, sans-serif"
  const displayName = options.raceName.replace(/\.gpx$/i, "")
  const titleLines = wrapTitleLines(ctx, displayName, contentW - 56, 2)

  const headerCardH = titleLines.length > 1 ? 295 : 250
  ctx.fillStyle = palette.cardBg
  ctx.strokeStyle = palette.cardBorder
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(marginX, cursorY, contentW, headerCardH, 26)
  ctx.fill()
  ctx.stroke()

  let innerY = cursorY + 34
  ctx.fillStyle = palette.textPrimary
  ctx.font = "800 40px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.textAlign = "left"
  ctx.textBaseline = "top"
  for (const line of titleLines) {
    ctx.fillText(line, marginX + 28, innerY)
    innerY += 46
  }

  // Metadata subtitle
  const metaParts: string[] = [`${strings.start} ${options.startTime}`]
  if (finishEst) {
    const dur = formatDurationCompact(
      finishEst.projectedElapsedTimeMinutes,
      strings.hourUnit,
      strings.minUnit
    )
    metaParts.push(
      `${strings.finish} ${finishEst.projectedClockTime}${finishEst.dayOffset > 0 ? ` (+${finishEst.dayOffset}d)` : ""} · ${dur}`
    )
  }
  if (options.runnerProfile) {
    metaParts.push(
      `${strings.levelLabels[options.runnerProfile.runnerLevel]} · ${strings.effortLabels[options.runnerProfile.effortLevel]}`
    )
  } else if (options.basePaceMinPerKm !== undefined) {
    metaParts.push(`${strings.pace} ${formatPaceMinPerKm(options.basePaceMinPerKm)}/km`)
  }
  if (options.hrGuidance?.avgBpmRange) {
    metaParts.push(
      `${strings.hrZone} ${options.hrGuidance.avgBpmRange.min}-${options.hrGuidance.avgBpmRange.max} bpm`
    )
  }

  innerY += 4
  ctx.font = "600 21px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.fillStyle = palette.textSecondary
  const metaText = truncateTextToWidth(
    ctx,
    metaParts.join("   |   "),
    contentW - 56
  )
  ctx.fillText(metaText, marginX + 28, innerY)
  innerY += 40

  // 4 Metric Pills
  const distKm = options.gpxData.stats.totalDistance / 1000
  const metricItems = [
    { label: strings.dist, value: `${distKm.toFixed(1)} km` },
    {
      label: strings.gain,
      value: `+${Math.round(options.gpxData.stats.elevationGain)} m`,
    },
    {
      label: strings.loss,
      value: `-${Math.round(options.gpxData.stats.elevationLoss)} m`,
    },
    {
      label: strings.peak,
      value: `${Math.round(options.gpxData.stats.highestPoint)} m`,
    },
  ]

  const pillGap = 14
  const pillW = (contentW - 56 - pillGap * 3) / 4
  const pillH = 84
  let pillX = marginX + 28
  for (const m of metricItems) {
    ctx.fillStyle = palette.pillBg
    ctx.strokeStyle = palette.pillBorder
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(pillX, innerY, pillW, pillH, 16)
    ctx.fill()
    ctx.stroke()

    ctx.font = "700 16px system-ui, -apple-system, Segoe UI, sans-serif"
    ctx.fillStyle = palette.textMuted
    ctx.textAlign = "center"
    ctx.textBaseline = "top"
    ctx.fillText(m.label.toUpperCase(), pillX + pillW / 2, innerY + 14)

    ctx.font = "800 26px system-ui, -apple-system, Segoe UI, sans-serif"
    ctx.fillStyle = palette.accent
    ctx.fillText(m.value, pillX + pillW / 2, innerY + 42)

    pillX += pillW + pillGap
  }

  cursorY += headerCardH + 22

  // 3. Elevation Profile Card
  const chartCardH = 265
  ctx.fillStyle = palette.cardBg
  ctx.strokeStyle = palette.cardBorder
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(marginX, cursorY, contentW, chartCardH, 24)
  ctx.fill()
  ctx.stroke()

  drawElevationChart(
    ctx,
    marginX + 16,
    cursorY + 16,
    contentW - 32,
    chartCardH - 32,
    options.gpxData.trackPoints,
    estimates,
    palette
  )

  cursorY += chartCardH + 22

  // 4. Checkpoint Schedule Card (fills remaining space down to y = 2115)
  const footerReservedY = 2135
  const tableCardH = Math.max(360, footerReservedY - cursorY)

  ctx.fillStyle = palette.cardBg
  ctx.strokeStyle = palette.cardBorder
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(marginX, cursorY, contentW, tableCardH, 24)
  ctx.fill()
  ctx.stroke()

  // Card header
  let tableY = cursorY + 26
  ctx.font = "700 22px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.fillStyle = palette.textPrimary
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.fillText(strings.scheduleTitle, marginX + 28, tableY + 10)

  if (options.raceCotMinutes && options.raceCotMinutes > 0) {
    const cotDur = formatDurationCompact(
      options.raceCotMinutes,
      strings.hourUnit,
      strings.minUnit
    )
    const cotBadge = `${strings.cot} ${cotDur}`
    ctx.font = "700 18px system-ui, -apple-system, Segoe UI, sans-serif"
    const badgeW = ctx.measureText(cotBadge).width + 24
    const badgeX = marginX + contentW - 28 - badgeW
    ctx.fillStyle = palette.pillBg
    ctx.strokeStyle = palette.cardBorder
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(badgeX, tableY - 4, badgeW, 30, 10)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = palette.accent
    ctx.textAlign = "center"
    ctx.fillText(cotBadge, badgeX + badgeW / 2, tableY + 11)
  }

  tableY += 44

  // Column headers
  const colPadX = marginX + 28
  const colInnerW = contentW - 56
  const colCpX = colPadX
  const colEtaX = colPadX + colInnerW * 0.56
  const colCotX = colPadX + colInnerW

  ctx.font = "700 16px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.fillStyle = palette.textMuted
  ctx.textBaseline = "middle"
  ctx.textAlign = "left"
  ctx.fillText(strings.colCheckpoint, colCpX, tableY)
  ctx.textAlign = "center"
  ctx.fillText(strings.colEta, colEtaX, tableY)
  ctx.textAlign = "right"
  ctx.fillText(strings.colCutoffBuffer, colCotX, tableY)

  tableY += 20
  ctx.strokeStyle = palette.divider
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(colPadX, tableY)
  ctx.lineTo(colPadX + colInnerW, tableY)
  ctx.stroke()

  tableY += 8

  // Fit checkpoint rows cleanly inside remaining card height
  const availableRowsH = cursorY + tableCardH - 28 - tableY
  const minRowH = 52
  const maxPossibleRows = Math.max(1, Math.floor(availableRowsH / minRowH))
  const { rows, omittedCount } = selectWallpaperCheckpoints(
    estimates,
    maxPossibleRows
  )

  const omittedNoteReserve = omittedCount > 0 ? 34 : 0
  const rowAreaH = availableRowsH - omittedNoteReserve
  const rowH = Math.min(78, Math.max(minRowH, Math.floor(rowAreaH / Math.max(1, rows.length))))
  const compactMode = rowH < 60

  rows.forEach((cp, idx) => {
    const ry = tableY + idx * rowH
    if (idx % 2 === 1) {
      ctx.fillStyle = palette.rowAltBg
      ctx.beginPath()
      ctx.roundRect(marginX + 14, ry + 2, contentW - 28, rowH - 4, 12)
      ctx.fill()
    }

    const centerY = ry + rowH / 2
    const nameFontSize = compactMode ? 20 : 23
    const subFontSize = compactMode ? 16 : 18

    // Column 1: Checkpoint name + KM + Night tag
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    ctx.font = `${cp.isFinish ? "800" : "700"} ${nameFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`
    ctx.fillStyle = cp.isFinish ? palette.accent : palette.textPrimary

    const maxNameW = colInnerW * 0.44
    const cpTitle = truncateTextToWidth(ctx, cp.name, maxNameW)
    ctx.fillText(cpTitle, colCpX, centerY - (compactMode ? 9 : 11))

    // Sub-line: KM + Night indicator
    ctx.font = `600 ${subFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`
    ctx.fillStyle = palette.textMuted
    const kmLabel = `${cp.distanceKm.toFixed(1)} km · ${cp.elevationM}m`
    ctx.fillText(kmLabel, colCpX, centerY + (compactMode ? 11 : 13))

    if (cp.isNight) {
      const kmWidth = ctx.measureText(kmLabel).width
      const tagX = colCpX + kmWidth + 10
      ctx.font = "700 13px system-ui, -apple-system, Segoe UI, sans-serif"
      const tagW = ctx.measureText(strings.nightTag).width + 14
      const tagY = centerY + (compactMode ? 11 : 13)
      ctx.fillStyle = palette.nightBg
      ctx.beginPath()
      ctx.roundRect(tagX, tagY - 10, tagW, 20, 6)
      ctx.fill()
      ctx.fillStyle = palette.nightText
      ctx.fillText(strings.nightTag, tagX + 7, tagY + 0.5)
    }

    // Column 2: ETA + Stop
    ctx.textAlign = "center"
    ctx.font = `800 ${compactMode ? 22 : 25}px system-ui, -apple-system, Segoe UI, sans-serif`
    ctx.fillStyle = palette.textPrimary
    const etaStr = `${cp.projectedClockTime}${cp.dayOffset > 0 ? `+${cp.dayOffset}d` : ""}`
    const hasStop = !cp.isFinish && cp.stopMinutes > 0
    ctx.fillText(
      etaStr,
      colEtaX,
      hasStop ? centerY - (compactMode ? 9 : 11) : centerY
    )

    if (hasStop) {
      ctx.font = `600 ${subFontSize - 1}px system-ui, -apple-system, Segoe UI, sans-serif`
      ctx.fillStyle = palette.textMuted
      ctx.fillText(
        `${strings.stopPrefix} ${cp.stopMinutes}${strings.minUnit}`,
        colEtaX,
        centerY + (compactMode ? 11 : 13)
      )
    }

    // Column 3: COT + Buffer
    ctx.textAlign = "right"
    if (cp.bufferMinutes !== null && cp.officialCutoffClockTime) {
      const statusColor =
        cp.status === "missed"
          ? palette.missed
          : cp.status === "warning"
            ? palette.warning
            : palette.safe

      ctx.font = `800 ${compactMode ? 20 : 23}px system-ui, -apple-system, Segoe UI, sans-serif`
      ctx.fillStyle = statusColor
      ctx.fillText(
        formatSignedBuffer(cp.bufferMinutes, strings.hourUnit, strings.minUnit),
        colCotX,
        centerY - (compactMode ? 9 : 11)
      )

      ctx.font = `600 ${subFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`
      ctx.fillStyle = palette.textMuted
      ctx.fillText(
        `${strings.cot} ${cp.officialCutoffClockTime}`,
        colCotX,
        centerY + (compactMode ? 11 : 13)
      )
    } else {
      ctx.font = `600 ${subFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`
      ctx.fillStyle = palette.textMuted
      ctx.fillText("—", colCotX, centerY)
    }
  })

  if (omittedCount > 0) {
    ctx.font = "600 17px system-ui, -apple-system, Segoe UI, sans-serif"
    ctx.fillStyle = palette.textMuted
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(
      strings.omittedMore(omittedCount),
      WALLPAPER_WIDTH / 2,
      cursorY + tableCardH - 24
    )
  }

  // 5. Subtle footer above bottom safe zone
  const footerParts: string[] = [strings.footer]
  if (options.runnerName) footerParts.push(options.runnerName)
  if (options.raceDate) footerParts.push(options.raceDate)
  ctx.font = "600 18px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.fillStyle = palette.textMuted
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(footerParts.join("  ·  "), WALLPAPER_WIDTH / 2, 2168)

  return canvas
}

/**
 * Render and trigger a PNG download for the phone wallpaper race plan.
 */
export async function downloadRacePlanWallpaper(
  options: RacePlanWallpaperOptions
): Promise<void> {
  const canvas = renderRacePlanWallpaper(options)
  if (!canvas) return

  const theme = options.theme ?? "dark"
  const filename = buildWallpaperFilename(options.raceName, theme)

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png")
  )
  if (!blob) return

  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
