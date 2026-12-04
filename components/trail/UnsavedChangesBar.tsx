"use client"

import { AlertCircle, Loader2, RotateCcw, Save } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"

interface UnsavedChangesBarProps {
  visible: boolean
  isSaving: boolean
  onSave: () => void
  onCancel: () => void
}

/**
 * Sticky bottom bar prompting the user to save or discard unsaved route/waypoint edits.
 */
export function UnsavedChangesBar({
  visible,
  isSaving,
  onSave,
  onCancel,
}: UnsavedChangesBarProps) {
  const { t } = useI18n()

  if (!visible) return null

  return (
    <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-1000 mx-auto max-w-md animate-in fade-in slide-in-from-bottom-3 duration-200 sm:bottom-4">
      <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-300 bg-card/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md sm:gap-3 sm:px-4 sm:py-3 dark:border-amber-700/60">
        <div className="flex min-w-0 items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="truncate text-xs font-semibold text-amber-900 dark:text-amber-200">
            {t("routeDetail.unsavedBanner")}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground shadow-xs transition hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:opacity-50"
            title={t("routeDetail.cancelChangesAria")}
            aria-label={t("routeDetail.cancelChangesAria")}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("routeDetail.cancelChanges")}</span>
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t("routeDetail.saving")}</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                <span>{t("common.save")}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
