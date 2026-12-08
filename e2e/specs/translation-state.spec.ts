import AxeBuilder from '@axe-core/playwright'

import { expect, SITE, test } from '../support/extension'

/**
 * The notices of the approved design (`docs/design/translation-states.html`): the e2e build has no
 * translator for Japanese, so a Japanese track shows "not available yet" and stays original.
 */
test('a pair with no translator says so once and keeps the original lines', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/japanese.html`)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  const card = page.getByRole('group', { name: /not available yet/ })
  await expect(card).toContainText('Japanese → English is not available yet')
  await expect(card).toContainText(
    'Subtitles stay in Japanese. Dubwave translates English and Spanish for now.'
  )
  const results = await new AxeBuilder({ page })
    .include('[data-dubwave]')
    .analyze()
  expect(results.violations).toEqual([])

  await card.getByRole('button', { name: 'OK' }).click()
  await expect(page.locator('.dw-dl')).toBeHidden()

  // The lines stay in the original language, and the notice does not come back.
  await page.locator('video').evaluate((video: HTMLVideoElement) => {
    video.currentTime = 1
  })
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'One: a beep marks the start of every line.'
  )
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await page.waitForTimeout(1_000)
  await expect(page.locator('.dw-dl')).toBeHidden()
})
