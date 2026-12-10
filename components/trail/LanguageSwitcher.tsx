"use client"

import { useRouter } from "next/navigation"
import { useI18n } from "@/lib/i18n/context"
import type { Locale } from "@/lib/i18n/types"

interface LanguageSwitcherProps {
  className?: string
  variant?: "dark" | "light"
  mode?: "compact" | "toggle"
}

function IndonesiaFlag() {
  return (
    <svg
      viewBox="0 0 24 16"
      className="h-4 w-5.5 rounded-[3px] shadow-xs ring-1 ring-black/15"
      aria-hidden="true"
    >
      <rect width="24" height="8" y="0" fill="#E70011" />
      <rect width="24" height="8" y="8" fill="#FFFFFF" />
    </svg>
  )
}

function UkFlag() {
  return (
    <svg
      viewBox="0 0 24 16"
      className="h-4 w-5.5 overflow-hidden rounded-[3px] shadow-xs ring-1 ring-black/15"
      aria-hidden="true"
    >
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
      <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.6" />
      <path d="M12 0V16M0 8H24" stroke="#FFFFFF" strokeWidth="5" />
      <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="3" />
    </svg>
  )
}

export function LanguageSwitcher({
  className = "",
  variant = "dark",
  mode = "compact",
}: LanguageSwitcherProps) {
  const router = useRouter()
  const { locale, setLocale } = useI18n()

  const handleSelect = (nextLocale: Locale) => {
    if (nextLocale !== locale) {
      setLocale(nextLocale)
      router.refresh()
    }
  }

  if (mode === "toggle") {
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

  const handleToggle = () => {
    handleSelect(locale === "id" ? "en" : "id")
  }

  const buttonClass =
    variant === "light"
      ? "border border-border bg-secondary text-foreground hover:bg-muted focus-visible:outline-ring"
      : "bg-white/10 text-white/90 backdrop-blur-sm hover:bg-white/20 hover:text-white focus-visible:outline-white"

  const label =
    locale === "id"
      ? "Bahasa: Indonesia (klik untuk ganti ke English)"
      : "Language: English (click to switch to Indonesia)"

  return (
    <button
      type="button"
      onClick={handleToggle}
      data-testid="language-switcher"
      data-locale={locale}
      aria-label={label}
      title={label}
      className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 ${buttonClass} ${className}`}
    >
      {locale === "id" ? <IndonesiaFlag /> : <UkFlag />}
    </button>
  )
}

