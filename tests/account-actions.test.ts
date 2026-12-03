import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

import {
  updateDisplayNameAction,
  resetGuidesAction,
  deleteAccountAction,
} from "@/app/actions/account"
import * as accountQueries from "@/lib/db/queries/account"
import * as storage from "@/lib/storage"
import { setSessionForTesting } from "@/lib/auth"

describe("app/actions/account", () => {
  beforeEach(() => {
    setSessionForTesting(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    setSessionForTesting(null)
  })

  it("enforces userId as first parameter on all account query helpers", () => {
    expect(accountQueries.getAccountDetails.length).toBe(1)
    expect(accountQueries.updateUserDisplayName.length).toBe(2)
    expect(accountQueries.resetUserGuidesAndTips.length).toBe(1)
    expect(accountQueries.listAllUserGpxKeys.length).toBe(1)
    expect(accountQueries.deleteUserAccount.length).toBe(1)
  })

  it("returns UNAUTHORIZED when unauthenticated", async () => {
    const nameRes = await updateDisplayNameAction({ name: "Kilian" })
    expect(nameRes.ok).toBe(false)
    if (!nameRes.ok) expect(nameRes.error.code).toBe("UNAUTHORIZED")

    const guideRes = await resetGuidesAction()
    expect(guideRes.ok).toBe(false)
    if (!guideRes.ok) expect(guideRes.error.code).toBe("UNAUTHORIZED")

    const deleteRes = await deleteAccountAction({
      confirmEmail: "runner@example.com",
    })
    expect(deleteRes.ok).toBe(false)
    if (!deleteRes.ok) expect(deleteRes.error.code).toBe("UNAUTHORIZED")
  })

  it("validates display name and updates scoped to authenticated user", async () => {
    setSessionForTesting({
      user: { id: "user-123", email: "runner@example.com", plan: "free" },
    })

    const emptyRes = await updateDisplayNameAction({ name: "   " })
    expect(emptyRes.ok).toBe(false)
    if (!emptyRes.ok) expect(emptyRes.error.code).toBe("VALIDATION_ERROR")

    const longRes = await updateDisplayNameAction({ name: "a".repeat(81) })
    expect(longRes.ok).toBe(false)
    if (!longRes.ok) expect(longRes.error.code).toBe("VALIDATION_ERROR")

    const updateSpy = vi
      .spyOn(accountQueries, "updateUserDisplayName")
      .mockResolvedValue({ name: "Kilian Jornet" })

    const okRes = await updateDisplayNameAction({ name: "  Kilian Jornet  " })
    expect(updateSpy).toHaveBeenCalledWith("user-123", "Kilian Jornet")
    expect(okRes).toEqual({ ok: true, data: { name: "Kilian Jornet" } })
  })

  it("resets guides and tips scoped to authenticated user", async () => {
    setSessionForTesting({
      user: { id: "user-123", email: "runner@example.com", plan: "pro" },
    })

    const resetSpy = vi
      .spyOn(accountQueries, "resetUserGuidesAndTips")
      .mockResolvedValue(undefined)

    const res = await resetGuidesAction()
    expect(resetSpy).toHaveBeenCalledWith("user-123")
    expect(res).toEqual({ ok: true, data: { reset: true } })
  })

  it("rejects account deletion when confirmation email does not match", async () => {
    setSessionForTesting({
      user: { id: "user-123", email: "runner@example.com", plan: "free" },
    })

    const deleteSpy = vi.spyOn(accountQueries, "deleteUserAccount")
    const res = await deleteAccountAction({
      confirmEmail: "other@example.com",
    })

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("EMAIL_MISMATCH")
    expect(deleteSpy).not.toHaveBeenCalled()
  })

  it("cleans up stored GPX objects and deletes user on matching email", async () => {
    setSessionForTesting({
      user: { id: "user-123", email: "runner@example.com", plan: "free" },
    })

    const listKeysSpy = vi
      .spyOn(accountQueries, "listAllUserGpxKeys")
      .mockResolvedValue([
        "gpx/user-123/r1.gpx.gz",
        "gpx/user-123/r2.gpx.gz",
      ])
    const deleteObjSpy = vi
      .spyOn(storage, "deleteObject")
      .mockResolvedValue(undefined)
    const deleteUserSpy = vi
      .spyOn(accountQueries, "deleteUserAccount")
      .mockResolvedValue(true)

    const res = await deleteAccountAction({
      confirmEmail: "RUNNER@EXAMPLE.COM",
    })

    expect(listKeysSpy).toHaveBeenCalledWith("user-123")
    expect(deleteObjSpy).toHaveBeenCalledWith("gpx/user-123/r1.gpx.gz")
    expect(deleteObjSpy).toHaveBeenCalledWith("gpx/user-123/r2.gpx.gz")
    expect(deleteUserSpy).toHaveBeenCalledWith("user-123")
    expect(res).toEqual({ ok: true, data: { deleted: true } })
  })
})
