"use client"

import { Fragment } from "react"
import { Check, Minus } from "lucide-react"
import { TIER_LIMITS, type Tier } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"

type CellValue = boolean | string

interface ComparisonRow {
  labelKey: string
  guest: CellValue
  free: CellValue
  pro: CellValue
}

interface ComparisonGroup {
  groupKey: string
  rows: ComparisonRow[]
}

interface TierComparisonTableProps {
  currentTier: Tier
}

const MB = 1024 * 1024

export function TierComparisonTable({ currentTier }: TierComparisonTableProps) {
  const { t } = useI18n()

  const guestMb = Math.round(TIER_LIMITS.anonymous.maxUploadBytes / MB)
  const freeMb = Math.round(TIER_LIMITS.free.maxUploadBytes / MB)
  const proMb = Math.round(TIER_LIMITS.pro.maxUploadBytes / MB)

  const groups: ComparisonGroup[] = [
    {
      groupKey: "pricing.comparison.groupStorage",
      rows: [
        {
          labelKey: "pricing.comparison.rowUploadLimit",
          guest: t("pricing.comparison.valMb", { mb: guestMb }),
          free: t("pricing.comparison.valMb", { mb: freeMb }),
          pro: t("pricing.comparison.valMb", { mb: proMb }),
        },
        {
          labelKey: "pricing.comparison.rowSaveRoutes",
          guest: false,
          free: t("pricing.comparison.valRoutesCount", {
            count: TIER_LIMITS.free.maxSavedRoutes ?? 0,
          }),
          pro: t("pricing.comparison.valUnlimited"),
        },
        {
          labelKey: "pricing.comparison.rowDownloadGpx",
          guest: false,
          free: true,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowCustomWaypoints",
          guest: t("pricing.comparison.valGpxOnly"),
          free: t("pricing.comparison.valWaypointsCount", {
            count: TIER_LIMITS.free.maxCustomWaypoints ?? 0,
          }),
          pro: t("pricing.comparison.valUnlimited"),
        },
      ],
    },
    {
      groupKey: "pricing.comparison.groupAnalysis",
      rows: [
        {
          labelKey: "pricing.comparison.rowMapMetrics",
          guest: true,
          free: true,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowBasicElevation",
          guest: true,
          free: true,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowGradientChart",
          guest: false,
          free: false,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowWaypointsOnChart",
          guest: false,
          free: true,
          pro: true,
        },
      ],
    },
    {
      groupKey: "pricing.comparison.groupStrategy",
      rows: [
        {
          labelKey: "pricing.comparison.rowWeatherSession",
          guest: false,
          free: true,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowWeatherHourly",
          guest: false,
          free: false,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowPaceCalc",
          guest: false,
          free: false,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowCutoffPlanner",
          guest: false,
          free: false,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowSegmentTips",
          guest: false,
          free: false,
          pro: true,
        },
      ],
    },
    {
      groupKey: "pricing.comparison.groupExport",
      rows: [
        {
          labelKey: "pricing.comparison.rowFlyover3d",
          guest: false,
          free: false,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowExportPdf",
          guest: false,
          free: false,
          pro: true,
        },
        {
          labelKey: "pricing.comparison.rowShareLink",
          guest: false,
          free: false,
          pro: true,
        },
      ],
    },
  ]

  const renderCell = (value: CellValue, isProCol = false) => {
    if (typeof value === "string") {
      return (
        <span
          className={`text-xs font-semibold tabular-nums ${
            isProCol ? "text-primary" : "text-foreground"
          }`}
        >
          {value}
        </span>
      )
    }

    if (value) {
      return (
        <span
          className="inline-flex items-center justify-center"
          aria-label={t("pricing.comparison.includedAria")}
        >
          <Check
            className={`h-4 w-4 ${
              isProCol ? "text-[#2A9D8F]" : "text-primary"
            }`}
            aria-hidden="true"
          />
        </span>
      )
    }

    return (
      <span
        className="inline-flex items-center justify-center text-muted-foreground/50"
        aria-label={t("pricing.comparison.notIncludedAria")}
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </span>
    )
  }

  return (
    <section
      aria-labelledby="tier-comparison-heading"
      className="mx-auto mt-14 max-w-4xl"
    >
      <div className="text-center">
        <h2
          id="tier-comparison-heading"
          className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl"
        >
          {t("pricing.comparison.title")}
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {t("pricing.comparison.subtitle")}
        </p>
      </div>

      <div className="mt-6 overflow-hidden rounded-3xl border border-border bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-secondary/40">
                <th
                  scope="col"
                  className="sticky left-0 z-10 w-[40%] bg-card px-4 py-4 text-xs font-bold tracking-wide text-muted-foreground uppercase sm:px-6"
                >
                  {t("pricing.comparison.featureCol")}
                </th>
                <th
                  scope="col"
                  className="w-[20%] px-3 py-4 text-center sm:px-4"
                >
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <span>{t("pricing.comparison.guestCol")}</span>
                      {currentTier === "anonymous" && (
                        <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          {t("pricing.comparison.currentBadge")}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      {t("pricing.comparison.guestSub")}
                    </span>
                  </div>
                </th>
                <th
                  scope="col"
                  className="w-[20%] px-3 py-4 text-center sm:px-4"
                >
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <span>{t("pricing.comparison.freeCol")}</span>
                      {currentTier === "free" && (
                        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          {t("pricing.comparison.currentBadge")}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      {t("pricing.comparison.freeSub")}
                    </span>
                  </div>
                </th>
                <th
                  scope="col"
                  className="w-[20%] bg-primary/5 px-3 py-4 text-center sm:px-4"
                >
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
                      <span>{t("pricing.comparison.proCol")}</span>
                      {currentTier === "pro" && (
                        <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                          {t("pricing.comparison.currentBadge")}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-medium text-primary/80">
                      {t("pricing.comparison.proSub")}
                    </span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70 text-sm">
              {groups.map((group) => (
                <Fragment key={group.groupKey}>
                  <tr className="bg-secondary/30">
                    <th
                      colSpan={4}
                      scope="colgroup"
                      className="px-4 py-2.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase sm:px-6"
                    >
                      {t(group.groupKey)}
                    </th>
                  </tr>
                  {group.rows.map((row) => (
                    <tr
                      key={row.labelKey}
                      className="transition-colors hover:bg-secondary/20"
                    >
                      <th
                        scope="row"
                        className="sticky left-0 z-10 bg-card px-4 py-3 text-xs font-medium text-foreground sm:px-6 sm:text-sm"
                      >
                        {t(row.labelKey)}
                      </th>
                      <td className="px-3 py-3 text-center sm:px-4">
                        {renderCell(row.guest)}
                      </td>
                      <td className="px-3 py-3 text-center sm:px-4">
                        {renderCell(row.free)}
                      </td>
                      <td className="bg-primary/[0.03] px-3 py-3 text-center sm:px-4">
                        {renderCell(row.pro, true)}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
