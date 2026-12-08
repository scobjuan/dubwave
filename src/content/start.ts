import { browser } from 'wxt/browser'

import { Controller } from '@/content/controller'
import type { OfferDeps } from '@/content/download-offer'
import { FRAME_CHANGED } from '@/shared/frame-api'
import { t } from '@/shared/i18n'
import { loadSettings, watchSettings } from '@/shared/settings'
import { hostOf } from '@/shared/sites'
import { downloadPair } from '@/translate/browser-engine'
import {
  askAvailability,
  hostDownload,
  translateLines
} from '@/translate/client'

/**
 * Runs the download the translation host planned: a local model downloads inside the host and
 * can be cancelled; the browser's own model downloads here, from the click (ADR 0027), and
 * reports a fraction.
 */
export const downloadByPlan: OfferDeps['download'] = (
  pair,
  plan,
  onProgress,
  signal
) =>
  plan.where === 'host'
    ? hostDownload(pair, onProgress, signal)
    : downloadPair(pair, (fraction) => {
        onProgress({ phase: 'download', loaded: fraction, total: 1 })
      })

/**
 * Host of the top page, used for the "always on" rule so that an embedded player follows the
 * rule of the page that embeds it.
 * @param win - window of this frame
 * @returns the host, or null when it cannot be known
 */
export function topHost(win: Window): string | null {
  try {
    if (win.top) return hostOf(win.top.location.href)
  } catch {
    // Cross-origin top frame: fall back to the ancestor list when the browser has one.
  }
  const ancestors = win.location.ancestorOrigins as DOMStringList | undefined
  const last = ancestors?.length ? ancestors[ancestors.length - 1] : undefined
  return hostOf(last ?? win.location.href)
}

/**
 * Starts Dubwave in this frame once, and exposes its API to the extension right away (a request
 * that arrives while settings load is applied afterwards). Errors are caught so that the host page
 * never breaks (RULES.md section 3).
 * @param win - window of this frame
 * @returns the controller, or null when Dubwave was already running here or failed to start
 */
export async function startDubwave(win: Window): Promise<Controller | null> {
  if (globalThis.__dubwave) return null
  // Filled in once settings are loaded; requests that arrive before wait in `pending`.
  const state: { controller: Controller | null; pending: boolean | null } = {
    controller: null,
    pending: null
  }
  globalThis.__dubwave = {
    status: () =>
      state.controller?.status() ?? {
        videos: 0,
        active: state.pending ?? false
      },
    setActive: (active) => {
      if (typeof active !== 'boolean') return
      if (state.controller) state.controller.setActive(active)
      else state.pending = active
    }
  }
  try {
    const settings = await loadSettings()
    const started = new Controller({
      doc: win.document,
      settings,
      host: topHost(win),
      buttonLabel: t('buttonLabel'),
      translation: {
        ask: askAvailability,
        download: downloadByPlan,
        uiLanguage: browser.i18n.getUILanguage()
      },
      detectLanguage: (text) => browser.i18n.detectLanguage(text),
      translateLines,
      // Lets an open popup follow changes made with the button, the shortcut or settings.
      onChange: () => {
        browser.runtime
          .sendMessage({ type: FRAME_CHANGED })
          .catch(() => undefined)
      }
    })
    watchSettings((next) => {
      try {
        started.applySettings(next)
      } catch {
        // A failing update must not break the page; the next change retries.
      }
    })
    started.start()
    state.controller = started
    if (state.pending !== null) started.setActive(state.pending)
    return started
  } catch {
    globalThis.__dubwave = undefined
    return null
  }
}
