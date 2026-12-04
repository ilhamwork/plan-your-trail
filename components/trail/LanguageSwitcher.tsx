"use client"

import { useRouter } from "next/navigation"
import { useI18n } from "@/lib/i18n/context"
import type { Locale } from "@/lib/i18n/types"

interface LanguageSwitcherProps {
  className?: string
  variant?: "dark" | "light"
}

export function LanguageSwitcher({
  className = "",
  variant = "dark",
}: LanguageSwitcherProps) {
  const router = useRouter()
  const { locale, setLocale } = useI18n()

  const handleSelect = (nextLocale: Locale) => {
    if (nextLocale !== locale) {
      setLocale(nextLocale)
      router.refresh()
    }
  }

  const containerClass =
    variant === "light"
      ? "inline-flex items-center rounded-lg border border-border bg-secondary p-0.5 text-xs font-semibold"
      : "inline-flex items-center rounded-lg bg-white/10 p-0.5 text-xs font-semibold backdrop-blur-sm"

  const activeBtnClass =
    variant === "light"
      ? "bg-primary text-primary-foreground shadow-xs"
      : "bg-white text-[#1B4332] shadow-xs"

  const inactiveBtnClass =
    variant === "light"
      ? "text-muted-foreground hover:text-foreground"
      : "text-white/80 hover:text-white"

  return (
    <div
      role="group"
      aria-label="Language selection"
      className={`${containerClass} ${className}`}
    >
      <button
        type="button"
        onClick={() => handleSelect("id")}
        aria-pressed={locale === "id"}
        className={`cursor-pointer rounded-md px-2.5 py-1 transition-all ${
          locale === "id" ? activeBtnClass : inactiveBtnClass
        }`}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => handleSelect("en")}
        aria-pressed={locale === "en"}
        className={`cursor-pointer rounded-md px-2.5 py-1 transition-all ${
          locale === "en" ? activeBtnClass : inactiveBtnClass
        }`}
      >
        EN
      </button>
    </div>
  )
}

