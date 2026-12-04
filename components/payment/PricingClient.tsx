"use client"

import { useState } from "react"
import Link from "next/link"
import { Check, QrCode, ShieldCheck } from "lucide-react"
import { QrisCheckoutModal } from "./QrisCheckoutModal"
import { PRO_PRICING } from "@/lib/entitlements/config"
import { useI18n } from "@/lib/i18n/context"

interface PricingClientProps {
  isAuthenticated: boolean
  currentPlan: "free" | "pro" | null
}

export function PricingClient({
  isAuthenticated,
  currentPlan,
}: PricingClientProps) {
  const { t } = useI18n()
  const [showCheckout, setShowCheckout] = useState(false)

  const formattedPrice = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(PRO_PRICING.monthlyAmountIdr)

  const anonFeatures = [
    t("pricing.anonF1"),
    t("pricing.anonF2"),
    t("pricing.anonF3"),
    t("pricing.anonF4"),
  ]

  const freeFeatures = [
    t("pricing.freeF1"),
    t("pricing.freeF2"),
    t("pricing.freeF3"),
    t("pricing.freeF4"),
    t("pricing.freeF6"),
  ]

  const proFeatures = [
    t("pricing.proF1"),
    t("pricing.proF2"),
    t("pricing.proF3"),
    t("pricing.proF4"),
    t("pricing.proF9"),
    t("pricing.proF5"),
    t("pricing.proF6"),
    t("pricing.proF7"),
    t("pricing.proF8"),
  ]

  return (
    <div>
      {/* Header */}
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          <span>{t("pricing.badge")}</span>
        </span>
        <h1 className="heading-hero mt-4 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
          {t("pricing.title")}
        </h1>
        <p className="mt-3 text-base text-muted-foreground">{t("pricing.subtitle")}</p>
      </div>

      {/* Tier Cards */}
      <div className="mx-auto mt-10 grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Anonymous / Guest Card */}
        <div className="flex flex-col rounded-3xl border border-border bg-card p-7 shadow-2xs">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              {t("pricing.anonName")}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">{t("pricing.anonDesc")}</p>
            <div className="mt-5 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold text-foreground">Rp 0</span>
              <span className="text-xs text-muted-foreground">
                / {t("pricing.withoutAccount")}
              </span>
            </div>
          </div>

          <ul className="mt-6 flex-1 space-y-3 text-sm text-foreground/90">
            {anonFeatures.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8">
            <Link
              href="/"
              className="flex min-h-11 w-full items-center justify-center rounded-full border border-border bg-secondary px-5 text-sm font-semibold text-foreground transition hover:bg-muted"
            >
              {t("pricing.anonBtn")}
            </Link>
          </div>
        </div>

        {/* Free Card */}
        <div className="flex flex-col rounded-3xl border border-border bg-card p-7 shadow-2xs">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              {t("pricing.freeName")}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">{t("pricing.freeDesc")}</p>
            <div className="mt-5 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold text-foreground">Rp 0</span>
              <span className="text-xs text-muted-foreground">
                / {t("pricing.forever")}
              </span>
            </div>
          </div>

          <ul className="mt-6 flex-1 space-y-3 text-sm text-foreground/90">
            {freeFeatures.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8">
            {isAuthenticated ? (
              <Link
                href="/"
                className="flex min-h-11 w-full items-center justify-center rounded-full border border-border bg-secondary px-5 text-sm font-semibold text-foreground transition hover:bg-muted"
              >
                {currentPlan === "free"
                  ? t("pricing.currentPlanBtn")
                  : t("pricing.backAnalyzeBtn")}
              </Link>
            ) : (
              <Link
                href="/register"
                className="flex min-h-11 w-full items-center justify-center rounded-full border border-primary bg-card px-5 text-sm font-semibold text-primary transition hover:bg-secondary"
              >
                {t("pricing.startFreeBtn")}
              </Link>
            )}
          </div>
        </div>

        {/* Pro Card */}
        <div className="relative flex flex-col rounded-3xl border-2 border-primary bg-card p-7 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-primary">
              {t("pricing.proName")}
            </h2>
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-primary-foreground">
              {t("pricing.proPill")}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t("pricing.proDesc")}</p>

          <div className="mt-5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-3xl font-extrabold text-foreground">
              {formattedPrice}
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              / {t("pricing.per30Days")}
            </span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-primary">
            {t("pricing.qrisPrepaidNote")}
          </p>

          <ul className="mt-6 flex-1 space-y-3 text-sm text-foreground">
            {proFeatures.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#2A9D8F]"
                  aria-hidden="true"
                />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 space-y-2.5">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => setShowCheckout(true)}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>
                  {currentPlan === "pro"
                    ? t("pricing.renewQrisBtn")
                    : t("pricing.payQrisBtn")}
                </span>
              </button>
            ) : (
              <Link
                href="/register?returnTo=/pricing"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground shadow-sm transition hover:opacity-90"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>{t("pricing.registerToUpgradeBtn")}</span>
              </Link>
            )}

            {currentPlan === "pro" && (
              <Link
                href="/account/subscription"
                className="flex items-center justify-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("pricing.manageSubLink")}</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Transparency Note */}
      <p className="mx-auto mt-8 max-w-xl text-center text-xs leading-relaxed text-muted-foreground">
        {t("pricing.transparencyNote")}
      </p>

      <QrisCheckoutModal
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
      />
    </div>
  )
}
