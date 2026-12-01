"use client"

import { useEffect } from "react"
import Link from "next/link"
import {
  Clock,
  CloudSun,
  CloudRain,
  Droplets,
  Lock,
  Flag,
  Sun,
  Timer,
} from "lucide-react"
import type { Waypoint } from "@/lib/types"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"

interface ProFeaturesTeaserProps {
  waypoints?: Waypoint[]
}

/**
 * Unified Pro features teaser for logged-in Free users.
 * Combines Cutoff Estimator per Checkpoint and Hourly Weather Forecast
 * into a single section with a Pro upgrade CTA.
 */
export function ProFeaturesTeaser({ waypoints = [] }: ProFeaturesTeaserProps) {
  const { user, can } = useEntitlements()
  const { t } = useI18n()

  const hasPaceAccess = can("pace_basic")
  const hasCutoffAccess = can("cutoff_estimator")
  const hasHourlyAccess = can("weather_hourly")

  const shouldShow =
    !!user && (!hasPaceAccess || !hasCutoffAccess || !hasHourlyAccess)

  useEffect(() => {
    if (!shouldShow) return
    trackEvent("locked_feature_viewed", {
      feature: "cutoff_estimator",
      source: "pro_features_teaser",
    })
  }, [shouldShow])

  if (!shouldShow) {
    return null
  }

  return (
    <section aria-label={t("proTeaser.title")} className="py-1">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold tracking-tight text-[#111827]">
          {t("proTeaser.title")}
        </h3>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
          <Flag className="h-3 w-3" aria-hidden="true" />
          {t("proTeaser.badge")}
        </span>
      </div>
      <p className="mt-0.5 text-xs font-medium text-[#4B5563]">
        {t("proTeaser.subtitle")}
      </p>

      <div className="mt-5 space-y-6">
        {/* 1. Finish Time Estimator (matches FinishTimeEstimator segmented control + hero card) */}
        {!hasPaceAccess && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Timer className="h-4 w-4 shrink-0 text-[#1B4332]" aria-hidden="true" />
                <h4 className="text-sm font-bold text-[#111827]">
                  {t("pace.lockedCutoffTitle")}
                </h4>
              </div>
              <span className="shrink-0 rounded-full bg-[#1B4332]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1B4332]">
                {t("authWall.exampleBadge")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#4B5563]">
              {t("authWall.paceDesc")}
            </p>

            <div aria-hidden="true" className="mt-3 space-y-2.5">
              {/* Segmented level control preview */}
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] p-1 text-center text-[11px] font-semibold">
                <span className="rounded-lg py-1.5 text-[#4B5563]">
                  {t("paceCalc.levelBeginner")}
                </span>
                <span className="rounded-lg bg-[#1B4332] py-1.5 text-[#FAF6F1] shadow-2xs">
                  {t("paceCalc.levelIntermediate")}
                </span>
                <span className="rounded-lg py-1.5 text-[#4B5563]">
                  {t("paceCalc.levelCompetitive")}
                </span>
              </div>

              {/* Hero output card preview */}
              <div className="rounded-2xl border border-[#1B4332]/20 bg-[#FAF6F1] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#374151]">
                    {t("paceCalc.outputLabel")}
                  </span>
                  <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-[#1B4332] ring-1 ring-[#E5E7EB]">
                    {t("paceCalc.examplePresetBadge")}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-xl font-extrabold tracking-tight text-[#1B4332] tabular-nums">
                    {t("pace.exampleDuration")}
                  </span>
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. Cutoff Estimator per Checkpoint (matches per-leg COP & Finish COT cards) */}
        {!hasCutoffAccess && (
          <div className={!hasPaceAccess ? "border-t border-[#E5E7EB] pt-5" : ""}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-[#1B4332]" aria-hidden="true" />
                <h4 className="text-sm font-bold text-[#111827]">
                  {t("proTeaser.cutoffTitle")}
                </h4>
              </div>
              <span className="shrink-0 rounded-full bg-[#1B4332]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1B4332]">
                {t("authWall.exampleBadge")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#4B5563]">
              {t("proTeaser.cutoffDesc")}
            </p>

            <div aria-hidden="true" className="mt-3 space-y-2">
              {(waypoints.length > 0
                ? waypoints.slice(0, 2)
                : [{ id: "sample-1", name: t("proTeaser.sampleCheckpointCell"), distance: 12500 }]
              ).map((wp, i) => (
                <div
                  key={wp.id || i}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-[#111827]">
                        {wp.name}
                      </span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                        {t("cutoff.copBadgeLabel")} {i + 1}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-[#4B5563] tabular-nums">
                      KM {(wp.distance / 1000).toFixed(1)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#FAF6F1] px-2 py-0.5 text-[11px] font-semibold text-[#1B4332] ring-1 ring-[#E5E7EB]">
                    {t("proTeaser.proCell")}
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#1B4332]/30 bg-[#FAF6F1] px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5 shrink-0 text-[#1B4332]" />
                  <span className="text-xs font-bold text-[#111827]">
                    {t("cutoff.finishLabel")}
                  </span>
                </div>
                <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1B4332] ring-1 ring-[#1B4332]/20">
                  {t("proTeaser.proCell")}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 3. Hourly Weather Forecast (matches WeatherForecast hourly race-window cards) */}
        {!hasHourlyAccess && (
          <div className={!hasPaceAccess || !hasCutoffAccess ? "border-t border-[#E5E7EB] pt-5" : ""}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudSun className="h-4 w-4 shrink-0 text-[#1B4332]" aria-hidden="true" />
                <h4 className="text-sm font-bold text-[#111827]">
                  {t("proTeaser.hourlyTitle")}
                </h4>
              </div>
              <span className="shrink-0 rounded-full bg-[#1B4332]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1B4332]">
                {t("authWall.exampleBadge")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#4B5563]">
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
                  tagClass: "bg-[#1B4332] text-[#FAF6F1]",
                  cardClass:
                    "border-[#1B4332] bg-[#1B4332]/[0.08] ring-1 ring-[#1B4332]/25",
                  iconClass: "text-[#1B4332]",
                  rainClass: "text-[#4B5563]",
                },
                {
                  time: "06:00",
                  temp: "15°",
                  rain: "15%",
                  Icon: CloudSun,
                  tag: null,
                  tagClass: "",
                  cardClass:
                    "border-[#1B4332] bg-[#1B4332]/[0.08] ring-1 ring-[#1B4332]/25",
                  iconClass: "text-[#1B4332]",
                  rainClass: "text-[#4B5563]",
                },
                {
                  time: "07:00",
                  temp: "18°",
                  rain: "25%",
                  Icon: CloudSun,
                  tag: t("hourlyWeather.copTag", { num: 1 }),
                  tagClass: "bg-orange-500 text-white",
                  cardClass:
                    "border-orange-300 bg-orange-50/50 ring-1 ring-orange-200/80",
                  iconClass: "text-[#1B4332]",
                  rainClass: "text-[#4B5563]",
                },
                {
                  time: "08:00",
                  temp: "19°",
                  rain: "65%",
                  Icon: CloudRain,
                  tag: null,
                  tagClass: "",
                  cardClass: "border-amber-300 bg-amber-50/70",
                  iconClass: "text-amber-700",
                  rainClass: "text-amber-800",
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
                  <span className="text-[11px] font-semibold text-[#4B5563]">
                    {slot.time}
                  </span>
                  <slot.Icon className={`my-1 h-4 w-4 ${slot.iconClass}`} />
                  <span className="text-xs font-bold text-[#111827]">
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

              <div className="flex min-w-[72px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] px-2 py-2 text-center">
                <span className="text-[11px] font-semibold text-[#6B7280]">
                  09:00+
                </span>
                <Lock className="my-1.5 h-3.5 w-3.5 text-[#6B7280]" />
                <span className="text-[10px] font-semibold text-[#1B4332]">
                  Pro
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="mt-5 rounded-xl border border-[#E5E7EB]/80 bg-[#FAF6F1]/70 px-3.5 py-2.5 text-xs leading-relaxed text-[#4B5563]">
        {t("proTeaser.alsoIncluded")}
      </p>

      {/* Pro Upgrade CTA */}
      <div className="mt-4">
        <Link
          href="/pricing"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-6 py-2.5 text-sm font-semibold text-[#FAF6F1] transition hover:bg-[#143326] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
        >
          <span>{t("pricing.upgradeCtaShort")}</span>
        </Link>
      </div>
    </section>
  )
}
