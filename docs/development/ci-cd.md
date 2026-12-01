# CI/CD and releases

- `ci.yml` runs on pull requests and on `main`: conventions (commitlint, rule guards on
  the tree, commits and pull request text), extension (lint, types, unit tests with
  coverage, builds, budgets, add-on linter, archives), e2e, documentation build and
  workflow lint.
- `release.yml` runs release-please with the owner's token. Merging the release pull
  request tags the version, publishes the GitHub release with the store archives and
  deploys this documentation.
- Versions follow Semantic Versioning, computed from Conventional Commits.
- Store submissions (Chrome Web Store, Firefox Add-ons, Edge Add-ons) are done by the
  owner with the release archives.

The repository has no remote yet; the workflows run once it is published.
