import type { WaypointIconType } from "@/lib/types"
import type { InterpolatedFlyoverState } from "./flyover-math"
import type { FlyoverAspectRatio } from "../hooks/useFlyoverPlayback"
import { drawMarkerPinCanvas } from "./markers"
import {
  drawFlyoverEnvironmentOverlay,
  type FlyoverEnvironmentState,
} from "./flyover-environment"

export interface FlyoverOverlayLabels {
  title: string
  statDistance: string
  statElevation: string
  statGain: string
  statGrade: string
  statTime: string
  statPace: string
  simulatedBadge: string
}

export interface FlyoverVideoMarker {
  id: string
  label: string
  color: string
  icon?: WaypointIconType
  size: number
  lngLat: [number, number]
  distance: number
}

export interface FlyoverMarkerRenderOptions {
  enabled: boolean
  markers: FlyoverVideoMarker[]
  projectLngLat: (lngLat: [number, number]) => { x: number; y: number } | null
}

export interface FlyoverRecorderSession {
  renderFrame: (
    state: InterpolatedFlyoverState,
    environment?: FlyoverEnvironmentState
  ) => void
  finish: () => Promise<{ blob: Blob; extension: "mp4" | "webm"; mimeType: string }>
  cancel: () => void
}

export type FlyoverRecorderErrorCode =
  | "UNSUPPORTED"
  | "CORS_TAINTED"
  | "RECORD_FAILED"

export class FlyoverRecorderError extends Error {
  readonly code: FlyoverRecorderErrorCode

  constructor(code: FlyoverRecorderErrorCode, message: string) {
    super(message)
    this.name = "FlyoverRecorderError"
    this.code = code
  }
}

let cachedLogoPromise: Promise<HTMLImageElement | null> | null = null

/**
 * Loads and caches `/text-logo-white.png` for canvas video compositing.
 */
export function loadFlyoverLogo(
  src = "/text-logo-white.png"
): Promise<HTMLImageElement | null> {
  if (typeof window === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(null)
  }
  if (cachedLogoPromise) return cachedLogoPromise

  cachedLogoPromise = new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      cachedLogoPromise = null
      resolve(null)
    }
    img.src = src
  })
  return cachedLogoPromise
}

function pickSupportedMimeType(): {
  mimeType: string
  extension: "mp4" | "webm"
} | null {
  if (typeof MediaRecorder === "undefined") return null

  const candidates: Array<{ mimeType: string; extension: "mp4" | "webm" }> = [
    { mimeType: "video/mp4;codecs=avc1", extension: "mp4" },
    { mimeType: "video/mp4", extension: "mp4" },
    { mimeType: "video/webm;codecs=vp9", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8", extension: "webm" },
    { mimeType: "video/webm", extension: "webm" },
  ]

  for (const candidate of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(candidate.mimeType)
    ) {
      return candidate
    }
  }
  return null
}

/**
 * Draws the source WebGL canvas onto the target 2D canvas with center-cover cropping
 * and returns the crop/scale metrics so projected markers align pixel-for-pixel.
 */
function drawCoverCanvas(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  destW: number,
  destH: number
): {
  sx: number
  sy: number
  sw: number
  sh: number
  srcW: number
  srcH: number
  cssW: number
  cssH: number
} {
  const srcW = source.width || source.clientWidth || destW
  const srcH = source.height || source.clientHeight || destH
  const cssW = source.clientWidth || srcW
  const cssH = source.clientHeight || srcH
  const srcRatio = srcW / srcH
  const destRatio = destW / destH

  let sx = 0
  let sy = 0
  let sw = srcW
  let sh = srcH

  if (srcRatio > destRatio) {
    sw = srcH * destRatio
    sx = (srcW - sw) / 2
  } else if (srcRatio < destRatio) {
    sh = srcW / destRatio
    sy = (srcH - sh) / 2
  }

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, destW, destH)
  return { sx, sy, sw, sh, srcW, srcH, cssW, cssH }
}

