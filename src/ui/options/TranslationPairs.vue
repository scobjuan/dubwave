<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { browser } from 'wxt/browser'

import { formatMegabytes } from '@/shared/format'
import { t } from '@/shared/i18n'
import { askAvailability, askStorage } from '@/translate/client'
import { downloadByPlan } from '@/translate/download'
import type { LanguagePair } from '@/translate/engine'
import { useKeptFocus } from '@/ui/composables/use-kept-focus'
import { describeRow, PairList, type RowAction } from '@/ui/pair-list'

const language = browser.i18n.getUILanguage()
const loaded = ref(false)

/** What the page renders: taken from the list after each of its changes. */
const view = (list: PairList) => ({
  rows: list.pairs.map((pair) => ({
    key: `${pair.source}-${pair.target}`,
    pair,
    view: describeRow(list.row(pair), pair, language)
  })),
  info: list.info
})

const list: PairList = new PairList(
  { ask: askAvailability, storage: askStorage, download: downloadByPlan },
  () => {
    state.value = view(list)
  }
)
const state = shallowRef(view(list))

onMounted(async () => {
  await list.refresh()
  loaded.value = true
})

const rows = computed(() => state.value.rows)
useKeptFocus(state)

const saved = computed(() => {
  const { info } = state.value
  if (!loaded.value) return t('pairLoading')
  if (!info) return t('savedUnknown')
  if (info.lines === 0) return t('savedEmpty')
  return t('savedSummary', [
    new Intl.NumberFormat(language).format(info.lines),
    formatMegabytes(info.bytes, language, 1)
  ])
})

const canClear = computed(() => (state.value.info?.lines ?? 0) > 0)

const run = (action: RowAction, pair: LanguagePair): void => {
  if (action === 'download') list.download(pair)
  else if (action === 'cancel') list.cancel(pair)
  else void list.remove(pair)
}

const clear = (): void => {
  void list.clear()
}
</script>

<template>
  <h3 class="dw-subtitle">{{ t('pairsTitle') }}</h3>
  <ul class="dw-list dw-pairs">
    <li v-for="row in rows" :key="row.key" class="dw-pair">
      <div class="dw-pair__head">
        <span class="dw-pair__text">
          <strong :id="`dw-pair-${row.key}`">{{ row.view.name }}</strong>
          <span
            class="dw-small"
            :class="row.view.danger ? 'dw-danger' : 'dw-muted'"
            >{{ row.view.detail }}</span
          >
        </span>
        <span class="dw-pair__actions">
          <span
            v-if="row.view.badge"
            class="dw-badge"
            :class="{ 'dw-badge--off': row.view.badgeOff }"
            >{{ row.view.badge }}</span
          >
          <button
            v-if="row.view.action"
            type="button"
            class="dw-button"
            :class="{ 'dw-button--primary': row.view.primary }"
            :aria-label="row.view.actionLabel"
            @click="run(row.view.action, row.pair)"
          >
            {{ row.view.actionText }}
          </button>
        </span>
      </div>
      <div
        v-if="row.view.progress !== null"
        class="dw-progress"
        role="progressbar"
        :aria-labelledby="`dw-pair-${row.key}`"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="row.view.progress"
      >
        <div
          class="dw-progress__bar"
          :style="{ width: `${String(row.view.progress)}%` }"
        ></div>
      </div>
      <div
        v-if="row.view.checking"
        class="dw-progress dw-progress--checking"
        aria-hidden="true"
      >
        <div class="dw-progress__bar"></div>
      </div>
    </li>
  </ul>

  <h3 class="dw-subtitle">{{ t('storedTitle') }}</h3>
  <ul class="dw-list">
    <li class="dw-pair">
      <div class="dw-pair__head">
        <span class="dw-pair__text">
          <strong>{{ t('savedTitle') }}</strong>
          <span class="dw-small dw-muted" role="status">{{ saved }}</span>
        </span>
        <button
          type="button"
          class="dw-button"
          :disabled="!canClear"
          @click="clear"
        >
          {{ t('savedClear') }}
        </button>
      </div>
    </li>
  </ul>
  <p class="dw-small dw-muted dw-pairs__note">{{ t('storedNote') }}</p>
</template>

<style scoped>
.dw-subtitle {
  margin: var(--dw-space-6) 0 var(--dw-space-2);
  font-size: var(--dw-font-size-body);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-list {
  margin: 0;
  padding: 0;
  border: 1px solid var(--dw-color-border);
  border-radius: 12px;
  list-style: none;
}

.dw-pair {
  display: grid;
  gap: var(--dw-space-2);
  padding: var(--dw-space-3) var(--dw-space-4);
}

.dw-pair + .dw-pair {
  border-top: 1px solid var(--dw-color-border);
}

.dw-pair__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--dw-space-3);
}

.dw-pair__text {
  display: grid;
  flex: 1 1 14rem;
  gap: 2px;
  min-width: 0;
}

.dw-pair__actions {
  display: flex;
  align-items: center;
  gap: var(--dw-space-2);
}

.dw-small {
  font-size: var(--dw-font-size-caption);
}

.dw-muted {
  color: var(--dw-color-text-muted);
}

.dw-danger {
  color: var(--dw-color-danger);
}

.dw-badge {
  padding: var(--dw-space-1) var(--dw-space-3);
  border-radius: var(--dw-radius-pill);
  background: var(--dw-color-accent-soft);
  color: var(--dw-color-accent-text);
  font-size: var(--dw-font-size-caption);
  font-weight: var(--dw-font-weight-semibold);
  white-space: nowrap;
}

.dw-badge--off {
  background: var(--dw-color-surface-raised);
  color: var(--dw-color-text-muted);
}

.dw-button {
  min-height: var(--dw-size-target);
  padding: 0 var(--dw-space-4);
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-md);
  background: transparent;
  color: var(--dw-color-text);
  font: inherit;
  font-weight: var(--dw-font-weight-semibold);
  white-space: nowrap;
  cursor: pointer;
}

.dw-button:disabled {
  opacity: 0.5;
  cursor: default;
}

.dw-button--primary {
  border-color: var(--dw-color-accent);
  background: var(--dw-color-accent);
  color: var(--dw-color-on-accent);
}

.dw-progress {
  height: 0.5rem;
  overflow: hidden;
  border-radius: var(--dw-radius-pill);
  background: var(--dw-color-surface-raised);
}

.dw-progress__bar {
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: var(--dw-color-accent);
}

.dw-progress--checking .dw-progress__bar {
  width: 35%;
  animation: dw-checking 1.2s ease-in-out infinite alternate;
}

@keyframes dw-checking {
  from {
    transform: translateX(0);
  }

  to {
    transform: translateX(186%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .dw-progress--checking .dw-progress__bar {
    margin-left: 40%;
    animation: none;
  }
}

.dw-pairs__note {
  margin: var(--dw-space-2) 0 0;
}
</style>
