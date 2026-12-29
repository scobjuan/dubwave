import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

import { expect, test } from '../support/extension'

/** The welcome page. The e2e build does not open it by itself, so that tests keep their tab. */
const next = async (page: Page, button: string, title: string) => {
  await page.getByRole('button', { name: button }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
}

test('the welcome page sets the language and ends with how to start', async ({
  page,
  extensionId
}) => {
  await page.goto(`chrome-extension://${extensionId}/welcome.html`)
  await expect(page).toHaveTitle('Welcome to Dubwave')
  await next(page, 'Get started', 'Which language do you want to hear?')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(
    page.getByRole('radio', { name: /English/ }).first()
  ).toBeChecked()
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('input[value="es"]')).toBeChecked()
  await next(page, 'Continue', 'You are ready')
  await expect(
    page.getByRole('button', { name: 'Allow on all sites' })
  ).toBeVisible()
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  await expect(page.getByLabel('Translate into')).toHaveValue('es')
})

test('the welcome steps pass axe in both themes and fit narrow windows', async ({
  page,
  extensionId
}) => {
  for (const theme of ['dark', 'light'] as const) {
    await page.setViewportSize({
      width: theme === 'dark' ? 320 : 1280,
      height: 800
    })
    await page.goto(`chrome-extension://${extensionId}/welcome.html`)
    await page.getByRole('heading', { level: 1 }).waitFor()
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value
    }, theme)
    for (const button of ['Get started', 'Continue', null]) {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(violations, `${theme}, before ${String(button)}`).toEqual([])
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
      expect(overflow).toBeLessThanOrEqual(0)
      if (button) await page.getByRole('button', { name: button }).click()
    }
  }
})
