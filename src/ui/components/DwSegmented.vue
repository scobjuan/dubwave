<script setup lang="ts" generic="T extends string">
/** Single choice shown as segments (`radiogroup`), with arrow-key navigation. */
const props = defineProps<{
  modelValue: T
  options: readonly { value: T; label: string }[]
  labelledby: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()

const move = (event: KeyboardEvent, index: number): void => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
    event.key
  ]
  if (step === undefined) return
  event.preventDefault()
  const count = props.options.length
  const next = props.options[(index + step + count) % count]
  if (!next) return
  emit('update:modelValue', next.value)
  const group = (event.currentTarget as HTMLElement).parentElement
  const target = group?.children[(index + step + count) % count] as
    HTMLElement | undefined
  target?.focus()
}
</script>

<template>
  <div class="dw-segmented" role="radiogroup" :aria-labelledby="labelledby">
    <button
      v-for="(option, index) in options"
      :key="option.value"
      type="button"
      class="dw-segmented__option"
      role="radio"
      :aria-checked="option.value === modelValue"
      :tabindex="option.value === modelValue ? 0 : -1"
      @click="emit('update:modelValue', option.value)"
      @keydown="move($event, index)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.dw-segmented {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: var(--dw-space-1);
  padding: var(--dw-space-1);
  border: 1px solid var(--dw-color-control-border);
  border-radius: 12px;
  background: var(--dw-color-surface);
}

.dw-segmented__option {
  min-height: 2.25rem;
  padding: 0 var(--dw-space-2);
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dw-color-text);
  font: inherit;
  font-size: var(--dw-font-size-label);
  font-weight: var(--dw-font-weight-semibold);
  cursor: pointer;
}

.dw-segmented__option[aria-checked='true'] {
  background: var(--dw-color-accent);
  color: var(--dw-color-on-accent);
}
</style>
