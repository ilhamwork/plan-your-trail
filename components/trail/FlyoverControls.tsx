"use client"

import type { CSSProperties } from "react"
import {
  Play,
  Pause,
  RotateCcw,
  Video,
  X,
  Square,
  RectangleHorizontal,
  RectangleVertical,
  MapPin,
  MapPinOff,
} from "lucide-react"
import { useI18n } from "@/lib/i18n/context"
import type { InterpolatedFlyoverState } from "./map/flyover-math"
import type {
  FlyoverAspectRatio,
  FlyoverScope,
  FlyoverSpeed,
} from "./hooks/useFlyoverPlayback"

// True outer-stroke styles (`paint-order: stroke fill`) so text stands out cleanly on any terrain without shadow or background box
const OUTLINED_LABEL_STYLE: CSSProperties = {
  paintOrder: "stroke fill",
  WebkitTextStroke: "2px rgba(0, 0, 0, 0.9)",
}

const OUTLINED_VALUE_STYLE: CSSProperties = {
  paintOrder: "stroke fill",
  WebkitTextStroke: "2.5px rgba(0, 0, 0, 0.92)",
}

const OUTLINED_TITLE_STYLE: CSSProperties = {
  paintOrder: "stroke fill",
  WebkitTextStroke: "2.5px rgba(0, 0, 0, 0.92)",
}

const LOGO_DROP_SHADOW_STYLE: CSSProperties = {
  filter:
    "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.95)) drop-shadow(0 2px 8px rgba(0, 0, 0, 0.8))",
}

interface FlyoverViewportOverlayProps {
  state: InterpolatedFlyoverState | null
  title: string
  aspectRatio: FlyoverAspectRatio
}

/**
 * Pure transparent WYSIWYG overlay rendered inside the 16:9 or 9:16 map viewport.
 * Displays the PlanYourTrail logo, outlined route title, and outlined real-time stats (no background card).
 */
