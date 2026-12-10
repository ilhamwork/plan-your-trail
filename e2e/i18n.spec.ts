import { test, expect } from "@playwright/test"

test.describe("i18n Multi-language Switcher (ID & EN)", () => {
  test("default language is Indonesian and persists choice across reloads", async ({
    page,
  }) => {
    await page.goto("/")

    // Dismiss guest modal first so header is unobstructed
    const guestButton = page.getByRole("button", {
      name: "Mulai sebagai Tamu",
    })
    await expect(guestButton).toBeVisible({ timeout: 10000 })
    await page.getByPlaceholder("cth: Kilian Jornet").fill("Tester i18n")
    await guestButton.click()

    // Check language switcher exists and defaults to ID
    const switcher = page.locator("header [data-testid='language-switcher']")
    await expect(switcher).toBeVisible()
    await expect(switcher).toHaveAttribute("data-locale", "id")

    // Verify default Indonesian copy on Header
    await expect(page.locator('header a[href="/login"]')).toContainText("Masuk")
    await expect(page.locator('header a[href="/register"]')).toContainText("Daftar")

    // Switch to English
    await switcher.click()
    await expect(switcher).toHaveAttribute("data-locale", "en")

    // Verify English copy on Header
    await expect(page.locator('header a[href="/login"]')).toContainText("Log In")
    await expect(page.locator('header a[href="/register"]')).toContainText("Sign Up")

    // Reload page and ensure English is persisted via NEXT_LOCALE cookie
    await page.reload()
    const reloadedSwitcher = page.locator("header [data-testid='language-switcher']")
    await expect(reloadedSwitcher).toHaveAttribute("data-locale", "en")
    await expect(page.locator('header a[href="/login"]')).toContainText("Log In")

    // Switch back to Indonesian
    await reloadedSwitcher.click()
    await expect(reloadedSwitcher).toHaveAttribute("data-locale", "id")
    await expect(page.locator('header a[href="/login"]')).toContainText("Masuk")
  })
})
