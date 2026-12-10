"use client"

import { useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import { Sun, Moon } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"

const emptySubscribe = () => () => {}

interface ThemeToggleProps {
  variant?: "dark" | "light"
  mode?: "compact" | "toggle"
  className?: string
}

export function ThemeToggle({
  variant = "dark",
  mode = "compact",
  className = "",
}: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme()
  const { t } = useI18n()
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  const isDark = mounted && resolvedTheme === "dark"

  const handleToggle = () => {
    setTheme(isDark ? "light" : "dark")
  }

  const label = isDark ? t("theme.light") : t("theme.dark")

  if (mode === "toggle") {
    const trackClass =
      variant === "light"
        ? "border border-border bg-secondary focus-visible:outline-ring"
        : "bg-white/10 backdrop-blur-sm focus-visible:outline-white"

    const activePillClass =
      variant === "light"
        ? "bg-primary text-primary-foreground shadow-xs"
        : "bg-white text-[#1B4332] shadow-xs"

    const inactiveIconClass =
      variant === "light" ? "text-muted-foreground" : "text-white/75"

    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        data-testid="theme-toggle"
        aria-label={`${t("theme.label")}: ${label}`}
        title={`${t("theme.label")}: ${label}`}
        onClick={handleToggle}
        className={`inline-flex h-8 cursor-pointer items-center gap-0.5 rounded-lg p-0.5 transition focus-visible:outline-2 focus-visible:outline-offset-2 ${trackClass} ${className}`}
      >
        <span
          className={`inline-flex h-6.5 w-6.5 items-center justify-center rounded-md transition-all ${
            !isDark ? activePillClass : inactiveIconClass
          }`}
        >
          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span
          className={`inline-flex h-6.5 w-6.5 items-center justify-center rounded-md transition-all ${
            isDark ? activePillClass : inactiveIconClass
          }`}
        >
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </button>
    )
  }

  const buttonClass =
    variant === "light"
      ? "border border-border bg-secondary text-foreground hover:bg-muted focus-visible:outline-ring"
      : "bg-white/10 text-white/90 backdrop-blur-sm hover:bg-white/20 hover:text-white focus-visible:outline-white"

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      data-testid="theme-toggle"
      aria-label={`${t("theme.label")}: ${label}`}
      title={`${t("theme.label")}: ${label}`}
      onClick={handleToggle}
      className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 ${buttonClass} ${className}`}
    >
      {isDark ? (
        <Moon className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Sun className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  )
}
