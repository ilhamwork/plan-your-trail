"use client"

import { useEffect } from "react"
import Link from "next/link"
import { type LucideIcon } from "lucide-react"
import { trackEvent } from "@/lib/analytics/events"
import { useEntitlements } from "@/lib/entitlements"
import { useI18n } from "@/lib/i18n/context"

interface ProFeatureLockProps {
  feature: string
  title: string
  description?: string
  source: string
  badgeText?: string
  icon?: LucideIcon
  variant?: "banner" | "card" | "inline"
  hideCta?: boolean
  previewSlot?: React.ReactNode
  className?: string
}

export function ProFeatureLock({
  feature,
  title,
  description,
  source,
  badgeText,
  icon: Icon,
  hideCta = false,
  previewSlot,
  className = "",
}: ProFeatureLockProps) {
  const { user } = useEntitlements()
  const { t } = useI18n()
  const resolvedBadgeText =
    badgeText !== undefined ? badgeText : t("proLock.badgeDefault")

  // Track locked_feature_viewed when rendered (PRD 6.3 & E6-T2)
  useEffect(() => {
    trackEvent("locked_feature_viewed", { feature, source })
  }, [feature, source])

  const handleRegisterClick = () => {
    trackEvent("register_clicked", { source, feature })
  }

  return (
    <div className={`rounded-2xl border border-border bg-card p-5 ${className}`}>
      <div className="flex items-start gap-3">
        {Icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold leading-snug tracking-tight text-foreground">
            {title}
          </h3>
          {description && (
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
          {resolvedBadgeText && (
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              {resolvedBadgeText}
            </p>
          )}
        </div>
      </div>

      {previewSlot}

      {!hideCta && user?.plan !== "pro" && (
        <div className="mt-5">
          {user ? (
            <Link
              href="/pricing"
              className="flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t("pricing.upgradeCtaShort")}
            </Link>
          ) : (
            <Link
              href="/login"
              onClick={handleRegisterClick}
              className="flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t("proLock.loginBtn")}
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
