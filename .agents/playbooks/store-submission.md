---
title: Submit to the browser stores
when: A release was published and the owner wants it in the Chrome Web Store, Firefox Add-ons or Edge Add-ons.
---

# Submit to the browser stores

The owner submits; agents prepare the material.

1. Archives from the GitHub release: Chromium zip (Chrome Web Store and Edge Add-ons),
   Firefox zip and the Firefox source zip (required by Firefox Add-ons because the code
   is bundled; build instructions: `pnpm install && pnpm zip`).
2. Listing texts in English and Spanish, screenshots (1280x800) and promo tile from
   `docs/assets/store/`, privacy policy URL (`privacy.md` on the documentation site).
3. Permission justifications: one sentence per permission, matching ADR 0017 and ADR 0021.
4. Data usage forms: no data collected, no remote code.
5. Check the name again in each store before the first submission (ADR 0014).
6. Record store ids and review notes in MEMORY "Environment status".
