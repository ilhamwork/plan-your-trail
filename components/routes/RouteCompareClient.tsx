"use client"

import { useState, useMemo } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowLeftRight, PlusCircle } from "lucide-react"
import type { Route } from "@/lib/db/schema"
import type { RouteStats, TrackPoint } from "@/lib/types"
import { useI18n } from "@/lib/i18n/context"

interface RouteCompareClientProps {
  routes: Route[]
}

interface ParsedRouteMetrics {
  stats: RouteStats
  trackPoints: TrackPoint[]
  distanceKm: number
  kmEffort: number
  gainPerKm: number
}

function extractMetrics(route: Route): ParsedRouteMetrics {
  const metrics = route.metrics as { stats?: RouteStats } | null
  const stats: RouteStats = metrics?.stats ?? {
    totalDistance: 0,
    elevationGain: 0,
    elevationLoss: 0,
    highestPoint: 0,
    lowestPoint: 0,
    waypointCount: 0,
  }
  const trackPoints = (route.trackSimplified as TrackPoint[]) || []
  const distanceKm = stats.totalDistance / 1000
  const kmEffort = distanceKm + stats.elevationGain * 0.01
  const gainPerKm = distanceKm > 0 ? stats.elevationGain / distanceKm : 0

  return { stats, trackPoints, distanceKm, kmEffort, gainPerKm }
}

