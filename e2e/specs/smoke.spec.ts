import AxeBuilder from '@axe-core/playwright'

import { expect, test } from '../support/extension'

test('the extension loads and its popup renders', async ({
  page,
  extensionId
}) => {
  await page.goto(`chrome-extension://${extensionId}/popup.html`)
  await expect(page.getByRole('heading', { name: 'Dubwave' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()
  await expect(page).toHaveTitle('Dubwave')
})

test('the settings page renders', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  await expect(
    page.getByRole('heading', { name: 'Dubwave settings' })
  ).toBeVisible()
})

test('the popup and the settings page pass axe', async ({
  page,
  extensionId
}) => {
  for (const path of ['popup.html', 'options.html']) {
    await page.goto(`chrome-extension://${extensionId}/${path}`)
    await page.getByRole('heading').first().waitFor()
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(results.violations, path).toEqual([])
  }
})
