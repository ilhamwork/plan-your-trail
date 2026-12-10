"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  CloudSun,
  MapPin,
  Clock,
  Compass,
  Route as RouteIcon,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  KeyRound,
  Laptop,
  Smartphone,
  Tablet,
  LogOut,
  RotateCcw,
  Trash2,
  AlertTriangle,
  Globe,
} from "lucide-react"
import { SignOutButton } from "@/components/auth/SignOutButton"
import { LanguageSwitcher } from "@/components/trail/LanguageSwitcher"
import { ThemeToggle } from "@/components/theme/ThemeToggle"
import { useI18n } from "@/lib/i18n/context"
import { authClient } from "@/lib/auth/client"
import {
  deleteAccountAction,
  resetGuidesAction,
  updateDisplayNameAction,
} from "@/app/actions/account"

import type { ActiveSessionItem } from "@/lib/db/queries/account"

function parseUserAgent(ua: string | null, unknownLabel: string): {
  deviceType: "mobile" | "tablet" | "desktop"
  label: string
} {
  if (!ua) return { deviceType: "desktop", label: unknownLabel }

  let deviceType: "mobile" | "tablet" | "desktop" = "desktop"
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = "tablet"
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = "mobile"
  }

  let browser = ""
  if (/Edg\//i.test(ua)) browser = "Edge"
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera"
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome"
  else if (/Firefox\//i.test(ua)) browser = "Firefox"
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari"

  let os = ""
  if (/iPhone/i.test(ua)) os = "iPhone"
  else if (/iPad/i.test(ua)) os = "iPad"
  else if (/Android/i.test(ua)) os = "Android"
  else if (/Windows/i.test(ua)) os = "Windows"
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS"
  else if (/Linux/i.test(ua)) os = "Linux"

  const parts = [browser, os].filter(Boolean)
  return {
    deviceType,
    label: parts.length > 0 ? parts.join(" · ") : unknownLabel,
  }
}

export interface AccountClientProps {
  user: {
    id: string
    name: string
    email: string
    emailVerified: boolean
    image: string | null
    plan: "free" | "pro"
    createdAtIso: string
  }
  limits: {
    maxUploadMb: number
    maxSavedRoutes: number | null
  }
  stats: {
    savedRoutesCount: number
    totalDistanceKm: number
    totalElevationGainM: number
  }
  security: {
    providers: string[]
    hasPassword: boolean
    activeSessionsCount: number
    activeSessions: ActiveSessionItem[]
    currentSessionId: string | null
  }
  preferences: {
    hasCompletedGuides: boolean
  }
  subscription: {
    periodEndIso: string | null
  }
}

export function AccountClient({
  user,
  limits,
  stats,
  security,
  preferences,
  subscription,
}: AccountClientProps) {
  const router = useRouter()
  const { t, locale } = useI18n()
  const numLocale = locale === "id" ? "id-ID" : "en-US"

  // Avatar fallback if OAuth image fails to load
  const [avatarError, setAvatarError] = useState(false)

  // Display name state
  const [displayName, setDisplayName] = useState(user.name)
  const [isEditingName, setIsEditingName] = useState(false)
  const [nameInput, setNameInput] = useState(user.name)
  const [nameSaving, setNameSaving] = useState(false)
  const [nameFeedback, setNameFeedback] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  // Password change state
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  // Sessions state
  const [isSessionsOpen, setIsSessionsOpen] = useState(false)
  const [sessions, setSessions] = useState<ActiveSessionItem[]>(
    security.activeSessions
  )
  const [revokingToken, setRevokingToken] = useState<string | null>(null)
  const [revokingSessions, setRevokingSessions] = useState(false)
  const [sessionsFeedback, setSessionsFeedback] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  // Guides reset state
  const [hasCompletedGuides, setHasCompletedGuides] = useState(
    preferences.hasCompletedGuides
  )
  const [resettingGuides, setResettingGuides] = useState(false)
  const [guidesFeedback, setGuidesFeedback] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  // Delete account state
  const [isDeletingOpen, setIsDeletingOpen] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState("")
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const initial = (displayName || user.email).trim().charAt(0).toUpperCase()

  const joinedDate = new Intl.DateTimeFormat(numLocale, {
    month: "long",
    year: "numeric",
  }).format(new Date(user.createdAtIso))

  const proPeriodEndDate = subscription.periodEndIso
    ? new Intl.DateTimeFormat(numLocale, {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(subscription.periodEndIso))
    : null

  const usagePercent =
    limits.maxSavedRoutes && limits.maxSavedRoutes > 0
      ? Math.min(
          100,
          Math.round((stats.savedRoutesCount / limits.maxSavedRoutes) * 100)
        )
      : 0

  async function handleSaveName(e: FormEvent) {
    e.preventDefault()
    setNameFeedback(null)
    setNameSaving(true)

    const result = await updateDisplayNameAction({ name: nameInput })
    setNameSaving(false)

    if (!result.ok) {
      setNameFeedback({ type: "error", message: result.error.message })
      return
    }

    setDisplayName(result.data.name)
    setNameInput(result.data.name)
    setIsEditingName(false)
    setNameFeedback({
      type: "success",
      message: t("account.nameUpdatedSuccess"),
    })
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault()
    setPasswordFeedback(null)

    if (newPassword.length < 8) {
      setPasswordFeedback({
        type: "error",
        message: t("account.passwordMinLengthError"),
      })
      return
    }

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: "error",
        message: t("account.passwordMismatchError"),
      })
      return
    }

    setPasswordSaving(true)
    try {
      const res = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      })

      if (res.error) {
        setPasswordFeedback({
          type: "error",
          message: res.error.message || t("account.passwordUpdateError"),
        })
        return
      }

      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setIsChangingPassword(false)
      setPasswordFeedback({
        type: "success",
        message: t("account.passwordUpdatedSuccess"),
      })
    } catch {
      setPasswordFeedback({
        type: "error",
        message: t("account.passwordUpdateError"),
      })
    } finally {
      setPasswordSaving(false)
    }
  }

  async function handleRevokeSession(sessionItem: ActiveSessionItem) {
    setSessionsFeedback(null)
    setRevokingToken(sessionItem.token)
    const isCurrent = sessionItem.id === security.currentSessionId

    try {
      const res = await authClient.revokeSession({ token: sessionItem.token })
      if (res.error) {
        setSessionsFeedback({
          type: "error",
          message: res.error.message || t("account.revokeSessionError"),
        })
        return
      }

      if (isCurrent) {
        router.push("/login")
        router.refresh()
        return
      }

      setSessions((prev) => prev.filter((s) => s.token !== sessionItem.token))
      setSessionsFeedback({
        type: "success",
        message: t("account.revokeSessionSuccess"),
      })
    } catch {
      setSessionsFeedback({
        type: "error",
        message: t("account.revokeSessionError"),
      })
    } finally {
      setRevokingToken(null)
    }
  }

  async function handleRevokeOtherSessions() {
    setSessionsFeedback(null)
    setRevokingSessions(true)
    try {
      const res = await authClient.revokeOtherSessions()
      if (res.error) {
        setSessionsFeedback({
          type: "error",
          message: res.error.message || t("account.revokeOtherSessionsError"),
        })
        return
      }
      setSessions((prev) =>
        security.currentSessionId
          ? prev.filter((s) => s.id === security.currentSessionId)
          : prev.slice(0, 1)
      )
      setSessionsFeedback({
        type: "success",
        message: t("account.revokeOtherSessionsSuccess"),
      })
    } catch {
      setSessionsFeedback({
        type: "error",
        message: t("account.revokeOtherSessionsError"),
      })
    } finally {
      setRevokingSessions(false)
    }
  }

  async function handleResetGuides() {
    setGuidesFeedback(null)
    setResettingGuides(true)
    const result = await resetGuidesAction()
    setResettingGuides(false)

    if (!result.ok) {
      setGuidesFeedback({ type: "error", message: result.error.message })
      return
    }

    setHasCompletedGuides(false)
    setGuidesFeedback({
      type: "success",
      message: t("account.guidesResetSuccess"),
    })
  }

  async function handleDeleteAccount(e: FormEvent) {
    e.preventDefault()
    setDeleteError(null)
    setDeletingAccount(true)

    const result = await deleteAccountAction({ confirmEmail })
    if (!result.ok) {
      setDeletingAccount(false)
      setDeleteError(result.error.message)
      return
    }

    window.location.assign("/")
  }

  const hasGoogleProvider = security.providers.includes("google")
  const hasCredentialProvider = security.hasPassword

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[340px_1fr] lg:gap-12">
      {/* Left Column: Airbnb Identity & Summary Card */}
      <div className="rounded-3xl border border-border bg-card p-6 shadow-[0_6px_20px_rgba(0,0,0,0.06)] lg:sticky lg:top-24">
        <div className="flex flex-col items-center text-center">
          {user.image && !avatarError ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="h-24 w-24 rounded-full object-cover shadow-sm ring-2 ring-secondary"
            />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-primary text-3xl font-bold text-primary-foreground shadow-sm">
              {initial}
            </div>
          )}

          <h2 className="heading-3 mt-4 max-w-full truncate text-lg font-bold tracking-tight text-foreground">
            {displayName}
          </h2>
          <p className="mt-0.5 max-w-full truncate text-xs text-muted-foreground">
            {user.email}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                user.plan === "pro"
                  ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                  : "bg-secondary text-primary"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {user.plan === "pro"
                  ? t("account.planBadgePro")
                  : t("account.planBadgeFree")}
              </span>
            </span>

            {user.emailVerified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-primary">
                <CheckCircle2 className="h-3 w-3 text-[#2A9D8F]" aria-hidden="true" />
                <span>{t("account.emailVerifiedBadge")}</span>
              </span>
            )}
          </div>

          <p className="mt-2.5 text-[11px] text-muted-foreground">
            {t("account.joinedSince", { date: joinedDate })}
          </p>
          {user.plan === "pro" && proPeriodEndDate && (
            <p className="mt-0.5 text-[11px] font-medium text-[#2A9D8F]">
              {t("account.proActiveUntil", { date: proPeriodEndDate })}
            </p>
          )}
        </div>

        {/* Trail Runner Stats Strip (Airbnb Style) */}
        <div className="my-5 grid grid-cols-3 divide-x divide-border rounded-2xl bg-secondary py-3 text-center">
          <div className="px-2">
            <p className="text-base font-bold text-foreground">
              {stats.savedRoutesCount.toLocaleString(numLocale)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {t("account.statsRoutesLabel")}
            </p>
          </div>
          <div className="px-2">
            <p className="text-base font-bold text-foreground">
              {stats.totalDistanceKm.toLocaleString(numLocale)}
              <span className="ml-0.5 text-[11px] font-medium text-muted-foreground">
                km
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground">
              {t("account.statsDistanceLabel")}
            </p>
          </div>
          <div className="px-2">
            <p className="text-base font-bold text-foreground">
              +{stats.totalElevationGainM.toLocaleString(numLocale)}
              <span className="ml-0.5 text-[11px] font-medium text-muted-foreground">
                m
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground">
              {t("account.statsElevationLabel")}
            </p>
          </div>
        </div>

        {/* Quota & Limits */}
        <dl className="space-y-3 text-sm">
          <div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">{t("account.routesCapacityLabel")}</dt>
              <dd className="font-semibold text-foreground">
                {limits.maxSavedRoutes !== null
                  ? t("account.routesUsedOf", {
                      used: stats.savedRoutesCount,
                      max: limits.maxSavedRoutes,
                    })
                  : `${t("account.routesSavedCount", {
                      used: stats.savedRoutesCount,
                    })} · ${t("account.unlimited")}`}
              </dd>
            </div>
            {limits.maxSavedRoutes !== null && (
              <div
                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-valuenow={stats.savedRoutesCount}
                aria-valuemin={0}
                aria-valuemax={limits.maxSavedRoutes}
                aria-label={t("account.routesUsage")}
              >
                <div
                  className={`h-full rounded-full transition-all ${
                    usagePercent >= 100 ? "bg-[#E76F51]" : "bg-primary"
                  }`}
                  style={{ width: `${usagePercent}%` }}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">{t("account.uploadLimitLabel")}</dt>
            <dd className="font-semibold text-foreground">{limits.maxUploadMb} MB</dd>
          </div>
        </dl>

        {/* Primary Card Actions */}
        <div className="mt-6 space-y-2.5">
          <Link
            href="/routes"
            className="flex h-11 w-full items-center justify-between rounded-xl bg-secondary px-4 text-sm font-semibold text-primary transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="inline-flex items-center gap-2">
              <RouteIcon className="h-4 w-4" aria-hidden="true" />
              <span>{t("account.viewSavedRoutes")}</span>
            </span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          <Link
            href="/account/subscription"
            className="flex h-11 w-full items-center justify-between rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{t("subscription.manageBtn")}</span>
            </span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          <SignOutButton className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">
            <span>{t("account.signOutBtn")}</span>
          </SignOutButton>
        </div>
      </div>

      {/* Right Column: Flat Editorial Account Sections (Airbnb Style) */}
      <div className="space-y-10">
        {/* 1. Personal Information */}
        <section aria-labelledby="personal-info-heading">
          <h2
            id="personal-info-heading"
            className="heading-2 border-b border-border pb-4"
          >
            {t("account.personalInfoHeading")}
          </h2>

          <div className="divide-y divide-border">
            {/* Display Name Row */}
            <div className="py-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">
                    {t("account.displayNameLabel")}
                  </p>
                  {!isEditingName && (
                    <p className="mt-1 text-sm text-muted-foreground">{displayName}</p>
                  )}
                </div>
                {!isEditingName && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameInput(displayName)
                      setNameFeedback(null)
                      setIsEditingName(true)
                    }}
                    className="cursor-pointer text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {t("account.editBtn")}
                  </button>
                )}
              </div>

              {isEditingName && (
                <form onSubmit={handleSaveName} className="mt-3 space-y-3">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder={t("account.displayNamePlaceholder")}
                    maxLength={80}
                    required
                    disabled={nameSaving}
                    className="w-full max-w-md rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
                  />
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={nameSaving || nameInput.trim().length === 0}
                      className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {nameSaving ? t("account.savingBtn") : t("account.saveBtn")}
                    </button>
                    <button
                      type="button"
                      disabled={nameSaving}
                      onClick={() => {
                        setIsEditingName(false)
                        setNameInput(displayName)
                        setNameFeedback(null)
                      }}
                      className="cursor-pointer rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
                    >
                      {t("account.cancelBtn")}
                    </button>
                  </div>
                </form>
              )}

              {nameFeedback && (
                <p
                  role="status"
                  className={`mt-2 text-xs font-medium ${
                    nameFeedback.type === "success"
                      ? "text-[#2A9D8F]"
                      : "text-[#E76F51]"
                  }`}
                >
                  {nameFeedback.message}
                </p>
              )}
            </div>

            {/* Registered Email Row */}
            <div className="py-5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-foreground">
                  {t("account.emailLabel")}
                </p>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    user.emailVerified
                      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200"
                      : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200"
                  }`}
                >
                  {user.emailVerified
                    ? t("account.emailVerifiedBadge")
                    : t("account.emailUnverifiedBadge")}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("account.emailReadOnlyHint")}
              </p>
            </div>
          </div>
        </section>

        {/* 2. Login & Security */}
        <section aria-labelledby="security-heading">
          <h2
            id="security-heading"
            className="heading-2 border-b border-border pb-4"
          >
            {t("account.securityHeading")}
          </h2>

          <div className="divide-y divide-border">
            {/* Connected Sign-In Methods */}
            <div className="py-5">
              <p className="text-sm font-semibold text-foreground">
                {t("account.connectedMethodsLabel")}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {hasGoogleProvider && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground">
                    <Globe className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>{t("account.providerGoogle")}</span>
                  </span>
                )}
                {hasCredentialProvider && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground">
                    <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>{t("account.providerEmail")}</span>
                  </span>
                )}
                {!hasGoogleProvider && !hasCredentialProvider && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                    <span>{t("account.providerEmail")}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Password Management */}
            <div className="py-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">
                    {t("account.passwordLabel")}
                  </p>
                  {!hasCredentialProvider && (
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {t("account.passwordManagedByGoogle")}
                    </p>
                  )}
                </div>

                {hasCredentialProvider && !isChangingPassword && (
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordFeedback(null)
                      setIsChangingPassword(true)
                    }}
                    className="cursor-pointer text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {t("account.changePasswordBtn")}
                  </button>
                )}
              </div>

              {hasCredentialProvider && isChangingPassword && (
                <form
                  onSubmit={handleChangePassword}
                  className="mt-4 max-w-md space-y-3"
                >
                  <div>
                    <label
                      htmlFor="current-password"
                      className="block text-xs font-medium text-muted-foreground"
                    >
                      {t("account.currentPasswordLabel")}
                    </label>
                    <input
                      id="current-password"
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      disabled={passwordSaving}
                      className="mt-1 w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-password"
                      className="block text-xs font-medium text-muted-foreground"
                    >
                      {t("account.newPasswordLabel")}
                    </label>
                    <input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={8}
                      required
                      disabled={passwordSaving}
                      className="mt-1 w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="confirm-password"
                      className="block text-xs font-medium text-muted-foreground"
                    >
                      {t("account.confirmPasswordLabel")}
                    </label>
                    <input
                      id="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      minLength={8}
                      required
                      disabled={passwordSaving}
                      className="mt-1 w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={passwordSaving}
                      className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {passwordSaving
                        ? t("account.savingBtn")
                        : t("account.saveBtn")}
                    </button>
                    <button
                      type="button"
                      disabled={passwordSaving}
                      onClick={() => {
                        setIsChangingPassword(false)
                        setCurrentPassword("")
                        setNewPassword("")
                        setConfirmPassword("")
                        setPasswordFeedback(null)
                      }}
                      className="cursor-pointer rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
                    >
                      {t("account.cancelBtn")}
                    </button>
                  </div>
                </form>
              )}

              {passwordFeedback && (
                <p
                  role="status"
                  className={`mt-2 text-xs font-medium ${
                    passwordFeedback.type === "success"
                      ? "text-[#2A9D8F]"
                      : "text-[#E76F51]"
                  }`}
                >
                  {passwordFeedback.message}
                </p>
              )}
            </div>

            {/* Active Device Sessions */}
            <div className="py-5">
              <button
                type="button"
                aria-expanded={isSessionsOpen}
                onClick={() => setIsSessionsOpen((prev) => !prev)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 text-left"
              >
                <div className="flex items-start gap-3">
                  <Laptop
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {t("account.sessionsLabel")}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t("account.sessionsCountText", {
                        count: sessions.length || security.activeSessionsCount,
                      })}
                    </p>
                  </div>
                </div>

                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                    isSessionsOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isSessionsOpen && (
                <div className="mt-4 space-y-3">
                  {sessions.length > 0 && (
                    <ul className="space-y-2.5">
                      {sessions.map((s) => {
                        const isCurrent = s.id === security.currentSessionId
                        const isRevokingThis = revokingToken === s.token
                        const { deviceType, label } = parseUserAgent(
                          s.userAgent,
                          t("account.unknownDevice")
                        )
                        const DeviceIcon =
                          deviceType === "mobile"
                            ? Smartphone
                            : deviceType === "tablet"
                              ? Tablet
                              : Laptop
                        const lastActive = new Intl.DateTimeFormat(numLocale, {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(s.updatedAtIso))

                        return (
                          <li
                            key={s.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-3"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <DeviceIcon
                                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="truncate text-xs font-semibold text-foreground">
                                    {label}
                                  </p>
                                  {isCurrent && (
                                    <span className="rounded-full bg-[#2A9D8F]/15 px-2 py-0.5 text-[10px] font-semibold text-[#2A9D8F]">
                                      {t("account.currentSessionBadge")}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  {t("account.sessionLastActive", {
                                    date: lastActive,
                                  })}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={
                                revokingSessions || revokingToken !== null
                              }
                              onClick={() => handleRevokeSession(s)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-secondary px-2.5 py-1.5 text-[11px] font-semibold text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <LogOut className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {isRevokingThis
                                  ? t("account.revokingSessionsBtn")
                                  : t("account.revokeSessionBtn")}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}

                  {sessions.length > 1 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={revokingSessions || revokingToken !== null}
                        onClick={handleRevokeOtherSessions}
                        className="cursor-pointer rounded-xl border border-border bg-secondary px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {revokingSessions
                          ? t("account.revokingSessionsBtn")
                          : t("account.revokeOtherSessionsBtn")}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {sessionsFeedback && (
                <p
                  role="status"
                  className={`mt-2 text-xs font-medium ${
                    sessionsFeedback.type === "success"
                      ? "text-[#2A9D8F]"
                      : "text-[#E76F51]"
                  }`}
                >
                  {sessionsFeedback.message}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 3. App Preferences */}
        <section aria-labelledby="preferences-heading">
          <h2
            id="preferences-heading"
            className="heading-2 border-b border-border pb-4"
          >
            {t("account.preferencesHeading")}
          </h2>

          <div className="divide-y divide-border">
            {/* Theme */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {t("theme.label")}
                </p>
              </div>
              <ThemeToggle variant="light" mode="toggle" />
            </div>

            {/* Language */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {t("account.languageLabel")}
                </p>  
              </div>
              <LanguageSwitcher variant="light" mode="toggle" />
            </div>

            {/* Reset Guides & Tips */}
            <div className="py-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t("account.guidesLabel")}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {hasCompletedGuides
                      ? t("account.guidesDesc")
                      : t("account.guidesAlreadyActive")}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={resettingGuides || !hasCompletedGuides}
                  onClick={handleResetGuides}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {resettingGuides
                      ? t("account.resettingGuidesBtn")
                      : t("account.resetGuidesBtn")}
                  </span>
                </button>
              </div>

              {guidesFeedback && (
                <p
                  role="status"
                  className={`mt-2 text-xs font-medium ${
                    guidesFeedback.type === "success"
                      ? "text-[#2A9D8F]"
                      : "text-[#E76F51]"
                  }`}
                >
                  {guidesFeedback.message}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 4. Active Features & Pro Plan (Synced with Current Entitlements) */}
        <section aria-labelledby="active-features-heading">
          <h2
            id="active-features-heading"
            className="heading-2 border-b border-border pb-4"
          >
            {t("account.activeFeaturesHeading")}
          </h2>

          {user.plan === "pro" ? (
            <ul className="divide-y divide-border">
              {[
                { icon: RouteIcon, color: "text-primary", text: t("pricing.proF1") },
                { icon: MapPin, color: "text-[#E76F51]", text: t("pricing.proF2") },
                { icon: Compass, color: "text-[#2A9D8F]", text: t("pricing.proF3") },
                { icon: ShieldCheck, color: "text-primary", text: t("pricing.proF4") },
                { icon: Clock, color: "text-primary", text: t("pricing.proF5") },
                { icon: CheckCircle2, color: "text-[#2A9D8F]", text: t("pricing.proF6") },
                { icon: CloudSun, color: "text-[#2A9D8F]", text: t("pricing.proF7") },
                { icon: Globe, color: "text-primary", text: t("pricing.proF8") },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.text} className="flex items-start gap-3.5 py-4">
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${item.color}`}
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-foreground">
                      {item.text}
                    </p>
                  </li>
                )
              })}
            </ul>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {[
                  { icon: RouteIcon, color: "text-primary", text: t("pricing.freeF1") },
                  { icon: ShieldCheck, color: "text-primary", text: t("pricing.freeF2") },
                  { icon: MapPin, color: "text-[#E76F51]", text: t("pricing.freeF3") },
                  { icon: CloudSun, color: "text-[#2A9D8F]", text: t("pricing.freeF4") },
                  { icon: CheckCircle2, color: "text-[#2A9D8F]", text: t("pricing.freeF6") },
                ].map((item) => {
                  const Icon = item.icon
                  return (
                    <li key={item.text} className="flex items-start gap-3.5 py-4">
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${item.color}`}
                        aria-hidden="true"
                      />
                      <p className="text-sm font-medium text-foreground">
                        {item.text}
                      </p>
                    </li>
                  )
                })}
              </ul>

              <div className="mt-2 border-t border-border pt-6">
                <div className="flex items-start gap-4">
                  <Compass
                    className="mt-0.5 h-5 w-5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-foreground">
                        {t("account.proPlanTitle")}
                      </h3>
                      <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                        {t("account.proPlanBadge")}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {t("account.proPlanDesc")}
                    </p>
                    <Link
                      href="/pricing"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <span>{t("pricing.upgradeCtaShort")}</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>

        {/* 5. Data & Account Control (Permanent Delete) */}
        <section
          aria-labelledby="danger-heading"
          className="border-t border-border pt-8"
        >
          <h2 id="danger-heading" className="heading-2 text-foreground">
            {t("account.dangerHeading")}
          </h2>

          <div className="mt-4 rounded-2xl border border-[#F3D5CE] bg-card p-5 dark:border-red-900/50">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#E76F51]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t("account.deleteAccountTitle")}
                  </p>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
                    {t("account.deleteAccountDesc")}
                  </p>
                </div>
              </div>

              {!isDeletingOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null)
                    setConfirmEmail("")
                    setIsDeletingOpen(true)
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E76F51] bg-card px-3.5 py-2 text-xs font-semibold text-[#C44528] transition hover:bg-[#FFF5F2] dark:text-[#F48468] dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("account.deleteAccountBtn")}</span>
                </button>
              )}
            </div>

            {isDeletingOpen && (
              <form
                onSubmit={handleDeleteAccount}
                className="mt-4 space-y-3 border-t border-[#F3D5CE] pt-4 dark:border-red-900/50"
              >
                <p className="text-xs font-medium text-foreground">
                  {t("account.deleteConfirmPrompt", { email: user.email })}
                </p>
                <input
                  type="email"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={t("account.deleteConfirmPlaceholder")}
                  required
                  disabled={deletingAccount}
                  className="w-full max-w-md rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-[#E76F51] focus:outline-none focus:ring-2 focus:ring-[#E76F51]/20 disabled:opacity-60"
                />

                {deleteError && (
                  <p role="alert" className="text-xs font-medium text-[#C44528] dark:text-red-400">
                    {deleteError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={
                      deletingAccount ||
                      confirmEmail.trim().toLowerCase() !==
                        user.email.toLowerCase()
                    }
                    className="cursor-pointer rounded-xl bg-[#C44528] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#A6371E] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deletingAccount
                      ? t("account.deletingAccountBtn")
                      : t("account.deleteConfirmBtn")}
                  </button>
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => {
                      setIsDeletingOpen(false)
                      setConfirmEmail("")
                      setDeleteError(null)
                    }}
                    className="cursor-pointer rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
                  >
                    {t("account.cancelBtn")}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
