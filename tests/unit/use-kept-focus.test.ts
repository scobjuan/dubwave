import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'

import { useKeptFocus } from '@/ui/composables/use-kept-focus'

/** 'on': the control is there; 'off': disabled; 'gone': removed; 'closed': its section too. */
const state = ref<'on' | 'off' | 'gone' | 'closed'>('on')

const Page = defineComponent({
  setup() {
    useKeptFocus(state)
    return { state }
  },
  template: `
    <main>
      <h1>Page</h1>
      <button id="other">Other</button>
      <section v-if="state !== 'closed'">
        <h2>Section</h2>
        <button v-if="state !== 'gone'" id="control" :disabled="state === 'off'">Go</button>
      </section>
    </main>`
})

describe('useKeptFocus', () => {
  let wrapper: ReturnType<typeof mount> | undefined

  afterEach(() => {
    wrapper?.unmount()
    state.value = 'on'
  })

  const focusThen = async (id: string, next: typeof state.value) => {
    wrapper = mount(Page, { attachTo: document.body })
    wrapper.get<HTMLElement>(id).element.focus()
    state.value = next
    await nextTick()
    return document.activeElement
  }

  it('moves the focus to the heading of the section when the control goes away', async () => {
    expect((await focusThen('#control', 'gone'))?.textContent).toBe('Section')
  })

  it('does the same when the control is disabled', async () => {
    expect((await focusThen('#control', 'off'))?.textContent).toBe('Section')
  })

  it('goes one level up when the section goes away too', async () => {
    expect((await focusThen('#control', 'closed'))?.textContent).toBe('Page')
  })

  it('leaves the focus alone when it was elsewhere', async () => {
    expect((await focusThen('#other', 'closed'))?.id).toBe('other')
  })
})
