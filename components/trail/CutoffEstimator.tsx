"use client"

import { useState, useMemo } from "react"
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  Moon,
  Flag,
  FileDown,
  Loader2,
  Coffee,
} from "lucide-react"

import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import type { Waypoint, TrackPoint, RouteStats } from "@/lib/types"
import {
  calculateCutoffSchedule,
  formatDurationCompact,
  formatPaceMinPerKm,
  formatSignedBuffer,
  summarizeCutoffSchedule,
  type CheckpointEstimate,
  type FatigueLevel,
  type RunnerEstimatorProfile,
} from "@/lib/pace/cutoff"

export interface CutoffEstimatorProps {
  waypoints: Waypoint[]
  trackPoints: TrackPoint[]
  stats: RouteStats
  raceDate?: string
  embedded?: boolean
  runnerProfile?: RunnerEstimatorProfile
  raceCotMinutes?: number | null
  startTime?: string
  paceMin?: number
  paceSec?: number
  onPaceChange?: (min: number, sec: number) => void
  fatigueLevel?: FatigueLevel
  onFatigueChange?: (level: FatigueLevel) => void
  defaultStopMinutes?: number
  onDefaultStopMinutesChange?: (mins: number) => void
  onUpdateWaypointMeta?: (
    id: string,
    meta: { isCop?: boolean; cutoffTime?: string; stopMinutes?: number }
  ) => void
  onExportPdf?: () => void
  isExportingPdf?: boolean
}

