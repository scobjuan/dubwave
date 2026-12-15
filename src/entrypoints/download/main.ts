import '@/ui/styles/base.css'

import { createApp } from 'vue'

import { localizePage } from '@/shared/i18n'
import DownloadApp from '@/ui/download/DownloadApp.vue'

// Download window of a browser translator pair, opened from the video (ADR 0034).
localizePage(document, 'downloadTitle')
createApp(DownloadApp).mount('#app')
