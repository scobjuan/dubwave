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
  let registered: { id: string; matches?: string[]; world?: string }[]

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

  it('leaves out the model bucket, which Chromium reports as its whole host', async () => {
    origins = [
      'https://storage.googleapis.com/*',
      'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/*',
      '*://storage.googleapis.com/*'
    ]
    // Only a site the user added (always `*://host/*`) stays.
    expect(await grantedOrigins()).toEqual(['*://storage.googleapis.com/*'])
    origins = ['https://storage.googleapis.com/*']
    await syncContentScripts()
    expect(registered).toEqual([])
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
    expect(registered.map((script) => script.id)).toEqual([
      'dubwave-page-youtube',
      'dubwave-page-udemy',
      CONTENT_SCRIPT_ID
    ])
    expect(registered.at(-1)?.matches).toEqual(['<all_urls>'])
  })

  it('registers the YouTube page script in the page world for granted YouTube sites', async () => {
    origins = ['https://www.youtube.com/*', '*://videos.example.com/*']
    await syncContentScripts()
    expect(registered[0]).toEqual(
      expect.objectContaining({
        id: 'dubwave-page-youtube',
        matches: ['https://www.youtube.com/*'],
        js: ['/content-scripts/youtube-page.js'],
        world: 'MAIN',
        runAt: 'document_start',
        allFrames: true
      })
    )
    expect(registered[1]?.id).toBe(CONTENT_SCRIPT_ID)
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
    expect(fakeBrowser.scripting.unregisterContentScripts).toHaveBeenCalledWith(
      {
        ids: ['dubwave-page-youtube', 'dubwave-page-udemy', CONTENT_SCRIPT_ID]
      }
    )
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
