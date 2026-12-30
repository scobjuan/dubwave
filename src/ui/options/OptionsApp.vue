<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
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
  targetLanguagesInText,
  type TargetSetting
} from '@/shared/languages'
import type { Settings, SubtitleSettings, Theme } from '@/shared/settings'
import { withAlwaysOn, withVoice } from '@/shared/settings'
import { parseSiteInput } from '@/shared/sites'
import DwMark from '@/ui/components/DwMark.vue'
import DwSegmented from '@/ui/components/DwSegmented.vue'
import DwSwitch from '@/ui/components/DwSwitch.vue'
import DwVoicePicker from '@/ui/components/DwVoicePicker.vue'
import { useKeptFocus } from '@/ui/composables/use-kept-focus'
import { useSettings } from '@/ui/composables/use-settings'
import TranslationPairs from '@/ui/options/TranslationPairs.vue'
import { toggleShortcut } from '@/ui/shortcut'
import {
  grantedSites,
  hasAllSites,
  hasSite,
  removeAllSites,
  removeSite,
  requestAllSites,
  requestSite
} from '@/ui/site-access'

const { settings, update } = useSettings()
const allSites = ref(false)
const allowed = ref<string[]>([])
const shortcut = ref('')
const newSite = ref('')
const siteError = ref('')
const menuOpen = ref(false)
const menuButton = ref<HTMLButtonElement | null>(null)

const closeMenu = (focusButton = false): void => {
  menuOpen.value = false
  if (focusButton) menuButton.value?.focus()
}
const version = browser.runtime.getManifest().version

const refreshAccess = async (): Promise<void> => {
  ;[allSites.value, allowed.value] = await Promise.all([
    hasAllSites(),
    grantedSites()
  ])
}

onMounted(async () => {
  await refreshAccess()
  shortcut.value = await toggleShortcut()
})

const sections = computed(() => [
  { id: 'subtitles', label: t('sectionSubtitles') },
  { id: 'voice', label: t('sectionVoice') },
  { id: 'translation', label: t('sectionTranslation') },
  { id: 'sites', label: t('sectionSites') },
  { id: 'appearance', label: t('sectionAppearance') },
  { id: 'about', label: t('sectionAbout') }
])

const showOptions = computed(() => [
  { value: 'translation' as const, label: t('showTranslation') },
  { value: 'both' as const, label: t('showBoth') }
])
const sizeOptions = computed(() => [
  { value: 's' as const, label: t('sizeSmall') },
  { value: 'm' as const, label: t('sizeMedium') },
  { value: 'l' as const, label: t('sizeLarge') }
])
const themeOptions = computed(() => [
  { value: 'dark' as const, label: t('themeDark') },
  { value: 'light' as const, label: t('themeLight') },
  { value: 'system' as const, label: t('themeSystem') }
])

// "Translate into": the browser language first, then the other target languages (ADR 0011).
const uiLanguage = browser.i18n.getUILanguage()
const browserLanguage = primaryLanguage(uiLanguage)
const targetOptions = computed(() => [
  {
    value: AUTO_TARGET,
    label: t(
      'targetBrowserLanguage',
      languageName(browserLanguage ?? uiLanguage, uiLanguage)
    )
  },
  ...TARGET_LANGUAGES.filter(
    (tag) => tag !== browserLanguage || tag === settings.value?.targetLanguage
  ).map((tag) => ({ value: tag, label: languageName(tag, uiLanguage) }))
])

const setTarget = (value: string): Promise<void> =>
  update((current) => ({
    ...current,
    targetLanguage: value as TargetSetting
  }))

// The voice follows the language Dubwave translates into; voices are kept per language.
const voiceLanguage = computed(() => {
  const tag = settings.value
    ? resolveTarget(settings.value.targetLanguage, uiLanguage)
    : null
  return isTargetLanguage(tag) ? tag : null
})

const setVoice = (id: string): Promise<void> =>
  update((current) =>
    voiceLanguage.value ? withVoice(current, voiceLanguage.value, id) : current
  )

