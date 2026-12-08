import { and, desc, eq, gte, isNull, lte } from "drizzle-orm"
import { db } from "../client"
import {
  subscription,
  paymentTransaction,
  user,
  type Subscription,
  type PaymentTransaction,
} from "../schema"

/**
 * Owner-scoped helper to get the user's current active Pro subscription.
 */
export async function getActiveSubscription(
  userId: string
): Promise<Subscription | null> {
  const rows = await db
    .select()
    .from(subscription)
    .where(
      and(
        eq(subscription.userId, userId),
        eq(subscription.status, "active")
      )
    )
    .orderBy(desc(subscription.periodEnd))
    .limit(1)

  const sub = rows[0] ?? null
  if (!sub || !sub.periodEnd) return null
  if (new Date(sub.periodEnd).getTime() <= Date.now()) return null
  return sub
}

/**
 * Owner-scoped helper to list payment transactions for a user.
 */
export async function listUserTransactions(
  userId: string
): Promise<PaymentTransaction[]> {
  return db
    .select()
    .from(paymentTransaction)
    .where(eq(paymentTransaction.userId, userId))
    .orderBy(desc(paymentTransaction.createdAt))
    .limit(20)
}

/**
 * Owner-scoped helper to create a pending QRIS subscription order.
 */
export async function createPendingSubscription(
  userId: string,
  data: {
    orderId: string
    amount: number
    paymentType?: string
  }
): Promise<Subscription> {
  const [created] = await db
    .insert(subscription)
    .values({
      userId,
      orderId: data.orderId,
      status: "pending",
      amount: data.amount,
      paymentType: data.paymentType ?? "qris",
    })
    .returning()

  return created
}

/**
 * Owner-scoped helper to record a payment transaction log.
 */
export async function recordPaymentTransaction(
  userId: string,
  data: {
    orderId: string
    transactionId?: string | null
    grossAmount: number
    transactionStatus: string
    qrCodeUrl?: string | null
    expiresAt?: Date | null
    rawPayload?: unknown
  }
): Promise<PaymentTransaction | null> {
  const [saved] = await db
    .insert(paymentTransaction)
    .values({
      userId,
      orderId: data.orderId,
      transactionId: data.transactionId ?? null,
      grossAmount: data.grossAmount,
      transactionStatus: data.transactionStatus,
      qrCodeUrl: data.qrCodeUrl ?? null,
      expiresAt: data.expiresAt ?? null,
      rawPayload: data.rawPayload ?? null,
    })
    .onConflictDoUpdate({
      target: paymentTransaction.transactionId,
      set: {
        transactionStatus: data.transactionStatus,
        rawPayload: data.rawPayload ?? null,
      },
    })
    .returning()

  return saved ?? null
}

/**
 * Webhook lookup: fetches a subscription by order_id.
 */
export async function getSubscriptionByOrderId(
  orderId: string
): Promise<Subscription | null> {
  const rows = await db
    .select()
    .from(subscription)
    .where(eq(subscription.orderId, orderId))
    .limit(1)

  return rows[0] ?? null
}

/**
 * Webhook lookup: fetches a subscription via payment_transaction.transaction_id
 * (used by gateways like Mayar whose webhook identifies payments by transactionId).
 */
export async function getSubscriptionByTransactionId(
  transactionId: string
): Promise<Subscription | null> {
  const rows = await db
    .select({ sub: subscription })
    .from(paymentTransaction)
    .innerJoin(subscription, eq(paymentTransaction.orderId, subscription.orderId))
    .where(eq(paymentTransaction.transactionId, transactionId))
    .limit(1)

  return rows[0]?.sub ?? null
}

/**
 * Webhook mutation: activates a subscription by order_id with period window.
 */
export async function activateSubscriptionByOrderId(
  orderId: string,
  periodStart: Date,
  periodEnd: Date
): Promise<Subscription | null> {
  const [updated] = await db
    .update(subscription)
    .set({
      status: "active",
      periodStart,
      periodEnd,
      updatedAt: new Date(),
    })
    .where(eq(subscription.orderId, orderId))
    .returning()

  return updated ?? null
}

/**
 * Marks a subscription as expired (webhook expiry or cron downgrade).
 */
export async function markSubscriptionExpired(
  subscriptionId: string
): Promise<Subscription | null> {
  const [updated] = await db
    .update(subscription)
    .set({
      status: "expired",
      updatedAt: new Date(),
    })
    .where(eq(subscription.id, subscriptionId))
    .returning()

  return updated ?? null
}

/**
 * Cron helper: finds active subscriptions expiring within `daysAhead` days
 * whose H-3 reminder email has not been sent yet.
 */
export async function findSubscriptionsExpiringSoon(daysAhead: number): Promise<
  Array<{
    subscriptionId: string
    userId: string
    email: string
    name: string
    periodEnd: Date
  }>
> {
  const now = new Date()
  const cutoff = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000)

  const rows = await db
    .select({
      subscriptionId: subscription.id,
      userId: subscription.userId,
      email: user.email,
      name: user.name,
      periodEnd: subscription.periodEnd,
    })
    .from(subscription)
    .innerJoin(user, eq(subscription.userId, user.id))
    .where(
      and(
        eq(subscription.status, "active"),
        isNull(subscription.reminderSentAt),
        gte(subscription.periodEnd, now),
        lte(subscription.periodEnd, cutoff)
      )
    )

  return rows.filter(
    (r): r is typeof r & { periodEnd: Date } => r.periodEnd !== null
  )
}

/**
 * Cron helper: records that the H-3 renewal reminder email was sent.
 */
export async function markRenewalReminderSent(
  subscriptionId: string
): Promise<void> {
  await db
    .update(subscription)
    .set({
      reminderSentAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(subscription.id, subscriptionId))
}

/**
 * Cron helper: finds active subscriptions whose periodEnd has already passed.
 */
export async function findExpiredActiveSubscriptions(): Promise<
  Subscription[]
> {
  const now = new Date()
  return db
    .select()
    .from(subscription)
    .where(
      and(eq(subscription.status, "active"), lte(subscription.periodEnd, now))
    )
}
