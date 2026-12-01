<script setup lang="ts">
import { t } from '@/shared/i18n'
</script>

<template>
  <main class="dw-options">
    <h1 class="dw-options__title">{{ t('optionsTitle') }}</h1>
    <p>{{ t('optionsIntro') }}</p>
  </main>
</template>

<style scoped>
.dw-options {
  max-width: 48rem;
  margin: 0 auto;
  padding: 2rem 1rem;
  font-family: system-ui, sans-serif;
}

.dw-options__title {
  font-size: 1.5rem;
}
</style>
