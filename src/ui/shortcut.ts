import { browser } from 'wxt/browser'

import { TOGGLE_COMMAND } from '@/background/commands'

/**
 * The keyboard shortcut that turns Dubwave on or off, as the browser writes it.
 * @returns the keys, or an empty string when none is set
 */
export async function toggleShortcut(): Promise<string> {
  const commands = await browser.commands.getAll()
  return (
    commands.find((command) => command.name === TOGGLE_COMMAND)?.shortcut ?? ''
  )
}
