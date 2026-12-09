"use client"

import { useState, type CSSProperties } from "react"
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
  Palette,
  Flag,
  Droplets,
  Utensils,
  Tent,
  Mountain,
  AlertTriangle,
  HeartPulse,
  Sun,
  Sunrise,
  Sunset,
  Moon,
  CloudRain,
  CloudLightning,
  Sparkles,
  Clock,
} from "lucide-react"
import { useI18n } from "@/lib/i18n/context"
import type {
  FlyoverEnvMode,
  FlyoverWaypointStyle,
  WaypointIconType,
} from "@/lib/types"
import type { InterpolatedFlyoverState } from "./map/flyover-math"
import type { FlyoverEnvironmentState } from "./map/flyover-environment"
import {
  FLYOVER_COLOR_PRESETS,
  FLYOVER_WAYPOINT_ICONS,
} from "./map/map-constants"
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
  environment?: FlyoverEnvironmentState | null
  title: string
  aspectRatio: FlyoverAspectRatio
}

function formatEnvBadgeText(env?: FlyoverEnvironmentState | null): string | null {
  if (!env) return null
  const phaseLabel =
    env.solarPhase === "sunrise"
      ? "Sunrise"
      : env.solarPhase === "sunset"
        ? "Sunset"
        : env.solarPhase === "night"
          ? "Night"
          : "Day"
  const weatherLabel =
    env.weatherEffect === "storm"
      ? "Storm"
      : env.weatherEffect === "rain"
        ? "Rain"
        : env.weatherEffect === "fog"
          ? "Fog"
          : null
  const parts = [
    env.dayOffset > 0 ? `+${env.dayOffset}d ${env.clockTimeLabel}` : env.clockTimeLabel,
    phaseLabel,
  ]
  if (weatherLabel) parts.push(weatherLabel)
  if (env.temperatureC !== null) parts.push(`${env.temperatureC}°C`)
  return parts.join(" · ")
}

/**
 * Pure transparent WYSIWYG overlay rendered inside the 16:9 or 9:16 map viewport.
 * Displays the PlanYourTrail logo, outlined route title, optional clock/weather badge, and outlined real-time stats.
 */
