import { getCurrentSessionId, requireUser } from "@/lib/auth"
import { limits } from "@/lib/entitlements"
import { getAccountDetails } from "@/lib/db/queries/account"
import { getActiveSubscription } from "@/lib/db/queries/subscriptions"
import { Header } from "@/components/trail/Header"
import { Footer } from "@/components/trail/Footer"
import { AccountClient } from "@/components/account/AccountClient"
import { getServerTranslations } from "@/lib/i18n/server"

export const dynamic = "force-dynamic"

export default async function AccountPage() {
  const [{ t }, user] = await Promise.all([
    getServerTranslations(),
    requireUser(),
  ])

  const [details, activeSub, currentSessionId] = await Promise.all([
    getAccountDetails(user.id),
    getActiveSubscription(user.id),
    getCurrentSessionId(),
  ])

  const userLimits = limits(user)
  const maxUploadMb = Math.round(userLimits.maxUploadBytes / (1024 * 1024))

  const displayName =
    details?.name?.trim() || user.name?.trim() || user.email.split("@")[0]

  return (
    <div className="min-h-screen bg-background pb-24 sm:pb-14">
      <Header />

      <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12 lg:px-8">
        {/* Page Heading */}
        <div className="mb-8">
          <h1 className="heading-1">{t("account.heading")}</h1>
          <p className="mt-1 text-subhead">{t("account.subtitle")}</p>
        </div>

        <AccountClient
          user={{
            id: user.id,
            name: displayName,
            email: details?.email ?? user.email,
            emailVerified: details?.emailVerified ?? false,
            image: details?.image ?? null,
            plan: user.plan,
            createdAtIso: (details?.createdAt ?? new Date()).toISOString(),
          }}
          limits={{
            maxUploadMb,
            maxSavedRoutes: userLimits.maxSavedRoutes,
          }}
          stats={{
            savedRoutesCount: details?.savedRoutesCount ?? 0,
            totalDistanceKm: details?.totalDistanceKm ?? 0,
            totalElevationGainM: details?.totalElevationGainM ?? 0,
          }}
          security={{
            providers: details?.providers ?? [],
            hasPassword: details?.hasPassword ?? false,
            activeSessionsCount: details?.activeSessionsCount ?? 1,
            activeSessions: details?.activeSessions ?? [],
            currentSessionId,
          }}
          preferences={{
            hasCompletedGuides: details?.hasCompletedGuides ?? false,
          }}
          subscription={{
            periodEndIso: activeSub?.periodEnd
              ? new Date(activeSub.periodEnd).toISOString()
              : null,
          }}
        />

        <div className="mt-12 hidden border-t border-border pt-6 lg:block">
          <Footer />
        </div>
      </main>
    </div>
  )
}