const setDuckLevel = (duckLevel: number): Promise<void> =>
  update((current) => ({ ...current, duckLevel }))

const previewColor = computed(
  () =>
    ({ white: '#ffffff', yellow: '#ffe14d', cyan: '#7ff3ff' })[
      settings.value?.subtitles.color ?? 'white'
    ]
)

const setSubtitles = <K extends keyof SubtitleSettings>(
  key: K,
  value: SubtitleSettings[K]
): Promise<void> =>
  update((current) => ({
    ...current,
    subtitles: { ...current.subtitles, [key]: value }
  }))

const setField = <K extends 'theme' | 'floatingButton' | 'announce'>(
  key: K,
  value: Settings[K]
): Promise<void> => update((current) => ({ ...current, [key]: value }))

const setTheme = (theme: Theme): Promise<void> => setField('theme', theme)

useKeptFocus([allSites, allowed, settings])

// Permission requests run first in click handlers: browsers require a user gesture.
const allowAll = async (): Promise<void> => {
  await requestAllSites()
  await refreshAccess()
}

const revokeAll = async (): Promise<void> => {
  await removeAllSites()
  await refreshAccess()
}

const revokeSite = async (host: string): Promise<void> => {
  await removeSite(host)
  await refreshAccess()
}

const addAlwaysOn = async (): Promise<void> => {
  const host = parseSiteInput(newSite.value)
  if (!host) {
    siteError.value = t('addSiteInvalid')
    return
  }
  siteError.value = ''
  const granted =
    allSites.value || (await requestSite(host)) || (await hasSite(host))
  if (!granted) return
  await update((current) => withAlwaysOn(current, host, true))
  newSite.value = ''
  await refreshAccess()
}

const removeAlwaysOn = (host: string): Promise<void> =>
  update((current) => withAlwaysOn(current, host, false))

const changeShortcut = async (): Promise<void> => {
  const commands = browser.commands as typeof browser.commands & {
    openShortcutSettings?: () => Promise<void>
  }
  if (commands.openShortcutSettings) await commands.openShortcutSettings()
  else await browser.tabs.create({ url: 'chrome://extensions/shortcuts' })
}
</script>

