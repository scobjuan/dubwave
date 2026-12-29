<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { browser } from 'wxt/browser'

import { t } from '@/shared/i18n'
import {
  AUTO_TARGET,
  isTargetLanguage,
  languageName,
  languageNameInText,
  primaryLanguage,
  resolveTarget,
  TARGET_LANGUAGES,
  type TargetLanguage,
  targetLanguagesInText
} from '@/shared/languages'
import { withVoice } from '@/shared/settings'
import DwMark from '@/ui/components/DwMark.vue'
import DwVoicePicker from '@/ui/components/DwVoicePicker.vue'
import { useSettings } from '@/ui/composables/use-settings'
import { toggleShortcut } from '@/ui/shortcut'
import { hasAllSites, requestAllSites } from '@/ui/site-access'

/** Welcome page: what Dubwave does, the language and voice, and how to start (Phase 7). */
const STEPS = 3

const { settings, update } = useSettings()
const step = ref(1)
const heading = ref<HTMLElement | null>(null)
const allSites = ref(false)
const accessStatus = ref<HTMLElement | null>(null)
const shortcut = ref('')

onMounted(async () => {
  ;[allSites.value, shortcut.value] = await Promise.all([
    hasAllSites(),
    toggleShortcut()
  ])
})

const uiLanguage = browser.i18n.getUILanguage()
const browserLanguage = primaryLanguage(uiLanguage)
const browserIsTarget = isTargetLanguage(browserLanguage)

// The language in the settings, or the first one when the browser language is not available.
const language = computed<TargetLanguage>(() => {
  const tag = resolveTarget(
    settings.value?.targetLanguage ?? AUTO_TARGET,
    uiLanguage
  )
  return isTargetLanguage(tag) ? tag : TARGET_LANGUAGES[0]
})

const languageHint = browserIsTarget
  ? t('welcomeLanguagePicked')
  : t('welcomeLanguageChoose', targetLanguagesInText(uiLanguage))

const languages = [...TARGET_LANGUAGES]
  .sort((a, b) => Number(b === browserLanguage) - Number(a === browserLanguage))
  .map((tag) => ({
    tag,
    name: languageName(tag, uiLanguage),
    detail:
      tag === browserLanguage
        ? t('welcomeLanguageBrowser')
        : t(
            'welcomeLanguageOther',
            TARGET_LANGUAGES.filter((other) => other !== tag)
              .map((other) => languageNameInText(other, uiLanguage))
              .join(', ')
          )
  }))

const voiceLabel = computed(() =>
  t('voiceLabel', languageNameInText(language.value, uiLanguage))
)

// Like the settings page, the browser language is kept as "follow the browser".
const setLanguage = (tag: TargetLanguage): Promise<void> =>
  update((current) => ({
    ...current,
    targetLanguage: tag === browserLanguage ? AUTO_TARGET : tag
  }))

const setVoice = (id: string): Promise<void> =>
  update((current) => withVoice(current, language.value, id))

const go = async (next: number): Promise<void> => {
  step.value = next
  await nextTick()
  // The page content was replaced: start reading the new step from its heading.
  heading.value?.focus()
}

const confirmLanguage = async (): Promise<void> => {
  if (!browserIsTarget) await setLanguage(language.value)
  await go(3)
}

// The permission request runs first in the click handler: browsers require a user gesture.
const allowAll = async (): Promise<void> => {
  allSites.value = await requestAllSites()
  if (!allSites.value) return
  await nextTick()
  accessStatus.value?.focus()
}

const done = async (): Promise<void> => {
  const tab = await browser.tabs.getCurrent()
  if (tab?.id !== undefined) await browser.tabs.remove(tab.id)
}
</script>

