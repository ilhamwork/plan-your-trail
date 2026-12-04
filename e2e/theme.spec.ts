import { test, expect } from "@playwright/test"

test.describe("Dark / Light Theme Switcher", () => {
  test("defaults to light mode, toggles to dark mode directly, and persists across reloads", async ({
    page,
  }) => {
    await page.goto("/")

    // Dismiss guest modal first so header is unobstructed
    const guestButton = page.getByRole("button", {
      name: "Mulai sebagai Tamu",
    })
    await expect(guestButton).toBeVisible({ timeout: 10000 })
    await page.getByPlaceholder("cth: Kilian Jornet").fill("Tester Theme")
    await guestButton.click()

    // Default should be light mode (html should not have 'dark' class)
    const html = page.locator("html")
    await expect(html).not.toHaveClass(/\bdark\b/)

    // Click theme toggle switch directly to enable Dark mode
    const toggleBtn = page.locator("header [data-testid='theme-toggle']")
    await expect(toggleBtn).toBeVisible()
    await expect(toggleBtn).toHaveAttribute("aria-checked", "false")
    await toggleBtn.click()

    // Verify html element receives 'dark' class and switch state updates
    await expect(html).toHaveClass(/\bdark\b/)
    await expect(toggleBtn).toHaveAttribute("aria-checked", "true")

    // Reload and verify dark mode persists
    await page.reload()
    await expect(page.locator("html")).toHaveClass(/\bdark\b/)

    // Click toggle switch again to return to Light mode
    const reloadedToggle = page.locator("header [data-testid='theme-toggle']")
    await expect(reloadedToggle).toHaveAttribute("aria-checked", "true")
    await reloadedToggle.click()
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)
    await expect(reloadedToggle).toHaveAttribute("aria-checked", "false")
  })
})
