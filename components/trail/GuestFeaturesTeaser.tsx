"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  ArrowDownToLine,
  Bookmark,
  ChevronDown,
  CloudSun,
  Eye,
  LogIn,
  MapPin,
  Plus,
  Trash2,
  X,
} from "lucide-react"
import type { Waypoint } from "@/lib/types"
import { useI18n } from "@/lib/i18n/context"
import { WeatherForecast } from "./WeatherForecast"

interface GuestFeaturesTeaserProps {
  center: [number, number]
  raceDate?: string
  startTime?: string
  cutoffHours?: number | null
  waypoints?: Waypoint[]
}

/**
 * Collapsible Free-account features teaser card for Guest (Anonymous) users.
 * Mirrors ProFeaturesTeaser: defaults to open with a vertical feature list,
 * can be collapsed anytime, and opens the WeatherForecast preview in a modal.
 */
export function GuestFeaturesTeaser({
  center,
  raceDate,
  startTime,
  cutoffHours,
  waypoints = [],
}: GuestFeaturesTeaserProps) {
  const { t } = useI18n()
  const [isExpanded, setIsExpanded] = useState(true)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)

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

  return (
    <>
      <section
        aria-label={t("authWall.heading")}
        className="rounded-2xl border border-border bg-card"
      >
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-4 py-3 text-left transition hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold tracking-tight text-foreground">
              {t("authWall.heading")}
            </h2>
            <span className="inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-primary">
              {t("authWall.freeBadge")}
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
              <li className="flex items-start gap-2.5">
                <CloudSun className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    {t("weather.lockedTitle")}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {t("authWall.weatherDesc")}
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    {t("authWall.waypointTitle")}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {t("authWall.waypointDesc")}
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-2.5">
                <Bookmark className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    {t("authWall.saveRouteTitle")}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {t("authWall.saveRouteDesc")}
                  </p>
                </div>
              </li>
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

              <Link
                href="/login"
                className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("authWall.ctaPrimary")}</span>
              </Link>
            </div>

            <p className="mt-3 text-center text-xs font-medium text-muted-foreground">
              {t("authWall.ctaSecondaryPrompt")}{" "}
              <Link
                href="/register"
                className="font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {t("authWall.ctaSecondaryLink")}
              </Link>
            </p>
          </div>
        )}
      </section>

      {isPreviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-preview-modal-title"
          className="fixed inset-0 z-1002 flex items-center justify-center p-4"
        >
          <div
            onClick={() => setIsPreviewOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />

          <div className="relative z-10 flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="guest-preview-modal-title"
                  className="text-lg font-bold tracking-tight text-foreground"
                >
                  {t("authWall.heading")}
                </h3>
                <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                  {t("authWall.freeBadge")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewOpen(false)}
                aria-label={t("authWall.modalCloseAria")}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-5">
              <div className="space-y-6">
                {/* 1. Weather Forecast Preview */}
                <WeatherForecast
                  center={center}
                  raceDate={raceDate}
                  startTime={startTime}
                  cutoffHours={cutoffHours}
                  waypoints={waypoints}
                />

                {/* 2. Custom Checkpoint Preview (matches SegmentList.tsx) */}
                <div className="border-t border-border pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <h4 className="text-sm font-bold text-foreground">
                        {t("authWall.waypointTitle")}
                      </h4>
                    </div>
                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      {t("authWall.exampleBadge")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("authWall.waypointDesc")}
                  </p>

                  {/* Add Checkpoint Form preview (matches SegmentList.tsx) */}
                  <div
                    aria-hidden="true"
                    className="mt-3 rounded-xl border border-border bg-secondary/50 p-3"
                  >
                    <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                      <div className="flex min-h-10 min-w-0 flex-1 items-center rounded-xl border border-input bg-card px-3 py-1.5 text-sm text-foreground">
                        <span className="truncate">Water Station 1</span>
                      </div>
                      <div className="relative w-28 shrink-0">
                        <div className="flex min-h-10 w-full items-center rounded-xl border border-input bg-card px-3 py-1.5 pr-8 text-sm font-medium text-foreground tabular-nums">
                          12.5
                        </div>
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                          km
                        </span>
                      </div>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Saved Routes Preview (matches RouteCard.tsx) */}
                <div className="border-t border-border pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bookmark className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <h4 className="text-sm font-bold text-foreground">
                        {t("authWall.saveRouteTitle")}
                      </h4>
                    </div>
                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      {t("authWall.exampleBadge")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("authWall.saveRouteDesc")}
                  </p>

                  <div aria-hidden="true" className="mt-3 rounded-2xl border border-border bg-card p-3">
                    <div className="relative h-28 w-full overflow-hidden rounded-xl bg-[#E8EDE6] dark:bg-[#16231D]">
                      <svg
                        viewBox="0 0 360 140"
                        className="h-full w-full"
                        preserveAspectRatio="xMidYMid slice"
                      >
                        <path
                          d="M 28,110 L 82,86 L 135,96 L 188,48 L 245,62 L 325,28"
                          fill="none"
                          stroke="rgba(15, 60, 30, 0.22)"
                          strokeWidth="7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M 28,110 L 82,86 L 135,96 L 188,48 L 245,62 L 325,28"
                          fill="none"
                          stroke="#22C55E"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <circle
                          cx="28"
                          cy="110"
                          r="5"
                          fill="#111827"
                          stroke="#FFFFFF"
                          strokeWidth="2.5"
                        />
                      </svg>
                    </div>

                    <div className="mt-2.5">
                      <p className="truncate text-sm font-bold tracking-tight text-foreground">
                        Mt. Rinjani — Sembalun Loop
                      </p>
                      <p className="text-[11px] font-medium text-muted-foreground">
                        12 Dec 2026
                      </p>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-4">
                        <div>
                          <span className="block text-[10px] text-muted-foreground">
                            {t("routes.cardDistance")}
                          </span>
                          <span className="block text-xs font-bold text-foreground tabular-nums">
                            24.50 km
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-muted-foreground">
                            {t("routes.cardElevGain")}
                          </span>
                          <span className="block text-xs font-bold text-foreground tabular-nums">
                            +1,850 m
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-muted-foreground">
                            {t("routes.cardKmEffort")}
                          </span>
                          <span className="block text-xs font-bold text-foreground tabular-nums">
                            43.0 km
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground">
                          <ArrowDownToLine className="h-3.5 w-3.5" />
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground">
                          <Trash2 className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <p className="mt-5 rounded-xl border border-border bg-secondary/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                {t("authWall.alsoIncluded")}
              </p>
            </div>

            <div className="border-t border-border bg-card px-5 py-3.5">
              <Link
                href="/login"
                onClick={() => setIsPreviewOpen(false)}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>{t("authWall.ctaPrimary")}</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
