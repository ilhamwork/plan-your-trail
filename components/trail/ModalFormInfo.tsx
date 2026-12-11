"use client"

import { useState, useRef } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Flag, Calendar, Clock, Timer, X } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"
import {
  computeRaceWeatherWindow,
  DEFAULT_RACE_START_TIME,
  MAX_CUTOFF_HOURS,
  splitCutoffHoursToHhMm,
} from "@/lib/weather/window"

export interface RouteDetailsData {
  raceName: string
  raceDate: string
  startTime?: string
  cutoffHours?: number | null
}

interface ModalFormInfoProps {
  isOpen: boolean
  routeDetails: RouteDetailsData
  onChange: (details: RouteDetailsData) => void
  onSubmit: (e: React.FormEvent) => void
  onCancel: () => void
  isSubmitting?: boolean
}

function CotDurationInput({
  initialCutoffHours,
  onCutoffChange,
}: {
  initialCutoffHours?: number | null
  onCutoffChange: (nextCutoffHours: number | null) => void
}) {
  const { t } = useI18n()
  const cotMinsRef = useRef<HTMLInputElement>(null)

  const initialParts = splitCutoffHoursToHhMm(initialCutoffHours)
  const [cotHh, setCotHh] = useState(() =>
    initialParts ? String(initialParts.hours).padStart(2, "0") : ""
  )
  const [cotMm, setCotMm] = useState(() =>
    initialParts ? String(initialParts.minutes).padStart(2, "0") : ""
  )

  const emitFromStrings = (nextHh: string, nextMm: string) => {
    if (!nextHh && !nextMm) {
      onCutoffChange(null)
      return
    }
    const h = Math.min(MAX_CUTOFF_HOURS, parseInt(nextHh || "0", 10) || 0)
    const m =
      h >= MAX_CUTOFF_HOURS
        ? 0
        : Math.min(59, parseInt(nextMm || "0", 10) || 0)
    const totalMins = h * 60 + m
    onCutoffChange(totalMins > 0 ? totalMins / 60 : null)
  }

  const handleHoursChange = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 3)
    if (!digits) {
      setCotHh("")
      emitFromStrings("", cotMm)
      return
    }
    const clampedH = Math.min(MAX_CUTOFF_HOURS, parseInt(digits, 10))
    const nextHh = String(clampedH)
    const nextMm = clampedH >= MAX_CUTOFF_HOURS && cotMm ? "00" : cotMm
    setCotHh(nextHh)
    if (nextMm !== cotMm) setCotMm(nextMm)
    emitFromStrings(nextHh, nextMm)
  }

  const handleMinsChange = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 2)
    if (!digits) {
      setCotMm("")
      emitFromStrings(cotHh, "")
      return
    }
    const currentH = parseInt(cotHh || "0", 10) || 0
    const clampedM =
      currentH >= MAX_CUTOFF_HOURS ? 0 : Math.min(59, parseInt(digits, 10))
    const nextMm =
      digits.length === 2
        ? String(clampedM).padStart(2, "0")
        : String(clampedM)
    setCotMm(nextMm)
    emitFromStrings(cotHh, nextMm)
  }

  const handleBlur = () => {
    if (!cotHh && !cotMm) return
    const h = Math.min(MAX_CUTOFF_HOURS, parseInt(cotHh || "0", 10) || 0)
    const m =
      h >= MAX_CUTOFF_HOURS
        ? 0
        : Math.min(59, parseInt(cotMm || "0", 10) || 0)
    if (h * 60 + m <= 0) {
      setCotHh("")
      setCotMm("")
      return
    }
    setCotHh(String(h).padStart(2, "0"))
    setCotMm(String(m).padStart(2, "0"))
  }

  const handleClear = () => {
    setCotHh("")
    setCotMm("")
    onCutoffChange(null)
  }

  return (
    <div className="relative flex items-center rounded-lg border border-input bg-background py-2.5 pr-2 pl-9 text-sm tabular-nums transition-all focus-within:border-primary focus-within:ring-1 focus-within:ring-ring">
      <Timer
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        id="modal-cot-hours"
        type="text"
        inputMode="numeric"
        aria-label={t("paceCalc.cotHoursAria")}
        placeholder="HH"
        value={cotHh}
        onChange={(e) => handleHoursChange(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === ":") {
            e.preventDefault()
            cotMinsRef.current?.focus()
            cotMinsRef.current?.select()
          }
        }}
        className="w-8 bg-transparent text-center font-medium text-foreground placeholder:text-muted-foreground focus:outline-none"
      />
      <span
        className="px-0.5 font-bold text-muted-foreground select-none"
        aria-hidden="true"
      >
        :
      </span>
      <input
        ref={cotMinsRef}
        id="modal-cot-minutes"
        type="text"
        inputMode="numeric"
        aria-label={t("paceCalc.cotMinutesAria")}
        placeholder="MM"
        value={cotMm}
        onChange={(e) => handleMinsChange(e.target.value)}
        onBlur={handleBlur}
        className="w-8 bg-transparent text-center font-medium text-foreground placeholder:text-muted-foreground focus:outline-none"
      />

      {(cotHh || cotMm) && (
        <button
          type="button"
          onClick={handleClear}
          aria-label={t("paceCalc.cotClearAria")}
          title={t("paceCalc.cotClearAria")}
          className="ml-auto flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export function ModalFormInfo({
  isOpen,
  routeDetails,
  onChange,
  onSubmit,
  onCancel,
  isSubmitting = false,
}: ModalFormInfoProps) {
  const { t } = useI18n()

  const effectiveStartTime = routeDetails.startTime || DEFAULT_RACE_START_TIME
  const windowPreview = computeRaceWeatherWindow(
    routeDetails.raceDate,
    effectiveStartTime,
    routeDetails.cutoffHours
  )

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-2000 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-xl"
          >
            <div className="bg-[#1B4332] p-5 text-white">
              <h3 className="heading-2 text-white">{t("raceModal.title")}</h3>
              <p className="mt-1 text-subhead text-white/85">
                {t("raceModal.subtitle")}
              </p>
            </div>

            <form onSubmit={onSubmit} className="p-5">
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="modal-race-name"
                    className="mb-1.5 block text-xs font-semibold tracking-wider text-muted-foreground"
                  >
                    {t("raceModal.raceNameLabel")}{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Flag className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="modal-race-name"
                      type="text"
                      required
                      value={routeDetails.raceName}
                      onChange={(e) =>
                        onChange({
                          ...routeDetails,
                          raceName: e.target.value,
                        })
                      }
                      placeholder={t("raceModal.raceNamePlaceholder")}
                      className="w-full rounded-lg border border-input bg-background py-2.5 pr-4 pl-9 text-sm text-foreground placeholder:text-muted-foreground transition-all outline-none focus:border-primary focus:ring-1 focus:ring-ring"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="modal-race-date"
                    className="mb-1.5 block text-xs font-semibold tracking-wider text-muted-foreground"
                  >
                    {t("raceModal.raceDateLabel")}{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Calendar className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="modal-race-date"
                      type="date"
                      required
                      value={routeDetails.raceDate}
                      onChange={(e) =>
                        onChange({
                          ...routeDetails,
                          raceDate: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-input bg-background py-2.5 pr-4 pl-9 text-sm text-foreground transition-all outline-none focus:border-primary focus:ring-1 focus:ring-ring"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="modal-start-time"
                      className="mb-1.5 block text-xs font-semibold tracking-wider text-muted-foreground"
                    >
                      {t("raceModal.startTimeLabel")}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Clock className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        id="modal-start-time"
                        type="time"
                        required
                        value={effectiveStartTime}
                        onChange={(e) =>
                          onChange({
                            ...routeDetails,
                            startTime:
                              e.target.value || DEFAULT_RACE_START_TIME,
                          })
                        }
                        className="w-full rounded-lg border border-input bg-background py-2.5 pr-3 pl-9 text-sm text-foreground tabular-nums transition-all outline-none focus:border-primary focus:ring-1 focus:ring-ring"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="modal-cot-hours"
                      className="mb-1.5 block text-xs font-semibold tracking-wider text-muted-foreground"
                    >
                      {t("raceModal.cotHoursLabel")}
                    </label>
                    <CotDurationInput
                      initialCutoffHours={routeDetails.cutoffHours}
                      onCutoffChange={(nextCutoffHours) =>
                        onChange({
                          ...routeDetails,
                          cutoffHours: nextCutoffHours,
                        })
                      }
                    />
                  </div>
                </div>

                {windowPreview.hasCutoffWindow && windowPreview.endClockTime ? (
                  <p className="rounded-lg border border-primary/20 bg-secondary px-3 py-2 text-xs font-medium text-primary tabular-nums">
                    {windowPreview.endDayOffset > 0
                      ? t("raceModal.schedulePreviewMulti", {
                          start: windowPreview.startTime,
                          end: windowPreview.endClockTime,
                          days: windowPreview.endDayOffset,
                          totalDays: windowPreview.dates.length,
                        })
                      : t("raceModal.schedulePreviewSingle", {
                          start: windowPreview.startTime,
                          end: windowPreview.endClockTime,
                        })}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    {t("raceModal.cotHoursOptionalHint")}
                  </p>
                )}
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={onCancel}
                  className="flex-1 cursor-pointer rounded-xl border border-border py-2.5 text-sm font-semibold text-muted-foreground transition-all hover:bg-muted hover:text-foreground"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={
                    !routeDetails.raceName ||
                    !routeDetails.raceDate ||
                    isSubmitting
                  }
                  className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground transition-all hover:opacity-90 active:scale-98 disabled:opacity-50"
                >
                  {isSubmitting && (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{
                        repeat: Infinity,
                        duration: 1,
                        ease: "linear",
                      }}
                      className="h-4 w-4 rounded-full border-2 border-white/20 border-t-white"
                    />
                  )}
                  {isSubmitting
                    ? t("raceModal.savingBtn")
                    : t("raceModal.continueBtn")}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
