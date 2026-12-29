import '@/ui/styles/base.css'

import { createApp } from 'vue'

import { localizePage } from '@/shared/i18n'
import WelcomeApp from '@/ui/welcome/WelcomeApp.vue'

// Welcome page, opened once after installing (PLAN.md, Phase 7).
localizePage(document, 'welcomeTitle')
createApp(WelcomeApp).mount('#app')
