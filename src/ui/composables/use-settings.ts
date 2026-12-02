import { onScopeDispose, type Ref, ref } from 'vue'

import {
  loadSettings,
  saveSettings,
  type Settings,
  watchSettings
} from '@/shared/settings'
import { applyTheme } from '@/ui/theme'

/** Reactive settings of an extension page. */
export interface UseSettings {
  /** Null until loaded. */
  settings: Ref<Settings | null>
  /** Saves new settings built from the current ones. */
  update: (change: (current: Settings) => Settings) => Promise<void>
  /** Resolves once the first load is done. */
  ready: Promise<void>
}

/**
 * Loads the settings, keeps them in sync with other contexts and applies the theme to the page.
 * @param doc - page document whose theme follows the settings
 * @returns reactive settings and an update function
 */
export function useSettings(doc: Document = document): UseSettings {
  const settings = ref<Settings | null>(null)
  const set = (value: Settings): void => {
    settings.value = value
    applyTheme(doc, value.theme)
  }
  const stop = watchSettings(set)
  onScopeDispose(stop)
  const ready = loadSettings().then(set)
  const update = async (
    change: (current: Settings) => Settings
  ): Promise<void> => {
    await ready
    if (settings.value) set(await saveSettings(change(settings.value)))
  }
  return { settings, update, ready }
}
