"use client"

import { useState, useMemo, useRef } from "react"
import {
  Timer,
  HeartPulse,
  ChevronDown,
  Mountain,
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  FileDown,
  Loader2,
  Clock,
  Moon,
  Flag,
  Coffee,
} from "lucide-react"

import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import type { RouteStats, TrackPoint, Waypoint } from "@/lib/types"
import {
  estimateFinishTime,
  type EffortLevel,
  type HeartRateInput,
  type RunnerLevel,
} from "@/lib/pace/finish-time"
import {
  calculateCutoffSchedule,
  formatDurationCompact,
  formatSignedBuffer,
  summarizeCutoffSchedule,
  type CheckpointEstimate,
} from "@/lib/pace/cutoff"

export interface FinishTimeEstimatorProps {
  stats: RouteStats
  trackPoints?: TrackPoint[]
  waypoints?: Waypoint[]
  runnerLevel?: RunnerLevel
  onRunnerLevelChange?: (level: RunnerLevel) => void
  effortLevel?: EffortLevel
  onEffortLevelChange?: (effort: EffortLevel) => void
  hrInput?: HeartRateInput
  onHrInputChange?: (next: HeartRateInput) => void
  raceCotMinutes?: number | null
  // Pro Checkpoint & COP/COT schedule props
  raceDate?: string
  startTime?: string
  defaultStopMinutes?: number
  onDefaultStopMinutesChange?: (mins: number) => void
  onUpdateWaypointMeta?: (
    id: string,
    meta: { isCop?: boolean; cutoffTime?: string; stopMinutes?: number }
  ) => void
  onExportPdf?: () => void
  isExportingPdf?: boolean
}

/**
 * Legacy macro helpers retained for backwards-compatible unit tests.
 */
export function calculateFinishTime(
  distanceKm: number,
  elevationGainM: number,
  paceMin: number,
  paceSec: number,
  useKmEffort = true
): { hours: number; minutes: number; totalMinutes: number } {
  const paceDecimal = paceMin + paceSec / 60
  const effectiveDistance = useKmEffort
    ? distanceKm + elevationGainM * 0.01
    : distanceKm

  const totalMinutes = Math.round(effectiveDistance * paceDecimal)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  return { hours, minutes, totalMinutes }
}

export function calculateRequiredPace(
  distanceKm: number,
  elevationGainM: number,
  targetHours: number,
  targetMinutes: number,
  useKmEffort = true
): { paceMin: number; paceSec: number; totalPaceMinutes: number } {
  const effectiveDistance = useKmEffort
    ? distanceKm + elevationGainM * 0.01
    : distanceKm
  const totalTargetMinutes = Math.max(0, targetHours * 60 + targetMinutes)

  if (effectiveDistance <= 0 || totalTargetMinutes <= 0) {
    return { paceMin: 0, paceSec: 0, totalPaceMinutes: 0 }
  }

  const totalPaceMinutes = totalTargetMinutes / effectiveDistance
  const totalPaceSeconds = Math.round(totalPaceMinutes * 60)
  const paceMin = Math.floor(totalPaceSeconds / 60)
  const paceSec = totalPaceSeconds % 60

  return { paceMin, paceSec, totalPaceMinutes }
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const parsed = parseInt(trimmed, 10)
  return Number.isNaN(parsed) ? null : parsed
}

function CutoffStatusBadge({
  status,
  bufferMinutes,
  hourUnit,
  minUnit,
}: {
  status: CheckpointEstimate["status"]
  bufferMinutes: number | null
  hourUnit: string
  minUnit: string
}) {
  if (bufferMinutes === null || status === "no_cutoff") return null
  const formatted = formatSignedBuffer(bufferMinutes, hourUnit, minUnit)

  switch (status) {
    case "safe":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200/80 tabular-nums">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          {formatted}
        </span>
      )
    case "warning":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/80 tabular-nums">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          {formatted}
        </span>
      )
    case "missed":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 ring-1 ring-red-200/80 tabular-nums">
          <MinusCircle className="h-3 w-3" aria-hidden="true" />
          {formatted}
        </span>
      )
    default:
      return null
  }
}

