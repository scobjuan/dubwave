import AxeBuilder from '@axe-core/playwright'

import { expect, test } from '../support/extension'

test('the extension loads and its popup renders', async ({
  page,
  extensionId
}) => {
  await page.goto(`chrome-extension://${extensionId}/popup.html`)
  await expect(page.getByRole('heading', { name: 'Dubwave' })).toBeVisible()
  // Opened as a tab, the popup's active tab is itself: an extension page, not a web page.
  await expect(
    page.getByText('Dubwave works on web pages with video.')
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()
  await expect(page).toHaveTitle('Dubwave')
})

test('the settings page renders and saves a setting', async ({
  page,
  extensionId
}) => {
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  await expect(
    page.getByRole('heading', { name: 'Dubwave settings' })
  ).toBeVisible()
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Light' })).toHaveAttribute(
    'aria-checked',
    'true'
  )
})

test('the popup and the settings page pass axe in both themes', async ({
  page,
  extensionId
}) => {
  for (const theme of ['dark', 'light']) {
    for (const path of ['popup.html', 'options.html']) {
      await page.goto(`chrome-extension://${extensionId}/${path}`)
      await page.getByRole('heading').first().waitFor()
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value
      }, theme)
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(results.violations, `${path} ${theme}`).toEqual([])
    }
  }
})

test('the settings page fits narrow windows without covering its content', async ({
  page,
  extensionId
}) => {
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(`chrome-extension://${extensionId}/options.html`)
    await page.getByRole('heading', { name: 'Dubwave settings' }).waitFor()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(overflow, `horizontal overflow at ${width}px`).toBe(0)
    await expect(page.getByRole('navigation')).toHaveCSS('position', 'static')
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  await expect(page.getByRole('navigation')).toHaveCSS('position', 'sticky')
})

test('narrow settings put the sections behind a menu button', async ({
  page,
  extensionId
}) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  const menu = page.getByRole('button', { name: 'Sections menu' })
  const link = page.getByRole('link', { name: 'Sites' })
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(link).toBeHidden()
  await menu.click()
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await link.click()
  await expect(link).toBeHidden()
  await expect(page).toHaveURL(/#sites$/)
  await menu.click()
  await page.keyboard.press('Escape')
  await expect(link).toBeHidden()
  await expect(menu).toBeFocused()

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(menu).toBeHidden()
  await expect(link).toBeVisible()
})