function MiniElevationProfile({
  trackPoints,
  color,
}: {
  trackPoints: TrackPoint[]
  color: string
}) {
  const pathD = useMemo(() => {
    if (trackPoints.length < 2) return ""
    const width = 320
    const height = 84
    const pad = 6
    const totalDist = trackPoints[trackPoints.length - 1].distance || 1
    let minE = Infinity
    let maxE = -Infinity
    for (const p of trackPoints) {
      if (p.ele < minE) minE = p.ele
      if (p.ele > maxE) maxE = p.ele
    }
    const range = Math.max(10, maxE - minE)
    const step = Math.max(1, Math.floor(trackPoints.length / 100))
    const sampled = trackPoints.filter(
      (_, i) => i % step === 0 || i === trackPoints.length - 1
    )
    const coords = sampled.map((p) => {
      const x = pad + (p.distance / totalDist) * (width - pad * 2)
      const y = height - pad - ((p.ele - minE) / range) * (height - pad * 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    return `M ${coords.join(" L ")}`
  }, [trackPoints])

  if (!pathD) return null

  return (
    <svg viewBox="0 0 320 84" className="h-20 w-full" aria-hidden="true">
      <path d={pathD} fill="none" stroke={color} strokeWidth="2.2" />
    </svg>
  )
}

export function RouteCompareClient({ routes }: RouteCompareClientProps) {
  const { t } = useI18n()
  const [routeAId, setRouteAId] = useState<string>(routes[0]?.id ?? "")
  const [routeBId, setRouteBId] = useState<string>(routes[1]?.id ?? "")

  const routeA = useMemo(
    () => routes.find((r) => r.id === routeAId) ?? null,
    [routes, routeAId]
  )
  const routeB = useMemo(
    () => routes.find((r) => r.id === routeBId) ?? null,
    [routes, routeBId]
  )

  const metricsA = useMemo(() => (routeA ? extractMetrics(routeA) : null), [routeA])
  const metricsB = useMemo(() => (routeB ? extractMetrics(routeB) : null), [routeB])

  if (routes.length < 2) {
    return (
      <div className="rounded-3xl border border-[#E5E7EB] bg-white px-6 py-14 text-center shadow-2xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF6F1] text-[#1B4332]">
          <ArrowLeftRight className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-xl font-bold text-[#111827]">
          {t("compare.needTwoTitle")}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#4B5563]">
          {t("compare.needTwoDesc")}
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1B4332] px-6 text-sm font-semibold text-white transition hover:bg-[#143326]"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>{t("routes.uploadNew")}</span>
        </Link>
      </div>
    )
  }

  const rows =
    metricsA && metricsB
      ? [
          {
            label: t("compare.metricDistance"),
            valA: `${metricsA.distanceKm.toFixed(1)} km`,
            valB: `${metricsB.distanceKm.toFixed(1)} km`,
            diff: metricsB.distanceKm - metricsA.distanceKm,
            unit: "km",
            decimals: 1,
          },
          {
            label: t("compare.metricGain"),
            valA: `+${Math.round(metricsA.stats.elevationGain)} m`,
            valB: `+${Math.round(metricsB.stats.elevationGain)} m`,
            diff: metricsB.stats.elevationGain - metricsA.stats.elevationGain,
            unit: "m",
            decimals: 0,
          },
          {
            label: t("compare.metricLoss"),
            valA: `-${Math.round(metricsA.stats.elevationLoss)} m`,
            valB: `-${Math.round(metricsB.stats.elevationLoss)} m`,
            diff: metricsB.stats.elevationLoss - metricsA.stats.elevationLoss,
            unit: "m",
            decimals: 0,
          },
          {
            label: t("compare.metricKmEffort"),
            valA: `${metricsA.kmEffort.toFixed(1)} km`,
            valB: `${metricsB.kmEffort.toFixed(1)} km`,
            diff: metricsB.kmEffort - metricsA.kmEffort,
            unit: "km",
            decimals: 1,
          },
          {
            label: t("compare.metricGainPerKm"),
            valA: `${Math.round(metricsA.gainPerKm)} m/km`,
            valB: `${Math.round(metricsB.gainPerKm)} m/km`,
            diff: metricsB.gainPerKm - metricsA.gainPerKm,
            unit: "m/km",
            decimals: 0,
          },
          {
            label: t("compare.metricPeak"),
            valA: `${Math.round(metricsA.stats.highestPoint)} m`,
            valB: `${Math.round(metricsB.stats.highestPoint)} m`,
            diff: metricsB.stats.highestPoint - metricsA.stats.highestPoint,
            unit: "m",
            decimals: 0,
          },
          {
            label: t("compare.metricLowest"),
            valA: `${Math.round(metricsA.stats.lowestPoint)} m`,
            valB: `${Math.round(metricsB.stats.lowestPoint)} m`,
            diff: metricsB.stats.lowestPoint - metricsA.stats.lowestPoint,
            unit: "m",
            decimals: 0,
          },
        ]
      : []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/routes"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("compare.backToRoutes")}</span>
          </Link>
          <h1 className="heading-1 mt-1 text-2xl font-bold text-[#111827] sm:text-3xl">
            {t("compare.title")}
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">{t("compare.subtitle")}</p>
        </div>
      </div>

      {/* Route Selectors */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-2xs">
          <label
            htmlFor="compare-route-a"
            className="mb-1.5 block text-xs font-bold text-[#1B4332] uppercase"
          >
            {t("compare.routeALabel")}
          </label>
          <select
            id="compare-route-a"
            value={routeAId}
            onChange={(e) => setRouteAId(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-[#D1D5DB] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#1B4332] focus:outline-none"
          >
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {metricsA && (
            <div className="mt-3 rounded-xl bg-[#FAF6F1] p-2">
              <MiniElevationProfile
                trackPoints={metricsA.trackPoints}
                color="#1B4332"
              />
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-2xs">
          <label
            htmlFor="compare-route-b"
            className="mb-1.5 block text-xs font-bold text-[#E76F51] uppercase"
          >
            {t("compare.routeBLabel")}
          </label>
          <select
            id="compare-route-b"
            value={routeBId}
            onChange={(e) => setRouteBId(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-[#D1D5DB] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#1B4332] focus:outline-none"
          >
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {metricsB && (
            <div className="mt-3 rounded-xl bg-[#FAF6F1] p-2">
              <MiniElevationProfile
                trackPoints={metricsB.trackPoints}
                color="#E76F51"
              />
            </div>
          )}
        </div>
      </div>

      {/* Head-to-Head Metrics Table */}
      {routeA && routeB && rows.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E5E7EB] bg-[#FAF6F1] text-xs font-bold text-[#4B5563]">
              <tr>
                <th className="px-4 py-3">{t("compare.colMetric")}</th>
                <th className="px-4 py-3 text-[#1B4332]">{routeA.name}</th>
                <th className="px-4 py-3 text-[#E76F51]">{routeB.name}</th>
                <th className="px-4 py-3">{t("compare.colDiff")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
              {rows.map((row) => {
                const formattedDiff = `${row.diff > 0 ? "+" : ""}${row.diff.toFixed(row.decimals)} ${row.unit}`
                return (
                  <tr key={row.label}>
                    <td className="px-4 py-3 font-medium text-[#374151]">
                      {row.label}
                    </td>
                    <td className="px-4 py-3 font-bold text-[#111827]">
                      {row.valA}
                    </td>
                    <td className="px-4 py-3 font-bold text-[#111827]">
                      {row.valB}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#4B5563]">
                      {Math.abs(row.diff) < 0.05 ? "—" : formattedDiff}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
