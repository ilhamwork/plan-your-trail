"use client"

import { memo } from "react"
import { Calendar, Clock, Timer } from "lucide-react"
import type { RouteStats } from "@/lib/types"
import { MetricsPanel } from "./MetricsPanel"
import { useI18n } from "@/lib/i18n/context"
import { formatCutoffHoursHhMm } from "@/lib/weather/window"

interface HeaderInfoProps {
  raceName: string
  userName: string
  raceDate: string
  startTime?: string
  cutoffHours?: number | null
  stats?: RouteStats
  waypointCount?: number
  fileName?: string
  actionSlot?: React.ReactNode
  showTitle?: boolean
  showMetrics?: boolean
}

export const HeaderInfo = memo(function HeaderInfo({
  raceName,
  userName,
  raceDate,
  startTime,
  cutoffHours,
  stats,
  waypointCount = 0,
  fileName,
  actionSlot,
  showTitle = true,
  showMetrics = true,
}: HeaderInfoProps) {
  const { t, locale } = useI18n()
  const runnerDisplay = userName?.trim() || t("metrics.guestRunner")

  const formattedDate = raceDate
    ? new Date(`${raceDate}T00:00:00`).toLocaleDateString(
        locale === "id" ? "id-ID" : "en-US",
        {
          day: "numeric",
          month: "long",
          year: "numeric",
        }
      )
    : t("metrics.runDateUnset")

  const hasValidCot =
    typeof cutoffHours === "number" && Number.isFinite(cutoffHours) && cutoffHours > 0

  return (
    <div className="space-y-6">
      {showTitle && (
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
            {raceName ||
              (fileName ? fileName.replace(/\.gpx$/i, "") : t("home.defaultRouteName"))}
          </h1>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B5563]">
              <span className="font-medium">
                {t("metrics.createdBy", { name: runnerDisplay })}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Calendar className="h-3.5 w-3.5 text-[#1B4332]" aria-hidden="true" />
                <span>{t("metrics.runDateLabel", { date: formattedDate })}</span>
              </span>
              {startTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-[#1B4332]" aria-hidden="true" />
                    <span>{t("metrics.startTimeBadge", { time: startTime })}</span>
                  </span>
                </>
              )}
              {hasValidCot && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F1EDE8] px-2 py-0.5 font-semibold text-[#1B4332] tabular-nums">
                    <Timer className="h-3 w-3 text-[#1B4332]" aria-hidden="true" />
                    <span>
                      {t("metrics.cotBadge", {
                        hours: formatCutoffHoursHhMm(cutoffHours),
                      })}
                    </span>
                  </span>
                </>
              )}
            </div>

            {actionSlot && <div className="flex items-center gap-2">{actionSlot}</div>}
          </div>
        </div>
      )}

      {showMetrics && stats && (
        <div className={showTitle ? "border-t border-[#E5E7EB] pt-5" : ""}>
          <MetricsPanel stats={stats} waypointCount={waypointCount} />
        </div>
      )}
    </div>
  )
})
