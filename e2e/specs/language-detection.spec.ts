import { expect, SITE, test } from '../support/extension'

/**
 * A track without a declared language (ADR 0027): the browser's on-device detector reads the
 * track's lines in the content script, before playback, and the download card names the detected
 * pair (the e2e build's fake engine offers a download for Spanish sources).
 */
test('detects the language of a track that declares none', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/undeclared.html`)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await expect(page.getByRole('group', { name: /Spanish/ })).toContainText(
    'Spanish → English needs a one-time download'
  )
  // Nothing played: the lines were read from the loaded track.
  expect(
    await page
      .locator('video')
      .evaluate((video: HTMLVideoElement) => video.paused)
  ).toBe(true)
})