<template>
  <div class="dw-options">
    <nav
      class="dw-options__nav"
      :aria-label="t('optionsNav')"
      @keydown.escape="closeMenu(true)"
    >
      <div class="dw-options__nav-bar">
        <span class="dw-options__brand">
          <DwMark :size="32" />
          <span>{{ t('extName') }}</span>
        </span>
        <button
          ref="menuButton"
          type="button"
          class="dw-options__menu-button"
          :aria-label="t('optionsMenu')"
          :aria-expanded="menuOpen"
          aria-controls="dw-nav-list"
          @click="menuOpen = !menuOpen"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <path v-if="menuOpen" d="M6 6l12 12M18 6 6 18" />
            <path v-else d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>
      <ul
        id="dw-nav-list"
        class="dw-options__nav-list"
        :class="{ 'dw-options__nav-list--open': menuOpen }"
      >
        <li v-for="section in sections" :key="section.id">
          <a
            class="dw-options__nav-link"
            :href="`#${section.id}`"
            @click="closeMenu()"
          >
            {{ section.label }}
          </a>
        </li>
      </ul>
    </nav>

    <main class="dw-options__main">
      <h1 class="dw-options__title">{{ t('optionsTitle') }}</h1>

      <template v-if="settings">
        <section
          id="subtitles"
          class="dw-card"
          aria-labelledby="dw-subtitles-title"
        >
          <h2 id="dw-subtitles-title" class="dw-card__title">
            {{ t('sectionSubtitles') }}
          </h2>
          <div class="dw-preview" role="img" :aria-label="t('previewLabel')">
            <div
              class="dw-preview__box"
              :class="{
                'dw-preview__box--top': settings.subtitles.position === 'top'
              }"
              :style="{
                background: `rgb(8 10 14 / ${settings.subtitles.background}%)`
              }"
            >
              <span
                v-if="settings.subtitles.show === 'both'"
                class="dw-preview__original"
              >
                {{ t('previewOriginal') }}
              </span>
              <span
                class="dw-preview__line"
                :class="`dw-preview__line--${settings.subtitles.size}`"
                :style="{ color: previewColor }"
              >
                {{ t('previewTranslation') }}
              </span>
            </div>
          </div>

          <div class="dw-grid">
            <div class="dw-field">
              <span id="dw-show-label">{{ t('subtitlesShow') }}</span>
              <DwSegmented
                :model-value="settings.subtitles.show"
                :options="showOptions"
                labelledby="dw-show-label"
                @update:model-value="setSubtitles('show', $event)"
              />
            </div>
            <div class="dw-field">
              <span id="dw-size-label">{{ t('subtitlesSize') }}</span>
              <DwSegmented
                :model-value="settings.subtitles.size"
                :options="sizeOptions"
                labelledby="dw-size-label"
                @update:model-value="setSubtitles('size', $event)"
              />
            </div>
            <label class="dw-field">
              <span class="dw-field__row">
                <span>{{ t('subtitlesBackground') }}</span>
                <span class="dw-muted"
                  >{{ settings.subtitles.background }}%</span
                >
              </span>
              <input
                class="dw-range"
                type="range"
                min="0"
                max="100"
                step="5"
                :value="settings.subtitles.background"
                @change="
                  setSubtitles(
                    'background',
                    Number(($event.target as HTMLInputElement).value)
                  )
                "
              />
            </label>
            <label class="dw-field">
              {{ t('subtitlesColor') }}
              <select
                class="dw-select"
                :value="settings.subtitles.color"
                @change="
                  setSubtitles(
                    'color',
                    ($event.target as HTMLSelectElement)
                      .value as SubtitleSettings['color']
                  )
                "
              >
                <option value="white">{{ t('colorWhite') }}</option>
                <option value="yellow">{{ t('colorYellow') }}</option>
                <option value="cyan">{{ t('colorCyan') }}</option>
              </select>
            </label>
            <label class="dw-field">
              {{ t('subtitlesPosition') }}
              <select
                class="dw-select"
                :value="settings.subtitles.position"
                @change="
                  setSubtitles(
                    'position',
                    ($event.target as HTMLSelectElement)
                      .value as SubtitleSettings['position']
                  )
                "
              >
                <option value="bottom">{{ t('positionBottom') }}</option>
                <option value="top">{{ t('positionTop') }}</option>
              </select>
            </label>
          </div>
          <div class="dw-field__row dw-spaced">
            <span id="dw-button-label">{{ t('floatingButton') }}</span>
            <DwSwitch
              :model-value="settings.floatingButton"
              labelledby="dw-button-label"
              @update:model-value="setField('floatingButton', $event)"
            />
          </div>
        </section>

        <section id="voice" class="dw-card" aria-labelledby="dw-voice-title">
          <h2 id="dw-voice-title" class="dw-card__title">
            {{ t('sectionVoice') }}
          </h2>
          <DwVoicePicker
            v-if="voiceLanguage"
            :language="voiceLanguage"
            :voice-id="settings.voices[voiceLanguage] ?? null"
            :label="
              t('voiceLabel', languageNameInText(voiceLanguage, uiLanguage))
            "
            testable
            @choose="setVoice"
          />
          <p v-else class="dw-muted dw-flush">
            {{ t('voiceNoTarget', targetLanguagesInText(uiLanguage)) }}
          </p>
          <label class="dw-field dw-field--narrow dw-spaced">
            <span class="dw-field__row">
              <span>{{ t('duckLevel') }}</span>
              <span class="dw-muted">{{ settings.duckLevel }}%</span>
            </span>
            <input
              class="dw-range"
              type="range"
              min="0"
              max="100"
              step="5"
              :value="settings.duckLevel"
              aria-describedby="dw-duck-hint"
              @change="
                setDuckLevel(Number(($event.target as HTMLInputElement).value))
              "
            />
            <span id="dw-duck-hint" class="dw-muted dw-small dw-hint">{{
              t('duckLevelHint')
            }}</span>
          </label>
          <p class="dw-muted dw-small dw-note">{{ t('voiceSpeedNote') }}</p>
        </section>

        <section
          id="translation"
          class="dw-card"
          aria-labelledby="dw-translation-title"
        >
          <h2 id="dw-translation-title" class="dw-card__title">
            {{ t('sectionTranslation') }}
          </h2>
          <label class="dw-field dw-field--narrow">
            {{ t('translateInto') }}
            <select
              class="dw-select"
              :value="settings.targetLanguage"
              @change="setTarget(($event.target as HTMLSelectElement).value)"
            >
              <option
                v-for="option in targetOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>
          <TranslationPairs />
        </section>

        <section id="sites" class="dw-card" aria-labelledby="dw-sites-title">
          <h2 id="dw-sites-title" class="dw-card__title">
            {{ t('sectionSites') }}
          </h2>
          <div class="dw-field__row">
            <p class="dw-muted dw-flush">
              {{ allSites ? t('sitesAll') : t('sitesSome') }}
            </p>
            <button
              v-if="allSites"
              type="button"
              class="dw-button"
              @click="revokeAll"
            >
              {{ t('removeAllSites') }}
            </button>
            <button
              v-else
              type="button"
              class="dw-button dw-button--primary"
              @click="allowAll"
            >
              {{ t('allowAllSites') }}
            </button>
          </div>

          <h3 class="dw-subtitle">{{ t('sitesAllowed') }}</h3>
          <ul class="dw-list">
            <li v-if="allowed.length === 0" class="dw-muted">
              {{ t('sitesEmpty') }}
            </li>
            <li v-for="host in allowed" :key="host">
              <code>{{ host }}</code>
              <button
                type="button"
                class="dw-button"
                :aria-label="t('removeSite', host)"
                @click="revokeSite(host)"
              >
                {{ t('remove') }}
              </button>
            </li>
          </ul>

          <h3 class="dw-subtitle">{{ t('sitesAlwaysOn') }}</h3>
          <p class="dw-muted dw-flush">{{ t('sitesAlwaysOnHint') }}</p>
          <ul class="dw-list">
            <li v-if="settings.alwaysOnSites.length === 0" class="dw-muted">
              {{ t('sitesEmpty') }}
            </li>
            <li v-for="host in settings.alwaysOnSites" :key="host">
              <code>{{ host }}</code>
              <button
                type="button"
                class="dw-button"
                :aria-label="t('removeSite', host)"
                @click="removeAlwaysOn(host)"
              >
                {{ t('remove') }}
              </button>
            </li>
            <li>
              <form class="dw-add" @submit.prevent="addAlwaysOn">
                <label class="dw-visually-hidden" for="dw-new-site">{{
                  t('addSiteLabel')
                }}</label>
                <input
                  id="dw-new-site"
                  v-model="newSite"
                  class="dw-input"
                  type="text"
                  inputmode="url"
                  autocomplete="off"
                  placeholder="videos.example.com"
                  :aria-invalid="siteError !== ''"
                  :aria-describedby="siteError ? 'dw-site-error' : undefined"
                />
                <button type="submit" class="dw-button">
                  {{ t('addSite') }}
                </button>
              </form>
              <p
                v-if="siteError"
                id="dw-site-error"
                class="dw-error"
                role="alert"
              >
                {{ siteError }}
              </p>
            </li>
          </ul>
        </section>

        <section
          id="appearance"
          class="dw-card"
          aria-labelledby="dw-appearance-title"
        >
          <h2 id="dw-appearance-title" class="dw-card__title">
            {{ t('sectionAppearance') }}
          </h2>
          <div class="dw-stack">
            <div class="dw-field dw-narrow">
              <span id="dw-theme-label">{{ t('theme') }}</span>
              <DwSegmented
                :model-value="settings.theme"
                :options="themeOptions"
                labelledby="dw-theme-label"
                @update:model-value="setTheme"
              />
            </div>
            <div class="dw-field__row">
              <span id="dw-announce-label" class="dw-stack-tight">
                <span>{{ t('announce') }}</span>
                <span class="dw-muted dw-small">{{ t('announceHint') }}</span>
              </span>
              <DwSwitch
                :model-value="settings.announce"
                labelledby="dw-announce-label"
                @update:model-value="setField('announce', $event)"
              />
            </div>
            <div class="dw-field__row">
              <span>{{ t('shortcutLabel') }}</span>
              <span class="dw-field__row">
                <kbd class="dw-kbd">{{ shortcut || t('shortcutNone') }}</kbd>
                <button type="button" class="dw-button" @click="changeShortcut">
                  {{ t('shortcutChange') }}
                </button>
              </span>
            </div>
          </div>
        </section>

        <section id="about" class="dw-card" aria-labelledby="dw-about-title">
          <h2 id="dw-about-title" class="dw-card__title">
            {{ t('sectionAbout') }}
          </h2>
          <p class="dw-muted">{{ t('aboutText') }}</p>
          <p class="dw-field__row dw-start">
            <a
              class="dw-link"
              href="https://scobjuan.github.io/dubwave/privacy/"
              target="_blank"
              rel="noopener"
            >
              {{ t('privacyLink') }}
            </a>
            <span class="dw-muted">{{ t('version', version) }}</span>
          </p>
        </section>
      </template>
    </main>
  </div>
