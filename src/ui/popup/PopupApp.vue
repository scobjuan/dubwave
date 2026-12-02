<script setup lang="ts">
import { browser } from 'wxt/browser'

import { t } from '@/shared/i18n'
import DwMark from '@/ui/components/DwMark.vue'

const openSettings = (): Promise<void> => browser.runtime.openOptionsPage()
</script>

<template>
  <main class="dw-popup">
    <header class="dw-popup__header">
      <DwMark :size="28" />
      <h1 class="dw-popup__title">{{ t('extName') }}</h1>
    </header>
    <p class="dw-popup__text">{{ t('popupStatusSetup') }}</p>
    <button type="button" class="dw-popup__button" @click="openSettings">
      {{ t('openSettings') }}
    </button>
  </main>
</template>

<style scoped>
.dw-popup {
  display: grid;
  gap: var(--dw-space-4);
  width: 22.5rem;
  box-sizing: border-box;
  padding: var(--dw-space-4);
}

.dw-popup__header {
  display: flex;
  align-items: center;
  gap: var(--dw-space-3);
}

.dw-popup__title {
  margin: 0;
  font-family: var(--dw-font-display);
  font-size: 1.125rem;
  font-weight: var(--dw-font-weight-bold);
  letter-spacing: -0.01em;
}

.dw-popup__text {
  margin: 0;
  color: var(--dw-color-text-muted);
}

.dw-popup__button {
  justify-self: start;
  min-height: var(--dw-size-target);
  padding: 0 var(--dw-space-4);
  border: 0;
  border-radius: var(--dw-radius-md);
  background: var(--dw-color-accent);
  color: var(--dw-color-on-accent);
  font: inherit;
  font-weight: var(--dw-font-weight-semibold);
  cursor: pointer;
  transition: filter var(--dw-duration-fast) var(--dw-easing);
}

.dw-popup__button:hover {
  filter: brightness(1.08);
}
</style>
