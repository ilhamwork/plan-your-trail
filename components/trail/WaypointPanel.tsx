"use client"

import { memo, useState, useMemo } from "react"
import Link from "next/link"
import {
  Plus,
  MapPin,
  Trash2,
  AlertCircle,
  Pencil,
  X,
  Check,
  Download,
  Lock,
  Clock,
} from "lucide-react"
import type { Waypoint, TrackPoint } from "@/lib/types"
import { downloadGPX } from "@/lib/gpx-export"
import { formatKm, formatKmLabel } from "@/lib/format"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"
import { ProFeatureLock } from "./ProFeatureLock"

interface WaypointPanelProps {
  totalDistanceKm: number
  waypoints: Waypoint[]
  trackPoints: TrackPoint[]
  fileName?: string
  hideDownload?: boolean
  onAdd: (name: string, distanceKm: number) => void
  onEdit: (id: string, name: string, distanceKm: number) => void
  onRemove: (id: string) => void
}

export const WaypointPanel = memo(function WaypointPanel({
  totalDistanceKm,
  waypoints,
  trackPoints,
  fileName,
  hideDownload = false,
  onAdd,
  onEdit,
  onRemove,
}: WaypointPanelProps) {
  const { can, limits, user } = useEntitlements()
  const { t } = useI18n()
  const canManageWaypoints = can("waypoint_management")
  const canDownloadGpx = can("download_gpx")

  const [name, setName] = useState("")
  const [distanceStr, setDistanceStr] = useState("")
  const [error, setError] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)

  const isPro = user?.plan === "pro"
  const maxCustom = limits.maxCustomWaypoints

  // Count only custom waypoints added by the user (explicitly isFromGpx === false)
  const customWaypointsCount = useMemo(
    () => waypoints.filter((wp) => wp.isFromGpx === false).length,
    [waypoints]
  )

  const isLimitReached =
    !isPro && maxCustom !== null && customWaypointsCount >= maxCustom

  const routeName = fileName
    ? fileName.replace(/\.gpx$/i, "")
    : "route"

  const handleDownload = () => {
    if (!canDownloadGpx) {
      trackEvent("register_clicked", {
        source: "waypoint_download",
        feature: "download_gpx",
      })
      window.location.href = "/register"
      return
    }

    setIsDownloading(true)
    try {
      downloadGPX(trackPoints, waypoints, routeName)
      trackEvent("gpx_downloaded", { source: "waypoint_panel" })
    } finally {
      setIsDownloading(false)
    }
  }

  // Populate inputs when entering edit mode
  const handleStartEdit = (wp: Waypoint) => {
    if (!canManageWaypoints || !wp.id) return
    setError("")
    setEditingId(wp.id)
    setName(wp.name)
    setDistanceStr(formatKm(wp.distance, 2))
  }

  const handleCancelEdit = () => {
    setEditingId(null)
    setName("")
    setDistanceStr("")
    setError("")
  }

  const handleSubmit = () => {
    if (!canManageWaypoints) return

    // Prevent adding new waypoints if limit is reached
    if (!editingId && isLimitReached) {
      setError(
        t("waypointPanel.limitError", { max: maxCustom ?? 3 })
      )
      return
    }

    setError("")
    const trimmedName = name.trim()
    const cleanDist = distanceStr.trim().replace(",", ".")
    const km = parseFloat(cleanDist)

    if (!trimmedName) {
      setError(t("waypointPanel.nameRequiredError"))
      return
    }
    if (isNaN(km) || km < 0) {
      setError(t("waypointPanel.distanceInvalidError"))
      return
    }
    if (km > totalDistanceKm) {
      setError(
        t("waypointPanel.distanceExceedsError", {
          total: totalDistanceKm.toFixed(1),
        })
      )
      return
    }

    // Check for duplicate distance (within 0.05 km of a *different* waypoint)
    const duplicate = waypoints.find(
      (wp) => wp.id !== editingId && Math.abs(wp.distance / 1000 - km) < 0.05
    )
    if (duplicate) {
      setError(
        t("waypointPanel.duplicateDistanceError", { km: km.toFixed(2) })
      )
      return
    }

    if (editingId) {
      onEdit(editingId, trimmedName, km)
      trackEvent("waypoint_edited", { source: "waypoint_panel" })
      setEditingId(null)
    } else {
      onAdd(trimmedName, km)
      trackEvent("waypoint_added", { source: "waypoint_panel" })
    }

    setName("")
    setDistanceStr("")
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSubmit()
    if (e.key === "Escape" && editingId) handleCancelEdit()
  }

  // Sort waypoints by distance
  const sorted = [...waypoints].sort((a, b) => a.distance - b.distance)

  return (
    <section aria-label={t("waypointPanel.sectionAria")}>
      {canManageWaypoints ? (
        <>
          {/* Header */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-bold tracking-tight text-foreground">
                {editingId ? t("waypointPanel.editTitle") : t("waypointPanel.title")}
              </h3>
              {isPro ? (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
                  {t("waypointPanel.proBadge")}
                </span>
              ) : (
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">
                  {t("waypointPanel.freeBadge", {
                    used: customWaypointsCount,
                    max: maxCustom ?? 3,
                  })}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              {editingId
                ? t("waypointPanel.editSubtitle")
                : t("waypointPanel.subtitle")}
            </p>
          </div>

          {canManageWaypoints && !hideDownload && (
            <div className="mt-4">
              <button
                type="button"
                onClick={handleDownload}
                disabled={isDownloading || trackPoints.length === 0}
                title={
                  canDownloadGpx
                    ? t("waypointPanel.downloadTitle")
                    : t("waypointPanel.downloadLockedTitle")
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isDownloading ? (
                  <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/20 border-t-current" />
                ) : !canDownloadGpx ? (
                  <Lock className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{t("waypointPanel.downloadGpx")}</span>
              </button>
            </div>
          )}

          {/* Input row */}
          <div className="mt-4 pb-2">
            {/* Limit Reached Banner for Free Users */}
            {isLimitReached && !editingId && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs dark:border-amber-800/60 dark:bg-amber-950/50">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                    <span>
                      {t("waypointPanel.limitReached", { max: maxCustom ?? 3 })}
                    </span>
                  </div>
                  <Link
                    href="/pricing"
                    className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
                  >
                    <span>{t("pricing.upgradeCtaShort")}</span>
                  </Link>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setError("")
                }}
                onKeyDown={handleKeyDown}
                disabled={isLimitReached && !editingId}
                aria-label={t("waypointPanel.nameAria")}
                placeholder={
                  isLimitReached && !editingId
                    ? t("waypointPanel.namePlaceholderLimit", {
                        max: maxCustom ?? 3,
                      })
                    : t("waypointPanel.namePlaceholder")
                }
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3.5 py-2 text-sm text-foreground placeholder-muted-foreground transition focus:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              />
              <div className="relative w-28 shrink-0">
                <input
                  type="text"
                  inputMode="decimal"
                  value={distanceStr}
                  onChange={(e) => {
                    setDistanceStr(e.target.value)
                    setError("")
                  }}
                  onKeyDown={handleKeyDown}
                  disabled={isLimitReached && !editingId}
                  aria-label={t("waypointPanel.distanceAria")}
                  placeholder="0.0"
                  className="min-h-11 w-full rounded-xl border border-input bg-card px-3 py-2 pr-8 text-sm font-medium text-foreground tabular-nums placeholder-muted-foreground transition focus:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
                />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                  km
                </span>
              </div>

              <div className="flex gap-1.5">
                {editingId ? (
                  <>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 active:scale-95"
                      title={t("waypointPanel.saveTitle")}
                      aria-label={t("waypointPanel.saveBtnAria")}
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95"
                      title={t("waypointPanel.cancelTitle")}
                      aria-label={t("waypointPanel.cancelBtnAria")}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isLimitReached}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                    title={
                      isLimitReached
                        ? t("waypointPanel.addTitleLimit", {
                            max: maxCustom ?? 3,
                          })
                        : t("waypointPanel.addTitle")
                    }
                    aria-label={t("waypointPanel.addBtnAria")}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-medium text-destructive">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            )}
          </div>
        </>
      ) : (
        <ProFeatureLock
          feature="waypoint_management"
          title={t("waypoints.lockedTitle")}
          description={t("authWall.waypointDesc")}
          source="waypoint_panel_gated"
          badgeText=""
          icon={MapPin}
          variant="inline"
          hideCta
          previewSlot={
            <div aria-hidden="true" className="mt-3.5 space-y-2.5">
              {/* Mini input row matching real WaypointPanel */}
              <div className="flex items-center gap-1.5">
                <div className="flex min-h-8 flex-1 items-center rounded-lg border border-border bg-secondary/50 px-2.5 text-[11px] text-muted-foreground">
                  {t("waypointPanel.namePlaceholder")}
                </div>
                <div className="flex min-h-8 w-16 shrink-0 items-center justify-between rounded-lg border border-border bg-secondary/50 px-2 text-[11px] font-medium text-muted-foreground tabular-nums">
                  <span>0.0</span>
                  <span className="text-[10px]">km</span>
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/85 text-primary-foreground">
                  <Plus className="h-3.5 w-3.5" />
                </div>
              </div>

              {/* Mini waypoint list matching real divide-y rows */}
              <div className="divide-y divide-border rounded-xl border border-border bg-secondary/50 px-3">
                <div className="flex items-center justify-between gap-2 py-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-foreground" />
                    <span className="truncate text-xs text-foreground">
                      {t("waypointPanel.previewWater")}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-foreground tabular-nums">
                    8.5 km
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-foreground" />
                    <span className="truncate text-xs text-foreground">
                      {t("waypointPanel.previewCheckpoint")}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-700/60">
                      <Clock className="h-2.5 w-2.5 text-amber-700 dark:text-amber-400" />
                      COP
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-xs font-bold text-foreground tabular-nums">
                      16.2 km
                    </span>
                    <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      {t("authWall.exampleBadge")}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          }
        />
      )}

      {/* Single-row Waypoint List */}
      {(canManageWaypoints || sorted.length > 0) && (
        <div className="mt-4 divide-y divide-border">
          {sorted.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              {t("waypointPanel.emptyState")}
            </p>
          ) : (
            sorted.map((wp) => (
              <div
                key={wp.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <MapPin
                      className="h-4 w-4 shrink-0 text-foreground stroke-[1.75]"
                      aria-hidden="true"
                    />
                    <span className="truncate text-[15px] font-normal text-foreground">
                      {wp.name}
                    </span>
                    {wp.isFromGpx && (
                      <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-semibold text-primary">
                        GPX
                      </span>
                    )}
                    {wp.isCop !== false && (wp.isCop || wp.cutoffTime) && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 ring-1 ring-amber-200 tabular-nums dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-700/60">
                        <Clock className="h-3 w-3 text-amber-700 dark:text-amber-400" />
                        COP{wp.cutoffTime ? ` ${wp.cutoffTime}` : ""}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                  <span className="text-[15px] font-bold text-foreground">
                    {formatKmLabel(wp.distance)}
                  </span>

                  {canManageWaypoints && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(wp)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                        title={t("waypointPanel.editTitleAttr")}
                        aria-label={t("waypointPanel.editAria", { name: wp.name })}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => wp.id && onRemove(wp.id)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-destructive/15 hover:text-destructive focus-visible:outline-2 focus-visible:outline-destructive"
                        title={t("waypointPanel.deleteTitleAttr")}
                        aria-label={t("waypointPanel.deleteAria", { name: wp.name })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  )
})
