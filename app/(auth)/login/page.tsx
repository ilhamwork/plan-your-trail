"use client"

import { Suspense, useState, useEffect } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2, AlertCircle, WifiOff } from "lucide-react"
import { signIn, parseAuthError, withAuthTimeout } from "@/lib/auth/client"
import { sanitizeReturnTo } from "@/lib/auth/redirect"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const returnTo = sanitizeReturnTo(searchParams.get("returnTo"))
  const { t } = useI18n()

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [isOffline, setIsOffline] = useState(false)

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsOffline(!navigator.onLine)
    }
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!email || !password) {
      setError(t("auth.loginMissingFields"))
      return
    }

    setLoading(true)
    try {
      trackEvent("login_completed", { method: "google" })
      const res = await withAuthTimeout(
        signIn.email({
          email,
          password,
        })
      )

      if (res?.error) {
        setError(
          parseAuthError(
            res.error,
            t("auth.invalidCredentials")
          )
        )
        return
      }

      trackEvent("login_completed", { method: "email" })
      router.push(returnTo)
      router.refresh()
    } catch (err) {
      setError(
        parseAuthError(err, t("auth.loginFallbackError"))
      )
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    setError(null)
    setGoogleLoading(true)
    try {
      trackEvent("login_completed", { method: "google" })
      const res = await withAuthTimeout(
        signIn.social({
          provider: "google",
          callbackURL: returnTo,
        })
      )

      if (res?.error) {
        setError(
          parseAuthError(
            res.error,
            t("auth.googleLoginError")
          )
        )
        return
      }
    } catch (err) {
      setError(
        parseAuthError(
          err,
          t("auth.googleLoginNetworkError")
        )
      )
    } finally {
      setGoogleLoading(false)
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col items-center justify-center bg-background px-4 py-8 sm:min-h-screen sm:px-6 sm:py-12 lg:min-h-0">
      <div className="w-full max-w-md">
        {/* Brand mark & heading */}
        <div className="flex flex-col items-center text-center">
          <h1 className="mt-3 heading-1 text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {t("auth.loginTitle")}
          </h1>
        </div>

        {isOffline && (
          <div
            role="status"
            className="mt-4 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <WifiOff className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>{t("auth.offlineBanner")}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-300/60 bg-red-50 p-3 text-xs font-medium text-[#B91C1C] dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form className="mt-5 space-y-3" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="email" className="sr-only">
              {t("auth.emailLabel")}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.emailLabel")}
              className="block h-12 w-full rounded-xl border border-input bg-card px-4 text-base text-foreground placeholder:text-muted-foreground transition outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25"
            />
          </div>

          <div>
            <label htmlFor="password" className="sr-only">
              {t("auth.passwordLabel")}
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("auth.passwordLabel")}
              className="block h-12 w-full rounded-xl border border-input bg-card px-4 text-base text-foreground placeholder:text-muted-foreground transition outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25"
            />
            <div className="flex justify-end">
              <Link
                href="/forgot-password"
                className="inline-flex min-h-11 items-center text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {t("auth.forgotPasswordLink")}
              </Link>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              t("auth.submitLogin")
            )}
          </button>
        </form>

        {/* Divider */}
        <div className="my-4 flex items-center gap-4">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs font-normal text-muted-foreground">{t("auth.or")}</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        {/* Google OAuth tile (Airbnb style) */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading || googleLoading}
            aria-label={t("auth.googleLogin")}
            title={t("auth.googleLogin")}
            className="flex h-12 w-14 cursor-pointer items-center justify-center rounded-2xl border border-border bg-card transition hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {googleLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            ) : (
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            )}
          </button>
        </div>

        <p className="mt-3 text-center text-xs text-muted-foreground">
          {t("auth.noAccount")}{" "}
          <Link
            href="/register"
            className="inline-flex min-h-11 items-center px-1 font-semibold text-primary underline underline-offset-4 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {t("auth.registerHere")}
          </Link>
        </p>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  )
}

