import { browser } from 'wxt/browser'

import { handleCommand } from '@/background/commands'
import { syncContentScripts } from '@/background/registration'
import { onTranslationMessage } from '@/background/translation'

// Keeps the content script registered for the sites the user granted (ADR 0021), handles the
// keyboard shortcut (ADR 0010) and routes translation requests to the translation host
// (ADR 0027). Later phases add the model download manager (PLAN.md section 3).
export default defineBackground({
  type: 'module',
  main() {
    const sync = (): void => {
      syncContentScripts().catch(() => undefined)
    }
    browser.runtime.onInstalled.addListener(sync)
    browser.runtime.onStartup.addListener(sync)
    browser.permissions.onAdded.addListener(sync)
    browser.permissions.onRemoved.addListener(sync)
    browser.commands.onCommand.addListener((command, tab) => {
      handleCommand(command, tab).catch(() => undefined)
    })
    browser.runtime.onMessage.addListener(onTranslationMessage)
  }
})
