"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Home, Route, CircleUserRound } from "lucide-react"
import { useSession } from "@/lib/auth/client"
import { useI18n } from "@/lib/i18n/context"

export function MobileBottomNav() {
  const { data: sessionData } = useSession()
  const { t } = useI18n()
  const pathname = usePathname()
  const user = sessionData?.user

  const isHomeActive = pathname === "/"
  const isRoutesActive =
    pathname === "/routes" || pathname?.startsWith("/routes/")
  const isAccountActive =
    pathname === "/account" || pathname?.startsWith("/account/")
  const isAuthActive =
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password"

  return (
    <nav
      aria-label={t("nav.mobileNavAria")}
      className="fixed inset-x-0 bottom-0 z-1001 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(0,0,0,0.04)] backdrop-blur-md sm:hidden dark:shadow-[0_-2px_12px_rgba(0,0,0,0.35)]"
    >
      <div className="mx-auto flex h-16 max-w-md items-center justify-evenly px-4">
        <Link
          href="/"
          aria-current={isHomeActive ? "page" : undefined}
          className={`flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 rounded-xl px-3 py-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
            isHomeActive
              ? "font-semibold text-primary"
              : "font-medium text-muted-foreground hover:text-foreground"
          }`}
        >
          <Home
            className="h-6 w-6"
            strokeWidth={isHomeActive ? 2.25 : 1.75}
          />
          <span className="text-[11px] leading-none">{t("nav.home")}</span>
        </Link>

        <Link
          href="/routes"
          data-tour="mobile-nav-routes"
          aria-current={isRoutesActive ? "page" : undefined}
          className={`flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 rounded-xl px-3 py-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
            isRoutesActive
              ? "font-semibold text-primary"
              : "font-medium text-muted-foreground hover:text-foreground"
          }`}
        >
          <Route
            className="h-6 w-6"
            strokeWidth={isRoutesActive ? 2.25 : 1.75}
          />
          <span className="text-[11px] leading-none">{t("nav.routes")}</span>
        </Link>

        {user ? (
          <Link
            href="/account"
            aria-current={isAccountActive ? "page" : undefined}
            className={`flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 rounded-xl px-3 py-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              isAccountActive
                ? "font-semibold text-primary"
                : "font-medium text-muted-foreground hover:text-foreground"
            }`}
          >
            <CircleUserRound
              className="h-6 w-6"
              strokeWidth={isAccountActive ? 2.25 : 1.75}
            />
            <span className="text-[11px] leading-none">{t("nav.profile")}</span>
          </Link>
        ) : (
          <Link
            href="/login"
            data-tour="mobile-nav-auth"
            aria-current={isAuthActive ? "page" : undefined}
            className={`flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 rounded-xl px-3 py-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              isAuthActive
                ? "font-semibold text-primary"
                : "font-medium text-muted-foreground hover:text-foreground"
            }`}
          >
            <CircleUserRound
              className="h-6 w-6"
              strokeWidth={isAuthActive ? 2.25 : 1.75}
            />
            <span className="text-[11px] leading-none">{t("nav.login")}</span>
          </Link>
        )}
      </div>
    </nav>
  )
}

