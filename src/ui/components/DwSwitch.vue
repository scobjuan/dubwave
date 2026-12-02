<script setup lang="ts">
/** On/off switch (`role="switch"`), named by a label or `aria-labelledby`. */
defineProps<{
  modelValue: boolean
  label?: string
  labelledby?: string
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<template>
  <button
    type="button"
    class="dw-switch"
    role="switch"
    :aria-checked="modelValue"
    :aria-label="label"
    :aria-labelledby="labelledby"
    :disabled="disabled"
    @click="emit('update:modelValue', !modelValue)"
  ></button>
</template>

<style scoped>
.dw-switch {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  width: 3.25rem;
  height: 1.875rem;
  padding: 3px;
  box-sizing: border-box;
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-pill);
  background: var(--dw-color-surface-raised);
  cursor: pointer;
}

.dw-switch::after {
  width: 1.375rem;
  height: 1.375rem;
  border-radius: var(--dw-radius-pill);
  background: var(--dw-color-text-muted);
  content: '';
  transition: transform var(--dw-duration-base) var(--dw-easing);
}

.dw-switch[aria-checked='true'] {
  border-color: var(--dw-color-accent);
  background: var(--dw-color-accent);
}

.dw-switch[aria-checked='true']::after {
  background: var(--dw-color-on-accent);
  transform: translateX(1.375rem);
}

.dw-switch:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
</style>
