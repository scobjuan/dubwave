import { expect, SITE, test } from '../support/extension'
import { measureDubwave } from '../support/main-thread'

/** Budgets of ADR 0046, with room for slow CI machines. */
const MAX_MS_PER_SECOND = 50
const MAX_LONGEST_MS = 50

const MEASURE_MS = 3000

// Recording a page this large slows it down, and would be measured too.
test.use({ trace: 'off', video: 'off', screenshot: 'off' })

test('stays within its main-thread budget on a heavy page', async ({
  page,
  background
}, testInfo) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/heavy.html`)
  // By class: a search by role goes through the whole page, which takes seconds here.
  const button = page.locator('.dw-fab')
  await expect(button).toBeVisible()
  await page.evaluate(() => document.querySelector('video')?.play())

  const check = async (state: string): Promise<void> => {
    const use = await measureDubwave(page, MEASURE_MS)
    const text = `${state}: ${use.perSecond.toFixed(1)} ms/s, longest ${use.longest.toFixed(1)} ms`
    testInfo.annotations.push({ type: 'main thread', description: text })
    // A profile without Dubwave in it would pass any budget.
    expect(use.perSecond, text).toBeGreaterThan(0)
    expect(use.perSecond, text).toBeLessThan(MAX_MS_PER_SECOND)
    expect(use.longest, text).toBeLessThan(MAX_LONGEST_MS)
  }
  await check('off')
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await check('on')
  await page.evaluate(() => document.documentElement.requestFullscreen())
  await check('fullscreen')
})
