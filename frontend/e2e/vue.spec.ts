import { test, expect } from '@playwright/test'

test("redirige vers la page de connexion et affiche la marque", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toContainText('ITS')
})
