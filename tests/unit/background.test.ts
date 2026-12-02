import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { handleCommand, TOGGLE_COMMAND } from '@/background/commands'
import {
  CONTENT_SCRIPT_ID,
  grantedOrigins,
  syncContentScripts
} from '@/background/registration'
import * as tabControl from '@/shared/tab-control'

describe('content script registration', () => {
  let origins: string[]
  let registered: { id: string; matches?: string[] }[]

  beforeEach(() => {
    origins = []
    registered = []
    vi.spyOn(fakeBrowser.permissions, 'getAll').mockImplementation(
      async () => ({ origins, permissions: [] })
    )
    vi.spyOn(
      fakeBrowser.scripting,
      'getRegisteredContentScripts'
    ).mockImplementation(async () => registered)
    vi.spyOn(
      fakeBrowser.scripting,
      'unregisterContentScripts'
    ).mockImplementation(async () => {
      registered = []
    })
    vi.spyOn(
      fakeBrowser.scripting,
      'registerContentScripts'
    ).mockImplementation((async (scripts: typeof registered) => {
      registered.push(...scripts)
    }) as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps only site patterns from the granted permissions', async () => {
    origins = [
      '<all_urls>',
      '*://videos.example.com/*',
      'https://learn.example.org/*',
      'file:///*',
      'https://x.example/path/*'
    ]
    expect(await grantedOrigins()).toEqual([
      '<all_urls>',
      '*://videos.example.com/*',
      'https://learn.example.org/*'
    ])
  })

  it('registers the script for exactly the granted sites, in all frames', async () => {
    origins = ['*://videos.example.com/*']
    await syncContentScripts()
    expect(registered).toEqual([
      expect.objectContaining({
        id: CONTENT_SCRIPT_ID,
        matches: ['*://videos.example.com/*'],
        js: [tabControl.CONTENT_SCRIPT_FILE],
        allFrames: true
      })
    ])
    origins = ['<all_urls>']
    await syncContentScripts()
    expect(registered).toHaveLength(1)
    expect(registered[0]?.matches).toEqual(['<all_urls>'])
  })

  it('removes the script when no site is granted and survives a failed sync', async () => {
    origins = ['<all_urls>']
    await syncContentScripts()
    origins = []
    await syncContentScripts()
    expect(registered).toEqual([])
    vi.mocked(fakeBrowser.permissions.getAll).mockRejectedValueOnce(
      new Error('busy')
    )
    await expect(syncContentScripts()).rejects.toThrow('busy')
    origins = ['*://videos.example.com/*']
    await syncContentScripts()
    expect(registered).toHaveLength(1)
  })
})

describe('keyboard command', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('toggles the tab where the shortcut was pressed', async () => {
    const toggle = vi
      .spyOn(tabControl, 'toggleTab')
      .mockResolvedValue({ injected: true, videos: 1, active: true })
    await handleCommand(TOGGLE_COMMAND, { id: 3 })
    expect(toggle).toHaveBeenCalledWith(3)
    await handleCommand('other', { id: 3 })
    await handleCommand(TOGGLE_COMMAND, undefined)
    await handleCommand(TOGGLE_COMMAND, {})
    expect(toggle).toHaveBeenCalledOnce()
  })
})
