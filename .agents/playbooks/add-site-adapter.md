---
title: Add a site adapter
when: A video site needs dedicated subtitle support beyond the generic HTML5 adapter.
---

# Add a site adapter

1. Check KNOWLEDGE "Browser and site gotchas" for the site and reuse existing adapter helpers.
2. Find where the site exposes subtitles: text tracks, a subtitle file request (WebVTT, TTML,
   JSON), player data in the page, or rendered DOM. Prefer the most stable source.
3. Create `src/adapters/<site>.ts` implementing `SubtitleSource` (PLAN.md section 3). Keep
   hostnames and selectors inside the adapter; register it in the adapter registry.
4. If page context is needed, add the hook to the main-world script and validate what it
   sends back (trust boundary).
5. Declare how the native captions are hidden and how the volume behaves (ducking).
6. Record a fixture in `e2e/fixtures/<site>/`: the subtitle payload and minimal markup only,
   no media, no account data, no personal data. Serve it from the local fixture site.
7. Unit tests for parsing and edge cases (empty cues, overlapping cues, styling tags);
   an e2e spec on the fixture checking overlay text and dub calls.
8. Add the site to `docs/reference/supported-sites.md` and to the manual release checklist.
9. Verify: `make check`, `make e2e`, and a manual run on the real site.
