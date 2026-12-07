"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  Link2,
  Copy,
  Check,
  Trash2,
  Lock,
  Loader2,
} from "lucide-react"
import type { GPXData } from "@/lib/types"
import { useI18n } from "@/lib/i18n/context"
import { useEntitlements, PRO_LAUNCHED } from "@/lib/entitlements"
import { trackEvent } from "@/lib/analytics/events"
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
  routeId,
  onSaveRoute,
  isSavingRoute = false,
}: ShareModalProps) {
  const { t } = useI18n()
  const { can } = useEntitlements()
  const canShareLink = can("share_link")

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
        trackEvent("route_shared", { source: "share_modal", action: "create" })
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
      trackEvent("route_shared", { source: "share_modal", action: "copy" })
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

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
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h3 className="heading-3 flex items-center gap-2 text-primary">
                <Link2 className="h-5 w-5 text-[#2A9D8F]" aria-hidden="true" />
                {t("shareLink.title")}
              </h3>
              <button
                onClick={onClose}
                aria-label={t("common.close")}
                className="cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-6 py-6">
              <div className="space-y-6">
                {/* Public Share Link Section (Pro) */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <Link2 className="h-4 w-4 text-primary" aria-hidden="true" />
                      <span>{t("shareLink.title")}</span>
                    </div>
                    {!canShareLink && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        PRO
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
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
                                className="min-h-10 min-w-0 flex-1 rounded-xl border border-input bg-secondary px-3 text-xs font-medium text-foreground"
                              />
                              <button
                                type="button"
                                onClick={handleCopyLink}
                                className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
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
                              className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-destructive hover:underline disabled:opacity-50"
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
                            className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary bg-card px-4 text-xs font-semibold text-primary transition hover:bg-secondary disabled:opacity-50"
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
                          <p role="alert" className="text-xs font-medium text-destructive">
                            {linkError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2.5 rounded-xl border border-border bg-secondary p-3">
                        <p className="text-xs text-muted-foreground">
                          {t("shareLink.saveFirstNote")}
                        </p>
                        {onSaveRoute && (
                          <button
                            type="button"
                            onClick={onSaveRoute}
                            disabled={isSavingRoute}
                            className="inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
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
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                      <span>{t("shareLink.proLockedNote")}</span>
                      {PRO_LAUNCHED && (
                        <Link
                          href="/pricing"
                          className="font-bold text-primary underline underline-offset-2 hover:opacity-80"
                        >
                          {t("pricing.upgradeCtaShort")}
                        </Link>
                      )}
                    </div>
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
