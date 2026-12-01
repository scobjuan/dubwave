---
title: Release a version
when: The owner asks to publish a release, or to check why a release did not happen.
---

# Release a version

Releases are automatic once the repository has a remote; humans and agents only merge.

1. Conventional commits land on `main` through squash-merged PRs.
2. The Release workflow (release-please, owner token `RELEASE_PLEASE_TOKEN`) opens or
   updates a release PR `chore(main): release X.Y.Z` with the CHANGELOG and the version in
   `package.json`.
3. Before merging: run `manual-release-check.md` on a build of the release branch.
4. With owner approval, merge the release PR. The workflow tags `vX.Y.Z`, creates the
   GitHub Release, attaches the archives from `pnpm zip` and deploys the docs.
5. First release only: the version is forced with a commit footer `Release-As: 0.1.0`.
6. Store submission: follow `store-submission.md`. Never create tags or releases by hand.
