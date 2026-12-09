"use client"

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react"
import Link from "next/link"
import type {
  Segment,
  SegmentType,
  Waypoint,
  WaypointSegment,
  HighlightRange,
  TrackPoint,
} from "@/lib/types"
import {
  ChevronRight,
  ChevronDown,
  Info,
  MapPin,
  LogIn,
  Lock,
  X,
  Plus,
  Pencil,
  Trash2,
  Check,
  AlertCircle,
  Clock,
  Coffee,
  Moon,
  Flag,
  SlidersHorizontal,
} from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import { formatKm, formatKmLabel } from "@/lib/format"
import { useI18n } from "@/lib/i18n/context"
import { useEntitlements } from "@/lib/entitlements"
import { SEGMENT_PILL_CLASSES } from "@/lib/terrain-colors"
import { generateAllSegmentProTips, type SegmentProTip } from "@/lib/segment-tips"
import { trackEvent } from "@/lib/analytics/events"
import {
  formatDurationCompact,
  type CheckpointEstimate,
} from "@/lib/pace/cutoff"
import { CutoffStatusBadge } from "./CutoffStatusBadge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import {
  getHideSegmentProTipAction,
  setHideSegmentProTipAction,
} from "@/app/actions/preferences"

const GUEST_PRO_TIP_HIDE_STORAGE_KEY = "pyt_hide_segment_protip:guest"
const PRO_TIP_HIDE_EVENT = "pyt-protip-dismiss-change"

function subscribeGuestProTipDismiss(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(PRO_TIP_HIDE_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(PRO_TIP_HIDE_EVENT, callback)
  }
}

function getGuestProTipDismissedForever(): boolean {
  try {
    return localStorage.getItem(GUEST_PRO_TIP_HIDE_STORAGE_KEY) === "1"
  } catch {
    return false
  }
}

function dismissGuestProTipForever(): void {
  try {
    localStorage.setItem(GUEST_PRO_TIP_HIDE_STORAGE_KEY, "1")
    window.dispatchEvent(new Event(PRO_TIP_HIDE_EVENT))
  } catch {
    // ignore storage errors
  }
}

export type SegmentTabType = "waypoints" | "gradient"

interface SegmentListProps {
  segments: Segment[]
  waypointSegments: WaypointSegment[]
  trackPoints?: TrackPoint[]
  highlightRange?: HighlightRange | null
  activeTab?: SegmentTabType
  onSegmentClick?: (segment: Segment) => void
  onWaypointSegmentClick?: (segment: WaypointSegment) => void
  onTabChange?: (tab: SegmentTabType) => void
  // Unified waypoint management props (optional; omitted in read-only views)
  totalDistanceKm?: number
  waypoints?: Waypoint[]
  onAddWaypoint?: (name: string, distanceKm: number) => void
  onEditWaypoint?: (id: string, name: string, distanceKm: number) => void
  onRemoveWaypoint?: (id: string) => void
  // Pro COP / COT per-leg schedule props (optional)
  cutoffEstimates?: CheckpointEstimate[]
  onUpdateWaypointMeta?: (
    id: string,
    meta: { isCop?: boolean; cutoffTime?: string; stopMinutes?: number }
  ) => void
}

function validateWaypointInput(params: {
  name: string
  distanceStr: string
  totalDistanceKm: number
  waypoints: Waypoint[]
  editingId?: string | null
  t: (path: string, vars?: Record<string, string | number>) => string
}): { ok: true; name: string; km: number } | { ok: false; error: string } {
  const trimmedName = params.name.trim()
  const cleanDist = params.distanceStr.trim().replace(",", ".")
  const km = parseFloat(cleanDist)

  if (!trimmedName) {
    return { ok: false, error: params.t("waypointPanel.nameRequiredError") }
  }
  if (Number.isNaN(km) || km < 0) {
    return { ok: false, error: params.t("waypointPanel.distanceInvalidError") }
  }
  if (params.totalDistanceKm > 0 && km > params.totalDistanceKm) {
    return {
      ok: false,
      error: params.t("waypointPanel.distanceExceedsError", {
        total: params.totalDistanceKm.toFixed(1),
      }),
    }
  }
  const duplicate = params.waypoints.find(
    (wp) =>
      wp.id !== params.editingId && Math.abs(wp.distance / 1000 - km) < 0.05
  )
  if (duplicate) {
    return {
      ok: false,
      error: params.t("waypointPanel.duplicateDistanceError", {
        km: km.toFixed(2),
      }),
    }
  }
  return { ok: true, name: trimmedName, km }
}

