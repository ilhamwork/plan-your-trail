"use server"

import { headers } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { feedback } from "@/lib/db/schema"
import { checkRateLimit } from "@/lib/rate-limit"
import { RATE_LIMITS } from "@/lib/entitlements/config"

export interface SendFeedbackInput {
  name?: string | null
  email?: string | null
  message: string
  runnerName?: string | null
}

const SendFeedbackInputSchema = z
  .object({
    name: z.string().trim().max(100).nullish(),
    email: z
      .string()
      .trim()
      .email("Format email tidak valid.")
      .max(255)
      .or(z.literal(""))
      .nullish(),
    message: z
      .string()
      .trim()
      .min(3, "Pesan minimal 3 karakter.")
      .max(2000, "Pesan maksimal 2000 karakter."),
    runnerName: z.string().trim().max(100).nullish(),
  })
  .strict()

async function getClientIp(): Promise<string> {
  try {
    const headerList = await headers()
    const forwarded = headerList.get("x-forwarded-for")
    return forwarded ? forwarded.split(",")[0].trim() : "unknown"
  } catch {
    return "unknown"
  }
}

export async function sendFeedbackAction(input: SendFeedbackInput): Promise<{
  success: boolean
  error: string | null
}> {
  try {
    const parsed = SendFeedbackInputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Masukan tidak valid.",
      }
    }

    const clientIp = await getClientIp()
    const limit = await checkRateLimit(
      `feedback:${clientIp}`,
      RATE_LIMITS.feedbackPerHour,
      RATE_LIMITS.feedbackWindowSeconds
    )
    if (!limit.allowed) {
      return {
        success: false,
        error: "Terlalu banyak masukan dikirim. Silakan coba lagi nanti.",
      }
    }

    await db.insert(feedback).values({
      name: parsed.data.name || null,
      email: parsed.data.email || null,
      message: parsed.data.message,
      runnerName: parsed.data.runnerName || null,
    })

    return { success: true, error: null }
  } catch (err) {
    console.error("sendFeedbackAction error:", err)
    return {
      success: false,
      error: "Gagal mengirim masukan. Silakan coba lagi.",
    }
  }
}

