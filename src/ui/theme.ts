import type { Theme } from '@/shared/settings'

/**
 * Applies the interface theme to an extension page (ADR 0023): tokens read `data-theme`.
 * @param doc - page document
 * @param theme - dark, light or system
 */
export function applyTheme(doc: Document, theme: Theme): void {
  doc.documentElement.dataset.theme = theme
}
