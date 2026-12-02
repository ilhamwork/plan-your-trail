"use server"

import { z } from "zod"
import { getSession } from "@/lib/auth"
import {
  getHideSegmentProTip,
  setHideSegmentProTip,
} from "@/lib/db/queries/profiles"
import type { ActionResult } from "@/lib/types"

const HideSegmentProTipSchema = z.boolean()

export async function getHideSegmentProTipAction(): Promise<
  ActionResult<{ hidden: boolean }>
> {
  const session = await getSession()
  if (!session) {
    return {
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Authentication required." },
    }
  }

  try {
    const hidden = await getHideSegmentProTip(session.user.id)
    return { ok: true, data: { hidden } }
  } catch (err) {
    console.error("Failed to fetch segment Pro Tip preference:", err)
    return {
      ok: false,
      error: {
        code: "DATABASE_ERROR",
        message: "Failed to load Pro Tip preference.",
      },
    }
  }
}

export async function setHideSegmentProTipAction(
  hidden: boolean
): Promise<ActionResult<{ hidden: boolean }>> {
  const session = await getSession()
  if (!session) {
    return {
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Authentication required." },
    }
  }

  const parsed = HideSegmentProTipSchema.safeParse(hidden)
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid preference value." },
    }
  }

  try {
    const saved = await setHideSegmentProTip(session.user.id, parsed.data)
    return { ok: true, data: { hidden: saved } }
  } catch (err) {
    console.error("Failed to save segment Pro Tip preference:", err)
    return {
      ok: false,
      error: {
        code: "DATABASE_ERROR",
        message: "Failed to save Pro Tip preference.",
      },
    }
  }
}
