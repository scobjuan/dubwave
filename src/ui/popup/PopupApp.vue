<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { type Browser, browser } from 'wxt/browser'

import { TOGGLE_COMMAND } from '@/background/commands'
import { isFrameChanged, type TabStatus } from '@/shared/frame-api'
import { t } from '@/shared/i18n'
import {
  isTargetLanguage,
  languageNameInText,
  resolveTarget
} from '@/shared/languages'
import {
  type DubMode,
  isAlwaysOn,
  withAlwaysOn,
  withVoice
} from '@/shared/settings'
import { hostOf } from '@/shared/sites'
import {
  ensureInjected,
  readTabStatus,
  setTabActive
} from '@/shared/tab-control'
import DwMark from '@/ui/components/DwMark.vue'
import DwSegmented from '@/ui/components/DwSegmented.vue'
import DwSwitch from '@/ui/components/DwSwitch.vue'
import DwVoicePicker from '@/ui/components/DwVoicePicker.vue'
import { useSettings } from '@/ui/composables/use-settings'
import {
  hasAllSites,
  hasSite,
  requestAllSites,
  requestSite
} from '@/ui/site-access'

const { settings, update } = useSettings()
const loaded = ref(false)
const tabId = ref<number | null>(null)
const host = ref<string | null>(null)
const status = ref<TabStatus>({ injected: false, videos: 0, active: false })
const access = ref(false)
const shortcut = ref('')

const uiLanguage = browser.i18n.getUILanguage()

const modeOptions = computed(() => [
  { value: 'subtitles' as const, label: t('modeSubtitles') },
  { value: 'dub' as const, label: t('modeDub') },
  { value: 'both' as const, label: t('modeBoth') }
])

const setDuckLevel = (duckLevel: number): Promise<void> =>
  update((current) => ({ ...current, duckLevel }))

const setMode = (mode: DubMode): Promise<void> =>
  update((current) => ({ ...current, mode }))

// The voice of the language Dubwave translates into (Settings keeps one per language).
const voiceLanguage = computed(() => {
  const tag = settings.value
    ? resolveTarget(settings.value.targetLanguage, uiLanguage)
    : null
  return isTargetLanguage(tag) ? tag : null
})

const voiceLabel = computed(() =>
  t('voiceLabel', languageNameInText(voiceLanguage.value ?? '', uiLanguage))
)

const setVoice = (id: string): Promise<void> =>
  update((current) =>
    voiceLanguage.value ? withVoice(current, voiceLanguage.value, id) : current
  )

const alwaysOn = computed(() =>
  settings.value ? isAlwaysOn(settings.value, host.value) : false
)

const statusDetail = computed(() => {
  if (!status.value.injected) return t('popupNotInjected')
  if (status.value.videos === 0) return t('popupNoVideo')
  return t('popupVideos', String(status.value.videos))
})

// Follow changes made while the popup is open (floating button, shortcut, always-on rule).
const onMessage = (
  message: unknown,
  sender: Browser.runtime.MessageSender
): void => {
  if (!isFrameChanged(message) || tabId.value === null) return
  if (sender.tab?.id !== tabId.value) return
  void readTabStatus(tabId.value).then((next) => {
    status.value = next
  })
}

onUnmounted(() => {
  browser.runtime.onMessage.removeListener(onMessage)
})

onMounted(async () => {
  browser.runtime.onMessage.addListener(onMessage)
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
  host.value = hostOf(tab?.url)
  const commands = await browser.commands.getAll()
  shortcut.value =
    commands.find((command) => command.name === TOGGLE_COMMAND)?.shortcut ?? ''
  if (tab?.id !== undefined && host.value) {
    tabId.value = tab.id
    const [injected, granted, all] = await Promise.all([
      ensureInjected(tab.id),
      hasSite(host.value),
      hasAllSites()
    ])
    status.value = injected
    access.value = granted || all
  }
  loaded.value = true
})

