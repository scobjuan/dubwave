import { describe, expect, it, vi } from 'vitest'

import {
  CLOSE_MS,
  pairFromQuery,
  PARTS,
  type WindowDeps,
  WindowDownload,
  type WindowState
} from '@/ui/download/window-download'

const enEs = { source: 'en', target: 'es' }

const setup = () => {
  let finish: (ok: boolean) => void = () => undefined
  let progress: (fraction: number) => void = () => undefined
  const timers: (() => void)[] = []
  const deps = {
    download: vi.fn<WindowDeps['download']>(
      (_pair, onProgress) =>
        new Promise<void>((resolve, reject) => {
          progress = onProgress
          finish = (ok) => {
            if (ok) resolve()
            else reject(new Error('network'))
          }
        })
    ),
    report: vi.fn<WindowDeps['report']>(),
    close: vi.fn(),
    setTimeout: vi.fn((run: () => void) => {
      timers.push(run)
    })
  }
  const states: WindowState[] = []
  const job = new WindowDownload(enEs, deps, (state) => states.push(state))
  return {
    deps,
    job,
    states,
    timers,
    progress: (fraction: number) => {
      progress(fraction)
    },
    finish: (ok: boolean) => {
      finish(ok)
      return new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
}

describe('pairFromQuery', () => {
  it('reads the pair the background put in the URL', () => {
    expect(pairFromQuery('?from=en&to=es')).toEqual(enEs)
    expect(pairFromQuery('?from=en')).toBeNull()
    expect(pairFromQuery('?to=es')).toBeNull()
    expect(pairFromQuery('?from=en&to=en')).toBeNull()
    expect(pairFromQuery('?from=<b>&to=es')).toBeNull()
  })
})

describe('WindowDownload', () => {
  it('downloads from the click, reports progress and closes once ready', async () => {
    const { deps, job, states, timers, progress, finish } = setup()
    expect(job.state).toEqual({ kind: 'ask' })
    job.download()
    // Started inside the click, not after a wait.
    expect(deps.download).toHaveBeenCalledWith(enEs, expect.any(Function))
    expect(deps.report).toHaveBeenLastCalledWith({
      state: 'downloading',
      loaded: 0,
      total: PARTS
    })
    progress(0.42)
    progress(7)
    expect(states).toContainEqual({ kind: 'downloading', fraction: 0.42 })
    expect(deps.report).toHaveBeenLastCalledWith({
      state: 'downloading',
      loaded: PARTS,
      total: PARTS
    })
    // A second click while it runs does nothing.
    job.download()
    expect(deps.download).toHaveBeenCalledOnce()
    await finish(true)
    expect(job.state).toEqual({ kind: 'ready' })
    expect(deps.report).toHaveBeenLastCalledWith({ state: 'done' })
    expect(deps.setTimeout).toHaveBeenCalledWith(expect.any(Function), CLOSE_MS)
    expect(deps.close).not.toHaveBeenCalled()
    timers[0]?.()
    expect(deps.close).toHaveBeenCalledOnce()
    // Ready: nothing to download any more, late progress is ignored.
    job.download()
    progress(0.5)
    expect(deps.download).toHaveBeenCalledOnce()
    expect(job.state).toEqual({ kind: 'ready' })
  })

  it('shows a failure, keeps the video waiting and can try again', async () => {
    const { deps, job, finish } = setup()
    job.download()
    await finish(false)
    expect(job.state).toEqual({ kind: 'failed' })
    expect(deps.report).toHaveBeenLastCalledWith({
      state: 'downloading',
      loaded: 0,
      total: PARTS
    })
    job.download()
    expect(deps.download).toHaveBeenCalledTimes(2)
    expect(job.state).toEqual({ kind: 'downloading', fraction: 0 })
  })

  it('fails when the browser has no translator', async () => {
    const { deps, job } = setup()
    deps.download.mockImplementation(() => {
      throw new Error('No browser translator')
    })
    job.download()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(job.state).toEqual({ kind: 'failed' })
  })

  it('works without a change listener', () => {
    const { deps } = setup()
    const job = new WindowDownload(enEs, deps)
    job.download()
    expect(job.state.kind).toBe('downloading')
  })
})
