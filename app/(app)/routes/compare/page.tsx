import Link from "next/link"
import { ArrowLeft, ArrowLeftRight } from "lucide-react"
import { requireUser } from "@/lib/auth"
import { can } from "@/lib/entitlements"
import { listRoutes } from "@/lib/db/queries/routes"
import { Header } from "@/components/trail/Header"
import { RouteCompareClient } from "@/components/routes/RouteCompareClient"
import { ComingSoonLock } from "@/components/trail/ComingSoonLock"
import { getServerTranslations } from "@/lib/i18n/server"

export const dynamic = "force-dynamic"

export async function generateMetadata() {
  const { t } = await getServerTranslations()
  return {
    title: `${t("compare.title")} — PlanYourTrail`,
    description: t("compare.subtitle"),
  }
}

export default async function CompareRoutesPage() {
  const [{ t }, user] = await Promise.all([
    getServerTranslations(),
    requireUser(),
  ])

  const hasAccess = can(user, "compare_routes")

  if (!hasAccess) {
    return (
      <div className="min-h-screen bg-[#FAF6F1] pb-24 sm:pb-14">
        <Header />
        <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
          <Link
            href="/routes"
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("compare.backToRoutes")}</span>
          </Link>
          <ComingSoonLock
            feature="compare_routes"
            title={t("compare.title")}
            description={t("compare.proLockedDesc")}
            source="compare_routes_page"
            icon={ArrowLeftRight}
          />
        </main>
      </div>
    )
  }

  const routes = await listRoutes(user.id)

  return (
    <div className="min-h-screen bg-[#FAF6F1] pb-24 sm:pb-14">
      <Header />
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-10 lg:px-8">
        <RouteCompareClient routes={routes} />
      </main>
    </div>
  )
}
