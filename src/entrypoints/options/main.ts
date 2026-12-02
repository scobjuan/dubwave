import '@/ui/styles/base.css'

import { createApp } from 'vue'

import { localizePage } from '@/shared/i18n'
import OptionsApp from '@/ui/options/OptionsApp.vue'

localizePage(document, 'optionsTitle')
createApp(OptionsApp).mount('#app')