export function FlyoverViewportOverlay({
  state,
  title,
  aspectRatio,
}: FlyoverViewportOverlayProps) {
  const { t } = useI18n()

  const distKm = state ? (state.sliceDistance / 1000).toFixed(2) : "0.00"
  const eleM = state ? Math.round(state.point.ele) : 0
  const gainM = state ? Math.round(state.cumulativeGain) : 0
  const gradeVal = state ? state.point.gradient : 0
  const gradeStr = `${gradeVal > 0 ? "+" : ""}${gradeVal.toFixed(0)}%`

  const isVertical = aspectRatio === "9:16"

  const statsItems = [
    { label: t("flyover.statDistance"), value: distKm, unit: "km" },
    { label: t("flyover.statElevation"), value: eleM, unit: "m" },
    { label: t("flyover.statGain"), value: `+${gainM}`, unit: "m" },
    { label: t("flyover.statGrade"), value: gradeStr, unit: "" },
  ]

  const renderStatsRow = (gapClass: string) => (
    <div className={`flex flex-wrap items-start justify-center ${gapClass}`}>
      {statsItems.map((item) => (
        <div key={item.label} className="flex flex-col items-center">
          <div
            className="text-[8px] leading-none font-bold tracking-wider text-slate-100 uppercase sm:text-[9px]"
            style={OUTLINED_LABEL_STYLE}
          >
            {item.label}
          </div>
          <div
            className="mt-0.5 text-base leading-tight font-extrabold tracking-tight text-white tabular-nums sm:text-lg"
            style={OUTLINED_VALUE_STYLE}
          >
            {item.value}
            {item.unit && (
              <span className="ml-0.5 text-[12px] font-bold sm:text-[13.5px]">
                {item.unit}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  )

  if (isVertical) {
    return (
      <div
        data-testid="flyover-viewport-overlay"
        className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center px-3 pt-4 text-center sm:px-4 sm:pt-5"
      >
        {/* Vertical Top-Center: Logo separated higher at top */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/text-logo-white.png"
          alt="PlanYourTrail"
          className="h-6 w-auto select-none sm:h-7"
          style={LOGO_DROP_SHADOW_STYLE}
        />

        {/* Upper 1/3 Block: Title (slightly smaller than logo) + Stats */}
        <div className="mt-10 flex max-w-full flex-col items-center sm:mt-14">
          {title && (
            <div
              className="line-clamp-2 max-w-full text-base leading-tight font-extrabold tracking-tight text-white sm:text-lg"
              style={OUTLINED_TITLE_STYLE}
            >
              {title}
            </div>
          )}

          <div className="mt-2">{renderStatsRow("gap-x-3.5 gap-y-1.5")}</div>
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="flyover-viewport-overlay"
      className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-between px-4 pt-3.5 pb-16 sm:px-6 sm:pt-4 sm:pb-18"
    >
      {/* Landscape Top-Center: Logo */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/text-logo-white.png"
        alt="PlanYourTrail"
        className="h-6 w-auto select-none sm:h-7"
        style={LOGO_DROP_SHADOW_STYLE}
      />

      {/* Landscape Bottom-Center: Title grouped right above spread stats, closer to bottom */}
      <div className="flex max-w-full flex-col items-center text-center">
        {title && (
          <div
            className="line-clamp-1 max-w-xl text-base leading-tight font-extrabold tracking-tight text-white sm:text-lg"
            style={OUTLINED_TITLE_STYLE}
          >
            {title}
          </div>
        )}
        <div className="mt-1.5">{renderStatsRow("gap-x-6 gap-y-1.5 sm:gap-x-9")}</div>
      </div>
    </div>
  )
}

interface FlyoverControlsProps {
  state: InterpolatedFlyoverState | null
  timelineProgress: number
  isPlaying: boolean
  speed: FlyoverSpeed
  aspectRatio: FlyoverAspectRatio
  scope: FlyoverScope
  showMarkers: boolean
  hasValidSegment: boolean
  isRecording: boolean
  canExportVideo: boolean
  statusMessage?: string | null
  errorMessage?: string | null
  onTogglePlay: () => void
  onSeek: (progress0to1: number) => void
  onSpeedChange: (speed: FlyoverSpeed) => void
  onAspectRatioChange: (ratio: FlyoverAspectRatio) => void
  onToggleMarkers: () => void
  onScopeChange: (scope: FlyoverScope) => void
  onStartExport: () => void
  onCancelExport: () => void
  onExit: () => void
}

const SPEED_OPTIONS: FlyoverSpeed[] = [1, 2, 3]

const ACTION_BTN_BASE =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/10 text-xs font-bold text-white tabular-nums transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"

const ACTION_BTN_ACTIVE =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white bg-white text-xs font-bold text-slate-950 tabular-nums transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"

const ACTION_BTN_GREEN =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-emerald-500 bg-emerald-600 text-xs font-bold text-white tabular-nums transition hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"

const ACTION_BTN_RED =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-red-500 bg-red-600 text-xs font-bold text-white tabular-nums transition hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"

export function FlyoverControls({
  state,
  timelineProgress,
  isPlaying,
  speed,
  aspectRatio,
  scope,
  showMarkers,
  hasValidSegment,
  isRecording,
  canExportVideo,
  statusMessage,
  errorMessage,
  onTogglePlay,
  onSeek,
  onSpeedChange,
  onAspectRatioChange,
  onToggleMarkers,
  onScopeChange,
  onStartExport,
  onCancelExport,
  onExit,
}: FlyoverControlsProps) {
  const { t } = useI18n()

  const progress = timelineProgress ?? state?.progress ?? 0
  const isFinished = progress >= 0.999 && !isPlaying
  const recordingPct = Math.round(progress * 100)
  const nextSpeed =
    SPEED_OPTIONS[(SPEED_OPTIONS.indexOf(speed) + 1) % SPEED_OPTIONS.length]

  return (
    <div
      data-testid="flyover-hud"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 p-3 sm:p-4"
    >
      {/* Status / Error Feedback Toast */}
      {(errorMessage || statusMessage) && (
        <div
          role={errorMessage ? "alert" : "status"}
          className={`pointer-events-auto rounded-full border px-4 py-1.5 text-xs font-semibold shadow-md backdrop-blur-xs ${
            errorMessage
              ? "border-red-400/50 bg-red-950/90 text-red-100"
              : "border-emerald-400/40 bg-emerald-950/90 text-emerald-100"
          }`}
        >
          {errorMessage ?? statusMessage}
        </div>
      )}

      {/* Floating Overlay Player Bar (HTML DOM overlay — never captured in exported video) */}
      <div className="pointer-events-auto w-full max-w-4xl rounded-2xl border border-white/15 bg-slate-950/80 px-3 py-2.5 text-white shadow-2xl backdrop-blur-md sm:px-4 sm:py-3">
        {/* Timeline Scrubber */}
        <div className="pb-2.5">
          <input
            type="range"
            min={0}
            max={1000}
            step={1}
            disabled={isRecording}
            value={Math.round(progress * 1000)}
            onChange={(e) => onSeek(Number(e.target.value) / 1000)}
            aria-label={t("flyover.scrubberAria")}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-[#FC4C02] disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        {/* Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Play / Pause / Replay */}
            <button
              type="button"
              disabled={isRecording}
              onClick={onTogglePlay}
              aria-label={
                isFinished
                  ? t("flyover.replay")
                  : isPlaying
                    ? t("flyover.pause")
                    : t("flyover.play")
              }
              className={`${!isPlaying || isFinished ? ACTION_BTN_GREEN : ACTION_BTN_BASE} w-9`}
            >
              {isFinished ? (
                <RotateCcw className="h-3.5 w-3.5" />
              ) : isPlaying ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
            </button>

            {/* Aspect Ratio Selector: 16:9 (Horizontal) vs 9:16 (Vertical) */}
            <div
              role="group"
              aria-label={t("flyover.ratioAria")}
              className="inline-flex items-center gap-1.5"
            >
              <button
                type="button"
                disabled={isRecording}
                onClick={() => onAspectRatioChange("16:9")}
                aria-pressed={aspectRatio === "16:9"}
                title={t("flyover.ratioHorizontalTitle")}
                data-testid="flyover-ratio-16-9"
                className={`${aspectRatio === "16:9" ? ACTION_BTN_ACTIVE : ACTION_BTN_BASE} w-9`}
              >
                <RectangleHorizontal className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={isRecording}
                onClick={() => onAspectRatioChange("9:16")}
                aria-pressed={aspectRatio === "9:16"}
                title={t("flyover.ratioVerticalTitle")}
                data-testid="flyover-ratio-9-16"
                className={`${aspectRatio === "9:16" ? ACTION_BTN_ACTIVE : ACTION_BTN_BASE} w-9`}
              >
                <RectangleVertical className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Single Cycling Speed Button (1x -> 2x -> 3x -> 1x) */}
            <button
              type="button"
              disabled={isRecording}
              onClick={() => onSpeedChange(nextSpeed)}
              aria-label={`${t("flyover.speedAria")}: ${speed}x`}
              title={`${t("flyover.speedAria")}: ${speed}x`}
              data-testid="flyover-speed-btn"
              className={`${ACTION_BTN_BASE} min-w-10 px-3`}
            >
              {speed}x
            </button>

            {/* Show / Hide Route Markers Toggle */}
            <button
              type="button"
              disabled={isRecording}
              onClick={onToggleMarkers}
              title={
                showMarkers
                  ? t("flyover.hideMarkers")
                  : t("flyover.showMarkers")
              }
              aria-label={t("flyover.markersAria")}
              aria-pressed={showMarkers}
              data-testid="flyover-markers-toggle"
              className={`${showMarkers ? ACTION_BTN_ACTIVE : ACTION_BTN_BASE} w-9`}
            >
              {showMarkers ? (
                <MapPin className="h-3.5 w-3.5" />
              ) : (
                <MapPinOff className="h-3.5 w-3.5" />
              )}
            </button>

            {/* Route vs Active Segment Scope Toggle */}
            {hasValidSegment && (
              <button
                type="button"
                disabled={isRecording}
                onClick={() =>
                  onScopeChange(scope === "segment" ? "full" : "segment")
                }
                aria-label={t("flyover.scopeAria")}
                className={`${ACTION_BTN_BASE} px-3.5`}
              >
                {scope === "segment"
                  ? t("flyover.scopeSegment")
                  : t("flyover.scopeFull")}
              </button>
            )}
          </div>

          {/* Right Actions: Export Video & Close */}
          <div className="flex items-center gap-1.5">
            {canExportVideo &&
              (isRecording ? (
                <button
                  type="button"
                  onClick={onCancelExport}
                  title={t("flyover.recordingBtn").replace(
                    "{pct}",
                    String(recordingPct)
                  )}
                  aria-label={t("flyover.recordingBtn").replace(
                    "{pct}",
                    String(recordingPct)
                  )}
                  className={`${ACTION_BTN_RED} px-3`}
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>{recordingPct}%</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStartExport}
                  title={t("flyover.exportVideoBtn")}
                  aria-label={t("flyover.exportVideoBtn")}
                  className={`${ACTION_BTN_BASE} w-9`}
                >
                  <Video className="h-3.5 w-3.5" />
                </button>
              ))}

            <button
              type="button"
              onClick={onExit}
              title={t("flyover.exit")}
              aria-label={t("flyover.exitAria")}
              className={`${ACTION_BTN_BASE} w-9`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