</template>

<style scoped>
.dw-options {
  display: flex;
  flex-direction: column;
  gap: var(--dw-space-6);
  max-width: 74rem;
  margin: 0 auto;
  padding: var(--dw-space-6) var(--dw-space-4) var(--dw-space-12);
}

.dw-options__nav {
  display: grid;
  gap: var(--dw-space-3);
}

.dw-options__brand {
  display: flex;
  align-items: center;
  gap: var(--dw-space-3);
  font-family: var(--dw-font-display);
  font-size: var(--dw-font-size-title);
  font-weight: var(--dw-font-weight-bold);
}

.dw-options__nav-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dw-space-3);
}

.dw-options__menu-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--dw-size-target);
  height: var(--dw-size-target);
  padding: 0;
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-md);
  background: transparent;
  color: var(--dw-color-text);
  cursor: pointer;
}

.dw-options__menu-button svg {
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
  stroke-width: 2;
}

/* Narrow windows: the sections open from the menu button as a list above the content. */
.dw-options__nav-list {
  display: none;
  gap: 2px;
  margin: 0;
  padding: var(--dw-space-2);
  border: 1px solid var(--dw-color-border);
  border-radius: var(--dw-radius-lg);
  background: var(--dw-color-surface);
  list-style: none;
}

.dw-options__nav-list--open {
  display: grid;
}