function StatusBadge({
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

export function CutoffEstimator({
  waypoints,
  trackPoints,
  raceDate,
  embedded = false,
  runnerProfile,
  raceCotMinutes = null,
  startTime = "06:00",
  paceMin: controlledPaceMin,
  paceSec: controlledPaceSec,
  onPaceChange,
  fatigueLevel: controlledFatigue,
  onFatigueChange,
  defaultStopMinutes: controlledDefaultStop,
  onDefaultStopMinutesChange,
  onUpdateWaypointMeta,
  onExportPdf,
  isExportingPdf = false,
}: CutoffEstimatorProps) {
  const { can, isLoading: authLoading } = useEntitlements()
  const { t } = useI18n()
  const hasCutoffAccess = can("cutoff_estimator")
  const canExportPdf = can("export_pdf")

  const [localPaceMin, setLocalPaceMin] = useState(7)
  const [localPaceSec, setLocalPaceSec] = useState(30)
  const [localFatigue, setLocalFatigue] = useState<FatigueLevel>("moderate")
  const [localDefaultStop, setLocalDefaultStop] = useState(5)

  const paceMin = controlledPaceMin ?? localPaceMin
  const paceSec = controlledPaceSec ?? localPaceSec
  const fatigueLevel = controlledFatigue ?? localFatigue
  const defaultStopMinutes = controlledDefaultStop ?? localDefaultStop

  const setPace = (m: number, s: number) =>
    onPaceChange
      ? onPaceChange(Math.max(1, m), Math.min(59, Math.max(0, s)))
      : (setLocalPaceMin(Math.max(1, m)),
        setLocalPaceSec(Math.min(59, Math.max(0, s))))
  const setFatigue = (lvl: FatigueLevel) =>
    onFatigueChange ? onFatigueChange(lvl) : setLocalFatigue(lvl)
  const setDefaultStop = (mins: number) => {
    const clamped = Math.min(60, Math.max(0, mins))
    if (onDefaultStopMinutesChange) onDefaultStopMinutesChange(clamped)
    else setLocalDefaultStop(clamped)
  }

  const basePaceMinPerKm = paceMin + paceSec / 60

  const estimates = useMemo(() => {
    if (!hasCutoffAccess || trackPoints.length === 0) return []
    return calculateCutoffSchedule({
      waypoints,
      trackPoints,
      basePaceMinPerKm,
      runnerProfile,
      raceCotMinutes,
      startTimeStr: startTime,
      fatigueLevel,
      defaultStopMinutes,
      raceDate,
      useKmEffort: true,
      finishLabel: t("cutoff.finishLabel"),
    })
  }, [
    waypoints,
    trackPoints,
    basePaceMinPerKm,
    runnerProfile,
    raceCotMinutes,
    startTime,
    fatigueLevel,
    defaultStopMinutes,
    raceDate,
    hasCutoffAccess,
    t,
  ])

  const cutoffSummary = useMemo(
    () => summarizeCutoffSchedule(estimates),
    [estimates]
  )

  if (!authLoading && !hasCutoffAccess) {
    return null
  }

  if (trackPoints.length === 0) {
    return null
  }

  const finishEstimate = estimates[estimates.length - 1]
  const totalStopMinutes = finishEstimate?.cumulativeStopMinutes ?? 0
  const hasAnyNight = estimates.some((e) => e.isNight)
  const hourUnit = t("cutoff.hoursUnit")
  const minUnit = t("cutoff.minUnit")

  // Number active intermediate COPs sequentially (COP 1, COP 2, ...) to match Hourly Weather badges
  const copNumberByIndex = estimates.reduce<{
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

  const fatigueOptions: { value: FatigueLevel; label: string }[] = [
    { value: "none", label: t("cutoff.fatigueNone") },
    { value: "moderate", label: t("cutoff.fatigueModerate") },
    { value: "ultra", label: t("cutoff.fatigueUltra") },
  ]

  const ContainerTag = embedded ? "div" : "section"

  return (
    <ContainerTag
      aria-label={!embedded ? t("cutoff.title") : undefined}
      className={embedded ? "border-t border-[#E5E7EB] pt-5" : "py-1"}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Clock
              className="h-4 w-4 shrink-0 text-[#1B4332]"
              aria-hidden="true"
            />
            {embedded ? (
              <h4 className="text-sm font-bold tracking-tight text-[#111827]">
                {t("cutoff.title")}
              </h4>
            ) : (
              <h3 className="text-xl font-bold tracking-tight text-[#111827]">
                {t("cutoff.title")}
              </h3>
            )}
          </div>
          <p className="mt-0.5 text-xs font-medium text-[#4B5563]">
            {t("cutoff.subtitle")}
          </p>
        </div>

        {!embedded && canExportPdf && onExportPdf && (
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

      {/* Controls */}
      <div className="mt-3 divide-y divide-[#E5E7EB]">
        {/* Default Stop WS (Start Time & COT come from Route Details) */}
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
              {minUnit}
            </span>
          </div>
        </div>

        {/* Legacy standalone Base Pace & Fatigue controls */}
        {!runnerProfile && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <label
                  htmlFor="cutoff-pace-min"
                  className="text-xs font-semibold text-[#2D3436]"
                >
                  {t("cutoff.paceLabel")}
                </label>
                <p className="text-[11px] text-[#4B5563]">
                  {t("cutoff.paceHelper")}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex min-h-11 items-center rounded-xl border border-[#D1D5DB] bg-white px-2">
                  <input
                    id="cutoff-pace-min"
                    type="number"
                    min={3}
                    max={25}
                    aria-label={t("cutoff.paceMinAria")}
                    value={paceMin}
                    onChange={(e) =>
                      setPace(parseInt(e.target.value, 10) || 1, paceSec)
                    }
                    className="w-10 bg-transparent text-center text-sm font-bold text-[#2D3436] tabular-nums focus-visible:outline-2 focus-visible:outline-[#1B4332]"
                  />
                  <span className="text-xs font-bold text-[#4B5563]">:</span>
                  <input
                    id="cutoff-pace-sec"
                    type="number"
                    min={0}
                    max={59}
                    step={5}
                    aria-label={t("cutoff.paceSecAria")}
                    value={paceSec.toString().padStart(2, "0")}
                    onChange={(e) =>
                      setPace(paceMin, parseInt(e.target.value, 10) || 0)
                    }
                    className="w-10 bg-transparent text-center text-sm font-bold text-[#2D3436] tabular-nums focus-visible:outline-2 focus-visible:outline-[#1B4332]"
                  />
                </div>
                <span className="text-xs font-semibold text-[#4B5563]">/km</span>
              </div>
            </div>

            <div className="py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#2D3436]">
                  {t("cutoff.fatigueLabel")}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#4B5563]">
                {t("cutoff.fatigueHelper")}
              </p>
              <div
                role="radiogroup"
                aria-label={t("cutoff.fatigueLabel")}
                className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] p-1"
              >
                {fatigueOptions.map((opt) => {
                  const active = fatigueLevel === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setFatigue(opt.value)}
                      className={`min-h-10 cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-[#1B4332] ${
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
            </div>
          </>
        )}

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
                  hourUnit,
                  minUnit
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
                    hourUnit,
                    minUnit
                  ),
                })
              : cutoffSummary.warningCount > 0
                ? t("cutoff.summaryWarning", {
                    name: cutoffSummary.tightestPoint.name,
                    buffer: formatSignedBuffer(
                      cutoffSummary.tightestPoint.bufferMinutes,
                      hourUnit,
                      minUnit
                    ),
                  })
                : t("cutoff.summaryAllSafe", {
                    count: cutoffSummary.configuredCount,
                    name: cutoffSummary.tightestPoint.name,
                    buffer: formatSignedBuffer(
                      cutoffSummary.tightestPoint.bufferMinutes,
                      hourUnit,
                      minUnit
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
      {estimates.length > 0 && (
        <div className="mt-3 space-y-2.5">
          {estimates.map((est, idx) => {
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
                        hourUnit,
                        minUnit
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
                      <StatusBadge
                        status={est.status}
                        bufferMinutes={est.bufferMinutes}
                        hourUnit={hourUnit}
                        minUnit={minUnit}
                      />
                    </div>
                  </div>
                </div>

                {(isEditableWp ||
                  est.officialCutoffClockTime ||
                  (!runnerProfile && est.maxPaceForCutoffMinPerKm)) && (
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
                            {minUnit}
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
                                est.isCop ? "translate-x-3.5" : "translate-x-0.5"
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

                    {!runnerProfile && est.maxPaceForCutoffMinPerKm !== null && (
                      <span
                        className={`text-[11px] font-semibold tabular-nums ${
                          est.status === "missed"
                            ? "text-red-700"
                            : est.status === "warning"
                              ? "text-amber-800"
                              : "text-[#4B5563]"
                        }`}
                      >
                        {t("cutoff.maxPaceHint", {
                          pace: formatPaceMinPerKm(est.maxPaceForCutoffMinPerKm),
                        })}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </ContainerTag>
  )
}
