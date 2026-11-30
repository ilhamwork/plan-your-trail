"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowLeft, QrCode, ShieldCheck, Calendar, Receipt } from "lucide-react"
import { QrisCheckoutModal } from "./QrisCheckoutModal"
import { useI18n } from "@/lib/i18n/context"

export interface SerializedTransaction {
  id: string
  orderId: string
  grossAmount: number
  transactionStatus: string
  createdAt: string
}

interface SubscriptionPortalClientProps {
  plan: "free" | "pro"
  periodEnd: string | null
  daysRemaining: number | null
  transactions: SerializedTransaction[]
}

function StatusPill({ status, t }: { status: string; t: (k: string) => string }) {
  if (status === "settlement" || status === "capture" || status === "active") {
    return (
      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
        {t("subscription.statusPaid")}
      </span>
    )
  }
  if (status === "pending") {
    return (
      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        {t("subscription.statusPending")}
      </span>
    )
  }
  return (
    <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#4B5563]">
      {t("subscription.statusExpired")}
    </span>
  )
}

export function SubscriptionPortalClient({
  plan,
  periodEnd,
  daysRemaining,
  transactions,
}: SubscriptionPortalClientProps) {
  const { t, locale } = useI18n()
  const [showCheckout, setShowCheckout] = useState(false)

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(iso))

  const formatIdr = (amt: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amt)

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/account"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("subscription.backToAccount")}</span>
        </Link>
        <h1 className="heading-1 mt-1 text-2xl font-bold text-[#111827] sm:text-3xl">
          {t("subscription.title")}
        </h1>
        <p className="mt-1 text-sm text-[#4B5563]">{t("subscription.subtitle")}</p>
      </div>

      {/* Status Card */}
      <section className="rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-2xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                plan === "pro"
                  ? "bg-emerald-50 text-emerald-900"
                  : "bg-[#F1EDE8] text-[#1B4332]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {plan === "pro"
                  ? t("subscription.proActiveBadge")
                  : t("subscription.freePlanBadge")}
              </span>
            </span>

            {plan === "pro" && periodEnd ? (
              <div className="pt-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
                  <Calendar className="h-4 w-4 text-[#1B4332]" aria-hidden="true" />
                  <span>
                    {t("subscription.activeUntil", {
                      date: formatDate(periodEnd),
                    })}
                  </span>
                </p>
                {daysRemaining !== null && (
                  <p className="mt-1 text-xs text-[#4B5563]">
                    {t("subscription.daysRemaining", { days: daysRemaining })}
                  </p>
                )}
              </div>
            ) : (
              <p className="pt-2 text-sm text-[#4B5563]">
                {t("subscription.upgradeSummary")}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowCheckout(true)}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#1B4332] px-6 text-sm font-semibold text-[#FAF6F1] transition hover:bg-[#143326] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>
              {plan === "pro"
                ? t("pricing.renewQrisBtn")
                : t("pricing.payQrisBtn")}
            </span>
          </button>
        </div>
      </section>

      {/* Transaction History */}
      <section className="rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-2xs sm:p-8">
        <div className="flex items-center gap-2">
          <Receipt className="h-5 w-5 text-[#1B4332]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#111827]">
            {t("subscription.historyTitle")}
          </h2>
        </div>

        {transactions.length === 0 ? (
          <p className="mt-4 text-sm text-[#4B5563]">
            {t("subscription.historyEmpty")}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-[#E5E7EB] text-xs font-bold text-[#4B5563]">
                <tr>
                  <th className="py-2.5 pr-3">{t("subscription.colOrder")}</th>
                  <th className="px-3 py-2.5">{t("subscription.colDate")}</th>
                  <th className="px-3 py-2.5">{t("subscription.colAmount")}</th>
                  <th className="py-2.5 pl-3">{t("subscription.colStatus")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 pr-3 font-mono text-xs font-semibold text-[#111827]">
                      {tx.orderId}
                    </td>
                    <td className="px-3 py-3 text-[#4B5563]">
                      {formatDate(tx.createdAt)}
                    </td>
                    <td className="px-3 py-3 font-semibold text-[#111827]">
                      {formatIdr(tx.grossAmount)}
                    </td>
                    <td className="py-3 pl-3">
                      <StatusPill status={tx.transactionStatus} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <QrisCheckoutModal
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
      />
    </div>
  )
}
