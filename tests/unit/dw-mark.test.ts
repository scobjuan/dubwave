import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import DwMark from '@/ui/components/DwMark.vue'

describe('DwMark', () => {
  it('draws the two voices at the default size, hidden from assistive technology', () => {
    const svg = mount(DwMark).get('svg')
    expect(svg.attributes('width')).toBe('28')
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.find('.dw-mark__original').exists()).toBe(true)
    expect(svg.find('.dw-mark__dub').exists()).toBe(true)
  })

  it('takes a size', () => {
    const svg = mount(DwMark, { props: { size: 48 } }).get('svg')
    expect(svg.attributes('width')).toBe('48')
    expect(svg.attributes('height')).toBe('48')
  })
})
