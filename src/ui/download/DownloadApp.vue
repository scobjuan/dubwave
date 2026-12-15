<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { browser } from 'wxt/browser'

import { t } from '@/shared/i18n'
import { languageName } from '@/shared/languages'
import { downloadPair } from '@/translate/browser-engine'
import { WINDOW_REPORT } from '@/translate/messages'
import DwMark from '@/ui/components/DwMark.vue'
import { useSettings } from '@/ui/composables/use-settings'
import {
  pairFromQuery,
  WindowDownload,
  type WindowState
} from '@/ui/download/window-download'

useSettings()
const language = browser.i18n.getUILanguage()
const pair = pairFromQuery(location.search)
const state = shallowRef<WindowState>({ kind: 'ask' })

const job = pair
  ? new WindowDownload(
      pair,
      {
        download: downloadPair,
        report: (status) => {
          browser.runtime
            .sendMessage({ type: WINDOW_REPORT, pair, status })
            .catch(() => undefined)
        },
        close: () => {
          window.close()
        },
        setTimeout: (run, ms) => window.setTimeout(run, ms)
      },
      (next) => {
        state.value = next
      }
    )
  : null

const names = computed(() =>
  pair
    ? [languageName(pair.source, language), languageName(pair.target, language)]
    : []
)

const percent = computed(() =>
  state.value.kind === 'downloading'
    ? Math.round(state.value.fraction * 100)
    : 0
)

const title = computed(() => {
  switch (state.value.kind) {
    case 'downloading':
      return t('dlDownloading', names.value)
    case 'ready':
      return t('dlReady')
    case 'failed':
      return t('dlFailed')
    default:
      return t('dlAskTitle', names.value)
  }
})

const hint = computed(() => {
  if (!job) return t('downloadInvalid')
  if (state.value.kind === 'failed') return t('dlFailedHint')
  if (state.value.kind === 'ask') return t('dlAskBrowser')
  return ''
})

const download = (): void => {
  job?.download()
}
</script>

<template>
  <main class="dw-window">
    <header class="dw-window__brand">
      <DwMark :size="28" />
      <span>{{ t('extName') }}</span>
    </header>
    <h1 v-if="job" id="dw-window-title" class="dw-window__title">
      {{ title }}
    </h1>
    <p v-if="hint" class="dw-window__hint" role="status">{{ hint }}</p>
    <div
      v-if="state.kind === 'downloading'"
      class="dw-window__progress"
      role="progressbar"
      aria-labelledby="dw-window-title"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
    >
      <div
        class="dw-window__bar"
        :style="{ width: `${String(percent)}%` }"
      ></div>
    </div>
    <p v-if="state.kind === 'downloading'" class="dw-window__hint">
      {{ t('dlPercent', String(percent)) }}
    </p>
    <button
      v-if="job && (state.kind === 'ask' || state.kind === 'failed')"
      type="button"
      class="dw-window__button"
      @click="download"
    >
      {{ state.kind === 'failed' ? t('dlRetry') : t('dlDownload') }}
    </button>
  </main>
</template>

<style scoped>
.dw-window {
  display: grid;
  gap: var(--dw-space-3);
  padding: var(--dw-space-5);
}

.dw-window__brand {
  display: flex;
  align-items: center;
  gap: var(--dw-space-2);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-window__title {
  margin: 0;
  font-size: var(--dw-font-size-body);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-window__hint {
  margin: 0;
  color: var(--dw-color-text-muted);
  font-size: var(--dw-font-size-caption);
}

.dw-window__progress {
  height: 0.5rem;
  overflow: hidden;
  border-radius: var(--dw-radius-pill);
  background: var(--dw-color-surface-raised);
}

.dw-window__bar {
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: var(--dw-color-accent);
}

.dw-window__button {
  justify-self: start;
  min-height: var(--dw-size-target);
  padding: 0 var(--dw-space-4);
  border: 1px solid var(--dw-color-accent);
  border-radius: var(--dw-radius-md);
  background: var(--dw-color-accent);
  color: var(--dw-color-on-accent);
  font: inherit;
  font-weight: var(--dw-font-weight-semibold);
  cursor: pointer;
}
</style>