.dw-options__nav-link {
  display: flex;
  align-items: center;
  min-height: 2.5rem;
  padding: 0 var(--dw-space-3);
  border-radius: var(--dw-radius-md);
  color: var(--dw-color-text-muted);
  font-weight: var(--dw-font-weight-medium);
  text-decoration: none;
}

.dw-options__nav-link:hover {
  background: var(--dw-color-surface-raised);
  color: var(--dw-color-text);
}

.dw-options__main {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--dw-space-6);
  min-width: 0;
}

/* Wide windows: a sticky side navigation next to the content. */
@media (width >= 64rem) {
  .dw-options {
    flex-direction: row;
    align-items: flex-start;
    gap: var(--dw-space-8);
    padding-top: var(--dw-space-8);
  }

  .dw-options__nav {
    position: sticky;
    top: var(--dw-space-8);
    flex: 0 0 14rem;
  }

  .dw-options__menu-button {
    display: none;
  }

  .dw-options__nav-list {
    display: grid;
    padding: 0;
    border: 0;
    background: none;
  }
}

.dw-options__title {
  margin: 0;
  font-family: var(--dw-font-display);
  font-size: var(--dw-font-size-display);
  font-weight: var(--dw-font-weight-semibold);
  line-height: var(--dw-line-height-tight);
  letter-spacing: -0.01em;
}