export function FinishTimeEstimator({
  stats,
  trackPoints = [],
  waypoints = [],
  runnerLevel: controlledLevel,
  onRunnerLevelChange,
  effortLevel: controlledEffort,
  onEffortLevelChange,
  hrInput: controlledHr,
  onHrInputChange,
  raceCotMinutes = null,
  raceDate,
  startTime = "06:00",
  defaultStopMinutes: controlledDefaultStop,
  onDefaultStopMinutesChange,
  onUpdateWaypointMeta,
  onExportPdf,
  isExportingPdf = false,
}: FinishTimeEstimatorProps) {
  const { can, isLoading: authLoading } = useEntitlements()
  const { t } = useI18n()
  const hasPaceAccess = can("pace_basic")
  const hasCutoffAccess = can("cutoff_estimator")
  const canExportPdf = can("export_pdf")

  const ageInputRef = useRef<HTMLInputElement>(null)
  const [showHrPanel, setShowHrPanel] = useState(false)

  const [localLevel, setLocalLevel] = useState<RunnerLevel>("intermediate")
  const [localEffort, setLocalEffort] = useState<EffortLevel>("medium")
  const [localHr, setLocalHr] = useState<HeartRateInput>({
    age: null,
    maxHr: null,
    restingHr: null,
  })
  const [localDefaultStop, setLocalDefaultStop] = useState(5)

  const runnerLevel = controlledLevel ?? localLevel
  const effortLevel = controlledEffort ?? localEffort
  const hrInput = controlledHr ?? localHr
  const defaultStopMinutes = controlledDefaultStop ?? localDefaultStop

  const setRunnerLevel = (next: RunnerLevel) => {
    if (onRunnerLevelChange) onRunnerLevelChange(next)
    else setLocalLevel(next)
  }

  const setEffortLevel = (next: EffortLevel) => {
    if (onEffortLevelChange) onEffortLevelChange(next)
    else setLocalEffort(next)
  }

  const updateHrField = (field: keyof HeartRateInput, value: number | null) => {
    const next = { ...hrInput, [field]: value }
    if (onHrInputChange) onHrInputChange(next)
    else setLocalHr(next)
  }

  const setDefaultStop = (mins: number) => {
    const clamped = Math.min(60, Math.max(0, mins))
    if (onDefaultStopMinutesChange) onDefaultStopMinutesChange(clamped)
    else setLocalDefaultStop(clamped)
  }

  const estimate = useMemo(
    () =>
      estimateFinishTime({
        trackPoints,
        stats,
        waypoints,
        runnerLevel,
        effortLevel,
        defaultStopMinutes,
        hrInput,
        raceCotMinutes,
      }),
    [
      trackPoints,
      stats,
      waypoints,
      runnerLevel,
      effortLevel,
      defaultStopMinutes,
      hrInput,
      raceCotMinutes,
    ]
  )

  const cutoffEstimates = useMemo(() => {
    if (!hasCutoffAccess || trackPoints.length === 0) return []
    return calculateCutoffSchedule({
      waypoints,
      trackPoints,
      basePaceMinPerKm: 7.5,
      runnerProfile: { runnerLevel, effortLevel },
      raceCotMinutes,
      startTimeStr: startTime,
      defaultStopMinutes,
      raceDate,
      useKmEffort: true,
      finishLabel: t("cutoff.finishLabel"),
    })
  }, [
    hasCutoffAccess,
    trackPoints,
    waypoints,
    runnerLevel,
    effortLevel,
    raceCotMinutes,
    startTime,
    defaultStopMinutes,
    raceDate,
    t,
  ])

  const cutoffSummary = useMemo(
    () => summarizeCutoffSchedule(cutoffEstimates),
    [cutoffEstimates]
  )

  // Gated State for Anonymous (preserves E2E locked title & clean teaser preview)
  if (!authLoading && !hasPaceAccess) {
    return (
      <section
        aria-label={t("pace.lockedCutoffTitle")}
        className="rounded-2xl border border-[#E5E7EB] bg-white p-5"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FAF6F1] text-[#1B4332]">
            <Timer className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold leading-snug tracking-tight text-[#111827]">
              {t("pace.lockedCutoffTitle")}
            </h3>
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#4B5563]">
              {t("authWall.paceDesc")}
            </p>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="mt-3.5 flex max-h-20 items-center justify-between gap-2 rounded-xl border border-[#E5E7EB]/80 bg-[#FAF6F1]/70 px-3.5 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-white px-2 py-1 text-xs font-bold text-[#1B4332] ring-1 ring-[#E5E7EB]">
              {t("paceCalc.examplePresetBadge")}
            </span>
            <span className="text-xs font-bold text-[#111827] tabular-nums">
              {t("pace.exampleDuration")}
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-[#1B4332]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1B4332]">
            {t("authWall.exampleBadge")}
          </span>
        </div>
      </section>
    )
  }

  const levelOptions: {
    value: RunnerLevel
    label: string
  }[] = [
    { value: "beginner", label: t("paceCalc.levelBeginner") },
    { value: "intermediate", label: t("paceCalc.levelIntermediate") },
    { value: "competitive", label: t("paceCalc.levelCompetitive") },
  ]

  const levelDescription =
    runnerLevel === "beginner"
      ? t("paceCalc.levelDescBeginner")
      : runnerLevel === "competitive"
        ? t("paceCalc.levelDescCompetitive")
        : t("paceCalc.levelDescIntermediate")

  const effortOptions: {
    value: EffortLevel
    label: string
  }[] = [
    { value: "low", label: t("paceCalc.effortLow") },
    { value: "medium", label: t("paceCalc.effortMedium") },
    { value: "high", label: t("paceCalc.effortHigh") },
  ]

  const effortDescription =
    effortLevel === "low"
      ? t("paceCalc.effortDescLow")
      : effortLevel === "high"
        ? t("paceCalc.effortDescHigh")
        : t("paceCalc.effortDescMedium")

  const hrMethodLabel =
    estimate.hrGuidance.method === "karvonen_hrr"
      ? t("paceCalc.hrMethodKarvonen")
      : estimate.hrGuidance.method === "max_hr_pct"
        ? t("paceCalc.hrMethodMaxPct")
        : estimate.hrGuidance.method === "tanaka_age"
          ? t("paceCalc.hrMethodTanaka")
          : null

  const hourUnit = t("paceCalc.hoursUnit")
  const minUnit = t("paceCalc.minutesUnit")
  const cutoffHourUnit = t("cutoff.hoursUnit")
  const cutoffMinUnit = t("cutoff.minUnit")

  const handleOpenAndFocusAge = () => {
    setShowHrPanel(true)
    window.setTimeout(() => {
      ageInputRef.current?.focus()
    }, 50)
  }

  const cotComp = estimate.cotComparison
  const finishEstimate = cutoffEstimates[cutoffEstimates.length - 1]
  const totalStopMinutes = finishEstimate?.cumulativeStopMinutes ?? 0
  const hasAnyNight = cutoffEstimates.some((e) => e.isNight)

  // Number active intermediate COPs sequentially (COP 1, COP 2, ...) to match Hourly Weather badges
  const copNumberByIndex = cutoffEstimates.reduce<{
    count: number
    numbers: (number | null)[]
  }>(
    (acc, est) => {
      if (!est.isFinish && est.isCop) {
        const next = acc.count + 1
        return { count: next, numbers: [...acc.numbers, next] }
      }
      return { count: acc.count, numbers: [...acc.numbers, null] }
    },
    { count: 0, numbers: [] }
  ).numbers

  return (
    <section aria-label={t("paceCalc.title")} className="py-1">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-bold tracking-tight text-[#111827]">
            {t("paceCalc.title")}
          </h3>
          <p className="mt-0.5 text-xs font-medium text-[#4B5563]">
            {t("paceCalc.subtitle")}
          </p>
        </div>

        {canExportPdf && onExportPdf && trackPoints.length > 0 && (
          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExportingPdf}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1B4332] px-3.5 py-2 text-xs font-semibold text-[#FAF6F1] shadow-2xs transition hover:bg-[#143326] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isExportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {isExportingPdf
                ? t("raceBrief.exportingBtn")
                : t("cutoff.exportPdfBtn")}
            </span>
          </button>
        )}
      </div>

      <div className="mt-4 space-y-4">
        {/* 1. Runner Level Preset (3-segment horizontal row) */}
        <div>
          <span className="block text-xs font-semibold text-[#2D3436]">
            {t("paceCalc.levelLabel")}
          </span>
          <div
            role="radiogroup"
            aria-label={t("paceCalc.levelLabel")}
            className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] p-1"
          >
            {levelOptions.map((opt) => {
              const active = runnerLevel === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setRunnerLevel(opt.value)}
                  className={`min-h-10 cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332] ${
                    active
                      ? "bg-[#1B4332] text-[#FAF6F1] shadow-2xs"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#4B5563]">
            {levelDescription}
          </p>
        </div>

        {/* 2. Target Effort (Low / Medium / High) */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#2D3436]">
              {t("paceCalc.effortLabel")}
            </span>
            <span className="text-[11px] font-semibold text-[#1B4332] tabular-nums">
              {estimate.hrGuidance.zoneCode}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label={t("paceCalc.effortLabel")}
            className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] p-1"
          >
            {effortOptions.map((opt) => {
              const active = effortLevel === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setEffortLevel(opt.value)}
                  className={`min-h-10 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332] ${
                    active
                      ? "bg-[#1B4332] text-[#FAF6F1] shadow-2xs"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <p className="mt-1.5 text-[11px] leading-relaxed text-[#4B5563]">
            {effortDescription}
          </p>
        </div>

        {/* 3. Progressive Heart Rate Calibration (Age, Max HR, Resting HR) */}
        <div className="rounded-xl border border-[#E5E7EB] bg-white">
          <button
            type="button"
            aria-expanded={showHrPanel}
            onClick={() => setShowHrPanel((prev) => !prev)}
            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#2D3436]">
              <HeartPulse
                className="h-3.5 w-3.5 shrink-0 text-[#1B4332]"
                aria-hidden="true"
              />
              <span>{t("paceCalc.hrToggleLabel")}</span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              {estimate.hrGuidance.avgBpmRange && (
                <span className="rounded-md bg-[#FAF6F1] px-2 py-0.5 text-[11px] font-semibold text-[#1B4332] ring-1 ring-[#1B4332]/15">
                  {t("paceCalc.hrActiveBadge")}
                </span>
              )}
              <ChevronDown
                className={`h-4 w-4 text-[#4B5563] transition-transform ${
                  showHrPanel ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
          </button>

          {showHrPanel && (
            <div className="border-t border-[#E5E7EB] px-3.5 py-3">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="estimator-age"
                    className="block text-[11px] font-semibold text-[#374151]"
                  >
                    {t("paceCalc.ageLabel")}
                  </label>
                  <div className="mt-1 flex min-h-11 items-center rounded-lg border border-[#D1D5DB] bg-white px-2.5 focus-within:border-[#1B4332] focus-within:outline-2 focus-within:outline-[#1B4332]">
                    <input
                      ref={ageInputRef}
                      id="estimator-age"
                      type="number"
                      min={12}
                      max={95}
                      placeholder={t("paceCalc.agePlaceholder")}
                      value={hrInput.age ?? ""}
                      onChange={(e) =>
                        updateHrField("age", parseOptionalInt(e.target.value))
                      }
                      className="w-full bg-transparent text-sm font-bold text-[#111827] tabular-nums placeholder:font-normal placeholder:text-[#9CA3AF] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="estimator-max-hr"
                    className="block text-[11px] font-semibold text-[#374151]"
                  >
                    {t("paceCalc.maxHrLabel")}
                  </label>
                  <div className="mt-1 flex min-h-11 items-center rounded-lg border border-[#D1D5DB] bg-white px-2.5 focus-within:border-[#1B4332] focus-within:outline-2 focus-within:outline-[#1B4332]">
                    <input
                      id="estimator-max-hr"
                      type="number"
                      min={110}
                      max={230}
                      placeholder={
                        estimate.hrGuidance.tanakaMaxHr
                          ? t("paceCalc.maxHrAutoPlaceholder", {
                              bpm: estimate.hrGuidance.tanakaMaxHr,
                            })
                          : t("paceCalc.maxHrPlaceholder")
                      }
                      value={hrInput.maxHr ?? ""}
                      onChange={(e) =>
                        updateHrField("maxHr", parseOptionalInt(e.target.value))
                      }
                      className="w-full bg-transparent text-sm font-bold text-[#111827] tabular-nums placeholder:text-xs placeholder:font-normal placeholder:text-[#9CA3AF] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="estimator-resting-hr"
                    className="block text-[11px] font-semibold text-[#374151]"
                  >
                    {t("paceCalc.restingHrLabel")}
                  </label>
                  <div className="mt-1 flex min-h-11 items-center rounded-lg border border-[#D1D5DB] bg-white px-2.5 focus-within:border-[#1B4332] focus-within:outline-2 focus-within:outline-[#1B4332]">
                    <input
                      id="estimator-resting-hr"
                      type="number"
                      min={30}
                      max={110}
                      placeholder={t("paceCalc.restingHrPlaceholder")}
                      value={hrInput.restingHr ?? ""}
                      onChange={(e) =>
                        updateHrField(
                          "restingHr",
                          parseOptionalInt(e.target.value)
                        )
                      }
                      className="w-full bg-transparent text-sm font-bold text-[#111827] tabular-nums placeholder:font-normal placeholder:text-[#9CA3AF] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <p className="mt-2 text-[11px] leading-relaxed text-[#4B5563]">
                {t("paceCalc.hrHelper")}
              </p>
            </div>
          )}
        </div>

        {/* 4. Primary Finish Time, COT Buffer & HR Output Card */}
        <div className="rounded-2xl border border-[#1B4332]/20 bg-[#FAF6F1] p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-[#374151]">
              {t("paceCalc.outputLabel")}
            </span>
            <span className="text-[11px] font-medium text-[#4B5563] tabular-nums">
              {t("paceCalc.kmEffortUnit", { val: estimate.kmEffort.toFixed(1) })}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-2xl font-extrabold tracking-tight text-[#1B4332] tabular-nums sm:text-3xl">
              {formatDurationCompact(estimate.totalMinutes, hourUnit, minUnit)}
            </p>
            <p className="text-xs font-semibold text-[#374151] tabular-nums">
              {t("paceCalc.likelyRangeLabel", {
                min: formatDurationCompact(
                  estimate.likelyRangeMinutes.min,
                  hourUnit,
                  minUnit
                ),
                max: formatDurationCompact(
                  estimate.likelyRangeMinutes.max,
                  hourUnit,
                  minUnit
                ),
              })}
            </p>
          </div>

          {/* Moving / Stop / Altitude sub-strip */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-[#4B5563] tabular-nums">
            <span>
              {t("paceCalc.movingBreakdown", {
                moving: formatDurationCompact(
                  estimate.movingMinutes,
                  hourUnit,
                  minUnit
                ),
              })}
            </span>
            {estimate.stopMinutes > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {t("paceCalc.stopBreakdown", {
                    stop: formatDurationCompact(
                      estimate.stopMinutes,
                      hourUnit,
                      minUnit
                    ),
                  })}
                </span>
              </>
            )}
            {estimate.hasAltitudePenalty && (
              <span className="inline-flex items-center gap-1 rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#1B4332] ring-1 ring-[#1B4332]/15">
                <Mountain className="h-3 w-3" aria-hidden="true" />
                {t("paceCalc.altitudeFactorBadge", {
                  ele: estimate.maxElevationM,
                })}
              </span>
            )}
          </div>

          {/* Buffer to Finish COT Banner (when raceCotMinutes is set) */}
          {cotComp && (
            <div
              className={`mt-3 rounded-xl border px-3 py-2.5 ${
                cotComp.status === "missed"
                  ? "border-red-200 bg-red-50/90 text-red-950"
                  : cotComp.status === "warning" ||
                      cotComp.status === "caution_range"
                    ? "border-amber-300/80 bg-amber-50/90 text-amber-950"
                    : "border-emerald-200 bg-emerald-50/90 text-emerald-950"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  {cotComp.status === "missed" ? (
                    <MinusCircle
                      className="h-3.5 w-3.5 shrink-0 text-red-700"
                      aria-hidden="true"
                    />
                  ) : cotComp.status === "warning" ||
                    cotComp.status === "caution_range" ? (
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0 text-amber-700"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {t("paceCalc.cotBufferLabel", {
                      cot: formatDurationCompact(
                        cotComp.cotMinutes,
                        hourUnit,
                        minUnit
                      ),
                    })}
                  </span>
                </span>

                <span className="inline-flex items-center gap-1.5 text-sm font-extrabold tabular-nums">
                  <span>
                    {formatSignedBuffer(
                      cotComp.bufferMinutes,
                      hourUnit,
                      minUnit
                    )}
                  </span>
                  <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold">
                    {cotComp.status === "missed"
                      ? t("paceCalc.cotStatusMissed")
                      : cotComp.status === "warning"
                        ? t("paceCalc.cotStatusWarning")
                        : cotComp.status === "caution_range"
                          ? t("paceCalc.cotStatusCautionRange")
                          : t("paceCalc.cotStatusSafe")}
                  </span>
                </span>
              </div>

              {cotComp.status === "caution_range" && (
                <p className="mt-1 text-[11px] leading-relaxed font-medium text-amber-900 tabular-nums">
                  {t("paceCalc.cotCautionDetail", {
                    over: formatSignedBuffer(
                      cotComp.worstCaseBufferMinutes,
                      hourUnit,
                      minUnit
                    ),
                  })}
                </p>
              )}
            </div>
          )}

          {/* Target Heart Rate Zone strip */}
          <div className="mt-3 border-t border-[#1B4332]/15 pt-3">
            {estimate.hrGuidance.avgBpmRange ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[#374151]">
                      {t("paceCalc.targetHrLabel")}
                    </span>
                    {hrMethodLabel && (
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-[#4B5563] ring-1 ring-[#E5E7EB]">
                        {hrMethodLabel}
                      </span>
                    )}
                  </div>
                  {estimate.hrGuidance.climbCapBpm && (
                    <p className="mt-0.5 text-[11px] text-[#4B5563] tabular-nums">
                      {t("paceCalc.climbCapLabel", {
                        bpm: estimate.hrGuidance.climbCapBpm,
                      })}
                    </p>
                  )}
                </div>

                <p className="text-base font-extrabold text-[#1B4332] tabular-nums">
                  {estimate.hrGuidance.avgBpmRange.min} -{" "}
                  {estimate.hrGuidance.avgBpmRange.max} bpm
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#374151]">
                  {t("paceCalc.targetHrLabel")}:{" "}
                  <strong className="font-bold text-[#1B4332]">
                    {estimate.hrGuidance.zoneCode}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={handleOpenAndFocusAge}
                  className="cursor-pointer text-xs font-semibold text-[#1B4332] underline underline-offset-4 hover:text-[#143326] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
                >
                  {t("paceCalc.setAgeCta")}
                </button>
              </div>
            )}
          </div>

          {/* High effort ultra warning */}
          {estimate.highEffortLongRouteWarning && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50/90 px-3 py-2 text-[11px] leading-relaxed font-medium text-amber-950">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <span>{t("paceCalc.highEffortWarning")}</span>
            </div>
          )}
        </div>

        {/* 5. Pro Per-COP & COT Schedule */}
        {hasCutoffAccess && trackPoints.length > 0 && (
          <div className="border-t border-[#E5E7EB] pt-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Clock
                    className="h-4 w-4 shrink-0 text-[#1B4332]"
                    aria-hidden="true"
                  />
                  <h4 className="text-sm font-bold tracking-tight text-[#111827]">
                    {t("cutoff.title")}
                  </h4>
                </div>
                <p className="mt-0.5 text-xs font-medium text-[#4B5563]">
                  {t("cutoff.subtitle")}
                </p>
              </div>
            </div>

            <div className="mt-3 divide-y divide-[#E5E7EB]">
              {/* Default Stop WS */}
              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="cutoff-default-stop"
                    className="block text-xs font-semibold text-[#2D3436]"
                  >
                    {t("cutoff.defaultStopLabel")}
                  </label>
                  <p className="text-[11px] text-[#4B5563]">
                    {t("cutoff.defaultStopHelper")}
                  </p>
                </div>

                <div className="flex min-h-11 w-24 shrink-0 items-center rounded-xl border border-[#D1D5DB] bg-white px-3 focus-within:border-[#1B4332] focus-within:outline-2 focus-within:outline-[#1B4332]">
                  <input
                    id="cutoff-default-stop"
                    type="number"
                    min={0}
                    max={60}
                    value={defaultStopMinutes}
                    onChange={(e) =>
                      setDefaultStop(parseInt(e.target.value, 10) || 0)
                    }
                    className="w-full bg-transparent text-center text-sm font-bold text-[#2D3436] tabular-nums focus:outline-none"
                  />
                  <span className="shrink-0 text-xs font-semibold text-[#4B5563]">
                    {cutoffMinUnit}
                  </span>
                </div>
              </div>

              {/* Finish Clock Strip */}
              {finishEstimate && (
                <div className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-xs font-semibold text-[#2D3436]">
                      {t("cutoff.totalFinish")}
                    </p>
                    <p className="text-[11px] text-[#4B5563] tabular-nums">
                      {formatDurationCompact(
                        finishEstimate.projectedElapsedTimeMinutes,
                        cutoffHourUnit,
                        cutoffMinUnit
                      )}
                      {totalStopMinutes > 0 &&
                        ` · ${t("cutoff.totalStopSummary", { mins: totalStopMinutes })}`}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="flex items-center justify-end gap-1.5">
                      {finishEstimate.isNight && (
                        <Moon
                          className="h-3.5 w-3.5 text-indigo-700"
                          aria-label={t("cutoff.nightBadge")}
                        />
                      )}
                      <span className="text-lg font-extrabold text-[#1B4332]">
                        {finishEstimate.projectedClockTime}
                      </span>
                      {finishEstimate.dayOffset > 0 && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                          +{finishEstimate.dayOffset}d
                        </span>
                      )}
                    </div>
                    {hasAnyNight && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-indigo-800">
                        <Moon className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>{t("cutoff.nightBadge")}</span>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* COP / COT Tightest-Buffer Summary Banner */}
            {cutoffSummary.tightestPoint && (
              <div
                className={`mt-2.5 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-relaxed font-semibold tabular-nums ${
                  cutoffSummary.missedCount > 0
                    ? "border-red-200 bg-red-50/80 text-red-900"
                    : cutoffSummary.warningCount > 0
                      ? "border-amber-200 bg-amber-50/80 text-amber-900"
                      : "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                }`}
              >
                {cutoffSummary.missedCount > 0 ? (
                  <MinusCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700"
                    aria-hidden="true"
                  />
                ) : cutoffSummary.warningCount > 0 ? (
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {cutoffSummary.missedCount > 0
                    ? t("cutoff.summaryMissed", {
                        count: cutoffSummary.missedCount,
                        name: cutoffSummary.tightestPoint.name,
                        buffer: formatSignedBuffer(
                          cutoffSummary.tightestPoint.bufferMinutes,
                          cutoffHourUnit,
                          cutoffMinUnit
                        ),
                      })
                    : cutoffSummary.warningCount > 0
                      ? t("cutoff.summaryWarning", {
                          name: cutoffSummary.tightestPoint.name,
                          buffer: formatSignedBuffer(
                            cutoffSummary.tightestPoint.bufferMinutes,
                            cutoffHourUnit,
                            cutoffMinUnit
                          ),
                        })
                      : t("cutoff.summaryAllSafe", {
                          count: cutoffSummary.configuredCount,
                          name: cutoffSummary.tightestPoint.name,
                          buffer: formatSignedBuffer(
                            cutoffSummary.tightestPoint.bufferMinutes,
                            cutoffHourUnit,
                            cutoffMinUnit
                          ),
                        })}
                </span>
              </div>
            )}

            {/* Hint when user has not added checkpoints yet */}
            {waypoints.length === 0 && (
              <p className="mt-2 rounded-xl border border-dashed border-[#D1D5DB] bg-[#FAF6F1]/70 px-3 py-2 text-[11px] leading-relaxed text-[#4B5563]">
                {t("cutoff.noWaypointsHint")}
              </p>
            )}

            {/* Per-leg COP & Finish COT Cards */}
            {cutoffEstimates.length > 0 && (
              <div className="mt-3 space-y-2.5">
                {cutoffEstimates.map((est, idx) => {
                  const isEditableWp =
                    !!onUpdateWaypointMeta &&
                    !!est.waypointId &&
                    est.waypointId !== "__finish__"

                  return (
                    <div
                      key={est.waypointId || idx}
                      className={`rounded-xl border p-3 transition ${
                        est.status === "missed"
                          ? "border-red-200 bg-red-50/40"
                          : est.status === "warning"
                            ? "border-amber-200 bg-amber-50/40"
                            : est.isFinish
                              ? "border-[#1B4332]/30 bg-[#FAF6F1]"
                              : "border-[#E5E7EB] bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {est.isFinish && (
                              <Flag
                                className="h-3.5 w-3.5 shrink-0 text-[#1B4332]"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate text-sm font-bold text-[#111827]">
                              {est.name}
                            </span>
                            {!est.isFinish && est.isCop && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                {t("cutoff.copBadgeLabel")}{" "}
                                {copNumberByIndex[idx] ?? ""}
                              </span>
                            )}
                            {est.isNight && (
                              <span
                                title={t("cutoff.nightBadge")}
                                className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800"
                              >
                                <Moon className="h-2.5 w-2.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>

                          <p className="mt-0.5 text-[11px] font-medium text-[#4B5563] tabular-nums">
                            KM {est.distanceKm.toFixed(1)}{" "}
                            <span className="text-[#6B7280]">
                              (+{est.legDistanceKm.toFixed(1)})
                            </span>{" "}
                            ·{" "}
                            <span className="text-emerald-800">
                              +{est.legElevationGainM}m
                            </span>{" "}
                            /{" "}
                            <span className="text-[#457B9D]">
                              -{est.legElevationLossM}m
                            </span>{" "}
                            ·{" "}
                            {formatDurationCompact(
                              est.legDurationMinutes,
                              cutoffHourUnit,
                              cutoffMinUnit
                            )}
                          </p>
                        </div>

                        <div className="shrink-0 text-right tabular-nums">
                          <div className="flex items-center justify-end gap-1">
                            <span className="text-sm font-extrabold text-[#111827]">
                              {est.projectedClockTime}
                            </span>
                            {est.dayOffset > 0 && (
                              <span className="text-[10px] font-bold text-indigo-700">
                                +{est.dayOffset}d
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex justify-end">
                            <CutoffStatusBadge
                              status={est.status}
                              bufferMinutes={est.bufferMinutes}
                              hourUnit={cutoffHourUnit}
                              minUnit={cutoffMinUnit}
                            />
                          </div>
                        </div>
                      </div>

                      {(isEditableWp || est.officialCutoffClockTime) && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB]/80 pt-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {!est.isFinish && isEditableWp && (
                              <label className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#FAF6F1]/70 px-2 py-1 text-[11px] font-medium text-[#374151] focus-within:border-[#1B4332] focus-within:outline-2 focus-within:outline-[#1B4332]">
                                <Coffee
                                  className="h-3 w-3 text-[#4B5563]"
                                  aria-hidden="true"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  max={120}
                                  aria-label={t("cutoff.stopInputAria", {
                                    name: est.name,
                                  })}
                                  value={est.stopMinutes}
                                  onChange={(e) => {
                                    const parsed = parseInt(e.target.value, 10)
                                    onUpdateWaypointMeta(est.waypointId!, {
                                      stopMinutes: Number.isNaN(parsed)
                                        ? 0
                                        : Math.min(120, Math.max(0, parsed)),
                                    })
                                  }}
                                  className="w-9 bg-transparent text-center font-bold text-[#111827] tabular-nums focus:outline-none"
                                />
                                <span className="text-[10px] text-[#6B7280]">
                                  {cutoffMinUnit}
                                </span>
                              </label>
                            )}

                            {!est.isFinish && isEditableWp && (
                              <button
                                type="button"
                                role="switch"
                                aria-checked={est.isCop}
                                aria-label={t("cutoff.copToggleAria", {
                                  name: est.name,
                                })}
                                onClick={() =>
                                  onUpdateWaypointMeta(est.waypointId!, {
                                    isCop: !est.isCop,
                                  })
                                }
                                className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332] ${
                                  est.isCop
                                    ? "border-[#1B4332]/30 bg-[#1B4332]/10 text-[#1B4332]"
                                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#D1D5DB] hover:text-[#111827]"
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                                    est.isCop ? "bg-[#1B4332]" : "bg-[#D1D5DB]"
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-3 w-3 rounded-full bg-white shadow-2xs transition-transform ${
                                      est.isCop
                                        ? "translate-x-3.5"
                                        : "translate-x-0.5"
                                    }`}
                                  />
                                </span>
                                <span>{t("cutoff.copBadgeLabel")}</span>
                              </button>
                            )}

                            {!est.isFinish && isEditableWp && est.isCop ? (
                              <label className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#1B4332]/30 bg-white px-2 py-1 text-[11px] font-medium text-[#374151] focus-within:border-[#1B4332] focus-within:outline-2 focus-within:outline-[#1B4332]">
                                <Clock
                                  className="h-3 w-3 text-[#1B4332]"
                                  aria-hidden="true"
                                />
                                <input
                                  type="time"
                                  aria-label={t("cutoff.cutoffInputAria", {
                                    name: est.name,
                                  })}
                                  value={est.officialCutoffClockTime ?? ""}
                                  onChange={(e) =>
                                    onUpdateWaypointMeta(est.waypointId!, {
                                      isCop: true,
                                      cutoffTime: e.target.value || undefined,
                                    })
                                  }
                                  className="bg-transparent text-xs font-bold text-[#111827] tabular-nums focus:outline-none"
                                />
                              </label>
                            ) : est.officialCutoffClockTime ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-bold text-[#374151] tabular-nums">
                                <span className="text-[10px] font-bold text-[#1B4332]">
                                  {est.isFinish
                                    ? t("cutoff.cotBadgeLabel")
                                    : t("cutoff.copBadgeLabel")}
                                </span>
                                <span>{est.officialCutoffClockTime}</span>
                              </span>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
