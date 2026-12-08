import AxeBuilder from '@axe-core/playwright'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * Language pairs and saved translations in the settings page (approved design,
 * `docs/design/translation-states.html`), with the e2e build's fake engine: English to Spanish
 * translates now, Spanish to English needs the browser's own download.
 */
test('the settings page lists the language pairs and their state', async ({
  page,
  extensionId
}) => {
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  const pairs = page.locator('.dw-pairs > li')
  await expect(pairs).toHaveCount(2)
  await expect(pairs.nth(0)).toContainText('English → Spanish')
  await expect(pairs.nth(0)).toContainText('Built-in browser translator')
  await expect(pairs.nth(0)).toContainText('Ready')
  await expect(pairs.nth(1)).toContainText(
    'Built-in browser translator, downloaded once by your browser'
  )
  await expect(
    page.getByRole('button', { name: 'Download Spanish → English' })
  ).toBeVisible()
  await expect(page.getByText('No saved translations.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Clear' })).toBeDisabled()
  const results = await new AxeBuilder({ page })
    .include('#translation')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})

test('saved translations are counted and cleared from the settings page', async ({
  page,
  context,
  extensionId,
  background
}) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es' }
    })
  )
  await page.goto(`${SITE}/index.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await page.evaluate(() => {
    const video = document.querySelector('video')
    if (video) video.currentTime = 1
  })
  await expect(page.locator('.dw-subs__line')).toHaveText(/^\[es\] One: /)

  const settings = await context.newPage()
  await settings.goto(`chrome-extension://${extensionId}/options.html`)
  const saved = settings.getByRole('status').filter({ hasText: 'lines' })
  await expect(saved).toContainText(/^\d+ lines, about /)
  await settings.getByRole('button', { name: 'Clear' }).click()
  await expect(settings.getByText('No saved translations.')).toBeVisible()
})
