import { expect, SITE, test } from '../support/extension'

test('the button hidden in fullscreen is reached and used with the keyboard', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/index.html`)
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await expect(button).toBeVisible()
  await page.evaluate(() => document.documentElement.requestFullscreen())
  await expect(page.locator('.dw-layer--idle')).toBeAttached({ timeout: 6000 })
  await expect(button).toHaveCSS('opacity', '0')

  await expect(async () => {
    await page.keyboard.press('Tab')
    await expect(button).toBeFocused({ timeout: 100 })
  }).toPass({ intervals: [50] })
  await expect(button).not.toHaveCSS('opacity', '0')
  await page.keyboard.press('Enter')
  await expect(button).toHaveAttribute('aria-pressed', 'true')
})

test('on a page full of links, the button and the card come just before the player controls', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/busy.html`)
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  const play = page.getByRole('button', { name: 'Play', exact: true })
  const home = page.getByRole('link', { name: 'Home' })
  await expect(button).toBeVisible()
  await home.focus()
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(play).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(button).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(home).toBeFocused()

  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  const notNow = page.getByRole('button', { name: 'Not now' })
  await expect(notNow).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(notNow).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(play).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(notNow).toBeFocused()
})

test('one Tab reaches the button after a click on the video and in fullscreen', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/busy.html`)
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await expect(button).toBeVisible()
  await page.locator('video').click()
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await page.keyboard.press('Tab')
  await page.evaluate(() => document.documentElement.requestFullscreen())
  await expect(page.locator('.dw-layer--idle')).toBeAttached({ timeout: 6000 })
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await expect(button).toHaveCSS('opacity', '1')
})

test('the download card keeps the keyboard focus from the question to its close', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/spanish.html`)
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await button.focus()
  await page.keyboard.press('Enter')
  const notNow = page.getByRole('button', { name: 'Not now' })
  await expect(notNow).toBeVisible()
  await expect(page.locator('.dw-dl__live')).toHaveText(
    'Spanish → English needs a one-time download'
  )
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Download' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(notNow).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.dw-dl')).toBeHidden()
  await expect(button).toBeFocused()
})

test('the pages fit a narrow window with wide text spacing', async ({
  page,
  extensionId
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  for (const path of ['options.html', 'welcome.html', 'download.html']) {
    await page.goto(`chrome-extension://${extensionId}/${path}`)
    await page.locator('h1, main p').first().waitFor()
    // The spacing of WCAG 1.4.12.
    await page.addStyleTag({
      content:
        '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }'
    })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})
