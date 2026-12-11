"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudSun,
  CloudRain,
  Droplets,
  Eye,
  Lock,
  Flag,
  Sun,
  Timer,
  Video,
  X,
  RectangleHorizontal,
  RectangleVertical,
} from "lucide-react"
import type { Waypoint } from "@/lib/types"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"
import { formatDurationCompact, formatSignedBuffer } from "@/lib/pace/cutoff"
import { CutoffStatusBadge } from "./CutoffStatusBadge"

interface ProFeaturesTeaserProps {
  waypoints?: Waypoint[]
}

/**
 * Collapsible Pro features teaser card for Guest and logged-in Free users.
 * Defaults to open with a vertical feature list, can be collapsed anytime,
 * and opens a full preview modal on demand.
 */
export function ProFeaturesTeaser({ waypoints = [] }: ProFeaturesTeaserProps) {
  const { user, can, isLoading } = useEntitlements()
  const { t } = useI18n()
  const [isExpanded, setIsExpanded] = useState(true)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)

  const hasPaceAccess = can("pace_basic")
  const hasCutoffAccess = can("cutoff_estimator")
  const hasHourlyAccess = can("weather_hourly")
  const hasFlyoverAccess = can("flyover_3d")

  const shouldShow =
    !isLoading &&
    Boolean(user) &&
    (!hasPaceAccess || !hasCutoffAccess || !hasHourlyAccess || !hasFlyoverAccess)

  useEffect(() => {
    if (!shouldShow) return
    trackEvent("locked_feature_viewed", {
      feature: "cutoff_estimator",
      source: "pro_features_teaser",
    })
  }, [shouldShow])

  useEffect(() => {
    if (!isPreviewOpen) return
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsPreviewOpen(false)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overflow = prevHtmlOverflow
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [isPreviewOpen])

  if (!shouldShow) {
    return null
  }

  const hourUnit = t("paceCalc.hoursUnit")
  const minUnit = t("paceCalc.minutesUnit")
  const cutoffHourUnit = t("cutoff.hoursUnit")
  const cutoffMinUnit = t("cutoff.minUnit")

  const firstCp = waypoints[0] ?? {
    id: "sample-1",
    name: t("proTeaser.sampleCheckpointCell"),
    distance: 12500,
  }
  const secondCp = waypoints[1] ?? {
    id: "sample-2",
    name: "WS 2",
    distance: 25000,
  }

  const ctaClass = user
    ? "flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    : "flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-primary bg-card px-4 py-2 text-xs font-semibold text-primary transition hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

  return (
    <>
      {/* Collapsible Accordion Sidebar Card */}
      <section
        aria-label={t("proTeaser.title")}
        className="rounded-2xl border border-border bg-card"
      >
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-4 py-3 text-left transition hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold tracking-tight text-foreground">
              {t("proTeaser.title")}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
              <Flag className="h-2.5 w-2.5" aria-hidden="true" />
              {t("proTeaser.badge")}
            </span>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
              isExpanded ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>

        {isExpanded && (
          <div className="border-t border-border px-4 pb-4 pt-3.5">
            <ul className="space-y-3">
              {!hasPaceAccess && (
                <li className="flex items-start gap-2.5">
                  <Timer className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {t("pace.lockedCutoffTitle")}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("authWall.paceDesc")}
                    </p>
                  </div>
                </li>
              )}
              {!hasCutoffAccess && (
                <li className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {t("proTeaser.cutoffTitle")}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("proTeaser.cutoffDesc")}
                    </p>
                  </div>
                </li>
              )}
              {!hasHourlyAccess && (
                <li className="flex items-start gap-2.5">
                  <CloudSun className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {t("proTeaser.hourlyTitle")}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("proTeaser.hourlyDesc")}
                    </p>
                  </div>
                </li>
              )}
              {!hasFlyoverAccess && (
                <li className="flex items-start gap-2.5">
                  <Video className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {t("proTeaser.flyoverTitle")}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("proTeaser.flyoverDesc")}
                    </p>
                  </div>
                </li>
              )}
            </ul>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPreviewOpen(true)}
                className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-secondary/70 px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Eye className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>{t("proTeaser.previewBtn")}</span>
              </button>

              <Link href="/pricing" className={ctaClass}>
                <span>
                  {user ? t("pricing.upgradeCtaShort") : t("proTeaser.viewPlansCta")}
                </span>
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Full Pro Features Preview Modal */}
      {isPreviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pro-preview-modal-title"
          className="fixed inset-0 z-1002 flex items-center justify-center p-4"
        >
          <div
            onClick={() => setIsPreviewOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />

          <div className="relative z-10 flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            {/* Sticky Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    id="pro-preview-modal-title"
                    className="text-lg font-bold tracking-tight text-foreground"
                  >
                    {t("proTeaser.title")}
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                    <Flag className="h-3 w-3" aria-hidden="true" />
                    {t("proTeaser.badge")}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                  {t("proTeaser.subtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewOpen(false)}
                aria-label={t("proTeaser.modalCloseAria")}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Preview Content */}
            <div className="overflow-y-auto px-5 py-5">
              <div className="space-y-6">
        {/* 1. Finish Time Estimator (matches FinishTimeEstimator segmented control + hero card) */}
        {!hasPaceAccess && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Timer className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h4 className="text-sm font-bold text-foreground">
                  {t("pace.lockedCutoffTitle")}
                </h4>
              </div>
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {t("authWall.exampleBadge")}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("authWall.paceDesc")}
            </p>

            <div aria-hidden="true" className="mt-3 space-y-2.5">
              {/* Segmented level & effort controls matching FinishTimeEstimator */}
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted p-1 text-center text-[11px] font-semibold">
                <span className="rounded-lg py-1.5 text-muted-foreground">
                  {t("paceCalc.levelBeginner")}
                </span>
                <span className="rounded-lg bg-primary py-1.5 text-primary-foreground shadow-2xs">
                  {t("paceCalc.levelIntermediate")}
                </span>
                <span className="rounded-lg py-1.5 text-muted-foreground">
                  {t("paceCalc.levelCompetitive")}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted p-1 text-center text-[11px] font-semibold">
                <span className="rounded-lg py-1.5 text-muted-foreground">
                  {t("paceCalc.effortLow")}
                </span>
                <span className="rounded-lg bg-primary py-1.5 text-primary-foreground shadow-2xs">
                  {t("paceCalc.effortMedium")}
                </span>
                <span className="rounded-lg py-1.5 text-muted-foreground">
                  {t("paceCalc.effortHigh")}
                </span>
              </div>

              {/* Hero output card matching FinishTimeEstimator */}
              <div className="rounded-2xl border border-primary/20 bg-secondary p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    {t("paceCalc.outputLabel")}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                      {t("paceCalc.kmEffortUnit", { val: "28.5" })}
                    </span>
                    <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />
                  </div>
                </div>

                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-2xl font-extrabold tracking-tight text-primary tabular-nums">
                    {t("pace.exampleDuration")}
                  </span>
                  <span className="text-[11px] font-semibold text-foreground tabular-nums">
                    {t("paceCalc.likelyRangeLabel", {
                      min: formatDurationCompact(450, hourUnit, minUnit),
                      max: formatDurationCompact(525, hourUnit, minUnit),
                    })}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                  <span>
                    {t("paceCalc.movingBreakdown", {
                      moving: formatDurationCompact(465, hourUnit, minUnit),
                    })}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t("paceCalc.stopBreakdown", {
                      stop: formatDurationCompact(20, hourUnit, minUnit),
                    })}
                  </span>
                </div>

                {/* Buffer to Finish COT Banner */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-2 text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>
                      {t("paceCalc.cotBufferLabel", { cot: "14:00" })}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tabular-nums">
                    <span>{formatSignedBuffer(48, hourUnit, minUnit)}</span>
                    <span className="rounded-md bg-card/80 px-1.5 py-0.5 text-[10px] font-bold">
                      {t("paceCalc.cotStatusSafe")}
                    </span>
                  </span>
                </div>

                {/* Target HR Zone strip */}
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-primary/15 pt-2.5 text-[11px] tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-foreground">
                      {t("paceCalc.targetHrLabel")}
                    </span>
                    <span className="rounded bg-card/80 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground ring-1 ring-border">
                      {t("paceCalc.hrMethodKarvonen")}
                    </span>
                  </div>
                  <span className="text-xs font-extrabold text-primary">
                    143 - 156 bpm
                  </span>
                </div>

                {/* Projected Finish Clock strip */}
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-primary/15 pt-2 text-[11px] tabular-nums">
                  <div>
                    <p className="font-semibold text-foreground">
                      {t("cutoff.totalFinish")}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {formatDurationCompact(485, cutoffHourUnit, cutoffMinUnit)} ·{" "}
                      {t("cutoff.totalStopSummary", { mins: 20 })}
                    </p>
                  </div>
                  <span className="text-sm font-extrabold text-primary">
                    13:12
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. Cutoff Estimator per Checkpoint (matches per-leg COP & Finish COT cards) */}
        {!hasCutoffAccess && (
          <div className={!hasPaceAccess ? "border-t border-border pt-5" : ""}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h4 className="text-sm font-bold text-foreground">
                  {t("proTeaser.cutoffTitle")}
                </h4>
              </div>
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {t("authWall.exampleBadge")}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("proTeaser.cutoffDesc")}
            </p>

            <div
              aria-hidden="true"
              className="mt-3 overflow-hidden divide-y divide-border rounded-xl border border-border bg-card"
            >
              {/* Expanded checkpoint row matching SegmentList */}
              <div>
                <div className="flex items-center justify-between gap-2 bg-[#1B4332] px-3 py-2.5 text-[#FAF6F1]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-xs font-semibold">
                      {firstCp.name}
                    </span>
                    <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#FAF6F1]">
                      GPX
                    </span>
                    <span className="shrink-0 rounded bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 tabular-nums">
                      {t("cutoff.copBadgeLabel")} 1
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                    <span className="text-xs font-bold">
                      {(firstCp.distance / 1000).toFixed(1)} km
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  </div>
                </div>

                <div className="bg-[#1B4332]/90 px-3 pb-3 pt-1 text-[#FAF6F1]">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] sm:grid-cols-4">
                    <div>
                      <p className="text-[10px] text-white/65">
                        {t("segments.gainLabel")}
                      </p>
                      <p className="font-bold text-emerald-300 tabular-nums">
                        +620 m
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/65">
                        {t("segments.avgGradientLabel")}
                      </p>
                      <p className="font-bold tabular-nums">5.0%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/65">
                        {t("segments.legDurationLabel")}
                      </p>
                      <p className="font-bold tabular-nums">
                        {formatDurationCompact(165, cutoffHourUnit, cutoffMinUnit)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/65">
                        {t("segments.etaLabel")}
                      </p>
                      <p className="font-bold text-amber-200 tabular-nums">
                        08:45
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px]">
                    <span className="font-semibold tabular-nums">
                      {t("cutoff.cotBadgeLabel")} 09:30
                    </span>
                    <CutoffStatusBadge
                      status="safe"
                      bufferMinutes={45}
                      hourUnit={cutoffHourUnit}
                      minUnit={cutoffMinUnit}
                    />
                  </div>
                </div>
              </div>

              {/* Collapsed second checkpoint row matching SegmentList */}
              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-xs font-semibold text-foreground">
                    {secondCp.name}
                  </span>
                  <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 tabular-nums dark:bg-amber-950/70 dark:text-amber-200">
                    {t("cutoff.copBadgeLabel")} 2
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                  <span className="text-xs font-bold text-foreground">
                    {(secondCp.distance / 1000).toFixed(1)} km
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </div>
              </div>

              {/* Finish row matching SegmentList */}
              <div className="flex items-center justify-between gap-2 bg-secondary/50 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="text-xs font-bold text-foreground">
                    {t("cutoff.finishLabel")}
                  </span>
                  <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground ring-1 ring-border tabular-nums">
                    {t("cutoff.cotBadgeLabel")} 14:00
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                  <span className="text-xs font-extrabold text-primary">
                    13:12
                  </span>
                  <CutoffStatusBadge
                    status="safe"
                    bufferMinutes={48}
                    hourUnit={cutoffHourUnit}
                    minUnit={cutoffMinUnit}
                  />
                  <Lock className="h-3 w-3 text-muted-foreground" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. Hourly Weather Forecast (matches WeatherForecast hourly race-window cards) */}
        {!hasHourlyAccess && (
          <div className={!hasPaceAccess || !hasCutoffAccess ? "border-t border-border pt-5" : ""}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudSun className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h4 className="text-sm font-bold text-foreground">
                  {t("proTeaser.hourlyTitle")}
                </h4>
              </div>
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {t("authWall.exampleBadge")}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("proTeaser.hourlyDesc")}
            </p>

            {/* Horizontal hourly forecast teaser strip matching WeatherForecast */}
            <div
              aria-hidden="true"
              className="mt-3 flex items-stretch gap-2 overflow-x-auto pb-1"
            >
              {[
                {
                  time: "05:00",
                  temp: "13°",
                  rain: "10%",
                  Icon: Sun,
                  tag: t("hourlyWeather.startTag"),
                  tagClass: "bg-primary text-primary-foreground",
                  cardClass:
                    "border-primary bg-primary/[0.08] ring-1 ring-primary/25",
                  iconClass: "text-primary",
                  rainClass: "text-muted-foreground",
                },
                {
                  time: "06:00",
                  temp: "15°",
                  rain: "15%",
                  Icon: CloudSun,
                  tag: null,
                  tagClass: "",
                  cardClass:
                    "border-primary bg-primary/[0.08] ring-1 ring-primary/25",
                  iconClass: "text-primary",
                  rainClass: "text-muted-foreground",
                },
                {
                  time: "07:00",
                  temp: "18°",
                  rain: "25%",
                  Icon: CloudSun,
                  tag: t("hourlyWeather.copTag", { num: 1 }),
                  tagClass: "bg-orange-500 text-white",
                  cardClass:
                    "border-orange-300 bg-orange-50/50 ring-1 ring-orange-200/80 dark:border-orange-700/60 dark:bg-orange-950/40 dark:ring-orange-800/50",
                  iconClass: "text-primary",
                  rainClass: "text-muted-foreground",
                },
                {
                  time: "08:00",
                  temp: "19°",
                  rain: "65%",
                  Icon: CloudRain,
                  tag: null,
                  tagClass: "",
                  cardClass: "border-amber-300 bg-amber-50/70 dark:border-amber-700/60 dark:bg-amber-950/40",
                  iconClass: "text-amber-700 dark:text-amber-400",
                  rainClass: "text-amber-800 dark:text-amber-300",
                },
              ].map((slot) => (
                <div
                  key={slot.time}
                  className={`flex min-w-[72px] flex-1 flex-col items-center rounded-xl border px-2 py-2 text-center tabular-nums ${slot.cardClass}`}
                >
                  {slot.tag ? (
                    <span
                      className={`mb-1 rounded-full px-1.5 py-0.2 text-[9px] font-bold tracking-wide ${slot.tagClass}`}
                    >
                      {slot.tag}
                    </span>
                  ) : (
                    <span className="mb-1 h-[14px]" />
                  )}
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    {slot.time}
                  </span>
                  <slot.Icon className={`my-1 h-4 w-4 ${slot.iconClass}`} />
                  <span className="text-xs font-bold text-foreground">
                    {slot.temp}
                  </span>
                  <span
                    className={`mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-medium ${slot.rainClass}`}
                  >
                    <Droplets className="h-2.5 w-2.5" />
                    {slot.rain}
                  </span>
                </div>
              ))}

              <div className="flex min-w-[72px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/60 px-2 py-2 text-center">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  09:00+
                </span>
                <Lock className="my-1.5 h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-[10px] font-semibold text-primary">
                  Pro
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 4. 3D Flyover & Video Export */}
        {!hasFlyoverAccess && (
          <div className="border-t border-border pt-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h4 className="text-sm font-bold text-foreground">
                  {t("proTeaser.flyoverTitle")}
                </h4>
              </div>
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                Pro
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("proTeaser.flyoverDesc")}
            </p>

            <div
              aria-hidden="true"
              className="mt-3 rounded-2xl border border-primary/20 bg-secondary p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <RectangleHorizontal className="h-3.5 w-3.5 text-primary" />
                  <span>Horizontal 16:9</span>
                  <span>·</span>
                  <RectangleVertical className="h-3.5 w-3.5 text-primary" />
                  <span>Vertical 9:16</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-primary/15 pt-2.5 text-center tabular-nums">
                <div>
                  <p className="text-[10px] font-medium text-muted-foreground">
                    {t("flyover.statDistance")}
                  </p>
                  <p className="text-xs font-bold text-foreground">18.4 km</p>
                </div>
                <div>
                  <p className="text-[10px] font-medium text-muted-foreground">
                    {t("flyover.statElevation")}
                  </p>
                  <p className="text-xs font-bold text-foreground">2.140 m</p>
                </div>
                <div>
                  <p className="text-[10px] font-medium text-muted-foreground">
                    {t("flyover.statGain")}
                  </p>
                  <p className="text-xs font-bold text-primary">+1.320 m</p>
                </div>
              </div>
            </div>
          </div>
        )}
              </div>

              <p className="mt-5 rounded-xl border border-border bg-secondary/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                {t("proTeaser.alsoIncluded")}
              </p>
            </div>

            {/* Sticky Modal Footer */}
            <div className="border-t border-border bg-card px-5 py-3.5">
              <Link
                href="/pricing"
                onClick={() => setIsPreviewOpen(false)}
                className={
                  user
                    ? "flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    : "flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-primary bg-card px-6 py-2.5 text-sm font-semibold text-primary transition hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                }
              >
                <span>
                  {user ? t("pricing.upgradeCtaShort") : t("proTeaser.viewPlansCta")}
                </span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
