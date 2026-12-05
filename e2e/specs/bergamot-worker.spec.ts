import { expect, test } from '../support/extension'

// The Bergamot worker must start the shipped engine under the extension's own content security
// policy (importScripts of the glue, WASM compilation). No model is loaded: models are never
// downloaded in tests.
test('the Bergamot worker starts the shipped engine in an extension page', async ({
  context,
  extensionId
}) => {
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/popup.html`)
  const answers = await page.evaluate(async () => {
    const worker = new Worker('/bergamot-worker.js')
    const ask = (message: object) =>
      new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('no answer'))
        }, 20_000)
        worker.addEventListener(
          'message',
          (event: MessageEvent) => {
            clearTimeout(timer)
            resolve(event.data)
          },
          { once: true }
        )
        worker.addEventListener(
          'error',
          (event) => {
            clearTimeout(timer)
            reject(new Error(event.message))
          },
          { once: true }
        )
        worker.postMessage(message)
      })
    const init = await ask({ id: 1, kind: 'init' })
    const translate = await ask({
      id: 2,
      kind: 'translate',
      pair: { source: 'en', target: 'es' },
      texts: ['Hello']
    })
    const invalid = await ask({ id: 3, kind: 'translate' })
    worker.terminate()
    return { init, translate, invalid }
  })
  expect(answers).toEqual({
    init: { id: 1, ok: true },
    translate: { id: 2, ok: false, error: 'not-loaded' },
    invalid: { id: 3, ok: false, error: 'invalid' }
  })
})