export const SegmentList = memo(function SegmentList({
  segments,
  waypointSegments,
  trackPoints = [],
  highlightRange,
  activeTab,
  onSegmentClick,
  onWaypointSegmentClick,
  onTabChange,
  totalDistanceKm = 0,
  waypoints = [],
  onAddWaypoint,
  onEditWaypoint,
  onRemoveWaypoint,
  cutoffEstimates = [],
  onUpdateWaypointMeta,
}: SegmentListProps) {
  const { t, locale } = useI18n()
  const { user, can, limits } = useEntitlements()
  const hasProTips = can("segment_pro_tips")
  const canManageWaypoints = Boolean(onAddWaypoint && can("waypoint_management"))
  const hasCutoffAccess = can("cutoff_estimator")
  const isPro = user?.plan === "pro"
  const maxCustom = limits.maxCustomWaypoints

  const sortedWaypoints = useMemo(
    () => [...waypoints].sort((a, b) => a.distance - b.distance),
    [waypoints]
  )

  const customWaypointsCount = useMemo(
    () => waypoints.filter((wp) => wp.isFromGpx === false).length,
    [waypoints]
  )
  const isLimitReached =
    !isPro && maxCustom !== null && customWaypointsCount >= maxCustom

  const hasWaypoints = waypointSegments.length > 0
  const [selectedTab, setTab] = useState<SegmentTabType | null>(null)
  const rawTab = activeTab ?? selectedTab
  const tab: SegmentTabType =
    rawTab ?? (hasWaypoints ? "waypoints" : "gradient")

  const [localExpandedId, setLocalExpandedId] = useState<number | null>(null)
  const [showGradeGuide, setShowGradeGuide] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [addName, setAddName] = useState("")
  const [addDistanceStr, setAddDistanceStr] = useState("")
  const [addError, setAddError] = useState("")
  const [dismissedOnceScope, setDismissedOnceScope] = useState<string | null>(
    null
  )
  const [dbHiddenByUserId, setDbHiddenByUserId] = useState<
    Record<string, boolean>
  >({})
  const currentUserScope = user?.id ?? "guest"

  useEffect(() => {
    if (!user || hasProTips) return
    let cancelled = false
    getHideSegmentProTipAction().then((res) => {
      if (!cancelled && res.ok) {
        setDbHiddenByUserId((prev) => ({
          ...prev,
          [user.id]: res.data.hidden,
        }))
      }
    })
    return () => {
      cancelled = true
    }
  }, [user, hasProTips])

  const guestDismissedForever = useSyncExternalStore(
    subscribeGuestProTipDismiss,
    getGuestProTipDismissedForever,
    () => false
  )

  const handleDismissTipForever = useCallback(() => {
    if (!user) {
      dismissGuestProTipForever()
      return
    }
    setDbHiddenByUserId((prev) => ({
      ...prev,
      [user.id]: true,
    }))
    void setHideSegmentProTipAction(true)
  }, [user])

  const proTipDismissedOnce = dismissedOnceScope === currentUserScope
  const proTipDismissedForever = user
    ? dbHiddenByUserId[user.id] === true
    : guestDismissedForever
  const isProTipHidden =
    !hasProTips && (proTipDismissedOnce || proTipDismissedForever)

  const matchedWaypointSegment = highlightRange
    ? waypointSegments.find(
        (s) =>
          s.startIndex === highlightRange.startIndex &&
          s.endIndex === highlightRange.endIndex
      )
    : null

  const matchedGradientSegment = highlightRange
    ? segments.find(
        (s) =>
          s.startIndex === highlightRange.startIndex &&
          s.endIndex === highlightRange.endIndex
      )
    : null

  // If highlightRange points to a segment in the other tab, adjust tab during render (uncontrolled mode)
  const [prevHighlightRange, setPrevHighlightRange] = useState(highlightRange)
  if (highlightRange !== prevHighlightRange) {
    setPrevHighlightRange(highlightRange)
    if (highlightRange && activeTab === undefined) {
      if (
        tab === "waypoints" &&
        !matchedWaypointSegment &&
        matchedGradientSegment
      ) {
        setTab("gradient")
      } else if (
        tab === "gradient" &&
        !matchedGradientSegment &&
        matchedWaypointSegment
      ) {
        setTab("waypoints")
      }
    }
  }

  const activeMatchedSegment =
    tab === "waypoints"
      ? (matchedWaypointSegment ?? matchedGradientSegment)
      : (matchedGradientSegment ?? matchedWaypointSegment)

  const expandedId =
    highlightRange !== undefined
      ? (activeMatchedSegment?.id ?? null)
      : localExpandedId

  const tipLocale = locale === "en" ? "en" : "id"

  const waypointTips = useMemo(
    () => generateAllSegmentProTips(waypointSegments, trackPoints, tipLocale),
    [waypointSegments, trackPoints, tipLocale]
  )

  const gradientTips = useMemo(
    () => generateAllSegmentProTips(segments, trackPoints, tipLocale),
    [segments, trackPoints, tipLocale]
  )

  // Map active intermediate COP numbers (COP 1, COP 2, ...) sequentially
  const copNumberByWaypointId = useMemo(() => {
    const map = new Map<string, number>()
    let count = 0
    for (const est of cutoffEstimates) {
      if (!est.isFinish && est.isCop && est.waypointId) {
        count += 1
        map.set(est.waypointId, count)
      }
    }
    return map
  }, [cutoffEstimates])

  const estimateByWaypointId = useMemo(() => {
    const map = new Map<string, CheckpointEstimate>()
    for (const est of cutoffEstimates) {
      if (est.waypointId) map.set(est.waypointId, est)
    }
    return map
  }, [cutoffEstimates])

  const finishCutoffEstimate = useMemo(
    () => cutoffEstimates.find((est) => est.isFinish) ?? null,
    [cutoffEstimates]
  )

  const handleAddSubmit = () => {
    if (!onAddWaypoint || !canManageWaypoints) return
    if (isLimitReached) {
      setAddError(t("waypointPanel.limitError", { max: maxCustom ?? 3 }))
      return
    }
    const result = validateWaypointInput({
      name: addName,
      distanceStr: addDistanceStr,
      totalDistanceKm,
      waypoints,
      t,
    })
    if (!result.ok) {
      setAddError(result.error)
      return
    }
    onAddWaypoint(result.name, result.km)
    trackEvent("waypoint_added", { source: "segment_list" })
    setAddName("")
    setAddDistanceStr("")
    setAddError("")
    setShowAddForm(false)
  }

  const isAddFormVisible =
    canManageWaypoints && tab === "waypoints" && (showAddForm || !hasWaypoints)

  return (
    <section aria-label={t("segments.title")} className="py-1">
      {/* Editorial Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-bold tracking-tight text-foreground">
              {t("segments.title")}
            </h3>
            {canManageWaypoints && tab === "waypoints" && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  isPro
                    ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-secondary text-primary"
                }`}
              >
                {isPro
                  ? t("waypointPanel.proBadge")
                  : t("waypointPanel.freeBadge", {
                      used: customWaypointsCount,
                      max: maxCustom ?? 3,
                    })}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {tab === "waypoints"
                ? t("segments.subtitleWaypoints", {
                    count: waypointSegments.length,
                  })
                : t("segments.subtitleGradient", { count: segments.length })}
            </p>
            {tab === "gradient" && (
              <button
                type="button"
                aria-label={t("segments.gradeGuideToggleAria")}
                aria-expanded={showGradeGuide}
                onClick={() => setShowGradeGuide((prev) => !prev)}
                className="-my-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          {tab === "gradient" && showGradeGuide && (
            <p className="mt-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              {t("segments.gradeGuideText")}
            </p>
          )}
        </div>

        {/* Add Waypoint Toggle Button (when waypoints already exist) */}
        {canManageWaypoints && tab === "waypoints" && hasWaypoints && (
          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev)
              setAddError("")
            }}
            aria-expanded={showAddForm}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-2xs transition hover:border-primary hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {showAddForm ? (
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{t("segments.addWaypointBtn")}</span>
          </button>
        )}

        {/* Mode Switcher (AllTrails-style rounded pills) */}
        <div
          role="tablist"
          aria-label={t("segments.modeAria")}
          className="inline-flex w-full rounded-full border border-border bg-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "waypoints"}
            onClick={() => {
              if (tab !== "waypoints") {
                if (activeTab === undefined) setTab("waypoints")
                setLocalExpandedId(null)
                onTabChange?.("waypoints")
              }
            }}
            className={`min-h-8 w-full cursor-pointer rounded-full px-3.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              tab === "waypoints"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("segments.tabWaypoints")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "gradient"}
            onClick={() => {
              if (tab !== "gradient") {
                if (activeTab === undefined) setTab("gradient")
                setLocalExpandedId(null)
                onTabChange?.("gradient")
              }
            }}
            className={`min-h-8 w-full cursor-pointer rounded-full px-3.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              tab === "gradient"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("segments.tabGradient")}
          </button>
        </div>
      </div>

      {/* Collapsible Inline Add Waypoint Form */}
      {isAddFormVisible && (
        <div className="mt-3 rounded-xl border border-border bg-secondary/50 p-3">
          {isLimitReached && (
            <div className="mb-2.5 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/60 dark:bg-amber-950/50">
              <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <span>
                  {t("waypointPanel.limitReached", { max: maxCustom ?? 3 })}
                </span>
              </div>
              <Link
                href="/pricing"
                className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
              >
                {t("pricing.upgradeCtaShort")}
              </Link>
            </div>
          )}

          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <input
              type="text"
              value={addName}
              onChange={(e) => {
                setAddName(e.target.value)
                setAddError("")
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddSubmit()
                if (e.key === "Escape" && hasWaypoints) setShowAddForm(false)
              }}
              disabled={isLimitReached}
              aria-label={t("waypointPanel.nameAria")}
              placeholder={
                isLimitReached
                  ? t("waypointPanel.namePlaceholderLimit", {
                      max: maxCustom ?? 3,
                    })
                  : t("waypointPanel.namePlaceholder")
              }
              className="min-h-10 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 py-1.5 text-sm text-foreground placeholder-muted-foreground transition focus:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
            />
            <div className="relative w-28 shrink-0">
              <input
                type="text"
                inputMode="decimal"
                value={addDistanceStr}
                onChange={(e) => {
                  setAddDistanceStr(e.target.value)
                  setAddError("")
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddSubmit()
                  if (e.key === "Escape" && hasWaypoints) setShowAddForm(false)
                }}
                disabled={isLimitReached}
                aria-label={t("waypointPanel.distanceAria")}
                placeholder="0.0"
                className="min-h-10 w-full rounded-xl border border-input bg-card px-3 py-1.5 pr-8 text-sm font-medium text-foreground tabular-nums placeholder-muted-foreground transition focus:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                km
              </span>
            </div>
            <button
              type="button"
              onClick={handleAddSubmit}
              disabled={isLimitReached}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              title={
                isLimitReached
                  ? t("waypointPanel.addTitleLimit", { max: maxCustom ?? 3 })
                  : t("waypointPanel.addTitle")
              }
              aria-label={t("waypointPanel.addBtnAria")}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {addError && (
            <p
              role="alert"
              className="mt-2 flex items-center gap-1.5 text-xs font-medium text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{addError}</span>
            </p>
          )}
        </div>
      )}

      {/* Single-row segment list (flat without card box) */}
      <div className="mt-3 divide-y divide-border">
        {tab === "waypoints" ? (
          hasWaypoints ? (
            waypointSegments.map((seg, idx) => {
              const targetWaypoint =
                idx < sortedWaypoints.length ? sortedWaypoints[idx] : undefined
              const isFinishLeg = idx === waypointSegments.length - 1 && !targetWaypoint
              const cutoffEst = targetWaypoint?.id
                ? estimateByWaypointId.get(targetWaypoint.id)
                : isFinishLeg
                  ? finishCutoffEstimate
                  : undefined
              const copNumber = targetWaypoint?.id
                ? (copNumberByWaypointId.get(targetWaypoint.id) ?? null)
                : null

              return (
                <WaypointSegmentRow
                  key={seg.id}
                  segment={seg}
                  expanded={expandedId === seg.id}
                  tip={isProTipHidden ? undefined : waypointTips[idx]}
                  canViewTip={hasProTips || idx === 0}
                  isPreview={!hasProTips && idx === 0}
                  isAuthenticated={!!user}
                  canDismissTip={!hasProTips}
                  onDismissTipOnce={() =>
                    setDismissedOnceScope(currentUserScope)
                  }
                  onDismissTipForever={handleDismissTipForever}
                  onToggle={() =>
                    setLocalExpandedId(expandedId === seg.id ? null : seg.id)
                  }
                  onClick={() => onWaypointSegmentClick?.(seg)}
                  targetWaypoint={targetWaypoint}
                  waypoints={waypoints}
                  totalDistanceKm={totalDistanceKm}
                  canManageWaypoints={canManageWaypoints}
                  onEditWaypoint={onEditWaypoint}
                  onRemoveWaypoint={onRemoveWaypoint}
                  cutoffEstimate={cutoffEst}
                  copNumber={copNumber}
                  hasCutoffAccess={hasCutoffAccess}
                  onUpdateWaypointMeta={onUpdateWaypointMeta}
                />
              )
            })
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-secondary/50 px-5 py-7 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <MapPin className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-foreground">
                {t("segments.emptyWaypointsTitle")}
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                {user
                  ? t("segments.emptyWaypointsDescLoggedIn")
                  : t("segments.emptyWaypointsDescGuest")}
              </p>
              {!user && (
                <Link
                  href="/login"
                  className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("segments.emptyWaypointsLoginCta")}</span>
                </Link>
              )}
            </div>
          )
        ) : (
          segments.map((seg, idx) => (
            <GradientSegmentRow
              key={seg.id}
              segment={seg}
              expanded={expandedId === seg.id}
              tip={isProTipHidden ? undefined : gradientTips[idx]}
              canViewTip={hasProTips || idx === 0}
              isPreview={!hasProTips && idx === 0}
              isAuthenticated={!!user}
              canDismissTip={!hasProTips}
              onDismissTipOnce={() => setDismissedOnceScope(currentUserScope)}
              onDismissTipForever={handleDismissTipForever}
              onToggle={() =>
                setLocalExpandedId(expandedId === seg.id ? null : seg.id)
              }
              onClick={() => onSegmentClick?.(seg)}
            />
          ))
        )}
      </div>
    </section>
  )
})

