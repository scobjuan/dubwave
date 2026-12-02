<script setup lang="ts">
/** The Dubwave mark: two offset half circles, the original voice and the dubbed one. */
withDefaults(defineProps<{ size?: number }>(), { size: 28 })
</script>

<template>
  <svg
    class="dw-mark"
    :width="size"
    :height="size"
    viewBox="0 0 48 48"
    aria-hidden="true"
    focusable="false"
  >
    <rect
      class="dw-mark__tile"
      x="0.5"
      y="0.5"
      width="47"
      height="47"
      rx="12.5"
    />
    <path class="dw-mark__original" d="M23 8A13 13 0 0 0 23 34Z" />
    <path class="dw-mark__dub" d="M25 14A13 13 0 0 1 25 40Z" />
  </svg>
</template>

<style scoped>
.dw-mark {
  flex-shrink: 0;
}

.dw-mark__tile {
  fill: var(--dw-color-mark-tile);
  stroke: var(--dw-color-mark-edge);
}

.dw-mark__original {
  fill: var(--dw-color-mark-original);
}

.dw-mark__dub {
  fill: var(--dw-color-mark-dub);
}
</style>
