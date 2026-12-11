"use client"

import { useEffect, useMemo, useState } from "react"
import { Download, Loader2, Moon, Smartphone, Sun, X } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"
import {
  downloadRacePlanWallpaper,
  renderRacePlanWallpaper,
  type RacePlanWallpaperOptions,
  type WallpaperTheme,
} from "@/lib/pdf/race-plan-wallpaper"

export interface WallpaperExportModalProps {
  open: boolean
  onClose: () => void
  options: Omit<RacePlanWallpaperOptions, "theme">
  onDownloaded?: (theme: WallpaperTheme) => void
}

export function WallpaperExportModal({
  open,
  onClose,
  options,
  onDownloaded,
}: WallpaperExportModalProps) {
  const { t } = useI18n()
  const [theme, setTheme] = useState<WallpaperTheme>("dark")
  const [showLockPreview, setShowLockPreview] = useState(true)
  const [isDownloading, setIsDownloading] = useState(false)

  useEffect(() => {
    if (!open) return
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overflow = prevHtmlOverflow
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [open, onClose])

  const previewDataUrl = useMemo(() => {
    if (!open) return null
    const canvas = renderRacePlanWallpaper({ ...options, theme })
    if (!canvas) return null
    return canvas.toDataURL("image/png")
  }, [open, options, theme])

  if (!open) return null

  const handleDownload = async () => {
    if (isDownloading) return
    setIsDownloading(true)
    try {
      await downloadRacePlanWallpaper({ ...options, theme })
      onDownloaded?.(theme)
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallpaper-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Smartphone className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="wallpaper-modal-title"
                className="text-base font-bold text-foreground"
              >
                {t("wallpaperExport.title")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("wallpaperExport.subtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Controls: Theme & Lock Screen Clock Preview */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-5 py-2.5">
          <div
            role="radiogroup"
            aria-label={t("wallpaperExport.themeLabel")}
            className="inline-flex rounded-xl border border-border bg-card p-0.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={theme === "dark"}
              onClick={() => setTheme("dark")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                theme === "dark"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("wallpaperExport.themeDark")}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={theme === "light"}
              onClick={() => setTheme("light")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                theme === "light"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("wallpaperExport.themeLight")}</span>
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground select-none">
            <input
              type="checkbox"
              checked={showLockPreview}
              onChange={(e) => setShowLockPreview(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border accent-primary"
            />
            <span>{t("wallpaperExport.lockClockPreview")}</span>
          </label>
        </div>

        {/* Phone Preview */}
        <div className="flex-1 overflow-y-auto bg-muted/20 px-5 py-4">
          <div className="mx-auto w-[236px] overflow-hidden rounded-[28px] border-[5px] border-zinc-800 bg-zinc-950 shadow-xl dark:border-zinc-700">
            <div className="relative aspect-[1080/2340] w-full">
              {previewDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={previewDataUrl}
                  alt={t("wallpaperExport.previewAlt")}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  {t("wallpaperExport.emptyPreview")}
                </div>
              )}

              {/* Simulated Lock-Screen Clock Overlay */}
              {showLockPreview && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center pt-5 text-center ${
                    theme === "dark" ? "text-white/90" : "text-zinc-900/85"
                  }`}
                >
                  <span className="text-[9px] font-semibold tracking-wide opacity-80">
                    {options.raceDate || "Race Day"}
                  </span>
                  <span className="mt-0.5 text-3xl leading-none font-bold tracking-tight tabular-nums">
                    {options.startTime || "05:30"}
                  </span>
                </div>
              )}
            </div>
          </div>

          <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
            {t("wallpaperExport.hint")}
          </p>
        </div>

        {/* Footer Action */}
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground transition hover:bg-muted"
          >
            {t("common.close")}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading || !previewDataUrl}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-2xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {isDownloading
                ? t("wallpaperExport.downloadingBtn")
                : t("wallpaperExport.downloadBtn")}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
