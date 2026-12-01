<script setup lang="ts">
import { browser } from 'wxt/browser'

import { t } from '@/shared/i18n'

const openSettings = (): Promise<void> => browser.runtime.openOptionsPage()
</script>

<template>
  <main class="dw-popup">
    <h1 class="dw-popup__title">{{ t('extName') }}</h1>
    <p class="dw-popup__text">{{ t('popupStatusSetup') }}</p>
    <button type="button" class="dw-popup__button" @click="openSettings">
      {{ t('openSettings') }}
    </button>
  </main>
</template>

<style scoped>
.dw-popup {
  display: grid;
  gap: 0.75rem;
  width: 20rem;
  padding: 1rem;
  font-family: system-ui, sans-serif;
}

.dw-popup__title {
  margin: 0;
  font-size: 1.25rem;
}

.dw-popup__text {
  margin: 0;
  line-height: 1.4;
}

.dw-popup__button {
  justify-self: start;
  padding: 0.5rem 1rem;
  font: inherit;
  cursor: pointer;
}

.dw-popup__button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