function drawProjectedMarkers(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number,
  crop: ReturnType<typeof drawCoverCanvas>,
  state: InterpolatedFlyoverState,
  markerOptions: FlyoverMarkerRenderOptions | undefined,
  revealedAtMap: Map<string, number>
) {
  if (!markerOptions?.enabled || markerOptions.markers.length === 0) return

  const now = performance.now()
  const scaleX = crop.srcW / crop.cssW
  const scaleY = crop.srcH / crop.cssH

  for (const m of markerOptions.markers) {
    if (state.point.distance < m.distance) {
      revealedAtMap.delete(m.id)
      continue
    }

    let revealedAt = revealedAtMap.get(m.id)
    if (revealedAt === undefined) {
      revealedAt = now
      revealedAtMap.set(m.id, revealedAt)
    }

    const pt = markerOptions.projectLngLat(m.lngLat)
    if (!pt) continue

    const px = pt.x * scaleX
    const py = pt.y * scaleY
    const destX = (px - crop.sx) * (outW / crop.sw)
    const destY = (py - crop.sy) * (outH / crop.sh)

    if (
      destX < -100 ||
      destX > outW + 100 ||
      destY < -100 ||
      destY > outH + 100
    ) {
      continue
    }

    const elapsed = Math.max(0, now - revealedAt)
    const t = Math.min(1, elapsed / 380)
    const popScale =
      t < 0.65 ? (t / 0.65) * 1.2 : 1.2 - ((t - 0.65) / 0.35) * 0.2
    const alpha = Math.min(1, t / 0.35)
    const offsetY = (1 - Math.min(1, t / 0.65)) * 8

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(destX, destY + offsetY)
    ctx.scale(popScale, popScale)

    // Draw 3D SVG-matching pin + custom icon anchored at bottom center (0, 0)
    drawMarkerPinCanvas(ctx, 0, 0, m.color, m.size, m.icon ?? "pin")

    // Draw crisp outlined label above pin
    if (m.label) {
      const safeLabel =
        m.label.length > 24 ? `${m.label.slice(0, 21)}...` : m.label
      ctx.font = "800 13px system-ui, -apple-system, sans-serif"
      ctx.textAlign = "center"
      ctx.textBaseline = "bottom"
      drawOutlinedText(ctx, safeLabel, 0, -m.size - 2, "#FFFFFF", 3, 180)
    }

    ctx.restore()
  }
}

/**
 * Draws crisp text with a dark outer outline over a 100% transparent background (no shadow).
 */
function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillColor: string,
  strokeWidth: number,
  maxWidth?: number
) {
  ctx.save()
  ctx.lineJoin = "round"
  ctx.miterLimit = 2
  ctx.strokeStyle = "rgba(0, 0, 0, 0.9)"
  ctx.lineWidth = strokeWidth

  if (maxWidth !== undefined) {
    ctx.strokeText(text, x, y, maxWidth)
  } else {
    ctx.strokeText(text, x, y)
  }

  ctx.fillStyle = fillColor

  if (maxWidth !== undefined) {
    ctx.fillText(text, x, y, maxWidth)
  } else {
    ctx.fillText(text, x, y)
  }
  ctx.restore()
}

function drawLogoWithShadow(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  targetHeight: number
): number {
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const aspect = logoImg.naturalWidth / logoImg.naturalHeight
    const drawW = Math.round(targetHeight * aspect)
    ctx.save()
    ctx.shadowColor = "rgba(0, 0, 0, 0.92)"
    ctx.shadowBlur = 8
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 2
    ctx.drawImage(logoImg, x, y, drawW, targetHeight)
    ctx.restore()
    return drawW
  }

  ctx.font = `800 ${Math.round(targetHeight * 0.65)}px system-ui, -apple-system, sans-serif`
  ctx.textBaseline = "top"
  drawOutlinedText(ctx, "PlanYourTrail", x, y, "#FFFFFF", 4)
  return ctx.measureText("PlanYourTrail").width
}

