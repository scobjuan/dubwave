<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { browser } from 'wxt/browser'

import { t } from '@/shared/i18n'
import { languageNameInText, type TargetLanguage } from '@/shared/languages'
import { pickVoice, type VoiceGroup } from '@/speech/voice-groups'
import {
  loadVoiceGroups,
  pageSpeechEngine,
  testVoice,
  VOICES_HELP_URL,
  voiceSample
} from '@/ui/voice-picker'

/**
 * Voice of one target language: a list of voices and, when the chosen voice has variants
 * (espeak-ng gives about 105 per voice), a second list of its variants. Optional "Test voice".
 */
const props = defineProps<{
  language: TargetLanguage
  /** Stored voice id, or null when none was chosen. */
  voiceId: string | null
  label: string
  /** Shows the "Test voice" button. */
  testable?: boolean
}>()
const emit = defineEmits<{ choose: [id: string] }>()

const engine = pageSpeechEngine()
const uiLanguage = browser.i18n.getUILanguage()
const groups = shallowRef<VoiceGroup[]>([])
const loaded = ref(false)
const sample = ref('')
const testError = ref('')
const uid = useId()

watch(
  () => props.language,
  async (language) => {
    loaded.value = false
    testError.value = ''
    const [found, text] = await Promise.all([
      loadVoiceGroups(engine, language),
      voiceSample(language)
    ])
    if (language !== props.language) return
    groups.value = found
    sample.value = text
    loaded.value = true
  },
  { immediate: true }
)

const picked = computed(() => pickVoice(groups.value, props.voiceId))
const groupIndex = computed(() =>
  picked.value ? groups.value.indexOf(picked.value.group) : -1
)
const choices = computed(() => picked.value?.group.choices ?? [])
const languageInText = computed(() =>
  languageNameInText(props.language, uiLanguage)
)

const chooseGroup = (event: Event): void => {
  const index = (event.target as HTMLSelectElement).selectedIndex
  const first = groups.value[index]?.choices[0]
  if (first) emit('choose', first.voice.id)
}

const chooseVariant = (event: Event): void => {
  emit('choose', (event.target as HTMLSelectElement).value)
}

// The sample is loaded beforehand: Chromium speaks only within the click's user activation.
const test = async (): Promise<void> => {
  testError.value = ''
  const failure = await testVoice(
    engine,
    picked.value?.choice.voice.id ?? null,
    props.language,
    sample.value
  )
  if (failure && failure !== 'interrupted')
    testError.value = t('voiceTestFailed')
}
</script>

<template>
  <div class="dw-voice">
    <p v-if="!loaded" class="dw-voice__note" role="status">
      {{ t('voiceLoading') }}
    </p>
    <div v-else-if="groups.length === 0" class="dw-voice__none">
      <span class="dw-voice__label">{{ label }}</span>
      <p class="dw-voice__note" role="status">
        {{ t('voiceNone', languageInText) }}
      </p>
      <a
        class="dw-voice__link"
        :href="VOICES_HELP_URL"
        target="_blank"
        rel="noopener"
        >{{ t('voiceHelp') }}</a
      >
    </div>
    <template v-else>
      <div class="dw-voice__fields">
        <label class="dw-voice__field">
          <span class="dw-voice__label">{{ label }}</span>
          <select
            class="dw-voice__select"
            :value="String(groupIndex)"
            @change="chooseGroup"
          >
            <option
              v-for="(group, index) in groups"
              :key="group.name"
              :value="String(index)"
            >
              {{ group.name }}
            </option>
          </select>
        </label>
        <label v-if="choices.length > 1" class="dw-voice__field">
          <span class="dw-voice__label">{{ t('voiceVariant') }}</span>
          <select
            class="dw-voice__select"
            :value="picked?.choice.voice.id"
            @change="chooseVariant"
          >
            <option
              v-for="choice in choices"
              :key="choice.voice.id"
              :value="choice.voice.id"
            >
              {{ choice.variant ?? t('voiceStandard') }}
            </option>
          </select>
        </label>
      </div>
      <div v-if="testable" class="dw-voice__test">
        <button
          type="button"
          class="dw-voice__button"
          :aria-describedby="testError ? `${uid}-error` : undefined"
          @click="test"
        >
          {{ t('voiceTest') }}
        </button>
        <p
          v-if="testError"
          :id="`${uid}-error`"
          class="dw-voice__error"
          role="alert"
        >
          {{ testError }}
        </p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dw-voice {
  display: grid;
  gap: var(--dw-space-3);
}

.dw-voice__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
  gap: var(--dw-space-3) var(--dw-space-6);
}

.dw-voice__field,
.dw-voice__none {
  display: grid;
  gap: var(--dw-space-1);
  min-width: 0;
}

.dw-voice__label {
  font-size: var(--dw-font-size-label);
  font-weight: var(--dw-font-weight-medium);
}

.dw-voice__select {
  min-width: 0;
  min-height: 2.5rem;
  padding: 0 var(--dw-space-3);
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-md);
  background: var(--dw-color-surface);
  color: var(--dw-color-text);
  font: inherit;
  font-size: var(--dw-font-size-body);
}

.dw-voice__note {
  margin: 0;
  color: var(--dw-color-text-muted);
  font-size: var(--dw-font-size-caption);
}

.dw-voice__link {
  justify-self: start;
  color: var(--dw-color-accent-text);
  font-size: var(--dw-font-size-caption);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-voice__test {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--dw-space-3);
}

.dw-voice__button {
  min-height: var(--dw-size-target);
  padding: 0 var(--dw-space-4);
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-md);
  background: transparent;
  color: var(--dw-color-text);
  font: inherit;
  font-weight: var(--dw-font-weight-semibold);
  cursor: pointer;
}

.dw-voice__error {
  margin: 0;
  color: var(--dw-color-danger);
  font-size: var(--dw-font-size-caption);
}
</style>