.dw-card {
  padding: clamp(var(--dw-space-4), 4vw, var(--dw-space-6));
  border: 1px solid var(--dw-color-border);
  border-radius: var(--dw-radius-lg);
  background: var(--dw-color-surface);
  scroll-margin-top: var(--dw-space-8);
}

.dw-card__title {
  margin: 0 0 var(--dw-space-4);
  font-family: var(--dw-font-display);
  font-size: var(--dw-font-size-title);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-subtitle {
  margin: var(--dw-space-6) 0 var(--dw-space-2);
  font-size: var(--dw-font-size-body);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
  gap: var(--dw-space-6);
}

.dw-stack {
  display: grid;
  gap: var(--dw-space-4);
}

.dw-stack-tight {
  display: grid;
  gap: 2px;
}

.dw-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--dw-space-1);
  font-size: var(--dw-font-size-label);
  font-weight: var(--dw-font-weight-medium);
}

.dw-field--narrow {
  max-width: 20rem;
}

.dw-field__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--dw-space-3);
}

.dw-start {
  justify-content: flex-start;
}

.dw-spaced {
  margin-top: var(--dw-space-6);
}

.dw-narrow {
  max-width: 24rem;
}

.dw-flush {
  margin: 0;
}

.dw-hint {
  font-weight: var(--dw-font-weight-regular);
}

.dw-note {
  margin: var(--dw-space-4) 0 0;
}

.dw-muted {
  color: var(--dw-color-text-muted);
}

.dw-small {
  font-size: var(--dw-font-size-caption);
}

.dw-preview {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  height: 12.5rem;
  margin-bottom: var(--dw-space-6);
  padding: var(--dw-space-6);
  box-sizing: border-box;
  border-radius: 12px;
  background: #2b3a4f;
  font-family: system-ui, sans-serif;
  text-align: center;
}

.dw-preview__box {
  display: grid;
  justify-items: center;
  gap: var(--dw-space-1);
  padding: var(--dw-space-2) var(--dw-space-4);
  border-radius: 10px;
}

.dw-preview__box--top {
  margin-bottom: auto;
}

.dw-preview__original {
  color: var(--dw-overlay-text-original);
  font-size: 0.95rem;
}

.dw-preview__line {
  font-weight: var(--dw-font-weight-semibold);
}

.dw-preview__line--s {
  font-size: 1.1rem;
}

.dw-preview__line--m {
  font-size: 1.4rem;
}

.dw-preview__line--l {
  font-size: 1.75rem;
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
  cursor: pointer;
}

.dw-button--primary {
  border-color: var(--dw-color-accent);
  background: var(--dw-color-accent);
  color: var(--dw-color-on-accent);
}

.dw-select,
.dw-input {
  min-height: 2.5rem;
  padding: 0 var(--dw-space-3);
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-md);
  background: var(--dw-color-surface);
  color: var(--dw-color-text);
  font: inherit;
  font-size: var(--dw-font-size-body);
  font-weight: var(--dw-font-weight-regular);
}

.dw-range {
  width: 100%;
  min-height: 1.5rem;
  accent-color: var(--dw-color-accent);
}

.dw-list {
  margin: var(--dw-space-2) 0 0;
  padding: 0;
  border: 1px solid var(--dw-color-border);
  border-radius: 12px;
  list-style: none;
}

.dw-list > li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--dw-space-3);
  padding: var(--dw-space-2) var(--dw-space-4);
}

.dw-list > li + li {
  border-top: 1px solid var(--dw-color-border);
}

.dw-add {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  gap: var(--dw-space-2);
  min-width: 0;
}

.dw-add .dw-input {
  flex: 1 1 10rem;
  width: 100%;
  min-width: 0;
}

.dw-error {
  flex-basis: 100%;
  margin: 0;
  color: var(--dw-color-danger);
  font-size: var(--dw-font-size-caption);
}

.dw-kbd {
  padding: 0.125rem 0.375rem;
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-sm);
  font-family: var(--dw-font-mono);
  font-size: var(--dw-font-size-caption);
}

.dw-link {
  color: var(--dw-color-accent-text);
  font-weight: var(--dw-font-weight-semibold);
}

.dw-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
