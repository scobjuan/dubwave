<script setup lang="ts">
import { t } from '@/shared/i18n'
import DwMark from '@/ui/components/DwMark.vue'
</script>

<template>
  <main class="dw-options">
    <header class="dw-options__header">
      <DwMark :size="32" />
      <h1 class="dw-options__title">{{ t('optionsTitle') }}</h1>
    </header>
    <p class="dw-options__intro">{{ t('optionsIntro') }}</p>
  </main>
</template>

<style scoped>
.dw-options {
  max-width: 48rem;
  margin: 0 auto;
  padding: var(--dw-space-8) var(--dw-space-6);
}

.dw-options__header {
  display: flex;
  align-items: center;
  gap: var(--dw-space-3);
}

.dw-options__title {
  margin: 0;
  font-family: var(--dw-font-display);
  font-size: var(--dw-font-size-display);
  font-weight: var(--dw-font-weight-semibold);
  line-height: var(--dw-line-height-tight);
  letter-spacing: -0.01em;
}

.dw-options__intro {
  color: var(--dw-color-text-muted);
}
</style>
