import { describe, expect, it } from 'vitest'

import { hostOf, isValidHost, parseSiteInput, siteOrigin } from '@/shared/sites'

describe('sites', () => {
  it('accepts plain host names only', () => {
    expect(isValidHost('videos.example.com')).toBe(true)
    expect(isValidHost('localhost')).toBe(true)
    expect(isValidHost('Videos.example.com')).toBe(false)
    expect(isValidHost('example.com/path')).toBe(false)
    expect(isValidHost('-bad.example')).toBe(false)
    expect(isValidHost('')).toBe(false)
  })

  it('reads the host of web pages and rejects other schemes', () => {
    expect(hostOf('https://Videos.Example.com/watch?v=1')).toBe(
      'videos.example.com'
    )
    expect(hostOf('http://127.0.0.1:4310/index.html')).toBe('127.0.0.1')
    expect(hostOf('chrome://extensions')).toBeNull()
    expect(hostOf('about:blank')).toBeNull()
    expect(hostOf('not a url')).toBeNull()
    expect(hostOf(undefined)).toBeNull()
  })

  it('normalizes what a user types as a site', () => {
    expect(parseSiteInput('  Videos.Example.com ')).toBe('videos.example.com')
    expect(parseSiteInput('https://learn.example.org/course/1')).toBe(
      'learn.example.org'
    )
    expect(parseSiteInput('ftp://files.example.com')).toBeNull()
    expect(parseSiteInput('not a site!')).toBeNull()
    expect(parseSiteInput('   ')).toBeNull()
  })

  it('builds the permission pattern of a site', () => {
    expect(siteOrigin('videos.example.com')).toBe('*://videos.example.com/*')
  })
})