function getLocalizedSegmentLabel(
  type: SegmentType,
  t: (path: string) => string
): string {
  switch (type) {
    case "climb":
      return t("segments.typeClimb")
    case "uphill":
      return t("segments.typeUphill")
    case "flat":
      return t("segments.typeFlat")
    case "downhill":
      return t("segments.typeDownhill")
    case "descent":
      return t("segments.typeDescent")
  }
}

function ProTipDismissMenu({
  onDismissOnce,
  onDismissForever,
  className = "",
}: {
  onDismissOnce: () => void
  onDismissForever: () => void
  className?: string
}) {
  const { t } = useI18n()

  return (
    <div className={className}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title={t("segments.proTipCloseAria")}
            aria-label={t("segments.proTipCloseAria")}
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/15 text-[#FAF6F1] shadow-xs transition hover:border-white/40 hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-48 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          <DropdownMenuItem
            onClick={onDismissOnce}
            className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium text-foreground focus:bg-muted focus:text-primary"
          >
            {t("segments.proTipCloseOnce")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={onDismissForever}
            className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium text-foreground focus:bg-muted focus:text-primary"
          >
            {t("segments.proTipDontShowAgain")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function SegmentProTipBox({
  tip,
  canViewTip,
  isPreview,
  isAuthenticated,
  canDismiss,
  onDismissOnce,
  onDismissForever,
}: {
  tip?: SegmentProTip
  canViewTip: boolean
  isPreview: boolean
  isAuthenticated: boolean
  canDismiss: boolean
  onDismissOnce: () => void
  onDismissForever: () => void
}) {
  const { t } = useI18n()

  if (!tip) return null

  if (!canViewTip) {
    return (
      <div className="relative mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/8 px-3.5 py-3 pr-11 text-[#FAF6F1]">
        {canDismiss && (
          <ProTipDismissMenu
            onDismissOnce={onDismissOnce}
            onDismissForever={onDismissForever}
            className="absolute top-2.5 right-2.5"
          />
        )}
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#FAF6F1]">
              {t("segments.proTipLockedTitle")}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#FAF6F1]/80">
              {t("segments.proTipLockedDesc")}
            </p>
          </div>
        </div>
        <Link
          href={isAuthenticated ? "/pricing" : "/register?returnTo=/pricing"}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-[#1B4332] transition hover:bg-amber-200"
        >
          <span>{t("segments.proTipLockedCta")}</span>
        </Link>
      </div>
    )
  }

  return (
    <div className="relative mx-4 mb-4 rounded-xl border border-white/15 bg-white/10 p-3.5 text-[#FAF6F1]">
      {canDismiss && (
        <ProTipDismissMenu
          onDismissOnce={onDismissOnce}
          onDismissForever={onDismissForever}
          className="absolute top-2.5 right-2.5"
        />
      )}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          canDismiss ? "pr-9" : ""
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold tracking-wide text-amber-200 uppercase">
            {t("segments.proTipBadge")}
          </span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold text-[#FAF6F1]">
            {tip.tagLabel}
          </span>
          {isPreview && (
            <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              {t("segments.proTipPreviewBadge")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[10px] font-medium text-[#FAF6F1]/75 tabular-nums">
          <span>
            {t("segments.proTipPeakGrade")}: {tip.peakGradeDisplay}
          </span>
          <span>·</span>
          <span>
            {t("segments.proTipMaxEle")}: {tip.maxElevation} m
          </span>
        </div>
      </div>

      <p className="mt-2 text-xs leading-snug font-bold text-white">
        {tip.headline}
      </p>
      <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[#FAF6F1]/90">
        {tip.bullets.map((b, i) => (
          <li key={i} className="flex items-start gap-1.5">
            <span
              aria-hidden="true"
              className="mt-1 h-1 w-1 shrink-0 rounded-full bg-amber-300"
            />
            <span>{b}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function WaypointSegmentRow({
  segment,
  expanded,
  tip,
  canViewTip,
  isPreview,
  isAuthenticated,
  canDismissTip,
  onDismissTipOnce,
  onDismissTipForever,
  onToggle,
  onClick,
  targetWaypoint,
  waypoints,
  totalDistanceKm,
  canManageWaypoints,
  onEditWaypoint,
  onRemoveWaypoint,
  cutoffEstimate,
  copNumber,
  hasCutoffAccess,
  onUpdateWaypointMeta,
}: {
  segment: WaypointSegment
  expanded: boolean
  tip?: SegmentProTip
  canViewTip: boolean
  isPreview: boolean
  isAuthenticated: boolean
  canDismissTip: boolean
  onDismissTipOnce: () => void
  onDismissTipForever: () => void
  onToggle: () => void
  onClick: () => void
  targetWaypoint?: Waypoint
  waypoints: Waypoint[]
  totalDistanceKm: number
  canManageWaypoints: boolean
  onEditWaypoint?: (id: string, name: string, distanceKm: number) => void
  onRemoveWaypoint?: (id: string) => void
  cutoffEstimate?: CheckpointEstimate | null
  copNumber: number | null
  hasCutoffAccess: boolean
  onUpdateWaypointMeta?: (
    id: string,
    meta: { isCop?: boolean; cutoffTime?: string; stopMinutes?: number }
  ) => void
}) {
  const { t } = useI18n()
  const cutoffHourUnit = t("cutoff.hoursUnit")
  const cutoffMinUnit = t("cutoff.minUnit")

  const [showInlineControls, setShowInlineControls] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState("")
  const [editDistanceStr, setEditDistanceStr] = useState("")
  const [editError, setEditError] = useState("")

  const handleStartEdit = () => {
    if (!targetWaypoint?.id) return
    setEditName(targetWaypoint.name)
    setEditDistanceStr(formatKm(targetWaypoint.distance, 2))
    setEditError("")
    setIsEditing(true)
  }

  const handleSaveEdit = () => {
    if (!targetWaypoint?.id || !onEditWaypoint) return
    const result = validateWaypointInput({
      name: editName,
      distanceStr: editDistanceStr,
      totalDistanceKm,
      waypoints,
      editingId: targetWaypoint.id,
      t,
    })
    if (!result.ok) {
      setEditError(result.error)
      return
    }
    onEditWaypoint(targetWaypoint.id, result.name, result.km)
    trackEvent("waypoint_edited", { source: "segment_list" })
    setIsEditing(false)
    setEditError("")
  }

  const isCopActive = cutoffEstimate
    ? !cutoffEstimate.isFinish && cutoffEstimate.isCop
    : Boolean(
        targetWaypoint &&
          targetWaypoint.isCop !== false &&
          (targetWaypoint.isCop || targetWaypoint.cutoffTime)
      )

  const showControls =
    Boolean(targetWaypoint?.id) &&
    (canManageWaypoints || (hasCutoffAccess && Boolean(onUpdateWaypointMeta)))

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          onToggle()
          onClick()
        }}
        aria-expanded={expanded}
        className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-2.5 px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4 ${
          expanded ? "bg-[#1B4332] text-[#FAF6F1]" : "hover:bg-secondary/70"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          {cutoffEstimate?.isFinish && (
            <Flag
              className={`h-3.5 w-3.5 shrink-0 ${
                expanded ? "text-amber-300" : "text-primary"
              }`}
              aria-hidden="true"
            />
          )}
          <p
            className={`truncate text-sm font-semibold ${
              expanded ? "text-[#FAF6F1]" : "text-foreground"
            }`}
          >
            {segment.name}
          </p>
          {targetWaypoint?.isFromGpx && (
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                expanded
                  ? "bg-white/20 text-[#FAF6F1]"
                  : "bg-secondary text-primary"
              }`}
            >
              GPX
            </span>
          )}
          {isCopActive && (
            <span
              className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                expanded
                  ? "bg-amber-300/20 text-amber-200"
                  : "bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200"
              }`}
            >
              {t("cutoff.copBadgeLabel")}
              {copNumber ? ` ${copNumber}` : ""}
            </span>
          )}
          {cutoffEstimate?.isNight && (
            <Moon
              className={`h-3 w-3 shrink-0 ${
                expanded
                  ? "text-indigo-200"
                  : "text-indigo-700 dark:text-indigo-300"
              }`}
              aria-label={t("cutoff.nightBadge")}
            />
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 tabular-nums sm:gap-3">
          <span
            className={`hidden text-xs font-medium sm:inline ${
              expanded ? "text-[#FAF6F1]/80" : "text-muted-foreground"
            }`}
          >
            +{segment.elevationGain}m
          </span>
          <span
            className={`text-xs font-bold sm:text-sm ${
              expanded ? "text-[#FAF6F1]" : "text-foreground"
            }`}
          >
            {formatKmLabel(segment.distance, 1)}
          </span>

          {cutoffEstimate && (
            <div className="flex items-center gap-1.5">
              <span
                className={`text-xs font-extrabold sm:text-sm ${
                  expanded ? "text-amber-200" : "text-primary"
                }`}
              >
                {cutoffEstimate.projectedClockTime}
                {cutoffEstimate.dayOffset > 0 && (
                  <span className="ml-0.5 text-[10px] font-bold opacity-85">
                    +{cutoffEstimate.dayOffset}d
                  </span>
                )}
              </span>
              {!expanded && (
                <CutoffStatusBadge
                  status={cutoffEstimate.status}
                  bufferMinutes={cutoffEstimate.bufferMinutes}
                  hourUnit={cutoffHourUnit}
                  minUnit={cutoffMinUnit}
                />
              )}
            </div>
          )}

          {expanded ? (
            <ChevronDown className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden bg-[#1B4332]"
          >
            <div className="grid grid-cols-2 gap-3 px-4 pt-1 pb-4 sm:grid-cols-3">
              <StatCell
                label={t("segments.kmRange", {
                  start: segment.startKm.toFixed(1),
                  end: segment.endKm.toFixed(1),
                })}
                value={formatKmLabel(segment.distance, 2)}
              />
              <StatCell
                label={t("segments.startElev")}
                value={`${segment.startElevation} m`}
              />
              <StatCell
                label={t("segments.endElev")}
                value={`${segment.endElevation} m`}
              />
              <StatCell
                label={t("segments.gainLabel")}
                value={`+${segment.elevationGain} m`}
                color="text-emerald-300"
              />
              <StatCell
                label={t("segments.lossLabel")}
                value={`-${segment.elevationLoss} m`}
                color="text-red-500"
              />
              <StatCell
                label={t("segments.avgGradientLabel")}
                value={`${segment.avgGradient}%`}
              />
              {cutoffEstimate && (
                <>
                  <StatCell
                    label={t("segments.legDurationLabel")}
                    value={formatDurationCompact(
                      cutoffEstimate.legDurationMinutes,
                      cutoffHourUnit,
                      cutoffMinUnit
                    )}
                  />
                  <StatCell
                    label={t("segments.etaLabel")}
                    value={`${cutoffEstimate.projectedClockTime}${
                      cutoffEstimate.dayOffset > 0
                        ? ` (+${cutoffEstimate.dayOffset}d)`
                        : ""
                    }`}
                    color="text-amber-200"
                  />
                </>
              )}
            </div>

            {/* Finish official COT pill */}
            {cutoffEstimate?.isFinish &&
              cutoffEstimate.officialCutoffClockTime && (
                <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-[#FAF6F1]">
                  <span className="font-semibold">
                    {t("cutoff.cotBadgeLabel")} {cutoffEstimate.officialCutoffClockTime}
                  </span>
                  <CutoffStatusBadge
                    status={cutoffEstimate.status}
                    bufferMinutes={cutoffEstimate.bufferMinutes}
                    hourUnit={cutoffHourUnit}
                    minUnit={cutoffMinUnit}
                  />
                </div>
              )}

            {/* Inline Waypoint & Pro COP Controls */}
            {showControls && targetWaypoint?.id && (
              <div className="mx-4 mb-3">
                <button
                  type="button"
                  onClick={() => setShowInlineControls((prev) => !prev)}
                  aria-expanded={showInlineControls}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#FAF6F1]/90 transition hover:bg-white/15"
                >
                  <SlidersHorizontal
                    className="h-3 w-3 text-amber-200"
                    aria-hidden="true"
                  />
                  <span>{t("segments.manageCheckpointBtn")}</span>
                  {showInlineControls ? (
                    <ChevronDown
                      className="h-3 w-3 text-white/70"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronRight
                      className="h-3 w-3 text-white/70"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {showInlineControls && (
                  <div className="mt-2 rounded-xl border border-white/15 bg-white/10 p-3 text-[#FAF6F1]">
                {isEditing ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => {
                          setEditName(e.target.value)
                          setEditError("")
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSaveEdit()
                          if (e.key === "Escape") setIsEditing(false)
                        }}
                        aria-label={t("waypointPanel.nameAria")}
                        className="min-h-9 min-w-0 flex-1 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 text-xs text-white placeholder-white/60 focus:border-amber-300 focus:outline-none"
                      />
                      <div className="relative w-24 shrink-0">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editDistanceStr}
                          onChange={(e) => {
                            setEditDistanceStr(e.target.value)
                            setEditError("")
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSaveEdit()
                            if (e.key === "Escape") setIsEditing(false)
                          }}
                          aria-label={t("waypointPanel.distanceAria")}
                          className="min-h-9 w-full rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 pr-7 text-xs font-semibold text-white tabular-nums focus:border-amber-300 focus:outline-none"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[10px] text-white/70">
                          km
                        </span>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={handleSaveEdit}
                          aria-label={t("waypointPanel.saveBtnAria")}
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-amber-300 text-[#1B4332] transition hover:bg-amber-200"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditing(false)}
                          aria-label={t("waypointPanel.cancelBtnAria")}
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/25 bg-white/10 text-white transition hover:bg-white/20"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    {editError && (
                      <p className="flex items-center gap-1 text-[11px] font-medium text-amber-200">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{editError}</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                    {hasCutoffAccess && onUpdateWaypointMeta && cutoffEstimate && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-[11px] font-medium text-[#FAF6F1]">
                          <Coffee
                            className="h-3 w-3 text-amber-200"
                            aria-hidden="true"
                          />
                          <input
                            type="number"
                            min={0}
                            max={120}
                            aria-label={t("cutoff.stopInputAria", {
                              name: targetWaypoint.name,
                            })}
                            value={cutoffEstimate.stopMinutes}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10)
                              onUpdateWaypointMeta(targetWaypoint.id!, {
                                stopMinutes: Number.isNaN(parsed)
                                  ? 0
                                  : Math.min(120, Math.max(0, parsed)),
                              })
                            }}
                            className="w-7 bg-transparent text-center font-bold text-white tabular-nums focus:outline-none"
                          />
                          <span className="text-[10px] text-white/75">
                            {cutoffMinUnit}
                          </span>
                        </label>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={cutoffEstimate.isCop}
                          aria-label={t("cutoff.copToggleAria", {
                            name: targetWaypoint.name,
                          })}
                          onClick={() =>
                            onUpdateWaypointMeta(targetWaypoint.id!, {
                              isCop: !cutoffEstimate.isCop,
                            })
                          }
                          className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                            cutoffEstimate.isCop
                              ? "border-amber-300/60 bg-amber-300/20 text-amber-200"
                              : "border-white/20 bg-white/5 text-white/80 hover:bg-white/15"
                          }`}
                        >
                          <span>{t("cutoff.copBadgeLabel")}</span>
                        </button>

                        {cutoffEstimate.isCop && (
                          <label className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-300/50 bg-white/10 px-2 py-1 text-[11px] font-medium text-white">
                            <Clock
                              className="h-3 w-3 text-amber-200"
                              aria-hidden="true"
                            />
                            <input
                              type="time"
                              aria-label={t("cutoff.cutoffInputAria", {
                                name: targetWaypoint.name,
                              })}
                              value={
                                cutoffEstimate.officialCutoffClockTime ?? ""
                              }
                              onChange={(e) =>
                                onUpdateWaypointMeta(targetWaypoint.id!, {
                                  isCop: true,
                                  cutoffTime: e.target.value || undefined,
                                })
                              }
                              className="bg-transparent text-xs font-bold text-white tabular-nums focus:outline-none"
                            />
                          </label>
                        )}

                        <CutoffStatusBadge
                          status={cutoffEstimate.status}
                          bufferMinutes={cutoffEstimate.bufferMinutes}
                          hourUnit={cutoffHourUnit}
                          minUnit={cutoffMinUnit}
                        />
                      </div>
                    )}

                    {canManageWaypoints && onEditWaypoint && onRemoveWaypoint && (
                      <div
                        className={`grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-1.5 ${
                          hasCutoffAccess && onUpdateWaypointMeta && cutoffEstimate
                            ? "border-t border-white/10 pt-2.5 sm:border-t-0 sm:pt-0"
                            : ""
                        }`}
                      >
                        <button
                          type="button"
                          onClick={handleStartEdit}
                          className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[#FAF6F1] transition hover:bg-white/20"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>{t("segments.editWaypointBtn")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveWaypoint(targetWaypoint.id!)}
                          aria-label={t("waypointPanel.deleteAria", {
                            name: targetWaypoint.name,
                          })}
                          className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border border-red-300/30 bg-red-500/20 px-2.5 py-1 text-[11px] font-semibold text-red-100 transition hover:bg-red-500/35"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>{t("segments.deleteWaypointBtn")}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
                  </div>
                )}
              </div>
            )}

            <SegmentProTipBox
              tip={tip}
              canViewTip={canViewTip}
              isPreview={isPreview}
              isAuthenticated={isAuthenticated}
              canDismiss={canDismissTip}
              onDismissOnce={onDismissTipOnce}
              onDismissForever={onDismissTipForever}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function GradientSegmentRow({
  segment,
  expanded,
  tip,
  canViewTip,
  isPreview,
  isAuthenticated,
  canDismissTip,
  onDismissTipOnce,
  onDismissTipForever,
  onToggle,
  onClick,
}: {
  segment: Segment
  expanded: boolean
  tip?: SegmentProTip
  canViewTip: boolean
  isPreview: boolean
  isAuthenticated: boolean
  canDismissTip: boolean
  onDismissTipOnce: () => void
  onDismissTipForever: () => void
  onToggle: () => void
  onClick: () => void
}) {
  const { t } = useI18n()

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          onToggle()
          onClick()
        }}
        aria-expanded={expanded}
        className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${
          expanded ? "bg-[#1B4332] text-[#FAF6F1]" : "hover:bg-secondary/70"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5 tabular-nums">
          <span
            className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
              expanded
                ? "bg-white/20 text-[#FAF6F1]"
                : SEGMENT_PILL_CLASSES[segment.type]
            }`}
          >
            {getLocalizedSegmentLabel(segment.type, t)}
          </span>
          <span
            className={`text-xs font-medium ${
              expanded ? "text-[#FAF6F1]/85" : "text-muted-foreground"
            }`}
          >
            {t("segments.kmRange", {
              start: segment.startKm.toFixed(1),
              end: segment.endKm.toFixed(1),
            })}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
          <span
            className={`text-sm font-bold ${
              expanded ? "text-[#FAF6F1]" : "text-foreground"
            }`}
          >
            {formatKmLabel(segment.distance, 2)}
          </span>
          {expanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden bg-[#1B4332]"
          >
            <div className="grid grid-cols-2 gap-3 px-4 pt-1 pb-4 sm:grid-cols-3">
              <StatCell
                label={t("segments.startElev")}
                value={`${segment.startElevation} m`}
              />
              <StatCell
                label={t("segments.endElev")}
                value={`${segment.endElevation} m`}
              />
              <StatCell
                label={t("segments.gainLabel")}
                value={`+${segment.elevationGain} m`}
                color="text-emerald-300"
              />
              <StatCell
                label={t("segments.lossLabel")}
                value={`-${segment.elevationLoss} m`}
                color="text-red-500"
              />
              <StatCell
                label={t("segments.avgGradientLabel")}
                value={`${segment.avgGradient}%`}
              />
            </div>

            <SegmentProTipBox
              tip={tip}
              canViewTip={canViewTip}
              isPreview={isPreview}
              isAuthenticated={isAuthenticated}
              canDismiss={canDismissTip}
              onDismissOnce={onDismissTipOnce}
              onDismissForever={onDismissTipForever}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function StatCell({
  label,
  value,
  color,
}: {
  label: string
  value: string
  color?: string
}) {
  return (
    <div className="tabular-nums">
      <p className="text-[11px] font-medium text-[#FAF6F1]/80">{label}</p>
      <p className={`text-sm font-bold ${color || "text-[#FAF6F1]"}`}>
        {value}
      </p>
    </div>
  )
}
