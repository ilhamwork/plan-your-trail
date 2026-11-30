import { test, expect } from "@playwright/test"

test.describe("P8-T3: Pro Launch, Pricing QRIS & Public Share Flows", () => {
  test("pricing page renders transparent flat Rp 29.900 QRIS plan and Free vs Pro comparison", async ({
    page,
  }) => {
    await page.goto("/pricing")

    await expect(
      page.getByRole("heading", { name: /Pilih Paket|Pick the Plan/i })
    ).toBeVisible({ timeout: 10000 })

    // Verify flat Rp 29.900 price and QRIS prepaid note
    await expect(page.getByText(/29\.900|29,900/)).toBeVisible()
    await expect(page.getByText(/QRIS/i).first()).toBeVisible()

    // Verify Free 3-waypoint and Pro 20MB highlights
    await expect(page.getByText(/10 MB/i)).toBeVisible()
    await expect(page.getByText(/20 MB/i)).toBeVisible()
  })

  test("unauthenticated access to /routes/compare redirects to login", async ({
    page,
  }) => {
    await page.goto("/routes/compare")
    await expect(page).toHaveURL(/.*\/login.*/)
  })

  test("unauthenticated access to /account/subscription redirects to login", async ({
    page,
  }) => {
    await page.goto("/account/subscription")
    await expect(page).toHaveURL(/.*\/login.*/)
  })

  test("invalid public share token returns 404 cleanly", async ({ page }) => {
    const response = await page.goto("/r/invalid-nonexistent-token-12345")
    expect(response?.status()).toBe(404)
  })
})
