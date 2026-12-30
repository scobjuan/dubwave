import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi
} from 'vitest'

import {
  type CardActions,
  DownloadCard,
  NOTICE_MS,
  READY_MS
} from '@/overlay/download-card'

import { mockI18n } from './support/i18n'

describe('DownloadCard', () => {
  let actions: { [K in keyof CardActions]: Mock<() => void> }
  let card: DownloadCard
  let opener: HTMLButtonElement

  const q = (selector: string): HTMLElement => {
    const found = card.element.querySelector<HTMLElement>(selector)
    if (!found) throw new Error(`missing ${selector}`)
    return found
  }
  const buttons = () => [
    ...card.element.querySelectorAll<HTMLButtonElement>('button')
  ]
  const visibleButtons = () =>
    buttons()
      .filter((button) => !button.hidden)
      .map((button) => button.textContent)

  beforeEach(() => {
    mockI18n('en')
    actions = {
      onDownload: vi.fn<() => void>(),
      onDismiss: vi.fn<() => void>(),
      onRetry: vi.fn<() => void>(),
      onCancel: vi.fn<() => void>()
    }
    opener = document.createElement('button')
    card = new DownloadCard(document, actions, opener)
    document.body.append(opener, card.element, card.live)
  })

  afterEach(() => {
    card.destroy()
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('starts hidden and asks before downloading', () => {
    expect(card.element.hidden).toBe(true)
    expect(card.element.getAttribute('role')).toBe('group')
    card.show({ kind: 'ask', from: 'Spanish', to: 'English' })
    expect(card.element.hidden).toBe(false)
    expect(q('.dw-dl__title').textContent).toBe(
      'Spanish → English needs a one-time download'
    )
    expect(q('.dw-dl__progress').hidden).toBe(true)
    expect(visibleButtons()).toEqual(['Download', 'Not now'])
    buttons()[0]?.click()
    buttons()[1]?.click()
    expect(actions.onDownload).toHaveBeenCalledOnce()
    expect(actions.onDismiss).toHaveBeenCalledOnce()
    expect(actions.onRetry).not.toHaveBeenCalled()
  })

  it('keeps its clicks away from the page', () => {
    const onPage = vi.fn()
    document.body.addEventListener('click', onPage)
    card.show({ kind: 'ask', from: 'Spanish', to: 'English' })
    buttons()[0]?.click()
    expect(onPage).not.toHaveBeenCalled()
  })

  it('shows progress and announces it every 25%', () => {
    const show = (fraction: number) => {
      card.show({
        kind: 'downloading',
        from: 'Spanish',
        to: 'English',
        fraction
      })
    }
    show(0.1)
    expect(q('.dw-dl__title').textContent).toBe('Downloading Spanish → English')
    expect(q('.dw-dl__progress').getAttribute('aria-valuenow')).toBe('10')
    expect(q('.dw-dl__bar').style.width).toBe('10%')
    // The browser's own model downloads in a Dubwave window, which Cancel closes (ADR 0034).
    expect(visibleButtons()).toEqual(['Cancel'])
    expect(card.live.textContent).toBe('')
    show(0.3)
    expect(card.live.textContent).toBe('Download 25% complete')
    show(0.4)
    expect(card.live.textContent).toBe('Download 25% complete')
    show(1.5)
    expect(q('.dw-dl__progress').getAttribute('aria-valuenow')).toBe('100')
    expect(card.live.textContent).toBe('Download 100% complete')
    // The primary button does nothing while a download runs.
    buttons()[0]?.click()
    expect(actions.onDownload).not.toHaveBeenCalled()
  })

  it('shows the size of a local model, its megabytes, Cancel and the check', () => {
    card.show({ kind: 'ask', from: 'Spanish', to: 'English', size: '24' })
    expect(q('.dw-dl__text').textContent).toBe(
      '24 MB, kept on this device for next time.'
    )
    card.show({
      kind: 'downloading',
      from: 'Spanish',
      to: 'English',
      fraction: 0.62,
      sizes: { loaded: '16.1', total: '24' }
    })
    expect(q('.dw-dl__progress').getAttribute('aria-valuenow')).toBe('62')
    expect(card.element.querySelectorAll('.dw-dl__text')[1]?.textContent).toBe(
      '16.1 of 24 MB'
    )
    expect(visibleButtons()).toEqual(['Cancel'])
    buttons()[1]?.click()
    expect(actions.onCancel).toHaveBeenCalledOnce()
    expect(actions.onDismiss).not.toHaveBeenCalled()

    card.show({ kind: 'checking' })
    const progress = q('.dw-dl__progress')
    expect(q('.dw-dl__title').textContent).toBe('Checking the model')
    expect(q('.dw-dl__text').textContent).toBe(
      'Making sure the file is complete and unchanged.'
    )
    expect(progress.hidden).toBe(false)
    expect(progress.classList.contains('dw-dl__progress--checking')).toBe(true)
    expect(progress.getAttribute('aria-hidden')).toBe('true')
    expect(q('.dw-dl__bar').style.width).toBe('')
    expect(visibleButtons()).toEqual([])
    expect(card.live.textContent).toBe('Checking the model')

    card.show({
      kind: 'downloading',
      from: 'Spanish',
      to: 'English',
      fraction: 0.1
    })
    expect(progress.hasAttribute('aria-hidden')).toBe(false)
    expect(progress.classList.contains('dw-dl__progress--checking')).toBe(false)
    expect(q('.dw-dl__bar').style.width).toBe('10%')
  })

  it('sweeps while nothing has arrived, so a slow start does not look frozen', () => {
    card.show({
      kind: 'downloading',
      from: 'English',
      to: 'Spanish',
      fraction: 0
    })
    const progress = q('.dw-dl__progress')
    expect(progress.classList.contains('dw-dl__progress--checking')).toBe(true)
    expect(progress.hasAttribute('aria-hidden')).toBe(false)
    expect(progress.getAttribute('aria-valuenow')).toBe('0')
    expect(q('.dw-dl__bar').style.width).toBe('')
    expect(q('.dw-dl__text').textContent).toBe(
      'Starting the download. This can take a minute.'
    )
  })

  it('says to continue in the Dubwave window while it waits for its click', () => {
    card.show({ kind: 'waiting', from: 'English', to: 'Spanish' })
    const progress = q('.dw-dl__progress')
    expect(q('.dw-dl__title').textContent).toBe(
      'Continue in the Dubwave window'
    )
    expect(q('.dw-dl__text').textContent).toBe(
      'Choose Download in the small window that opened.'
    )
    expect(progress.hidden).toBe(false)
    expect(progress.classList.contains('dw-dl__progress--checking')).toBe(true)
    expect(progress.getAttribute('aria-hidden')).toBe('true')
    expect(card.live.textContent).toBe('Continue in the Dubwave window')
    expect(visibleButtons()).toEqual(['Cancel'])
    buttons()[1]?.click()
    expect(actions.onCancel).toHaveBeenCalledOnce()
  })

  it('says it is ready and closes by itself', () => {
    vi.useFakeTimers()
    card.show({ kind: 'ready' })
    expect(q('.dw-dl__title').textContent).toBe('Ready. Translating now.')
    expect(card.live.textContent).toBe('Ready. Translating now.')
    vi.advanceTimersByTime(READY_MS)
    expect(card.current).toEqual({ kind: 'hidden' })
    expect(card.element.hidden).toBe(true)
  })

  it('announces the question, and a second failure too', () => {
    card.show({ kind: 'ask', from: 'Spanish', to: 'English' })
    expect(card.live.textContent).toBe(
      'Spanish → English needs a one-time download'
    )
    card.show({ kind: 'failed' })
    card.show({
      kind: 'downloading',
      from: 'Spanish',
      to: 'English',
      fraction: 0
    })
    expect(card.live.textContent).toBe('')
    card.show({ kind: 'failed' })
    expect(card.live.textContent).toBe('Download failed')
    card.show({ kind: 'hidden' })
    expect(card.live.textContent).toBe('')
  })

  it('keeps its live region outside the card, which starts hidden', () => {
    expect(card.element.contains(card.live)).toBe(false)
    expect(card.live.getAttribute('aria-live')).toBe('polite')
  })

  it('keeps the keyboard focus when the focused button goes away', () => {
    vi.useFakeTimers()
    card.show({ kind: 'ask', from: 'Spanish', to: 'English' })
    buttons()[0]?.focus()
    card.show({ kind: 'checking' })
    expect(document.activeElement).toBe(card.element)
    card.show({ kind: 'ready' })
    vi.advanceTimersByTime(READY_MS)
    expect(card.element.hidden).toBe(true)
    expect(document.activeElement).toBe(opener)
  })

  it('does not take the focus when it was elsewhere', () => {
    const other = document.createElement('button')
    document.body.append(other)
    other.focus()
    card.show({ kind: 'ask', from: 'Spanish', to: 'English' })
    card.show({ kind: 'checking' })
    card.show({ kind: 'hidden' })
    expect(document.activeElement).toBe(other)
  })

  it('keeps a notice open while the pointer or the focus is on it', () => {
    vi.useFakeTimers()
    card.show({ kind: 'notice', notice: 'unknown' })
    card.element.dispatchEvent(new Event('pointerenter'))
    vi.advanceTimersByTime(NOTICE_MS * 2)
    expect(card.element.hidden).toBe(false)
    buttons()[1]?.focus()
    card.element.dispatchEvent(new Event('pointerleave'))
    vi.advanceTimersByTime(NOTICE_MS * 2)
    expect(card.element.hidden).toBe(false)
    buttons()[1]?.blur()
    vi.advanceTimersByTime(NOTICE_MS)
    expect(card.element.hidden).toBe(true)
  })

  it('offers to try again after a failure', () => {
    card.show({ kind: 'failed' })
    expect(card.element.classList.contains('dw-dl--failed')).toBe(true)
    expect(q('.dw-dl__title').textContent).toBe('Download failed')
    expect(q('.dw-dl__text').textContent).toContain('Check your connection')
    expect(visibleButtons()).toEqual(['Try again', 'Not now'])
    buttons()[0]?.click()
    expect(actions.onRetry).toHaveBeenCalledOnce()
  })

  it('is translated', () => {
    mockI18n('es')
    card.show({ kind: 'ask', from: 'Inglés', to: 'Español' })
    expect(q('.dw-dl__title').textContent).toBe(
      'Inglés → Español necesita una descarga única'
    )
    expect(visibleButtons()).toEqual(['Descargar', 'Ahora no'])
    card.show({ kind: 'ask', from: 'Inglés', to: 'Español', size: '24' })
    expect(q('.dw-dl__text').textContent).toBe(
      '24 MB, se guarda en este dispositivo para la próxima vez.'
    )
    card.show({
      kind: 'downloading',
      from: 'Inglés',
      to: 'Español',
      fraction: 0.5,
      sizes: { loaded: '12,0', total: '24' }
    })
    expect(visibleButtons()).toEqual(['Cancelar'])
    card.show({ kind: 'checking' })
    expect(q('.dw-dl__title').textContent).toBe('Verificando el modelo')
  })

  it('shows the notices of the approved design and closes them', () => {
    vi.useFakeTimers()
    card.show({
      kind: 'notice',
      notice: 'unavailable',
      from: 'Japanese',
      to: 'Spanish',
      source: 'Japanese',
      languages: 'English and Spanish'
    })
    expect(q('.dw-dl__title').textContent).toBe(
      'Japanese → Spanish is not available yet'
    )
    expect(q('.dw-dl__text').textContent).toBe(
      'Subtitles stay in Japanese. Dubwave translates English and Spanish for now.'
    )
    expect(visibleButtons()).toEqual(['OK'])
    expect(card.live.textContent).toBe(
      'Japanese → Spanish is not available yet'
    )
    expect(q('[role="progressbar"]').hidden).toBe(true)
    buttons()
      .find((button) => button.textContent === 'OK')
      ?.click()
    expect(card.element.hidden).toBe(true)
    expect(actions.onDismiss).not.toHaveBeenCalled()

    card.show({ kind: 'notice', notice: 'unknown' })
    expect(q('.dw-dl__title').textContent).toBe(
      'Could not tell the subtitle language'
    )
    expect(card.element.classList.contains('dw-dl--failed')).toBe(false)
    vi.advanceTimersByTime(NOTICE_MS)
    expect(card.element.hidden).toBe(true)

    card.show({ kind: 'notice', notice: 'paused' })
    expect(q('.dw-dl__title').textContent).toBe('Translation paused')
    expect(visibleButtons()).toEqual(['Hide'])
    expect(card.element.classList.contains('dw-dl--failed')).toBe(true)

    card.show({ kind: 'notice', notice: 'voice-blocked' })
    expect(q('.dw-dl__title').textContent).toBe(
      'Click the video to hear the voice'
    )
    expect(visibleButtons()).toEqual(['OK'])
    expect(card.element.classList.contains('dw-dl--failed')).toBe(false)

    card.show({ kind: 'notice', notice: 'no-voice', language: 'Spanish' })
    expect(q('.dw-dl__title').textContent).toBe(
      'No Spanish voice on this device'
    )
    expect(q('.dw-dl__text').textContent).toBe(
      'Install a Spanish voice in your system to hear the dub. Subtitles keep working; see Settings, Voice and audio.'
    )
  })
})
