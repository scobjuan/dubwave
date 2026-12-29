import { browser } from 'wxt/browser'

import { handleCommand } from '@/background/commands'
import {
  downloadWindows,
  onDownloadWindowMessage
} from '@/background/download-window'
import { syncContentScripts } from '@/background/registration'
import { onTranslationMessage } from '@/background/translation'
import { welcome } from '@/background/welcome'

// Keeps the content script registered for the sites the user granted (ADR 0021), handles the
// keyboard shortcut (ADR 0010) and routes translation requests to the translation host
// (ADR 0027) and to the download windows (ADR 0034). Later phases add the model download manager (PLAN.md section 3).
export default defineBackground({
  type: 'module',
  main() {
    const sync = (): void => {
      syncContentScripts().catch(() => undefined)
    }
    browser.runtime.onInstalled.addListener(({ reason }) => {
      sync()
      welcome(reason).catch(() => undefined)
    })
    browser.runtime.onStartup.addListener(sync)
    browser.permissions.onAdded.addListener(sync)
    browser.permissions.onRemoved.addListener(sync)
    browser.commands.onCommand.addListener((command, tab) => {
      handleCommand(command, tab).catch(() => undefined)
    })
    browser.runtime.onMessage.addListener(onTranslationMessage)
    // Browser translator models download from a Dubwave window (ADR 0034).
    browser.runtime.onMessage.addListener((message, sender, sendResponse) =>
      onDownloadWindowMessage(message, sender, sendResponse)
    )
    browser.windows.onRemoved.addListener((windowId) => {
      downloadWindows().closed(windowId)
    })
  }
})
