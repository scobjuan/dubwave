---
id: 0029
title: Allow WebAssembly compilation in extension pages
status: accepted
date: 2026-12-04
---

# 0029. Allow WebAssembly compilation in extension pages

## Context

The Bergamot engine (ADR 0028) is a WebAssembly module that ships in the extension and runs in a
worker of the translation host: the offscreen document on Chromium, the background page on
Firefox (ADR 0027). The manifest declared no `content_security_policy`, so the browsers applied
their Manifest V3 default. On 2026-12-04 the e2e check of the engine worker failed in Chromium:
`WebAssembly.compile()` was refused because the policy in force was `script-src 'self'`, without
`'wasm-unsafe-eval'`. The same check passed once the manifest allowed it.

`'wasm-unsafe-eval'` lets a page compile WebAssembly; it does not allow `eval()`, `new Function()`
or any remote script. Both stores accept it in Manifest V3 extension pages, and it is the only
source besides `'self'` they accept there. The engine glue contains no `eval` or `new Function`.

## Decision

Approved by the owner on 2026-12-04.

The manifest sets, for Chromium and Firefox:

```json
"content_security_policy": {
  "extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"
}
```

Nothing else is relaxed: scripts still come only from the package, JavaScript eval stays
forbidden, and WebAssembly is only compiled from files in the package (ADR 0028). Content
scripts are not affected; they never run the engine.

## Alternatives considered

- Keep the default and translate with the browser Translator API only: no translation in Firefox
  or in Chromium browsers without that API, against ADR 0004.
- Run Bergamot as asm.js (no WebAssembly): no such build exists, and it would be far slower.

## Consequences

The engine runs in extension pages and their workers in both browsers; an e2e test checks that
the shipped engine starts under this policy. Store reviewers may ask why the policy has
`'wasm-unsafe-eval'`: the answer is the bundled translation engine, with its source and license
in the package. Any further change to the policy needs a new ADR.
