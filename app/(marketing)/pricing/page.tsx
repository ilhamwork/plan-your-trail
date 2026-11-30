import { getSession } from "@/lib/auth"
import { Header } from "@/components/trail/Header"
import { Footer } from "@/components/trail/Footer"
import { PricingClient } from "@/components/payment/PricingClient"
import { getServerTranslations } from "@/lib/i18n/server"

export const dynamic = "force-dynamic"

export async function generateMetadata() {
  const { t } = await getServerTranslations()
  return {
    title: `${t("pricing.title")} — PlanYourTrail`,
    description: t("pricing.subtitle"),
  }
}

export default async function PricingPage() {
  const session = await getSession()
  const user = session?.user ?? null

  return (
    <div className="min-h-screen bg-[#FAF6F1] pb-24 sm:pb-14">
      <Header />
      <main className="mx-auto max-w-6xl px-4 pt-10 pb-16 sm:px-6 sm:pt-14 lg:px-8">
        <PricingClient
          isAuthenticated={!!user}
          currentPlan={user?.plan ?? null}
        />
        <div className="mt-14 border-t border-[#E5E7EB] pt-6">
          <Footer />
        </div>
      </main>
    </div>
  )
}