export function FlyoverViewportOverlay({
  state,
  environment,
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
  const envBadge = formatEnvBadgeText(environment)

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

        {/* Upper 1/3 Block: Title (slightly smaller than logo) + Clock/Weather + Stats */}
        <div className="mt-10 flex max-w-full flex-col items-center sm:mt-14">
          {title && (
            <div
              className="line-clamp-2 max-w-full text-base leading-tight font-extrabold tracking-tight text-white sm:text-lg"
              style={OUTLINED_TITLE_STYLE}
            >
              {title}
            </div>
          )}
          {envBadge && (
            <div
              className="mt-1 text-center text-[10px] leading-tight font-bold text-slate-200 sm:text-[11px]"
              style={OUTLINED_LABEL_STYLE}
            >
              {envBadge}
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
      {/* Landscape Top-Center: Logo + Clock/Weather */}
      <div className="flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/text-logo-white.png"
          alt="PlanYourTrail"
          className="h-6 w-auto select-none sm:h-7"
          style={LOGO_DROP_SHADOW_STYLE}
        />
        {envBadge && (
          <div
            className="mt-1 text-center text-[10px] leading-tight font-bold text-slate-200 sm:text-[11px]"
            style={OUTLINED_LABEL_STYLE}
          >
            {envBadge}
          </div>
        )}
      </div>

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

export interface FlyoverWaypointItem {
  key: string
  name: string
  defaultColor: string
  defaultIcon: WaypointIconType
}

interface FlyoverControlsProps {
  state: InterpolatedFlyoverState | null
  environment?: FlyoverEnvironmentState | null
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
  lineColor: string
  waypointItems: FlyoverWaypointItem[]
  waypointStyles: Record<string, FlyoverWaypointStyle>
  envEnabled: boolean
  envMode: FlyoverEnvMode
  startTime: string
  cutoffHours: number | null
  onLineColorChange: (color: string) => void
  onWaypointStyleChange: (key: string, style: FlyoverWaypointStyle) => void
  onEnvEnabledChange: (enabled: boolean) => void
  onEnvModeChange: (mode: FlyoverEnvMode) => void
  onStartTimeChange: (time: string) => void
  onCutoffHoursChange: (hours: number | null) => void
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

function WaypointIconGlyph({ icon }: { icon: WaypointIconType }) {
  switch (icon) {
    case "flag":
      return <Flag className="h-3.5 w-3.5" />
    case "water":
      return <Droplets className="h-3.5 w-3.5" />
    case "food":
      return <Utensils className="h-3.5 w-3.5" />
    case "camp":
      return <Tent className="h-3.5 w-3.5" />
    case "summit":
      return <Mountain className="h-3.5 w-3.5" />
    case "alert":
      return <AlertTriangle className="h-3.5 w-3.5" />
    case "medical":
      return <HeartPulse className="h-3.5 w-3.5" />
    case "pin":
    default:
      return <MapPin className="h-3.5 w-3.5" />
  }
}

const ENV_MODE_OPTIONS: Array<{
  mode: FlyoverEnvMode
  labelKey: string
  Icon: typeof Sparkles
}> = [
  { mode: "auto", labelKey: "flyover.envAuto", Icon: Sparkles },
  { mode: "day", labelKey: "flyover.envDay", Icon: Sun },
  { mode: "sunrise", labelKey: "flyover.envSunrise", Icon: Sunrise },
  { mode: "sunset", labelKey: "flyover.envSunset", Icon: Sunset },
  { mode: "night", labelKey: "flyover.envNight", Icon: Moon },
  { mode: "rain", labelKey: "flyover.envRain", Icon: CloudRain },
  { mode: "storm", labelKey: "flyover.envStorm", Icon: CloudLightning },
]

export function FlyoverControls({
  state,
  environment,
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
  lineColor,
  waypointItems,
  waypointStyles,
  envEnabled,
  envMode,
  startTime,
  cutoffHours,
  onLineColorChange,
  onWaypointStyleChange,
  onEnvEnabledChange,
  onEnvModeChange,
  onStartTimeChange,
  onCutoffHoursChange,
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
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [customizeTab, setCustomizeTab] = useState<"style" | "env">("style")
  const [selectedWpKey, setSelectedWpKey] = useState<string>(
    waypointItems[0]?.key ?? "start"
  )

  const activeWp =
    waypointItems.find((w) => w.key === selectedWpKey) ?? waypointItems[0]
  const activeWpStyle = activeWp ? waypointStyles[activeWp.key] : undefined
  const activeWpColor = activeWpStyle?.color ?? activeWp?.defaultColor ?? "#3B82F6"
  const activeWpIcon = activeWpStyle?.icon ?? activeWp?.defaultIcon ?? "pin"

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

      {/* COT prompt chip when Auto environment has no GPX <time> and no COT yet */}
      {environment?.needsCotInput && !customizeOpen && !isRecording && (
        <button
          type="button"
          onClick={() => {
            setCustomizeTab("env")
            setCustomizeOpen(true)
          }}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-950/90 px-3.5 py-1 text-[11px] font-semibold text-amber-100 shadow-md backdrop-blur-xs transition hover:bg-amber-900/90"
        >
          <Clock className="h-3.5 w-3.5 text-amber-300" />
          <span>{t("flyover.cotPromptChip")}</span>
        </button>
      )}

      {/* Flyover-Only Customize Popover (Line Color, Waypoint Color & Icon, Start Time & COT, Atmosphere) */}
      {customizeOpen && !isRecording && (
        <div
          data-testid="flyover-customize-panel"
          className="pointer-events-auto w-full max-w-md rounded-2xl border border-white/15 bg-slate-950/92 p-3 text-white shadow-2xl backdrop-blur-md"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCustomizeTab("style")}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  customizeTab === "style"
                    ? "bg-white text-slate-950"
                    : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                {t("flyover.tabStyle")}
              </button>
              <button
                type="button"
                onClick={() => setCustomizeTab("env")}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  customizeTab === "env"
                    ? "bg-white text-slate-950"
                    : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                {t("flyover.tabTimeWeather")}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setCustomizeOpen(false)}
              aria-label={t("flyover.exit")}
              className="cursor-pointer rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {customizeTab === "style" ? (
            <div className="space-y-3">
              {/* Route Line Color */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                  <span>{t("flyover.lineColorLabel")}</span>
                  <span className="font-mono text-[10px] text-slate-400 uppercase">
                    {lineColor}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {FLYOVER_COLOR_PRESETS.map((c) => (
                    <button
                      key={`line-${c}`}
                      type="button"
                      onClick={() => onLineColorChange(c)}
                      aria-label={`Line color ${c}`}
                      className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                        lineColor.toLowerCase() === c.toLowerCase()
                          ? "scale-110 border-white"
                          : "border-white/25 hover:scale-105"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <label className="relative inline-flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/30 bg-white/10 text-[10px] font-bold">
                    +
                    <input
                      type="color"
                      value={lineColor}
                      onChange={(e) => onLineColorChange(e.target.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>

              {/* Waypoint Color & Icon */}
              {activeWp && (
                <div className="border-t border-white/10 pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      {t("flyover.waypointStyleLabel")}
                    </span>
                    <select
                      value={activeWp.key}
                      onChange={(e) => setSelectedWpKey(e.target.value)}
                      className="max-w-[170px] rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white outline-none"
                    >
                      {waypointItems.map((wp) => (
                        <option key={wp.key} value={wp.key}>
                          {wp.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Waypoint Colors */}
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    {FLYOVER_COLOR_PRESETS.map((c) => (
                      <button
                        key={`wp-${c}`}
                        type="button"
                        onClick={() =>
                          onWaypointStyleChange(activeWp.key, {
                            ...activeWpStyle,
                            color: c,
                          })
                        }
                        aria-label={`Waypoint color ${c}`}
                        className={`h-5 w-5 cursor-pointer rounded-full border-2 transition ${
                          activeWpColor.toLowerCase() === c.toLowerCase()
                            ? "scale-110 border-white"
                            : "border-white/25 hover:scale-105"
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <label className="relative inline-flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/30 bg-white/10 text-[10px] font-bold">
                      +
                      <input
                        type="color"
                        value={activeWpColor.slice(0, 7)}
                        onChange={(e) =>
                          onWaypointStyleChange(activeWp.key, {
                            ...activeWpStyle,
                            color: e.target.value,
                          })
                        }
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                    </label>
                  </div>

                  {/* Waypoint Icons */}
                  <div className="grid grid-cols-8 gap-1">
                    {FLYOVER_WAYPOINT_ICONS.map((icon) => (
                      <button
                        key={icon}
                        type="button"
                        onClick={() =>
                          onWaypointStyleChange(activeWp.key, {
                            ...activeWpStyle,
                            icon,
                          })
                        }
                        title={icon}
                        className={`flex h-7 cursor-pointer items-center justify-center rounded-lg border transition ${
                          activeWpIcon === icon
                            ? "border-white bg-white text-slate-950"
                            : "border-white/15 bg-white/10 text-white hover:bg-white/20"
                        }`}
                      >
                        <WaypointIconGlyph icon={icon} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Enable / Disable Time & Weather Toggle */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                <span className="text-xs font-semibold text-white">
                  {t("flyover.envToggleLabel")}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={envEnabled}
                  data-testid="flyover-env-toggle"
                  onClick={() => onEnvEnabledChange(!envEnabled)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                    envEnabled ? "bg-emerald-500" : "bg-white/20"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      envEnabled ? "translate-x-4.5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              <div
                className={`space-y-3 transition-opacity ${
                  envEnabled ? "opacity-100" : "pointer-events-none opacity-40"
                }`}
              >
                {/* Start Time & COT inputs */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-300">
                    <span>{t("flyover.startTimeLabel")}</span>
                    <input
                      type="time"
                      disabled={!envEnabled}
                      value={startTime}
                      onChange={(e) => onStartTimeChange(e.target.value)}
                      className="h-8 rounded-lg border border-white/15 bg-slate-900 px-2 text-xs font-semibold text-white outline-none focus:border-white/50"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-300">
                    <span>{t("flyover.cotHoursLabel")}</span>
                    <input
                      type="number"
                      min="0.5"
                      max="168"
                      step="0.5"
                      disabled={!envEnabled}
                      placeholder="cth: 12"
                      value={cutoffHours ?? ""}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value)
                        onCutoffHoursChange(
                          Number.isFinite(val) && val > 0 ? val : null
                        )
                      }}
                      className="h-8 rounded-lg border border-white/15 bg-slate-900 px-2 text-xs font-semibold text-white outline-none focus:border-white/50"
                    />
                  </label>
                </div>

                {/* Atmosphere / Weather Preset */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-slate-300">
                    {t("flyover.envModeLabel")}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ENV_MODE_OPTIONS.map(({ mode, labelKey, Icon }) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={!envEnabled}
                        onClick={() => onEnvModeChange(mode)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                          envMode === mode
                            ? "border-white bg-white text-slate-950"
                            : "border-white/15 bg-white/10 text-slate-100 hover:bg-white/20"
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{t(labelKey)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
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

            {/* Flyover Customize (Line Color, Waypoint Style, Start Time / COT, Weather) */}
            <button
              type="button"
              disabled={isRecording}
              onClick={() => setCustomizeOpen((prev) => !prev)}
              title={t("flyover.customizeBtn")}
              aria-label={t("flyover.customizeBtn")}
              aria-pressed={customizeOpen}
              data-testid="flyover-customize-btn"
              className={`${customizeOpen ? ACTION_BTN_ACTIVE : ACTION_BTN_BASE} w-9`}
            >
              <Palette className="h-3.5 w-3.5" />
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