function formatEnvHudBadge(env?: FlyoverEnvironmentState | null): string | null {
  if (!env) return null
  const phaseLabel =
    env.solarPhase === "sunrise"
      ? "Sunrise"
      : env.solarPhase === "sunset"
        ? "Sunset"
        : env.solarPhase === "night"
          ? "Night"
          : "Day"
  const weatherLabel =
    env.weatherEffect === "storm"
      ? "Storm"
      : env.weatherEffect === "rain"
        ? "Rain"
        : env.weatherEffect === "fog"
          ? "Fog"
          : null
  const parts = [
    env.dayOffset > 0 ? `+${env.dayOffset}d ${env.clockTimeLabel}` : env.clockTimeLabel,
    phaseLabel,
  ]
  if (weatherLabel) parts.push(weatherLabel)
  if (env.temperatureC !== null) parts.push(`${env.temperatureC}°C`)
  return parts.join(" · ")
}

function drawHudOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  aspectRatio: FlyoverAspectRatio,
  state: InterpolatedFlyoverState,
  labels: FlyoverOverlayLabels,
  logoImg: HTMLImageElement | null,
  environment?: FlyoverEnvironmentState | null
) {
  const isVertical = aspectRatio === "9:16"
  const centerX = width / 2

  ctx.save()
  ctx.textBaseline = "top"

  const safeTitle =
    labels.title.length > 52 ? `${labels.title.slice(0, 49)}...` : labels.title

  // Stats data (value + unit separated so unit is 3/4 size of number and label is 1/2 size of number)
  const distKm = (state.sliceDistance / 1000).toFixed(2)
  const eleM = String(Math.round(state.point.ele))
  const gainM = `+${Math.round(state.cumulativeGain)}`
  const gradeSign = state.point.gradient > 0 ? "+" : ""
  const gradePct = `${gradeSign}${state.point.gradient.toFixed(0)}%`

  const allStats = [
    { label: labels.statDistance, value: distKm, unit: "km" },
    { label: labels.statElevation, value: eleM, unit: "m" },
    { label: labels.statGain, value: gainM, unit: "m" },
    { label: labels.statGrade, value: gradePct, unit: "" },
  ]

  const labelFont = "700 12px system-ui, -apple-system, sans-serif" // 1/2 of value (24px)
  const valueFont = "800 24px system-ui, -apple-system, sans-serif"
  const unitFont = "700 18px system-ui, -apple-system, sans-serif" // 3/4 of value (24px)

  const drawCenteredStatsRow = (rowY: number, colGap: number) => {
    const measured = allStats.map((item) => {
      ctx.font = labelFont
      const lw = ctx.measureText(item.label.toUpperCase()).width
      ctx.font = valueFont
      const vw = ctx.measureText(item.value).width
      ctx.font = unitFont
      const uw = item.unit ? ctx.measureText(` ${item.unit}`).width : 0
      return { ...item, vw, uw, w: Math.max(lw, vw + uw) }
    })

    const totalW =
      measured.reduce((acc, m) => acc + m.w, 0) +
      colGap * Math.max(0, measured.length - 1)
    let x = centerX - totalW / 2

    for (const item of measured) {
      const itemCenterX = x + item.w / 2
      ctx.textAlign = "center"
      ctx.font = labelFont
      drawOutlinedText(
        ctx,
        item.label.toUpperCase(),
        itemCenterX,
        rowY,
        "#F1F5F9",
        2.5
      )

      const valTotalW = item.vw + item.uw
      const valStartX = itemCenterX - valTotalW / 2
      ctx.textAlign = "left"
      ctx.font = valueFont
      drawOutlinedText(ctx, item.value, valStartX, rowY + 15, "#FFFFFF", 3.5)

      if (item.unit) {
        ctx.font = unitFont
        drawOutlinedText(
          ctx,
          ` ${item.unit}`,
          valStartX + item.vw,
          rowY + 20,
          "#FFFFFF",
          3
        )
      }

      x += item.w + colGap
    }
  }

  const logoAspect =
    logoImg && logoImg.naturalHeight > 0
      ? logoImg.naturalWidth / logoImg.naturalHeight
      : 4.535

  const envBadge = formatEnvHudBadge(environment)

  if (isVertical) {
    // Vertical (9:16): Logo separated higher at top-center; Title (smaller than logo) + Stats in upper 1/3
    const logoTopPad = 28
    const logoH = 32
    const estLogoW = Math.round(logoH * logoAspect)
    drawLogoWithShadow(
      ctx,
      logoImg,
      Math.round(centerX - estLogoW / 2),
      logoTopPad,
      logoH
    )

    let cursorY = Math.round(height * 0.14)
    if (safeTitle) {
      ctx.textAlign = "center"
      ctx.font = "800 22px system-ui, -apple-system, sans-serif"
      drawOutlinedText(
        ctx,
        safeTitle,
        centerX,
        cursorY,
        "#FFFFFF",
        3.5,
        width - 48
      )
      cursorY += 28
    } else {
      cursorY += 4
    }

    if (envBadge) {
      ctx.textAlign = "center"
      ctx.font = "700 13px system-ui, -apple-system, sans-serif"
      drawOutlinedText(
        ctx,
        envBadge,
        centerX,
        cursorY,
        "#E2E8F0",
        3,
        width - 48
      )
      cursorY += 20
    }

    drawCenteredStatsRow(cursorY + 6, 30)
  } else {
    // Horizontal (16:9): Logo at top-center; Title grouped right above Bottom-Center Stats
    const topPad = 24
    const logoH = 34
    const estLogoW = Math.round(logoH * logoAspect)
    drawLogoWithShadow(
      ctx,
      logoImg,
      Math.round(centerX - estLogoW / 2),
      topPad,
      logoH
    )

    if (envBadge) {
      ctx.textAlign = "center"
      ctx.font = "700 13px system-ui, -apple-system, sans-serif"
      drawOutlinedText(
        ctx,
        envBadge,
        centerX,
        topPad + logoH + 6,
        "#E2E8F0",
        3,
        width - 96
      )
    }

    const statsY = height - 58
    if (safeTitle) {
      ctx.textAlign = "center"
      ctx.font = "800 22px system-ui, -apple-system, sans-serif"
      drawOutlinedText(
        ctx,
        safeTitle,
        centerX,
        statsY - 30,
        "#FFFFFF",
        3.5,
        Math.round(width * 0.72)
      )
    }

    drawCenteredStatsRow(statsY, 54)
  }

  ctx.restore()
}

