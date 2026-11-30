"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  X,
  QrCode,
  Loader2,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
} from "lucide-react"
import {
  createQrisPaymentAction,
  checkQrisPaymentStatusAction,
  type QrisCheckoutData,
} from "@/app/actions/payment"
import { PRO_PRICING } from "@/lib/entitlements/config"
import { useI18n } from "@/lib/i18n/context"

interface QrisCheckoutModalProps {
  isOpen: boolean
  onClose: () => void
  onActivated?: () => void
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds)
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`
}

export function QrisCheckoutModal({
  isOpen,
  onClose,
  onActivated,
}: QrisCheckoutModalProps) {
  const { t } = useI18n()
  const router = useRouter()

  const [checkout, setCheckout] = useState<QrisCheckoutData | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<"idle" | "pending" | "active" | "expired">("idle")
  const [remainingSeconds, setRemainingSeconds] = useState(15 * 60)

  const initCheckout = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    setStatus("idle")
    try {
      const res = await createQrisPaymentAction()
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setCheckout(res.data)
      setStatus("pending")
      const secs = Math.max(
        0,
        Math.floor((new Date(res.data.expiresAt).getTime() - Date.now()) / 1000)
      )
      setRemainingSeconds(secs)
    } catch {
      setError(t("actions.paymentInitFailed"))
    } finally {
      setIsLoading(false)
    }
  }, [t])

  // Start QRIS charge when modal opens
  useEffect(() => {
    if (isOpen && !checkout && !isLoading) {
      initCheckout()
    }
  }, [isOpen, checkout, isLoading, initCheckout])

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setCheckout(null)
      setError(null)
      setStatus("idle")
    }
  }, [isOpen])

  // Countdown timer
  useEffect(() => {
    if (!isOpen || status !== "pending") return
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setStatus("expired")
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [isOpen, status])

  // Lightweight polling every 4s for webhook confirmation
  useEffect(() => {
    if (!isOpen || status !== "pending" || !checkout?.orderId) return
    const poller = setInterval(async () => {
      try {
        const res = await checkQrisPaymentStatusAction({
          orderId: checkout.orderId,
        })
        if (res.ok) {
          if (res.data.status === "active") {
            setStatus("active")
            router.refresh()
            onActivated?.()
          } else if (res.data.status === "expired") {
            setStatus("expired")
          }
        }
      } catch {
        // silent retry on transient network error
      }
    }, 4000)
    return () => clearInterval(poller)
  }, [isOpen, status, checkout?.orderId, router, onActivated])

  if (!isOpen) return null

  const formattedAmount = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(checkout?.amount ?? PRO_PRICING.monthlyAmountIdr)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("qrisCheckout.title")}
      className="fixed inset-0 z-1005 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-[#1B4332]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#111827]">
              {t("qrisCheckout.title")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#4B5563] transition hover:bg-gray-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-6">
          {isLoading ? (
            <div className="flex flex-col items-center py-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#1B4332]" />
              <p className="mt-3 text-sm font-medium text-[#4B5563]">
                {t("qrisCheckout.generating")}
              </p>
            </div>
          ) : error ? (
            <div className="space-y-4 py-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-[#B91C1C]">
                <AlertCircle className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-[#B91C1C]">{error}</p>
              <button
                type="button"
                onClick={initCheckout}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#1B4332] px-6 text-sm font-semibold text-white transition hover:bg-[#143326]"
              >
                <RefreshCw className="h-4 w-4" />
                <span>{t("qrisCheckout.retryBtn")}</span>
              </button>
            </div>
          ) : status === "active" ? (
            <div className="space-y-4 py-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="text-xl font-bold text-[#111827]">
                {t("qrisCheckout.successTitle")}
              </h3>
              <p className="text-sm text-[#4B5563]">
                {t("qrisCheckout.successDesc")}
              </p>
              <div className="pt-2">
                <Link
                  href="/account/subscription"
                  onClick={onClose}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#1B4332] px-6 text-sm font-semibold text-white transition hover:bg-[#143326]"
                >
                  {t("qrisCheckout.viewSubBtn")}
                </Link>
              </div>
            </div>
          ) : status === "expired" ? (
            <div className="space-y-4 py-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
                <Clock className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-[#111827]">
                {t("qrisCheckout.expiredTitle")}
              </h3>
              <p className="text-sm text-[#4B5563]">
                {t("qrisCheckout.expiredDesc")}
              </p>
              <button
                type="button"
                onClick={initCheckout}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#1B4332] px-6 text-sm font-semibold text-white transition hover:bg-[#143326]"
              >
                <RefreshCw className="h-4 w-4" />
                <span>{t("qrisCheckout.newQrBtn")}</span>
              </button>
            </div>
          ) : checkout ? (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-between rounded-2xl bg-[#FAF6F1] px-4 py-3 text-left">
                <div>
                  <p className="text-xs font-medium text-[#4B5563]">
                    {t("qrisCheckout.planLabel")}
                  </p>
                  <p className="text-base font-extrabold text-[#1B4332] tabular-nums">
                    {formattedAmount}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-[11px] font-medium text-[#4B5563]">
                    {t("qrisCheckout.expiresIn")}
                  </p>
                  <p className="inline-flex items-center gap-1 text-sm font-bold text-amber-800">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatCountdown(remainingSeconds)}
                  </p>
                </div>
              </div>

              {/* QRIS Image */}
              <div className="mx-auto flex h-60 w-60 items-center justify-center rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={checkout.qrCodeUrl}
                  alt="QRIS PlanYourTrail Pro"
                  className="h-full w-full object-contain"
                />
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#111827]">
                  {t("qrisCheckout.scanInstruction")}
                </p>
                <p className="text-[11px] text-[#6B7280]">
                  {t("qrisCheckout.supportedApps")}
                </p>
              </div>

              <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-900">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>{t("qrisCheckout.waitingPayment")}</span>
              </div>

              <p className="text-[11px] text-[#9CA3AF] tabular-nums">
                Order: {checkout.orderId}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
