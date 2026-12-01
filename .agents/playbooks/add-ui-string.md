---
title: Add or change a user-facing string
when: Any text shown to the user is added, changed or removed.
---

# Add or change a user-facing string

1. Add the key to `public/_locales/en/messages.json` with `message` and a `description`
   that tells translators where it appears.
2. Add the same key to `public/_locales/es/messages.json` with the Spanish text (Spanish
   is allowed only there and in `docs/privacy.es.md`).
3. Read it with `t('key')` from `src/shared/i18n.ts`; never hardcode text in TypeScript or
   templates. The key type comes from the English catalog, so a typo fails `pnpm typecheck`.
4. Run `pnpm agents:check`: it fails on missing, empty or unknown keys in Spanish.
5. Tests use `mockI18n(locale)` from `tests/unit/support/i18n.ts`.
