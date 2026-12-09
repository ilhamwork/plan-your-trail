import type { WaypointIconType } from "@/lib/types"

function getInnerGlyphSvg(icon: WaypointIconType): string {
  switch (icon) {
    case "flag":
      return `<path d="M9.5 14V6.5h4.8l-.9 2.1.9 2.1H9.5" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    case "water":
      return `<path d="M12 6.2s3.2 3.3 3.2 5.3a3.2 3.2 0 1 1-6.4 0c0-2 3.2-5.3 3.2-5.3z" fill="white" stroke="none"/>`
    case "food":
      return `<path d="M9.5 6.5v3.5m0 0v4m-1.5-7.5v3m3-3v3m3.5-3v7.5m0-7.5c1.1 0 1.5 1 1.5 2.5s-.4 2-1.5 2" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`
    case "camp":
      return `<path d="M7.5 14L12 6.8 16.5 14zm3.2 0l1.3-2.3 1.3 2.3z" fill="white" stroke="none"/>`
    case "summit":
      return `<path d="M7 14l3.5-5.8 2 3 1.5-2.1L17 14z" fill="white" stroke="none"/>`
    case "alert":
      return `<path d="M12 6.6v4.4m0 2.4h.01" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round"/>`
    case "medical":
      return `<path d="M12 7v6m-3-3h6" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round"/>`
    case "pin":
    default:
      return `<circle cx="12" cy="10" r="3" fill="white"/>`
  }
}

export function createMarkerSvg3D(
  color: string,
  size: number,
  icon: WaypointIconType = "pin"
): string {
  const glyph = getInnerGlyphSvg(icon)
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.3))">
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 15.014 4 10a8 8 0 0 1 16 0"/>
      ${glyph}
    </svg>
  `
}

/**
 * Draws the exact same 3D pin + icon glyph onto a 2D Canvas for Flyover video export.
 * `(x, y)` is the bottom-center tip of the pin.
 */
export function drawMarkerPinCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  size: number,
  icon: WaypointIconType = "pin"
): void {
  const s = size / 24
  ctx.save()
  ctx.translate(x - 12 * s, y - 22 * s)
  ctx.scale(s, s)

  // Outer pin silhouette
  ctx.beginPath()
  ctx.arc(12, 10, 8, Math.PI, 0, false)
  ctx.bezierCurveTo(20, 15, 14.5, 20.2, 12.6, 21.8)
  ctx.quadraticCurveTo(12, 22.3, 11.4, 21.8)
  ctx.bezierCurveTo(9.5, 20.2, 4, 15, 4, 10)
  ctx.closePath()

  ctx.fillStyle = color
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = "#FFFFFF"
  ctx.stroke()

  // Inner white glyph matching createMarkerSvg3D
  ctx.fillStyle = "#FFFFFF"
  ctx.strokeStyle = "#FFFFFF"
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  switch (icon) {
    case "flag": {
      ctx.lineWidth = 1.8
      ctx.beginPath()
      ctx.moveTo(9.5, 14)
      ctx.lineTo(9.5, 6.5)
      ctx.lineTo(14.3, 6.5)
      ctx.lineTo(13.4, 8.6)
      ctx.lineTo(14.3, 10.7)
      ctx.lineTo(9.5, 10.7)
      ctx.stroke()
      break
    }
    case "water": {
      ctx.beginPath()
      ctx.moveTo(12, 6.2)
      ctx.quadraticCurveTo(15.2, 9.5, 15.2, 11.5)
      ctx.arc(12, 11.5, 3.2, 0, Math.PI, false)
      ctx.quadraticCurveTo(8.8, 9.5, 12, 6.2)
      ctx.closePath()
      ctx.fill()
      break
    }
    case "food": {
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(9.5, 6.5)
      ctx.lineTo(9.5, 14)
      ctx.moveTo(8, 6.5)
      ctx.lineTo(8, 9.5)
      ctx.moveTo(11, 6.5)
      ctx.lineTo(11, 9.5)
      ctx.moveTo(14.5, 6.5)
      ctx.lineTo(14.5, 14)
      ctx.stroke()
      break
    }
    case "camp": {
      ctx.beginPath()
      ctx.moveTo(7.5, 14)
      ctx.lineTo(12, 6.8)
      ctx.lineTo(16.5, 14)
      ctx.closePath()
      ctx.fill()
      break
    }
    case "summit": {
      ctx.beginPath()
      ctx.moveTo(7, 14)
      ctx.lineTo(10.5, 8.2)
      ctx.lineTo(12.5, 11.2)
      ctx.lineTo(14, 9.1)
      ctx.lineTo(17, 14)
      ctx.closePath()
      ctx.fill()
      break
    }
    case "alert": {
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(12, 6.6)
      ctx.lineTo(12, 11)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(12, 13.4, 1.1, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case "medical": {
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(12, 7)
      ctx.lineTo(12, 13)
      ctx.moveTo(9, 10)
      ctx.lineTo(15, 10)
      ctx.stroke()
      break
    }
    case "pin":
    default: {
      ctx.beginPath()
      ctx.arc(12, 10, 3, 0, Math.PI * 2)
      ctx.fill()
      break
    }
  }

  ctx.restore()
}