export function isFlyoverVideoSupported(): boolean {
  if (typeof window === "undefined") return false
  if (typeof HTMLCanvasElement === "undefined") return false
  if (typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    return false
  }
  return pickSupportedMimeType() !== null
}

/**
 * Starts a client-side composite video recording session from the MapLibre WebGL canvas
 * in either 16:9 (1280x720) or 9:16 (720x1280) resolution.
 */
export async function startFlyoverRecorder(
  mapCanvas: HTMLCanvasElement,
  labels: FlyoverOverlayLabels,
  aspectRatio: FlyoverAspectRatio,
  initialState?: InterpolatedFlyoverState | null,
  markerOptions?: FlyoverMarkerRenderOptions,
  initialEnvironment?: FlyoverEnvironmentState | null
): Promise<FlyoverRecorderSession> {
  if (typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    throw new FlyoverRecorderError(
      "UNSUPPORTED",
      "Canvas captureStream is not supported"
    )
  }

  const format = pickSupportedMimeType()
  if (!format) {
    throw new FlyoverRecorderError(
      "UNSUPPORTED",
      "MediaRecorder video codecs are not supported"
    )
  }

  const outW = aspectRatio === "9:16" ? 720 : 1280
  const outH = aspectRatio === "9:16" ? 1280 : 720

  const compositeCanvas = document.createElement("canvas")
  compositeCanvas.width = outW
  compositeCanvas.height = outH

  const ctx = compositeCanvas.getContext("2d")
  if (!ctx) {
    throw new FlyoverRecorderError(
      "RECORD_FAILED",
      "Could not initialize 2D composite canvas"
    )
  }

  // Preload official PlanYourTrail white logo
  const logoImg = await loadFlyoverLogo("/text-logo-white.png")

  const revealedAtMap = new Map<string, number>()

  // Verify the WebGL canvas is not tainted by cross-origin tiles
  let initialCrop: ReturnType<typeof drawCoverCanvas>
  try {
    initialCrop = drawCoverCanvas(ctx, mapCanvas, outW, outH)
    ctx.getImageData(0, 0, 1, 1)
  } catch (err) {
    if (err instanceof DOMException && err.name === "SecurityError") {
      throw new FlyoverRecorderError(
        "CORS_TAINTED",
        "Map canvas is tainted by cross-origin tiles"
      )
    }
    throw new FlyoverRecorderError(
      "RECORD_FAILED",
      "Failed to read map canvas frame"
    )
  }

  if (initialState) {
    if (initialEnvironment) {
      drawFlyoverEnvironmentOverlay(
        ctx,
        outW,
        outH,
        initialEnvironment,
        performance.now()
      )
    }
    drawProjectedMarkers(
      ctx,
      outW,
      outH,
      initialCrop,
      initialState,
      markerOptions,
      revealedAtMap
    )
    drawHudOverlay(
      ctx,
      outW,
      outH,
      aspectRatio,
      initialState,
      labels,
      logoImg,
      initialEnvironment
    )
  }

  const stream = compositeCanvas.captureStream(60)
  const chunks: BlobPart[] = []
  let cancelled = false

  const recorder = new MediaRecorder(stream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: 10_000_000,
  })

  recorder.ondataavailable = (e: BlobEvent) => {
    if (!cancelled && e.data && e.data.size > 0) {
      chunks.push(e.data)
    }
  }

  const stopPromise = new Promise<{
    blob: Blob
    extension: "mp4" | "webm"
    mimeType: string
  }>((resolve, reject) => {
    recorder.onerror = () => {
      reject(
        new FlyoverRecorderError("RECORD_FAILED", "MediaRecorder error occurred")
      )
    }
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      if (cancelled) {
        reject(new FlyoverRecorderError("RECORD_FAILED", "Recording cancelled"))
        return
      }
      const blob = new Blob(chunks, { type: format.mimeType })
      resolve({
        blob,
        extension: format.extension,
        mimeType: format.mimeType,
      })
    }
  })

  recorder.start()

  return {
    renderFrame: (
      state: InterpolatedFlyoverState,
      environment?: FlyoverEnvironmentState
    ) => {
      if (cancelled || recorder.state !== "recording") return
      try {
        const crop = drawCoverCanvas(ctx, mapCanvas, outW, outH)
        if (environment) {
          drawFlyoverEnvironmentOverlay(
            ctx,
            outW,
            outH,
            environment,
            performance.now()
          )
        }
        drawProjectedMarkers(
          ctx,
          outW,
          outH,
          crop,
          state,
          markerOptions,
          revealedAtMap
        )
        drawHudOverlay(
          ctx,
          outW,
          outH,
          aspectRatio,
          state,
          labels,
          logoImg,
          environment
        )
      } catch {
        // Ignore transient draw errors mid-stream
      }
    },
    finish: async () => {
      if (recorder.state !== "inactive") {
        recorder.stop()
      }
      return stopPromise
    },
    cancel: () => {
      cancelled = true
      if (recorder.state !== "inactive") {
        recorder.stop()
      } else {
        stream.getTracks().forEach((track) => track.stop())
      }
    },
  }
}

export function triggerVideoDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
