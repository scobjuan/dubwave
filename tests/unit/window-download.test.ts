import { describe, expect, it, vi } from 'vitest'

import type { FollowProgress } from '@/translate/client'
import {
  CLOSE_MS,
  pairFromQuery,
  PARTS,
  STALL_MS,
  type WindowDeps,
  WindowDownload,
  type WindowState
} from '@/ui/download/window-download'

const enEs = { source: 'en', target: 'es' }

const WAITING = { state: 'waiting' }

const setup = () => {
  let finish: (ok: boolean) => void = () => undefined
  let progress: (fraction: number) => void = () => undefined
  let own: (step: FollowProgress) => void = () => undefined
  let ownFinish: (ok: boolean) => void = () => undefined
  const signals: AbortSignal[] = []
  const timers = new Map<number, { run: () => void; ms: number }>()
  let next = 1
  const deps = {
    download: vi.fn<WindowDeps['download']>(
      (_pair, onProgress, signal) =>
        new Promise<void>((resolve, reject) => {
          signals.push(signal)
          progress = onProgress
          finish = (ok) => {
            if (ok) resolve()
            else reject(new Error('network'))
          }
        })
    ),
    ownDownload: vi.fn<WindowDeps['ownDownload']>(
      (_pair, onProgress) =>
        new Promise<void>((resolve, reject) => {
          own = onProgress
          ownFinish = (ok) => {
            if (ok) resolve()
            else reject(new Error('network'))
          }
        })
    ),
    report: vi.fn<WindowDeps['report']>(),
    close: vi.fn(),
    setTimeout: vi.fn((run: () => void, ms: number) => {
      const id = next++
      timers.set(id, { run, ms })
      return id
    }),
    clearTimeout: vi.fn((id: unknown) => {
      timers.delete(id as number)
    })
  }
  const states: WindowState[] = []
  const job = new WindowDownload(enEs, deps, (state) => states.push(state))
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
  /** Runs the timers set for a given delay. */
  const fire = (ms: number) => {
    for (const [id, timer] of [...timers]) {
      if (timer.ms !== ms) continue
      timers.delete(id)
      timer.run()
    }
  }
  return {
    deps,
    job,
    states,
    signals,
    timers,
    fire,
    progress: (fraction: number) => {
      progress(fraction)
    },
    own: (step: FollowProgress) => {
      own(step)
    },
    finish: (ok: boolean) => {
      finish(ok)
      return tick()
    },
    ownFinish: (ok: boolean) => {
      ownFinish(ok)
      return tick()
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
    const { deps, job, states, fire, progress, finish } = setup()
    expect(job.state).toEqual({ kind: 'ask' })
    job.download()
    // Started inside the click, not after a wait.
    expect(deps.download).toHaveBeenCalledWith(
      enEs,
      expect.any(Function),
      expect.any(AbortSignal)
    )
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
    expect(deps.close).not.toHaveBeenCalled()
    fire(CLOSE_MS)
    expect(deps.close).toHaveBeenCalledOnce()
    // Ready: nothing to download any more, late progress is ignored.
    job.download()
    progress(0.5)
    expect(deps.download).toHaveBeenCalledOnce()
    expect(job.state).toEqual({ kind: 'ready' })
  })

  it('shows a failure, tells the video it waits again and can try again', async () => {
    // The video's card stayed at 0% for ever after a failure in the window (owner's report).
    const { deps, job, finish } = setup()
    job.download()
    await finish(false)
    expect(job.state).toEqual({ kind: 'failed' })
    expect(deps.report).toHaveBeenLastCalledWith(WAITING)
    job.download()
    expect(deps.download).toHaveBeenCalledTimes(2)
    expect(job.state).toEqual({ kind: 'downloading', fraction: 0 })
  })

  it('stops a download whose progress does not change', async () => {
    const { deps, job, signals, fire, progress, timers, finish } = setup()
    job.download()
    progress(0.2)
    progress(0.2)
    // Each change starts the wait again; the same value does not.
    expect([...timers.values()].map((timer) => timer.ms)).toEqual([STALL_MS])
    fire(STALL_MS)
    expect(signals[0]?.aborted).toBe(true)
    expect(job.state).toEqual({ kind: 'failed' })
    expect(deps.report).toHaveBeenLastCalledWith(WAITING)
    // The aborted download failing later changes nothing.
    await finish(false)
    expect(deps.report).toHaveBeenCalledTimes(4)
  })

  it("downloads Dubwave's own model after a failure, in megabytes", async () => {
    const { deps, job, states, timers, own, finish, ownFinish } = setup()
    job.download()
    await finish(false)
    job.useOwn()
    expect(deps.ownDownload).toHaveBeenCalledWith(
      enEs,
      expect.any(Function),
      expect.any(AbortSignal)
    )
    // The host stops a stalled download itself: no stall timer here.
    expect(timers.size).toBe(0)
    own({ phase: 'waiting' })
    own({ phase: 'download', loaded: 0, total: 0 })
    own({ phase: 'download', loaded: 250, total: 1000 })
    expect(states.at(-1)).toEqual({
      kind: 'downloading',
      fraction: 0.25,
      sizes: { loaded: 250, total: 1000 }
    })
    expect(deps.report).toHaveBeenLastCalledWith({
      state: 'downloading',
      loaded: 250,
      total: PARTS
    })
    own({ phase: 'check' })
    expect(job.state).toEqual({ kind: 'checking' })
    expect(deps.report).toHaveBeenLastCalledWith({ state: 'checking' })
    await ownFinish(true)
    expect(job.state).toEqual({ kind: 'ready' })
    own({ phase: 'check' })
    expect(job.state).toEqual({ kind: 'ready' })
  })

  it("shows a failure of Dubwave's own download", async () => {
    const { job, ownFinish } = setup()
    job.useOwn()
    await ownFinish(false)
    expect(job.state).toEqual({ kind: 'failed' })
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
