import { requireUser } from "@/lib/auth"
import {
  getActiveSubscription,
  listUserTransactions,
} from "@/lib/db/queries/subscriptions"
import { Header } from "@/components/trail/Header"
import { Footer } from "@/components/trail/Footer"
import { SubscriptionPortalClient } from "@/components/payment/SubscriptionPortalClient"
import { getServerTranslations } from "@/lib/i18n/server"

export const dynamic = "force-dynamic"

function computeDaysRemaining(periodEnd: Date): number {
  const diffMs = new Date(periodEnd).getTime() - new Date().getTime()
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)))
}

export async function generateMetadata() {
  const { t } = await getServerTranslations()
  return {
    title: `${t("subscription.title")} — PlanYourTrail`,
    description: t("subscription.subtitle"),
  }
}

export default async function SubscriptionPage() {
  const user = await requireUser()
  const [activeSub, transactions] = await Promise.all([
    getActiveSubscription(user.id),
    listUserTransactions(user.id),
  ])

  const periodEndIso = activeSub?.periodEnd
    ? new Date(activeSub.periodEnd).toISOString()
    : null
  const daysRemaining = activeSub?.periodEnd
    ? computeDaysRemaining(activeSub.periodEnd)
    : null

  const serializedTx = transactions.map((tx) => ({
    id: tx.id,
    orderId: tx.orderId,
    grossAmount: tx.grossAmount,
    transactionStatus: tx.transactionStatus,
    createdAt: new Date(tx.createdAt).toISOString(),
  }))

  return (
    <div className="min-h-screen bg-[#FAF6F1] pb-24 sm:pb-14">
      <Header />
      <main className="mx-auto max-w-4xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:px-8">
        <SubscriptionPortalClient
          plan={user.plan}
          periodEnd={periodEndIso}
          daysRemaining={daysRemaining}
          transactions={serializedTx}
        />
        <div className="mt-12 border-t border-[#E5E7EB] pt-6">
          <Footer />
        </div>
      </main>
    </div>
  )
}
