"use client"

import { useState, useEffect, useCallback } from "react"
import Image from "next/image"
import Link from "next/link"
import { motion, AnimatePresence } from "framer-motion"
import { AlertCircle } from "lucide-react"
import { trackEvent } from "@/lib/analytics/events"
import { useI18n } from "@/lib/i18n/context"

interface SessionNameModalProps {
  isOpen: boolean
  onSubmit: (name: string) => void
}

export function SessionNameModal({ isOpen, onSubmit }: SessionNameModalProps) {
  const { t } = useI18n()
  const [name, setName] = useState("")
  const [error, setError] = useState("")

  const handleGuestSubmit = useCallback(() => {
    const finalName = name.trim()
    if (!finalName) {
      setError(t("home.guestModal.nameRequiredError"))
      return
    }
    setError("")
    trackEvent("register_clicked", {
      source: "welcome_modal_guest",
    })
    onSubmit(finalName)
  }, [name, onSubmit, t])

  useEffect(() => {
    if (!isOpen) return

    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Modal is mandatory until user logs in or submits a guest name
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener("keydown", handleWindowKeyDown)
    return () => {
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overflow = prevHtmlOverflow
      window.removeEventListener("keydown", handleWindowKeyDown)
    }
  }, [isOpen])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      handleGuestSubmit()
    }
  }

  const handleLoginClick = () => {
    trackEvent("register_clicked", {
      source: "welcome_modal_login",
    })
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-modal-title"
          aria-describedby="session-modal-desc"
          className="fixed inset-0 z-3000 flex items-center justify-center overscroll-contain bg-black/45 p-4 select-none"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="w-full max-w-md rounded-3xl border border-border bg-card px-6 py-8 shadow-xl select-text sm:px-8 sm:py-9"
          >
            {/* Brand mark & heading */}
            <div className="flex flex-col items-center text-center">
              <span id="session-modal-title" className="sr-only">
                {t("home.guestModal.title")}
              </span>
              <Image
                src="/text-logo.png"
                alt="PlanYourTrail"
                width={148}
                height={36}
                priority
                className="h-auto w-36 dark:hidden"
              />
              <Image
                src="/text-logo-white.png"
                alt="PlanYourTrail"
                width={148}
                height={36}
                priority
                className="hidden h-auto w-36 dark:block"
              />
              <p
                id="session-modal-desc"
                className="mt-1.5 text-subhead"
              >
                {t("home.guestModal.desc")}
              </p>
            </div>

            {/* Primary Action: Login & Register */}
            <div className="mt-6 space-y-3">
              <Link
                href="/login"
                onClick={handleLoginClick}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99]"
              >
                {t("home.guestModal.loginLink")}
              </Link>

              <Link
                href="/register"
                onClick={handleLoginClick}
                className="flex h-12 w-full items-center justify-center rounded-xl border border-border bg-secondary px-4 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99]"
              >
                {t("nav.register")}
              </Link>
            </div>

            {/* Divider */}
            <div className="my-6 flex items-center gap-4">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs font-normal text-muted-foreground">
                {t("home.guestModal.or")}
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            {/* Secondary Option: Guest mode */}
            <div>
              <label
                htmlFor="guest-runner-name"
                className="mb-2 block text-xs font-medium text-muted-foreground"
              >
                {t("home.guestModal.guestContinueLabel")}
              </label>
              <div className="space-y-3">
                <input
                  id="guest-runner-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (error) setError("")
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder={t("home.guestModal.namePlaceholder")}
                  className={`block h-12 w-full rounded-xl border bg-background px-4 text-sm font-normal text-foreground placeholder:text-muted-foreground transition outline-none focus-visible:ring-2 ${
                    error
                      ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25"
                      : "border-input focus-visible:border-primary focus-visible:ring-ring/25"
                  }`}
                />

                <button
                  type="button"
                  onClick={handleGuestSubmit}
                  disabled={!name.trim()}
                  className="flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t("home.guestModal.startGuest")}
                </button>
              </div>

              {error && (
                <p
                  role="alert"
                  className="mt-2 flex items-center gap-1.5 text-xs font-medium text-destructive"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}