const setActive = async (active: boolean): Promise<void> => {
  if (tabId.value === null) return
  status.value = await setTabActive(tabId.value, active)
}

// Permission requests run first in the click handler: browsers require a user gesture.
const allowSite = async (): Promise<void> => {
  if (host.value) access.value = await requestSite(host.value)
}

const allowAll = async (): Promise<void> => {
  access.value = await requestAllSites()
}

const setAlwaysOn = async (on: boolean): Promise<void> => {
  const site = host.value
  if (!site) return
  if (on && !access.value) {
    access.value = await requestSite(site)
    if (!access.value) return
  }
  await update((current) => withAlwaysOn(current, site, on))
  if (on && !status.value.active) await setActive(true)
}

const openSettings = (): Promise<void> => browser.runtime.openOptionsPage()
</script>

<template>
  <main class="dw-popup">
    <header class="dw-popup__header">
      <span class="dw-popup__brand">
        <DwMark :size="28" />
        <h1 class="dw-popup__title">{{ t('extName') }}</h1>
      </span>
      <DwSwitch
        v-if="host && status.injected"
        :model-value="status.active"
        :label="t('popupTabSwitch')"
        @update:model-value="setActive"
      />
    </header>

    <div v-if="loaded" class="dw-popup__body">
      <p v-if="!host" class="dw-popup__muted">{{ t('popupUnsupported') }}</p>
      <template v-else>
        <div class="dw-popup__status" role="status">
          <span
            class="dw-popup__dot"
            :class="{ 'dw-popup__dot--on': status.active }"
            aria-hidden="true"
          ></span>
          <span class="dw-popup__status-text">
            <strong>{{
              status.active ? t('popupStatusOn') : t('popupStatusOff')
            }}</strong>
            <span class="dw-popup__small dw-popup__muted">{{
              statusDetail
            }}</span>
          </span>
        </div>

        <section
          v-if="!access"
          class="dw-popup__card"
          aria-labelledby="dw-access-title"
        >
          <h2 id="dw-access-title" class="dw-popup__card-title">
            {{ t('popupAccessTitle', host) }}
          </h2>
          <p class="dw-popup__small dw-popup__muted">
            {{ t('popupAccessText') }}
          </p>
          <div class="dw-popup__actions">
            <button
              type="button"
              class="dw-popup__button dw-popup__button--primary"
              @click="allowSite"
            >
              {{ t('popupAllowSite') }}
            </button>
            <button type="button" class="dw-popup__button" @click="allowAll">
              {{ t('popupAllowAll') }}
            </button>
          </div>
        </section>

        <template v-if="settings">
          <div class="dw-popup__field">
            <span id="dw-mode-label" class="dw-popup__label">{{
              t('mode')
            }}</span>
            <DwSegmented
              :model-value="settings.mode"
              :options="modeOptions"
              labelledby="dw-mode-label"
              @update:model-value="setMode"
            />
          </div>
          <DwVoicePicker
            v-if="voiceLanguage && settings.mode !== 'subtitles'"
            :language="voiceLanguage"
            :voice-id="settings.voices[voiceLanguage] ?? null"
            :label="voiceLabel"
            @choose="setVoice"
          />
          <label v-if="settings.mode !== 'subtitles'" class="dw-popup__field">
            <span class="dw-popup__row">
              <span class="dw-popup__label">{{ t('duckLevel') }}</span>
              <span class="dw-popup__muted">{{ settings.duckLevel }}%</span>
            </span>
            <input
              class="dw-popup__range"
              type="range"
              min="0"
              max="100"
              step="5"
              :value="settings.duckLevel"
              @change="
                setDuckLevel(Number(($event.target as HTMLInputElement).value))
              "
            />
          </label>
        </template>

        <div class="dw-popup__row">
          <span id="dw-always-label" class="dw-popup__status-text">
            <span class="dw-popup__label">{{ t('popupAlwaysOn') }}</span>
            <span class="dw-popup__small dw-popup__muted">{{
              t('popupAlwaysOnHint')
            }}</span>
          </span>
          <DwSwitch
            :model-value="alwaysOn"
            labelledby="dw-always-label"
            @update:model-value="setAlwaysOn"
          />
        </div>
      </template>
    </div>

    <footer class="dw-popup__footer">
      <span>{{ t('popupPrivacy') }}</span>
      <span class="dw-popup__footer-end">
        <kbd v-if="shortcut" class="dw-popup__kbd">{{ shortcut }}</kbd>
        <button type="button" class="dw-popup__link" @click="openSettings">
          {{ t('openSettings') }}
        </button>
      </span>
    </footer>
  </main>
