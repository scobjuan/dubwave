import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import OptionsApp from '@/ui/options/OptionsApp.vue'

import { mockI18n } from './support/i18n'

describe('OptionsApp', () => {
  it('shows the localized heading', () => {
    mockI18n('es')
    expect(mount(OptionsApp).get('h1').text()).toBe('Configuración de Dubwave')
  })
})
