import '@/ui/styles/base.css'

import { createApp } from 'vue'

import { localizePage } from '@/shared/i18n'
import PopupApp from '@/ui/popup/PopupApp.vue'

localizePage(document, 'extName')
createApp(PopupApp).mount('#app')
