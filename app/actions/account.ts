"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getSession, signOut } from "@/lib/auth"
import {
  deleteUserAccount,
  listAllUserGpxKeys,
  resetUserGuidesAndTips,
  updateUserDisplayName,
} from "@/lib/db/queries/account"
import { deleteObject } from "@/lib/storage"
import type { ActionResult } from "@/lib/types"

const UpdateDisplayNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama tidak boleh kosong.")
    .max(80, "Nama maksimal 80 karakter."),
})

const DeleteAccountSchema = z.object({
  confirmEmail: z.string().trim().email("Masukkan email akun kamu dengan benar."),
})

export async function updateDisplayNameAction(input: {
  name: string
}): Promise<ActionResult<{ name: string }>> {
  const session = await getSession()
  if (!session?.user) {
    return {
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Silakan masuk terlebih dahulu." },
    }
  }

  const parsed = UpdateDisplayNameSchema.safeParse(input)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Nama tidak valid."
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: firstIssue },
    }
  }

  try {
    const updated = await updateUserDisplayName(
      session.user.id,
      parsed.data.name
    )
    if (!updated) {
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: "Akun tidak ditemukan." },
      }
    }

    revalidatePath("/account")
    return { ok: true, data: { name: updated.name } }
  } catch (err) {
    console.error("Failed to update display name:", err)
    return {
      ok: false,
      error: {
        code: "DATABASE_ERROR",
        message: "Gagal memperbarui nama. Silakan coba lagi.",
      },
    }
  }
}

export async function resetGuidesAction(): Promise<
  ActionResult<{ reset: true }>
> {
  const session = await getSession()
  if (!session?.user) {
    return {
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Silakan masuk terlebih dahulu." },
    }
  }

  try {
    await resetUserGuidesAndTips(session.user.id)
    revalidatePath("/account")
    return { ok: true, data: { reset: true } }
  } catch (err) {
    console.error("Failed to reset guides and tips:", err)
    return {
      ok: false,
      error: {
        code: "DATABASE_ERROR",
        message: "Gagal mengatur ulang panduan. Silakan coba lagi.",
      },
    }
  }
}

export async function deleteAccountAction(input: {
  confirmEmail: string
}): Promise<ActionResult<{ deleted: true }>> {
  const session = await getSession()
  if (!session?.user) {
    return {
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Silakan masuk terlebih dahulu." },
    }
  }

  const parsed = DeleteAccountSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message:
          parsed.error.issues[0]?.message ??
          "Konfirmasi email tidak valid.",
      },
    }
  }

  if (
    parsed.data.confirmEmail.toLowerCase() !==
    session.user.email.toLowerCase()
  ) {
    return {
      ok: false,
      error: {
        code: "EMAIL_MISMATCH",
        message: "Email konfirmasi tidak cocok dengan email akun kamu.",
      },
    }
  }

  try {
    const gpxKeys = await listAllUserGpxKeys(session.user.id)

    // Best-effort cleanup of stored GPX objects before deleting user rows.
    await Promise.allSettled(
      gpxKeys.map(async (key) => {
        try {
          await deleteObject(key)
        } catch (storageErr) {
          console.error(`Failed to delete GPX object ${key}:`, storageErr)
        }
      })
    )

    const deleted = await deleteUserAccount(session.user.id)
    if (!deleted) {
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: "Akun tidak ditemukan." },
      }
    }

    await signOut()
    return { ok: true, data: { deleted: true } }
  } catch (err) {
    console.error("Failed to delete account:", err)
    return {
      ok: false,
      error: {
        code: "DATABASE_ERROR",
        message: "Gagal menghapus akun. Silakan coba lagi.",
      },
    }
  }
}
