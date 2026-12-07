import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { customSession } from "better-auth/plugins"
import { db } from "../db"
import * as schema from "../db/schema"
import { env } from "../env"
import { sendVerificationEmail, sendPasswordResetEmail } from "../email/client"
import { getProfile, upsertProfile } from "../db/queries/profiles"
import { checkCooldown } from "../rate-limit"
import { RATE_LIMITS } from "../entitlements/config"

function resolveAuthSecret(): string {
  const secret = env().BETTER_AUTH_SECRET
  if (secret && secret.trim().length >= 32) {
    return secret
  }
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build"
  if (process.env.NODE_ENV === "production" && !isBuildPhase) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set (at least 32 characters) in production"
    )
  }
  return "default_secret_at_least_32_characters_for_dev_test_only_0123456789"
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  secret: resolveAuthSecret(),
  baseURL:
    env().BETTER_AUTH_URL ||
    env().NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000",
  trustedOrigins: async (request) => {
    const trusted = [
      env().BETTER_AUTH_URL,
      env().NEXT_PUBLIC_APP_URL,
    ].filter(Boolean) as string[]

    if (process.env.NODE_ENV !== "production") {
      trusted.push(
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
      "http://192.168.137.1:3001",
      )
    }

    const origin = request?.headers?.get?.("origin")
    if (process.env.NODE_ENV !== "production" && origin) {
      try {
        const url = new URL(origin)
        const hostname = url.hostname
        if (
          hostname === "localhost" ||
          hostname === "127.0.0.1" ||
          hostname === "::1" ||
          hostname.startsWith("192.168.") ||
          hostname.startsWith("10.") ||
          hostname.startsWith("172.")
        ) {
          trusted.push(origin)
        }
      } catch {
        // ignore invalid URL
      }
    }

    return trusted
  },
  advanced: {
    database: {
      generateId: "uuid",
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      const cooldown = await checkCooldown(
        `email-reset:${user.email.toLowerCase()}`,
        RATE_LIMITS.emailResendCooldownSeconds
      )
      if (!cooldown.allowed) return

      await sendPasswordResetEmail({
        to: user.email,
        url,
        name: user.name,
      })
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      const cooldown = await checkCooldown(
        `email-verify:${user.email.toLowerCase()}`,
        RATE_LIMITS.emailResendCooldownSeconds
      )
      if (!cooldown.allowed) return

      await sendVerificationEmail({
        to: user.email,
        url,
        name: user.name,
      })
    },
  },
  socialProviders: {
    ...(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env().GOOGLE_CLIENT_ID!,
            clientSecret: env().GOOGLE_CLIENT_SECRET!,
          },
        }
      : {}),
  },
  databaseHooks: {
    user: {
      create: {
        after: async (createdUser) => {
          try {
            await upsertProfile(createdUser.id, "free")
          } catch (e) {
            console.error("Failed to auto-create profile on signup:", e)
          }
        },
      },
    },
  },
  plugins: [
    customSession(async ({ user, session }) => {
      let plan: "free" | "pro" = "free"
      try {
        const userProfile = await getProfile(user.id)
        if (
          userProfile &&
          (userProfile.plan === "free" || userProfile.plan === "pro")
        ) {
          plan = userProfile.plan
        }
      } catch {
        plan = "free"
      }

      return {
        user: {
          ...user,
          plan,
        },
        session,
      }
    }),
  ],
})
