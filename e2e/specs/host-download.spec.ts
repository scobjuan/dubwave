import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

import { expect, SITE, test } from '../support/extension'

/**
 * The local model path (Bergamot, ADR 0028): the e2e build's fake engine downloads French pairs
 * inside the translation host in timed steps, so the card shows the size, the megabytes, Cancel
 * and the check without any real model.
 */
const card = (page: Page) => page.getByRole('group', { name: /French/ })

test.beforeEach(async ({ page, background }) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/french.html`)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await expect(card(page)).toContainText(
    'French → English needs a one-time download'
  )
})

test('a local model shows its size, downloads in the host, is checked and is kept', async ({
  page
}) => {
  await expect(card(page)).toContainText('24 MB, kept on this device')
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(card(page)).toContainText(/of 24 MB/)
  await expect(page.locator('.dw-dl__title')).toHaveText('Checking the model')
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Ready. Translating now.'
  )
  await expect(page.locator('.dw-dl')).toBeHidden({ timeout: 10_000 })

  // The host keeps the model: after a reload there is nothing to offer.
  await page.reload()
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await expect(page.locator('.dw-layer')).toBeAttached()
  // Give the availability answer time to arrive: the card must stay hidden.
  await page.waitForTimeout(1_000)
  await expect(page.locator('.dw-dl')).toBeHidden()
})

test('Cancel stops a local model download and offers it again', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(page.getByRole('progressbar')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(card(page)).toContainText('24 MB, kept on this device')
  await expect(page.getByRole('button', { name: 'Download' })).toBeVisible()
  // The host stopped too: a new download starts from zero and completes.
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Ready. Translating now.'
  )
})

const violations = async (page: Page) =>
  (
    await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
  ).violations

// One download per scan: a scan can outlast the rest of the fake download.
test('the card passes axe while downloading', async ({ page }) => {
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible()
  expect(await violations(page)).toEqual([])
})

test('the card passes axe while checking', async ({ page }) => {
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(page.locator('.dw-dl__title')).toHaveText('Checking the model')
  expect(await violations(page)).toEqual([])
})

test('the checking bar moves, and stays still with reduced motion', async ({
  page
}) => {
  const bar = page.locator('.dw-dl__progress--checking .dw-dl__bar')
  const animation = () =>
    bar.evaluate((element) => getComputedStyle(element).animationName)
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(bar).toBeVisible()
  expect(await animation()).toBe('dw-checking')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await animation()).toBe('none')
})
