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
  Video,
  RectangleHorizontal,
  RectangleVertical,
} from "lucide-react"
import type { Waypoint } from "@/lib/types"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"

interface ProFeaturesTeaserProps {
  waypoints?: Waypoint[]
}

/**
 * Unified Pro features teaser for Guest and logged-in Free users.
 * Combines Finish Time Estimator, Cutoff Estimator per Checkpoint, Hourly Weather,
 * and 3D Flyover into a single section with a Pro plan CTA.
 */
export function ProFeaturesTeaser({ waypoints = [] }: ProFeaturesTeaserProps) {
  const { user, can, isLoading } = useEntitlements()
  const { t } = useI18n()

  const hasPaceAccess = can("pace_basic")
  const hasCutoffAccess = can("cutoff_estimator")
  const hasHourlyAccess = can("weather_hourly")
  const hasFlyoverAccess = can("flyover_3d")

  const shouldShow =
    !isLoading &&
    (!hasPaceAccess || !hasCutoffAccess || !hasHourlyAccess || !hasFlyoverAccess)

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
        <h3 className="text-xl font-bold tracking-tight text-foreground">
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

      <div className="mt-5 space-y-6">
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
              {/* Segmented level & effort control preview */}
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

              {/* Hero output card preview matching FinishTimeEstimator */}
              <div className="rounded-2xl border border-primary/20 bg-secondary p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    {t("paceCalc.outputLabel")}
                  </span>
                  <span className="rounded-md bg-card px-2 py-0.5 text-[10px] font-bold text-primary ring-1 ring-border">
                    {t("paceCalc.effortMedium")}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-xl font-extrabold tracking-tight text-primary tabular-nums">
                    {t("pace.exampleDuration")}
                  </span>
                  <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-primary/15 pt-2 text-[11px] tabular-nums">
                  <span className="font-semibold text-foreground">
                    {t("cutoff.totalFinish")}
                  </span>
                  <span className="font-extrabold text-primary">13:12</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className="font-semibold text-foreground">
                    {t("paceCalc.targetHrLabel")}
                  </span>
                  <span className="font-bold text-primary">143 - 156 bpm</span>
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

            <div aria-hidden="true" className="mt-3 space-y-2">
              {(waypoints.length > 0
                ? waypoints.slice(0, 2)
                : [{ id: "sample-1", name: t("proTeaser.sampleCheckpointCell"), distance: 12500 }]
              ).map((wp, i) => (
                <div
                  key={wp.id || i}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-foreground">
                        {wp.name}
                      </span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                        {t("cutoff.copBadgeLabel")} {i + 1}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                      KM {(wp.distance / 1000).toFixed(1)} · WS 5m
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                    <span className="text-xs font-bold text-foreground">
                      {i === 0 ? "08:45" : "11:20"}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200">
                      {t("paceCalc.cotStatusSafe")}
                    </span>
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-secondary px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="text-xs font-bold text-foreground">
                    {t("cutoff.finishLabel")}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                  <span className="text-xs font-extrabold text-primary">13:12</span>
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

      {/* Pro Plan / Upgrade CTA (secondary style for Guest so Auth Wall login remains primary) */}
      <div className="mt-4">
        <Link
          href="/pricing"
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
    </section>
  )
}
