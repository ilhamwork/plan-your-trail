"use client"

import { motion } from "framer-motion"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Map, User, LogIn, UserPlus, HelpCircle, Menu, Crown } from "lucide-react"
import { MobileBottomNav } from "@/components/trail/MobileBottomNav"
import { useSession } from "@/lib/auth/client"
import { SignOutButton } from "@/components/auth/SignOutButton"
import { LanguageSwitcher } from "@/components/trail/LanguageSwitcher"
import { ThemeToggle } from "@/components/theme/ThemeToggle"
import { useI18n } from "@/lib/i18n/context"
import { dispatchStartTourEvent } from "@/components/trail/hooks/useGuidedTour"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"

export function Header() {
  const { data: sessionData, isPending } = useSession()
  const { t } = useI18n()
  const pathname = usePathname()
  const user = sessionData?.user
  const isPro = (user as { plan?: string } | undefined)?.plan === "pro"
  const isHome = pathname === "/"
  const hasTour = isHome || /^\/routes\/[^/]+$/.test(pathname)

  return (
    <>
      <motion.header
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="sticky top-0 z-1001 border-b border-[#1B4332]/10 bg-[#1B4332] shadow-md dark:border-border dark:bg-[#12291F]"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/text-logo-white.png"
              alt="PlanYourTrail"
              width={160}
              height={40}
              priority
            />
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {hasTour && (
              <button
                type="button"
                onClick={dispatchStartTourEvent}
                aria-label={t("tour.triggerAria")}
                title={t("tour.triggerButton")}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white/90 transition hover:bg-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <HelpCircle className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            )}
            <ThemeToggle />
            <LanguageSwitcher />

            {/* Desktop navigation (hidden on mobile where bottom navbar is used) */}
            <div className="hidden sm:flex sm:items-center">
              {isPending ? (
                <div className="h-8 w-28 animate-pulse rounded-lg bg-white/10" />
              ) : user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      data-tour="nav-menu"
                      aria-label={t("nav.menuAria")}
                      title={t("nav.menu")}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white/90 transition hover:bg-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <Menu className="h-4.5 w-4.5" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    sideOffset={8}
                    className="w-56 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
                  >
                    <div className="border-b border-border px-3 py-2">
                      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                        {t("nav.profile")}
                      </p>
                      <p className="truncate text-xs font-semibold text-foreground">
                        {user.name || user.email}
                      </p>
                      {user.name && user.email && (
                        <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
                      )}
                    </div>

                    <div className="py-1">
                      <DropdownMenuItem asChild>
                        <Link
                          href="/routes"
                          data-tour="nav-routes"
                          className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                            pathname.startsWith("/routes")
                              ? "bg-primary/10 font-semibold text-primary"
                              : "text-foreground hover:bg-muted"
                          }`}
                        >
                          <Map className="h-4 w-4 text-primary" aria-hidden="true" />
                          <span>{t("nav.myRoutes")}</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild>
                        <Link
                          href="/account"
                          className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                            pathname === "/account"
                              ? "bg-primary/10 font-semibold text-primary"
                              : "text-foreground hover:bg-muted"
                          }`}
                        >
                          <User className="h-4 w-4 text-primary" aria-hidden="true" />
                          <span>{t("nav.profile")}</span>
                        </Link>
                      </DropdownMenuItem>

                      {!isPro && (
                        <DropdownMenuItem asChild>
                          <Link
                            href="/pricing"
                            className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                              pathname.startsWith("/pricing") || pathname.startsWith("/account/subscription")
                                ? "bg-primary/10 font-semibold text-primary"
                                : "text-foreground hover:bg-muted"
                            }`}
                          >
                            <Crown className="h-4 w-4 text-primary" aria-hidden="true" />
                            <span>{t("pricing.navLabel")}</span>
                          </Link>
                        </DropdownMenuItem>
                      )}

                      {hasTour && (
                        <DropdownMenuItem
                          onClick={dispatchStartTourEvent}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
                          <span>{t("tour.triggerButton")}</span>
                        </DropdownMenuItem>
                      )}
                    </div>

                    <DropdownMenuSeparator className="my-1 border-t border-border" />

                    <DropdownMenuItem asChild onSelect={(e) => e.preventDefault()}>
                      <div className="w-full">
                        <SignOutButton className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-destructive transition hover:bg-destructive/10 focus-visible:outline-hidden">
                          <span>{t("nav.signOut")}</span>
                        </SignOutButton>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <div data-tour="header-auth" className="flex items-center gap-2">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white/90 transition hover:bg-white/10"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>{t("nav.login")}</span>
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-emerald-500"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>{t("nav.register")}</span>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </motion.header>

      {/* Mobile Bottom Navbar (Airbnb style) */}
      <MobileBottomNav />
    </>
  )
}
