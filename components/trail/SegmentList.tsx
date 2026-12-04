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
} from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import { formatKmLabel } from "@/lib/format"
import { useI18n } from "@/lib/i18n/context"
import { useEntitlements } from "@/lib/entitlements"
import { SEGMENT_PILL_CLASSES } from "@/lib/terrain-colors"
import { generateSegmentProTip, type SegmentProTip } from "@/lib/segment-tips"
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
}: SegmentListProps) {
  const { t, locale } = useI18n()
  const { user, can } = useEntitlements()
  const hasProTips = can("segment_pro_tips")
  const hasWaypoints = waypointSegments.length > 0
  const [selectedTab, setTab] = useState<SegmentTabType | null>(null)
  const rawTab = activeTab ?? selectedTab
  const tab: SegmentTabType =
    rawTab ?? (hasWaypoints ? "waypoints" : "gradient")

  const [localExpandedId, setLocalExpandedId] = useState<number | null>(null)
  const [showGradeGuide, setShowGradeGuide] = useState(false)
  const [dismissedOnceScope, setDismissedOnceScope] = useState<string | null>(null)
  const [dbHiddenByUserId, setDbHiddenByUserId] = useState<Record<string, boolean>>({})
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

  const waypointTips = useMemo(() => {
    if (trackPoints.length === 0 || waypointSegments.length === 0) return []
    return waypointSegments.map((seg, idx) =>
      generateSegmentProTip(seg, trackPoints, waypointSegments, idx, tipLocale)
    )
  }, [waypointSegments, trackPoints, tipLocale])

  const gradientTips = useMemo(() => {
    if (trackPoints.length === 0 || segments.length === 0) return []
    return segments.map((seg, idx) =>
      generateSegmentProTip(seg, trackPoints, segments, idx, tipLocale)
    )
  }, [segments, trackPoints, tipLocale])

  return (
    <section aria-label={t("segments.title")} className="py-1">
      {/* Editorial Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold tracking-tight text-foreground">
            {t("segments.title")}
          </h3>
          <div className="mt-0.5 flex items-center gap-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {tab === "waypoints"
                ? t("segments.subtitleWaypoints", { count: waypointSegments.length })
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

        {/* Mode Switcher (AllTrails-style rounded pills) */}
        <div
          role="tablist"
          aria-label={t("segments.modeAria")}
          className="w-full inline-flex rounded-full border border-border bg-muted p-1"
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

      {/* Single-row segment list (flat without card box) */}
      <div className="mt-3 divide-y divide-border">
        {tab === "waypoints" ? (
          hasWaypoints ? (
            waypointSegments.map((seg, idx) => (
              <WaypointSegmentRow
                key={seg.id}
                segment={seg}
                expanded={expandedId === seg.id}
                tip={isProTipHidden ? undefined : waypointTips[idx]}
                canViewTip={hasProTips || idx === 0}
                isPreview={!hasProTips && idx === 0}
                isAuthenticated={!!user}
                canDismissTip={!hasProTips}
                onDismissTipOnce={() => setDismissedOnceScope(currentUserScope)}
                onDismissTipForever={handleDismissTipForever}
                onToggle={() =>
                  setLocalExpandedId(expandedId === seg.id ? null : seg.id)
                }
                onClick={() => onWaypointSegmentClick?.(seg)}
              />
            ))
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-secondary/50 px-5 py-8 text-center">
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
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById("waypoint-management")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }}
                  className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("segments.emptyWaypointsAddCta")}</span>
                </button>
              ) : (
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
            {t("segments.proTipPeakGrade")}:{" "}
            {tip.maxGradient > 0 ? `+${tip.maxGradient}%` : `${tip.minGradient}%`}
          </span>
          <span>·</span>
          <span>
            {t("segments.proTipMaxEle")}: {tip.maxElevation} m
          </span>
        </div>
      </div>

      <p className="mt-2 text-xs font-bold leading-snug text-white">
        {tip.headline}
      </p>
      <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[#FAF6F1]/90">
        {tip.bullets.map((b, i) => (
          <li key={i} className="flex items-start gap-1.5">
            <span aria-hidden="true" className="mt-1 h-1 w-1 shrink-0 rounded-full bg-amber-300" />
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
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <p
            className={`truncate text-sm font-semibold ${
              expanded ? "text-[#FAF6F1]" : "text-foreground"
            }`}
          >
            {segment.name}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3 tabular-nums">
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
          <span
            className={`text-sm font-bold ${
              expanded ? "text-[#FAF6F1]" : "text-foreground"
            }`}
          >
            {formatKmLabel(segment.distance, 2)}
          </span>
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
                color="text-amber-200"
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
                color="text-amber-200"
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
