"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  Share2,
  Download,
  Share,
  Link2,
  Copy,
  Check,
  Trash2,
  Lock,
  Loader2,
} from "lucide-react"
import { toPng } from "html-to-image"
import { ShareCard } from "./ShareCard"
import type { GPXData } from "@/lib/types"
import { useI18n } from "@/lib/i18n/context"
import { useEntitlements, PRO_LAUNCHED } from "@/lib/entitlements"
import {
  createRouteShareLinkAction,
  getRouteShareLinkAction,
  revokeRouteShareLinkAction,
  type RouteShareResult,
} from "@/app/actions/route-share"

interface ShareModalProps {
  isOpen: boolean
  onClose: () => void
  route: GPXData | null
  routeId?: string
  onSaveRoute?: () => void
  isSavingRoute?: boolean
  raceName: string
  userName: string
  raceDate: string
}

export function ShareModal({
  isOpen,
  onClose,
  route,
  routeId,
  onSaveRoute,
  isSavingRoute = false,
  raceName,
  userName,
  raceDate,
}: ShareModalProps) {
  const { t } = useI18n()
  const { can } = useEntitlements()
  const canShareLink = can("share_link")
  const [isDownloading, setIsDownloading] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  // Public share link state (Pro)
  const [shareLink, setShareLink] = useState<RouteShareResult | null>(null)
  const [isLoadingLink, setIsLoadingLink] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!routeId) {
      setShareLink(null)
      return
    }
    if (!isOpen || !canShareLink) return
    let cancelled = false
    setLinkError(null)
    setIsLoadingLink(true)
    getRouteShareLinkAction({ routeId })
      .then((res) => {
        if (!cancelled && res.ok) {
          setShareLink(res.data)
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLink(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, routeId, canShareLink])

  const handleCreateLink = async () => {
    if (!routeId) return
    setIsLoadingLink(true)
    setLinkError(null)
    try {
      const res = await createRouteShareLinkAction({ routeId })
      if (!res.ok) {
        setLinkError(res.error.message)
      } else {
        setShareLink(res.data)
      }
    } catch {
      setLinkError(t("actions.shareError"))
    } finally {
      setIsLoadingLink(false)
    }
  }

  const handleRevokeLink = async () => {
    if (!shareLink) return
    setIsLoadingLink(true)
    setLinkError(null)
    try {
      const res = await revokeRouteShareLinkAction({ shareId: shareLink.shareId })
      if (!res.ok) {
        setLinkError(res.error.message)
      } else {
        setShareLink(null)
      }
    } catch {
      setLinkError(t("actions.shareError"))
    } finally {
      setIsLoadingLink(false)
    }
  }

  const fullShareUrl =
    shareLink && typeof window !== "undefined"
      ? `${window.location.origin}${shareLink.path}`
      : shareLink?.path ?? ""

  const handleCopyLink = async () => {
    if (!fullShareUrl) return
    try {
      await navigator.clipboard.writeText(fullShareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

  // Use effect for client-side window detection
  useEffect(() => {
    const checkIsMobile = () => {
      // Breakpoint matching project's typical tablet/desktop split
      setIsMobile(window.innerWidth < 1024)
    }

    checkIsMobile()
    window.addEventListener("resize", checkIsMobile)
    return () => window.removeEventListener("resize", checkIsMobile)
  }, [])

  const recordShareTelemetry = async () => {
    // Telemetry hook placeholder
  }

  const generateImageBlob = async (): Promise<Blob | null> => {
    const node = document.getElementById("share-card-content")
    if (!node) {
      console.error("Capture node not found")
      return null
    }

    try {
      // Small delay to ensure Recharts components are rendered
      await new Promise((resolve) => setTimeout(resolve, 300))

      const dataUrl = await toPng(node, {
        quality: 1,
        pixelRatio: 2, // High resolution for sharing
        backgroundColor: undefined, // Supports transparency
        cacheBust: true,
      })

      const res = await fetch(dataUrl)
      return await res.blob()
    } catch (err) {
      console.error("Error generating image:", err)
      return null
    }
  }

  const handleDownloadImage = async () => {
    setIsDownloading(true)
    const blob = await generateImageBlob()
    if (blob) {
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.download = `PlanYourTrail - ${raceName || "route"}.png`
      link.href = url
      link.click()
      URL.revokeObjectURL(url)
      // Record telemetry
      await recordShareTelemetry()
    }
    setIsDownloading(false)
  }

  const handleNativeShare = async () => {
    if (!navigator.share) {
      alert(t("share.unsupportedShare"))
      return
    }

    setIsExporting(true)
    const blob = await generateImageBlob()
    if (blob) {
      try {
        const file = new File(
          [blob],
          `PlanYourTrail - ${raceName || "route"}.png`,
          { type: "image/png" }
        )
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: raceName || t("share.defaultRouteTitle"),
            text: t("share.shareText"),
          })
          // Record telemetry
          await recordShareTelemetry()
        } else {
          alert(t("share.unsupportedFileShare"))
        }
      } catch (err) {
        console.error("Share failed:", err)
      }
    }
    setIsExporting(false)
  }

  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-1002 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
          />
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
              <h3 className="heading-3 flex items-center gap-2 text-[#1B4332]">
                <Share2 className="h-5 w-5 text-[#2A9D8F]" />
                {t("share.title")}
              </h3>
              <button
                onClick={onClose}
                aria-label={t("common.close")}
                className="cursor-pointer rounded-full p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-6 py-8">
              <div className="space-y-6">
                <div className="space-y-1 text-center">
                  <p className="body-medium text-[#4B5563]">
                    {t("share.readyDesc")}
                  </p>
                  <p className="body-sm text-[#6B7280]">
                    {t("share.tagPrompt")}{" "}
                    <span className="font-semibold text-[#1B4332]">
                      @ilhamontrail
                    </span>{" "}
                    🏃‍♂️⛰️
                  </p>
                </div>

                <div className="flex justify-center gap-3">
                  {isMobile ? (
                    // On Mobile/Tablet: Show only Native Share
                    canNativeShare && (
                      <button
                        onClick={handleNativeShare}
                        disabled={isExporting}
                        className="group flex w-1/2 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-4 text-sm font-bold text-white transition-all hover:bg-[#2D5A46] active:scale-95 disabled:opacity-50"
                      >
                        {isExporting ? (
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                        ) : (
                          <Share className="h-4 w-4" />
                        )}
                        {t("share.shareToStories")}
                      </button>
                    )
                  ) : (
                    // On Desktop: Show only Save as Image
                    <button
                      onClick={handleDownloadImage}
                      disabled={isDownloading}
                      className="group flex w-1/2 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-4 text-sm font-bold text-white transition-all hover:bg-[#2D5A46] active:scale-95 disabled:opacity-50"
                    >
                      {isDownloading ? (
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      {t("share.saveToDevice")}
                    </button>
                  )}
                </div>

                {/* Public Share Link Section (Pro) */}
                <div className="border-t border-gray-100 pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                      <Link2 className="h-4 w-4 text-[#1B4332]" aria-hidden="true" />
                      <span>{t("shareLink.title")}</span>
                    </div>
                    {!canShareLink && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        PRO
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#4B5563]">
                    {t("shareLink.desc")}
                  </p>

                  {canShareLink ? (
                    routeId ? (
                      <div className="mt-3 space-y-2">
                        {shareLink ? (
                          <>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                readOnly
                                value={fullShareUrl}
                                aria-label={t("shareLink.urlAria")}
                                className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#D1D5DB] bg-[#FAF6F1] px-3 text-xs font-medium text-[#111827]"
                              />
                              <button
                                type="button"
                                onClick={handleCopyLink}
                                className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1B4332] px-3 text-xs font-semibold text-white transition hover:bg-[#143326]"
                              >
                                {copied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    <span>{t("shareLink.copied")}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>{t("shareLink.copy")}</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={handleRevokeLink}
                              disabled={isLoadingLink}
                              className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#B91C1C] hover:underline disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>{t("shareLink.revoke")}</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={handleCreateLink}
                            disabled={isLoadingLink}
                            className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#1B4332] bg-white px-4 text-xs font-semibold text-[#1B4332] transition hover:bg-[#FAF6F1] disabled:opacity-50"
                          >
                            {isLoadingLink ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Link2 className="h-3.5 w-3.5" />
                            )}
                            <span>{t("shareLink.createBtn")}</span>
                          </button>
                        )}
                        {linkError && (
                          <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                            {linkError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAF6F1] p-3">
                        <p className="text-xs text-[#4B5563]">
                          {t("shareLink.saveFirstNote")}
                        </p>
                        {onSaveRoute && (
                          <button
                            type="button"
                            onClick={onSaveRoute}
                            disabled={isSavingRoute}
                            className="inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-4 text-xs font-semibold text-white transition hover:bg-[#143326] disabled:opacity-50"
                          >
                            {isSavingRoute && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            )}
                            <span>
                              {isSavingRoute
                                ? t("shareLink.savingRouteBtn")
                                : t("shareLink.saveRouteBtn")}
                            </span>
                          </button>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                      <span>{t("shareLink.proLockedNote")}</span>
                      {PRO_LAUNCHED && (
                        <Link
                          href="/pricing"
                          className="font-bold text-[#1B4332] underline underline-offset-2 hover:text-[#143326]"
                        >
                          {t("pricing.upgradeCtaShort")}
                        </Link>
                      )}
                    </div>
                  )}
                </div>

                {/* Hidden Card for Exporting */}
                <div className="fixed top-[-99999px] left-[-99999px] overflow-hidden">
                  {route && (
                    <ShareCard
                      stats={route.stats}
                      points={route.trackPoints}
                      raceName={raceName}
                      userName={userName}
                      raceDate={raceDate}
                      shareUrl=""
                    />
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
