import { test, expect } from "@playwright/test"

test.describe("3D Flyover Pro Gating Flow", () => {
  test("anonymous user sees Flyover 3D PRO button on map and gets direct ProFeatureLock modal on click", async ({
    page,
  }) => {
    await page.goto("/")

    const guestButton = page.getByRole("button", {
      name: /Mulai sebagai Tamu|Start as Guest/i,
    })
    await expect(guestButton).toBeVisible({ timeout: 10000 })
    await page.getByPlaceholder(/Kilian Jornet/i).fill("Pelari Trail")
    await guestButton.click()

    await page
      .getByRole("button", {
        name: /Try with a sample route|Coba dengan rute contoh/i,
      })
      .click()

    const flyoverBtn = page.getByTestId("flyover-trigger-btn")
    await expect(flyoverBtn).toBeVisible({ timeout: 15000 })
    await expect(flyoverBtn).toContainText(/PRO/i)

    await flyoverBtn.click()

    const lockModal = page.getByTestId("flyover-pro-lock-modal")
    await expect(lockModal).toBeVisible()
    await expect(
      lockModal.getByText(/Flyover 3D & Ekspor Video Rute|3D Aerial Flyover/i)
    ).toBeVisible()

    // Dismiss with Escape key
    await page.keyboard.press("Escape")
    await expect(lockModal).toBeHidden()
  })
})
