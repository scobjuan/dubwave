<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { browser } from 'wxt/browser'

import { formatMegabytes } from '@/shared/format'
import { t } from '@/shared/i18n'
import { languageName } from '@/shared/languages'
import { findModel, modelBytes } from '@/translate/bergamot/models'
import { downloadPair } from '@/translate/browser-engine'
import { hostDownload } from '@/translate/client'
import { WINDOW_REPORT } from '@/translate/messages'
import DwMark from '@/ui/components/DwMark.vue'
import { useKeptFocus } from '@/ui/composables/use-kept-focus'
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
        download: (wanted, onProgress, signal) =>
          downloadPair(wanted, onProgress, { signal }),
        ownDownload: hostDownload,
        report: (status) => {
          browser.runtime
            .sendMessage({ type: WINDOW_REPORT, pair, status })
            .catch(() => undefined)
        },
        close: () => {
          window.close()
        },
        setTimeout: (run, ms) => window.setTimeout(run, ms),
        clearTimeout: (handle) => {
          window.clearTimeout(handle as number)
        }
      },
      (next) => {
        state.value = next
      }
    )
  : null

useKeptFocus(state)

const names = computed(() =>
  pair
    ? [languageName(pair.source, language), languageName(pair.target, language)]
    : []
)

/** Dubwave's own model of the pair, offered when the browser download fails (ADR 0038). */
const own = pair ? findModel(pair) : undefined
const ownSize = own ? formatMegabytes(modelBytes(own), language, 0) : null

const percent = computed(() =>
  state.value.kind === 'downloading'
    ? Math.round(state.value.fraction * 100)
    : 0
)

/** Nothing has arrived yet (or the model is being checked): the bar sweeps. */
const sweeps = computed(
  () =>
    state.value.kind === 'checking' ||
    (state.value.kind === 'downloading' && !(state.value.fraction > 0))
)

const progressText = computed(() => {
  const current = state.value
  if (current.kind !== 'downloading') return ''
  if (current.sizes)
    return t('dlProgressMb', [
      formatMegabytes(current.sizes.loaded, language, 1),
      formatMegabytes(current.sizes.total, language, 0)
    ])
  return t('dlPercent', String(percent.value))
})

const title = computed(() => {
  switch (state.value.kind) {
    case 'downloading':
      return t('dlDownloading', names.value)
    case 'checking':
      return t('dlChecking')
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
  if (state.value.kind === 'failed')
    return ownSize === null ? t('dlFailedHint') : t('dlBrowserFailedHint')
  if (state.value.kind === 'ask') return t('dlAskBrowser')
  if (state.value.kind === 'checking') return t('dlCheckingHint')
  if (sweeps.value) return t('dlStarting')
  return ''
})

const download = (): void => {
  job?.download()
}

const useOwn = (): void => {
  job?.useOwn()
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
      v-if="state.kind === 'downloading' || state.kind === 'checking'"
      class="dw-window__progress"
      :class="{ 'dw-window__progress--sweep': sweeps }"
      role="progressbar"
      aria-labelledby="dw-window-title"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
    >
      <div
        class="dw-window__bar"
        :style="sweeps ? {} : { width: `${String(percent)}%` }"
      ></div>
    </div>
    <p v-if="state.kind === 'downloading'" class="dw-window__hint">
      {{ progressText }}
    </p>
    <div
      v-if="job && (state.kind === 'ask' || state.kind === 'failed')"
      class="dw-window__actions"
    >
      <button type="button" class="dw-window__button" @click="download">
        {{ state.kind === 'failed' ? t('dlRetry') : t('dlDownload') }}
      </button>
      <button
        v-if="state.kind === 'failed' && ownSize !== null"
        type="button"
        class="dw-window__button dw-window__button--secondary"
        @click="useOwn"
      >
        {{ t('dlUseOwn', ownSize) }}
      </button>
    </div>
  </main>
</template>

<style scoped>
.dw-window {
  display: grid;
  gap: var(--dw-space-3);
  padding: var(--dw-space-6);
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

/* Nothing has arrived yet: a segment sweeps across the track, as on the video's card. */
.dw-window__progress--sweep .dw-window__bar {
  width: 35%;
  animation: dw-window-sweep 1.2s ease-in-out infinite alternate;
}

@keyframes dw-window-sweep {
  from {
    transform: translateX(0);
  }

  to {
    transform: translateX(186%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .dw-window__progress--sweep .dw-window__bar {
    margin-left: 40%;
    animation: none;
  }
}

.dw-window__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dw-space-2);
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

.dw-window__button--secondary {
  border-color: var(--dw-color-control-border);
  background: transparent;
  color: var(--dw-color-text);
}
</style>
