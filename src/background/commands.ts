import { toggleTab } from '@/shared/tab-control'

/** Name of the keyboard command declared in the manifest (wxt.config.ts). */
export const TOGGLE_COMMAND = 'toggle-dubwave'

/**
 * Handles a keyboard command (ADR 0010). The shortcut grants `activeTab`, so it works on the
 * current tab even without site access.
 * @param command - command name
 * @param tab - tab where the shortcut was pressed
 * @param tab.id - its id
 * @returns a promise that settles when the command is done
 */
export async function handleCommand(
  command: string,
  tab: { id?: number | undefined } | undefined
): Promise<void> {
  if (command !== TOGGLE_COMMAND || tab?.id === undefined) return
  await toggleTab(tab.id)
}