<template>
  <main class="dw-welcome">
    <header class="dw-welcome__bar">
      <span class="dw-welcome__brand">
        <DwMark :size="32" />
        <span>{{ t('extName') }}</span>
      </span>
      <div
        class="dw-welcome__dots"
        role="img"
        :aria-label="t('welcomeStep', [String(step), String(STEPS)])"
      >
        <span
          v-for="index in STEPS"
          :key="index"
          class="dw-welcome__dot"
          :class="{
            'dw-welcome__dot--done': index < step,
            'dw-welcome__dot--current': index === step
          }"
        ></span>
      </div>
    </header>

    <section v-if="step === 1" class="dw-welcome__step">
      <h1 ref="heading" class="dw-welcome__title" tabindex="-1">
        {{ t('welcomeIntroTitle') }}
      </h1>
      <p class="dw-welcome__text">{{ t('welcomeIntroText') }}</p>
      <ul class="dw-welcome__features">
        <li class="dw-welcome__card">
          <strong>{{ t('welcomeSubtitles') }}</strong>
          <span class="dw-welcome__small">{{ t('welcomeSubtitlesHint') }}</span>
        </li>
        <li class="dw-welcome__card">
          <strong>{{ t('welcomeVoice') }}</strong>
          <span class="dw-welcome__small">{{ t('welcomeVoiceHint') }}</span>
        </li>
        <li class="dw-welcome__card">
          <strong>{{ t('welcomePrivate') }}</strong>
          <span class="dw-welcome__small">{{ t('welcomePrivateHint') }}</span>
        </li>
      </ul>
      <div class="dw-welcome__actions">
        <button
          type="button"
          class="dw-welcome__button dw-welcome__button--primary"
          @click="go(2)"
        >
          {{ t('welcomeStart') }}
        </button>
      </div>
    </section>

    <section v-else-if="step === 2" class="dw-welcome__step">
      <h1
        id="dw-language-title"
        ref="heading"
        class="dw-welcome__title"
        tabindex="-1"
      >
        {{ t('welcomeLanguageTitle') }}
      </h1>
      <p class="dw-welcome__text">{{ languageHint }}</p>
      <template v-if="settings">
        <div
          class="dw-welcome__choices"
          role="radiogroup"
          aria-labelledby="dw-language-title"
        >
          <label
            v-for="option in languages"
            :key="option.tag"
            class="dw-welcome__choice"
          >
            <input
              type="radio"
              name="language"
              class="dw-welcome__radio"
              :value="option.tag"
              :checked="option.tag === language"
              @change="setLanguage(option.tag)"
            />
            <span class="dw-welcome__choice-text">
              <strong>{{ option.name }}</strong>
              <span class="dw-welcome__small">{{ option.detail }}</span>
            </span>
          </label>
        </div>
        <DwVoicePicker
          :language="language"
          :voice-id="settings.voices[language] ?? null"
          :label="voiceLabel"
          testable
          @choose="setVoice"
        />
      </template>
      <div class="dw-welcome__actions">
        <button type="button" class="dw-welcome__button" @click="go(1)">
          {{ t('welcomeBack') }}
        </button>
        <button
          type="button"
          class="dw-welcome__button dw-welcome__button--primary"
          @click="confirmLanguage"
        >
          {{ t('welcomeContinue') }}
        </button>
      </div>
    </section>

    <section v-else class="dw-welcome__step">
      <h1 ref="heading" class="dw-welcome__title" tabindex="-1">
        {{ t('welcomeReadyTitle') }}
      </h1>
      <p
        v-if="allSites"
        ref="accessStatus"
        class="dw-welcome__card dw-welcome__granted"
        tabindex="-1"
      >
        {{ t('sitesAll') }}
      </p>
      <div v-else class="dw-welcome__card dw-welcome__access">
        <h2 class="dw-welcome__subtitle">{{ t('welcomeAccessTitle') }}</h2>
        <p>{{ t('welcomeAccessText') }}</p>
        <button
          type="button"
          class="dw-welcome__button dw-welcome__button--primary"
          @click="allowAll"
        >
          {{ t('allowAllSites') }}
        </button>
        <p class="dw-welcome__small">{{ t('welcomeAccessSkip') }}</p>
      </div>
      <div class="dw-welcome__how">
        <h2 class="dw-welcome__subtitle">{{ t('welcomeHowTitle') }}</h2>
        <ol class="dw-welcome__list">
          <li>{{ t('welcomeHowOpen') }}</li>
          <li>
            {{ allSites ? t('welcomeHowButton') : t('welcomeHowToolbar') }}
            <template v-if="shortcut">
              {{ t('welcomeHowShortcut', shortcut) }}
            </template>
          </li>
          <li>{{ t('welcomeHowPin') }}</li>
        </ol>
      </div>
      <div class="dw-welcome__actions">
        <button type="button" class="dw-welcome__button" @click="go(2)">
          {{ t('welcomeBack') }}
        </button>
        <button
          type="button"
          class="dw-welcome__button"
          :class="{ 'dw-welcome__button--primary': allSites }"
          @click="done"
        >
          {{ t('welcomeDone') }}
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.dw-welcome {
  display: grid;
  box-sizing: border-box;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--dw-space-8);
  max-width: 60rem;
  margin: 0 auto;
  padding: var(--dw-space-8) var(--dw-space-4);
}

