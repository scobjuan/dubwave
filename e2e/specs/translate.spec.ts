import type { Worker } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * Sends a translation request from the fixture tab, in the extension's isolated world (where the
 * content script lives), and returns the answer.
 */
const askFromTab = (background: Worker, message: unknown) =>
  background.evaluate(async (payload) => {
    const { chrome } = globalThis as unknown as WorkerGlobal
    const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' })
    if (tab?.id === undefined) throw new Error('fixture tab not found')
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (sent: unknown) =>
        chrome.runtime.sendMessage<unknown, unknown>(sent),
      args: [payload]
    })
    return result?.result
  }, message)

test.beforeEach(async ({ page }) => {
  await page.goto(`${SITE}/index.html`)
})

test('a content script request is translated by the offscreen host', async ({
  background
}) => {
  const answer = await askFromTab(background, {
    type: 'dubwave:translate',
    pair: { source: 'en', target: 'es' },
    texts: ['Hello', 'See you tomorrow']
  })
  expect(answer).toEqual({
    ok: true,
    engine: 'fake',
    texts: ['[es] Hello', '[es] See you tomorrow']
  })
  expect(
    await background.evaluate(() =>
      (globalThis as unknown as WorkerGlobal).chrome.offscreen.hasDocument()
    )
  ).toBe(true)
})

test('malformed requests and unsupported pairs get an error, not a translation', async ({
  background
}) => {
  expect(
    await askFromTab(background, {
      type: 'dubwave:translate',
      pair: { source: 'en', target: 'es' },
      texts: 'Hello'
    })
  ).toEqual({ ok: false, error: 'invalid' })
  expect(
    await askFromTab(background, {
      type: 'dubwave:translate',
      pair: { source: 'es', target: 'es' },
      texts: ['Hola']
    })
  ).toEqual({ ok: false, error: 'unavailable' })
})
