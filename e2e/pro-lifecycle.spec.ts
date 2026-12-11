import { test, expect } from "@playwright/test"

test.describe("P8-T3: Pro Launch, Pricing QRIS & Public Share Flows", () => {
  test("pricing page renders transparent flat Rp 29.000 QRIS plan and Guest vs Free vs Pro comparison", async ({
    page,
  }) => {
    await page.goto("/pricing")

    await expect(
      page.getByRole("heading", { name: /Pilih Paket|Pick the Plan/i })
    ).toBeVisible({ timeout: 10000 })

    // Verify flat Rp 29.000 price and QRIS prepaid note
    await expect(page.getByText(/29\.000|29,000/).first()).toBeVisible()
    await expect(page.getByText(/QRIS/i).first()).toBeVisible()

    // Verify Free 3-waypoint and Pro 50MB highlights
    await expect(page.getByText(/10 MB/i).first()).toBeVisible()
    await expect(page.getByText(/50 MB/i).first()).toBeVisible()

    // Verify Guest vs Free vs Pro comparison table
    await expect(
      page.getByRole("heading", { name: /Perbandingan Lengkap Paket|Full Plan Comparison/i })
    ).toBeVisible()
    await expect(page.getByRole("columnheader", { name: /Guest/i })).toBeVisible()
    await expect(page.getByRole("columnheader", { name: /Free/i })).toBeVisible()
    await expect(page.getByRole("columnheader", { name: /Pro/i })).toBeVisible()
    await expect(page.getByText(/5 MB/i)).toBeVisible()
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