</template>

<style scoped>
.dw-popup {
  display: flex;
  flex-direction: column;
  width: 22.5rem;
  font-size: 0.875rem;
}

.dw-popup__header,
.dw-popup__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dw-space-3);
  padding: var(--dw-space-4);
}

.dw-popup__header {
  border-bottom: 1px solid var(--dw-color-border);
}

.dw-popup__brand,
.dw-popup__footer-end {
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

.dw-popup__body {
  display: grid;
  gap: var(--dw-space-4);
  padding: var(--dw-space-4);
}

.dw-popup__status,
.dw-popup__card {
  padding: var(--dw-space-3);
  border: 1px solid var(--dw-color-border);
  border-radius: var(--dw-radius-md);
  background: var(--dw-color-surface);
}

.dw-popup__status {
  display: flex;
  align-items: center;
  gap: var(--dw-space-3);
}

.dw-popup__card {
  display: grid;
  gap: var(--dw-space-2);
}

.dw-popup__card-title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: var(--dw-font-weight-semibold);
  overflow-wrap: anywhere;
}

.dw-popup__card p {
  margin: 0;
}

.dw-popup__dot {
  width: 0.625rem;
  height: 0.625rem;
  flex-shrink: 0;
  border-radius: var(--dw-radius-pill);
  background: var(--dw-color-text-muted);
}

.dw-popup__dot--on {
  background: var(--dw-color-accent);
}

.dw-popup__status-text {
  display: grid;
  gap: 2px;
}

.dw-popup__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dw-space-3);
}

.dw-popup__field {
  display: grid;
  gap: var(--dw-space-1);
}

.dw-popup__range {
  width: 100%;
  accent-color: var(--dw-color-accent);
}

.dw-popup__label {
  font-weight: var(--dw-font-weight-medium);
}

.dw-popup__small {
  font-size: var(--dw-font-size-caption);
}

.dw-popup__muted {
  color: var(--dw-color-text-muted);
}

.dw-popup__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dw-space-2);
}

.dw-popup__button {
  min-height: var(--dw-size-target);
  padding: 0 var(--dw-space-3);
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-md);
  background: transparent;
  color: var(--dw-color-text);
  font: inherit;
  font-weight: var(--dw-font-weight-semibold);
  cursor: pointer;
}

.dw-popup__button--primary {
  border-color: var(--dw-color-accent);
  background: var(--dw-color-accent);
  color: var(--dw-color-on-accent);
}

.dw-popup__footer {
  padding-block: var(--dw-space-2);
  border-top: 1px solid var(--dw-color-border);
  color: var(--dw-color-text-muted);
  font-size: var(--dw-font-size-caption);
}

.dw-popup__kbd {
  padding: 0.125rem 0.375rem;
  border: 1px solid var(--dw-color-control-border);
  border-radius: var(--dw-radius-sm);
  font-family: var(--dw-font-mono);
}

.dw-popup__link {
  min-height: var(--dw-size-target);
  padding: 0;
  border: 0;
  background: none;
  color: var(--dw-color-accent-text);
  font: inherit;
  font-weight: var(--dw-font-weight-semibold);
  text-decoration: underline;
  cursor: pointer;
}
</style>
