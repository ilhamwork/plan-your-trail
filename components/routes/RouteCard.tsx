"use client"

import { useMemo } from "react"
import Link from "next/link"
import { ArrowDownToLine, Trash2 } from "lucide-react"
import type { Route } from "@/lib/db/schema"
import type { TrackPoint } from "@/lib/types"
import { useI18n } from "@/lib/i18n/context"

interface RouteCardProps {
  route: Route
  onDelete: (route: Route) => void
}

export function RouteCard({ route, onDelete }: RouteCardProps) {
  const { t, locale } = useI18n()
  const dateLocale = locale === "id" ? "id-ID" : "en-US"
  const metrics = route.metrics as {
    stats?: {
      totalDistance?: number
      elevationGain?: number
      elevationLoss?: number
      highestPoint?: number
    }
    raceDate?: string
    runnerName?: string
  }

  const totalDist = metrics?.stats?.totalDistance || 0
  const distanceKm = (totalDist / 1000).toFixed(2)

  const elevationGainM = metrics?.stats?.elevationGain
    ? Math.round(metrics.stats.elevationGain)
    : 0

  const kmEffort = (totalDist / 1000 + elevationGainM * 0.01).toFixed(1)

  let formattedDate = ""
  if (metrics?.raceDate) {
    try {
      const d = new Date(metrics.raceDate)
      if (!isNaN(d.getTime())) {
        formattedDate = new Intl.DateTimeFormat(dateLocale, {
          day: "numeric",
          month: "short",
          year: "numeric",
        }).format(d)
      } else {
        formattedDate = metrics.raceDate
      }
    } catch {
      formattedDate = metrics.raceDate
    }
  } else if (route.createdAt) {
    formattedDate = new Intl.DateTimeFormat(dateLocale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(route.createdAt))
  }

  // Build 2D GPS Trail Route Map projection
  const mapData = useMemo(() => {
    const pts = (route.trackSimplified as TrackPoint[] | null) || []
    if (pts.length < 2) return null

    let minLat = Infinity
    let maxLat = -Infinity
    let minLon = Infinity
    let maxLon = -Infinity

    for (const p of pts) {
      if (p.lat < minLat) minLat = p.lat
      if (p.lat > maxLat) maxLat = p.lat
      if (p.lon < minLon) minLon = p.lon
      if (p.lon > maxLon) maxLon = p.lon
    }

    const midLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180)
    const cosLat = Math.cos(midLatRad)

    const spanX = Math.max((maxLon - minLon) * cosLat, 0.00001)
    const spanY = Math.max(maxLat - minLat, 0.00001)

    const width = 360
    const height = 260
    const pad = 28
    const usableW = width - pad * 2
    const usableH = height - pad * 2

    const scale = Math.min(usableW / spanX, usableH / spanY)
    const offsetX = pad + (usableW - spanX * scale) / 2
    const offsetY = pad + (usableH - spanY * scale) / 2

    const coords = pts.map((p) => {
      const x = offsetX + (p.lon - minLon) * cosLat * scale
      // Invert Y so north is top
      const y = offsetY + (maxLat - p.lat) * scale
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) }
    })

    const path = `M ${coords.map((c) => `${c.x},${c.y}`).join(" L ")}`
    const startPoint = coords[0]
    const endPoint = coords[coords.length - 1]

    return { path, startPoint, endPoint }
  }, [route.trackSimplified])

  return (
    <article className="group relative">
      <div>
        {/* 1. AllTrails-Style 2D Topo Map Route Preview (Unboxed, directly in feed) */}
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#E8EDE6] shadow-[0_2px_8px_rgba(0,0,0,0.04)] dark:bg-[#16231D]">
          <Link
            href={`/routes/${route.id}`}
            className="block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={t("routes.cardOpenAria", { name: route.name })}
          >
            {mapData ? (
              <svg
                viewBox="0 0 360 260"
                preserveAspectRatio="xMidYMid meet"
                aria-hidden="true"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              >
                <defs>
                  {/* Soft alpine topographic hill terrain */}
                  <linearGradient
                    id={`terrain-${route.id}`}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#DFE7DC" />
                    <stop offset="45%" stopColor="#E9EFE7" />
                    <stop offset="100%" stopColor="#D5DFD1" />
                  </linearGradient>
                  <linearGradient
                    id={`terrain-dark-${route.id}`}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#15221C" />
                    <stop offset="45%" stopColor="#1B2B24" />
                    <stop offset="100%" stopColor="#121D18" />
                  </linearGradient>

                  {/* Topographic organic contour curves */}
                  <pattern
                    id={`topo-${route.id}`}
                    width="120"
                    height="120"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 0 30 Q 30 10 60 30 T 120 30 M 0 60 Q 30 40 60 60 T 120 60 M 0 90 Q 30 70 60 90 T 120 90"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeOpacity="0.45"
                    />
                    <ellipse
                      cx="60"
                      cy="60"
                      rx="35"
                      ry="22"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeOpacity="0.35"
                    />
                  </pattern>
                </defs>

                {/* Base terrain */}
                <rect width="360" height="260" fill={`url(#terrain-${route.id})`} className="dark:hidden" />
                <rect width="360" height="260" fill={`url(#terrain-dark-${route.id})`} className="hidden dark:block" />
                <g className="text-[#CBD7C8] dark:text-[#2D4439]">
                  <rect width="360" height="260" fill={`url(#topo-${route.id})`} />
                </g>

                {/* Trail line shadow casing */}
                <path
                  d={mapData.path}
                  fill="none"
                  stroke="rgba(15, 60, 30, 0.22)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Vibrant trail route line */}
                <path
                  d={mapData.path}
                  fill="none"
                  stroke="#22C55E"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Start Point Marker (Black dot with white ring like reference) */}
                {mapData.startPoint && (
                  <circle
                    cx={mapData.startPoint.x}
                    cy={mapData.startPoint.y}
                    r="5"
                    fill="#111827"
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                )}
              </svg>
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#1B4332] text-xs font-semibold text-white/80">
                {t("routes.cardMapPlaceholder")}
              </div>
            )}
          </Link>
        </div>

        {/* 2. Route Name & Date */}
        <div className="mt-3">
          <Link
            href={`/routes/${route.id}`}
            className="block text-lg sm:text-xl font-bold tracking-tight text-foreground transition hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="line-clamp-1">{route.name}</span>
          </Link>

          {formattedDate && (
            <p className="mt-0.5 text-xs sm:text-sm font-medium text-muted-foreground">
              {formattedDate}
            </p>
          )}
        </div>
      </div>

      {/* 3. Stats Row & Action Buttons (Jarak | Elev. Gain | KM Effort + Download & Delete) */}
      <div className="mt-2.5 flex items-center justify-between">
        <div className="flex items-center gap-5 sm:gap-7">
          {/* Jarak */}
          <div>
            <span className="block text-[11px] sm:text-xs text-muted-foreground">
              {t("routes.cardDistance")}
            </span>
            <span className="mt-0.5 block text-xs sm:text-sm font-bold text-foreground tabular-nums whitespace-nowrap">
              {distanceKm} km
            </span>
          </div>

          {/* Elevasi Gain */}
          <div>
            <span className="block text-[11px] sm:text-xs text-muted-foreground">
              {t("routes.cardElevGain")}
            </span>
            <span className="mt-0.5 block text-xs sm:text-sm font-bold text-foreground tabular-nums whitespace-nowrap">
              +{elevationGainM.toLocaleString(dateLocale)} m
            </span>
          </div>

          {/* KM Effort */}
          <div>
            <span className="block text-[11px] sm:text-xs text-muted-foreground">
              {t("routes.cardKmEffort")}
            </span>
            <span className="mt-0.5 block text-xs sm:text-sm font-bold text-foreground tabular-nums whitespace-nowrap">
              {kmEffort} km
            </span>
          </div>
        </div>

        {/* Action Buttons: Circular Outline Download & Delete */}
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={`/api/routes/${route.id}/gpx`}
            download
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:border-primary hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            title={t("routes.cardDownloadAria")}
            aria-label={t("routes.cardDownloadAria")}
          >
            <ArrowDownToLine className="h-4 w-4" />
          </a>

          <button
            type="button"
            onClick={() => onDelete(route)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-red-200 text-[#B91C1C] transition hover:border-red-300 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B91C1C] dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/50"
            title={t("routes.cardDeleteAria")}
            aria-label={t("routes.cardDeleteAria")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  )
}