.dw-welcome__bar,
.dw-welcome__brand {
  display: flex;
  align-items: center;
  gap: var(--dw-space-3);
}

.dw-welcome__bar {
  justify-content: space-between;
}

.dw-welcome__brand {
  font-family: var(--dw-font-display);
  font-size: 1.25rem;
  font-weight: var(--dw-font-weight-bold);
}

.dw-welcome__dots {
  display: flex;
  gap: var(--dw-space-2);
}

.dw-welcome__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--dw-radius-pill);
  background: var(--dw-color-control-border);
}

.dw-welcome__dot--done,
.dw-welcome__dot--current {
  background: var(--dw-color-accent);
}

.dw-welcome__dot--current {
  width: 1.75rem;
}

.dw-welcome__step {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--dw-space-6);
}

.dw-welcome__title {
  margin: 0;
  font-family: var(--dw-font-display);
  font-size: clamp(1.75rem, 1.25rem + 2vw, 2.25rem);
  line-height: var(--dw-line-height-tight);
  letter-spacing: -0.02em;
}

.dw-welcome__text {
  max-width: 40rem;
  margin: 0;
  color: var(--dw-color-text-muted);
}

.dw-welcome__features,
.dw-welcome__choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
  gap: var(--dw-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.dw-welcome__card {
  display: grid;
  gap: var(--dw-space-1);
  margin: 0;
  padding: var(--dw-space-4);
  border: 1px solid var(--dw-color-border);
  border-radius: 14px;
  background: var(--dw-color-surface);
  align-content: start;
}

.dw-welcome__small {
  color: var(--dw-color-text-muted);
  font-size: var(--dw-font-size-caption);
}

.dw-welcome__choice {
  display: flex;
  align-items: center;
  gap: var(--dw-space-3);
  min-height: 4.5rem;
  padding: 0 var(--dw-space-4);
  border: 2px solid var(--dw-color-control-border);
  border-radius: 14px;
  background: var(--dw-color-surface);
  cursor: pointer;
}

.dw-welcome__choice:has(:checked) {
  border-color: var(--dw-color-accent);
}

.dw-welcome__choice-text {
  display: grid;
}

.dw-welcome__radio {
  width: 1.25rem;
  height: 1.25rem;
  margin: 0;
  accent-color: var(--dw-color-accent);
}

.dw-welcome__access {
  gap: var(--dw-space-3);
  justify-items: start;
}

.dw-welcome__access p {
  margin: 0;
}

.dw-welcome__granted {
  border-color: var(--dw-color-accent);
}

/* Focused by script when the step changes; it is not a control. */
.dw-welcome__title:focus,
.dw-welcome__granted:focus {
  outline: none;
}

.dw-welcome__subtitle {
  margin: 0;
  font-size: var(--dw-font-size-body);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-welcome__how {
  display: grid;
  gap: var(--dw-space-3);
}

.dw-welcome__list {
  display: grid;
  gap: var(--dw-space-3);
  margin: 0;
  padding-left: var(--dw-space-6);
}

.dw-welcome__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--dw-space-3);
}

.dw-welcome__button {
  min-height: 2.75rem;
  padding: 0 var(--dw-space-6);
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-md);
  background: transparent;
  color: var(--dw-color-text);
  font: inherit;
  font-weight: var(--dw-font-weight-semibold);
  cursor: pointer;
}

.dw-welcome__button--primary {
  border-color: var(--dw-color-accent);
  background: var(--dw-color-accent);
  color: var(--dw-color-on-accent);
}
</style>
