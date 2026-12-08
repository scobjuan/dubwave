import type { Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * The translation lookahead (PLAN.md section 3) with the e2e build's fake engine, which prefixes
 * each line with the target language: the English sample is translated into Spanish ahead of
 * playback and shown under the original line.
 */
const seek = (page: Page, time: number) =>
  page.evaluate((value) => {
    const video = document.querySelector('video')
    if (video) video.currentTime = value
  }, time)

test.beforeEach(async ({ page, background }) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es' }
    })
  )
  await page.goto(`${SITE}/index.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
})

test('subtitles are translated ahead of playback and shown under the original', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await expect(page.locator('.dw-subs__original')).toHaveText(
    'One: a beep marks the start of every line.'
  )

  // A later line was translated with the first batch: it shows at once after a seek.
  await seek(page, 16)
  await expect(page.locator('.dw-subs__line')).toHaveText(/^\[es\] Six: /)
})

test('translation-only mode shows just the translated line', async ({
  page,
  background
}) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es', subtitles: { show: 'translation' } }
    })
  )
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await expect(page.locator('.dw-subs__original')).toHaveText('')
})

test('translated lines are kept in the extension cache', async ({
  page,
  background
}) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(/^\[es\] One: /)

  // The service worker shares the extension's IndexedDB with the offscreen host (ADR 0030).
  const readCache = () =>
    background.evaluate(
      () =>
        new Promise<{ key: string; text: string }[]>((resolve, reject) => {
          const open = indexedDB.open('dubwave-translations')
          open.onerror = () => {
            reject(new Error('no cache'))
          }
          open.onsuccess = () => {
            const db = open.result
            if (!db.objectStoreNames.contains('lines')) {
              resolve([])
              return
            }
            const request = db
              .transaction('lines', 'readonly')
              .objectStore('lines')
              .getAll()
            request.onsuccess = () => {
              resolve(request.result as { key: string; text: string }[])
            }
          }
        })
    )
  await expect.poll(async () => (await readCache()).length).toBeGreaterThan(1)
  for (const record of await readCache()) {
    expect(record.key).toMatch(/^[0-9a-f]{64}$/)
    expect(record.text).toMatch(/^\[es\] /)
  }
})
