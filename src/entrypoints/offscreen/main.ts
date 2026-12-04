import { browser } from 'wxt/browser'

import { defaultEngines, TranslationHost } from '@/translate/host'
import { hostListener } from '@/translate/host-listener'

// Offscreen document of Chromium: hosts the translation engines (ADR 0027). The background
// opens it on the first request and forwards requests to it.
browser.runtime.onMessage.addListener(
  hostListener(new TranslationHost(defaultEngines()))
)
