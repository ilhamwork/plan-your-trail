"use client"

import { CheckCircle2, AlertTriangle, MinusCircle } from "lucide-react"
import { formatSignedBuffer, type CheckpointEstimate } from "@/lib/pace/cutoff"

export function CutoffStatusBadge({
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
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200/80 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-700/60">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          {formatted}
        </span>
      )
    case "warning":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/80 tabular-nums dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-700/60">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          {formatted}
        </span>
      )
    case "missed":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 ring-1 ring-red-200/80 tabular-nums dark:bg-red-950/60 dark:text-red-200 dark:ring-red-700/60">
          <MinusCircle className="h-3 w-3" aria-hidden="true" />
          {formatted}
        </span>
      )
    default:
      return null
  }
}
