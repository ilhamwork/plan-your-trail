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
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1B4332]/10 px-3 py-1 text-xs font-semibold text-[#1B4332]">
          <span>{t("pricing.badge")}</span>
        </span>
        <h1 className="heading-hero mt-4 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
          {t("pricing.title")}
        </h1>
        <p className="mt-3 text-base text-[#4B5563]">{t("pricing.subtitle")}</p>
      </div>

      {/* Tier Cards */}
      <div className="mx-auto mt-10 grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Anonymous / Guest Card */}
        <div className="flex flex-col rounded-3xl border border-[#E5E7EB] bg-white p-7 shadow-2xs">
          <div>
            <h2 className="text-lg font-bold text-[#111827]">
              {t("pricing.anonName")}
            </h2>
            <p className="mt-1 text-xs text-[#4B5563]">{t("pricing.anonDesc")}</p>
            <div className="mt-5 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold text-[#111827]">Rp 0</span>
              <span className="text-xs text-[#6B7280]">
                / {t("pricing.withoutAccount")}
              </span>
            </div>
          </div>

          <ul className="mt-6 flex-1 space-y-3 text-sm text-[#374151]">
            {anonFeatures.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280]"
                  aria-hidden="true"
                />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8">
            <Link
              href="/"
              className="flex min-h-11 w-full items-center justify-center rounded-full border border-[#D1D5DB] bg-white px-5 text-sm font-semibold text-[#2D3436] transition hover:bg-[#FAF6F1]"
            >
              {t("pricing.anonBtn")}
            </Link>
          </div>
        </div>

        {/* Free Card */}
        <div className="flex flex-col rounded-3xl border border-[#E5E7EB] bg-white p-7 shadow-2xs">
          <div>
            <h2 className="text-lg font-bold text-[#111827]">
              {t("pricing.freeName")}
            </h2>
            <p className="mt-1 text-xs text-[#4B5563]">{t("pricing.freeDesc")}</p>
            <div className="mt-5 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold text-[#111827]">Rp 0</span>
              <span className="text-xs text-[#6B7280]">
                / {t("pricing.forever")}
              </span>
            </div>
          </div>

          <ul className="mt-6 flex-1 space-y-3 text-sm text-[#374151]">
            {freeFeatures.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#1B4332]"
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
                className="flex min-h-11 w-full items-center justify-center rounded-full border border-[#D1D5DB] bg-white px-5 text-sm font-semibold text-[#2D3436] transition hover:bg-[#FAF6F1]"
              >
                {currentPlan === "free"
                  ? t("pricing.currentPlanBtn")
                  : t("pricing.backAnalyzeBtn")}
              </Link>
            ) : (
              <Link
                href="/register"
                className="flex min-h-11 w-full items-center justify-center rounded-full border border-[#1B4332] bg-white px-5 text-sm font-semibold text-[#1B4332] transition hover:bg-[#FAF6F1]"
              >
                {t("pricing.startFreeBtn")}
              </Link>
            )}
          </div>
        </div>

        {/* Pro Card */}
        <div className="relative flex flex-col rounded-3xl border-2 border-[#1B4332] bg-white p-7 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#1B4332]">
              {t("pricing.proName")}
            </h2>
            <span className="rounded-full bg-[#1B4332] px-2.5 py-0.5 text-[11px] font-bold text-[#FAF6F1]">
              {t("pricing.proPill")}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#4B5563]">{t("pricing.proDesc")}</p>

          <div className="mt-5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-3xl font-extrabold text-[#111827]">
              {formattedPrice}
            </span>
            <span className="text-xs font-medium text-[#4B5563]">
              / {t("pricing.per30Days")}
            </span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-[#1B4332]">
            {t("pricing.qrisPrepaidNote")}
          </p>

          <ul className="mt-6 flex-1 space-y-3 text-sm text-[#111827]">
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
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1B4332] px-6 text-sm font-bold text-[#FAF6F1] shadow-sm transition hover:bg-[#143326] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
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
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-6 text-sm font-bold text-[#FAF6F1] shadow-sm transition hover:bg-[#143326]"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>{t("pricing.registerToUpgradeBtn")}</span>
              </Link>
            )}

            {currentPlan === "pro" && (
              <Link
                href="/account/subscription"
                className="flex items-center justify-center gap-1.5 text-xs font-semibold text-[#1B4332] hover:underline"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("pricing.manageSubLink")}</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Transparency Note */}
      <p className="mx-auto mt-8 max-w-xl text-center text-xs leading-relaxed text-[#6B7280]">
        {t("pricing.transparencyNote")}
      </p>

      <QrisCheckoutModal
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
      />
    </div>
  )
}
