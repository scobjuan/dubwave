# Developer entry points. The extension builds with pnpm; documentation and workflow
# lint run in containers so the host only needs Node and podman.
CONTAINER ?= podman
PLAYWRIGHT_VERSION ?= $(shell node -p "require('@playwright/test/package.json').version" 2>/dev/null)

.PHONY: help install dev dev-firefox run-firefox fixtures build build-e2e zip lint lint-ext typecheck test e2e e2e-ui e2e-container \
	size agents-check docs docs-serve workflows check clean

help: ## List targets
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-16s %s\n", $$1, $$2}'

install: ## Install Node dependencies and git hooks
	pnpm install

dev: ## Development build with reload in Chromium
	pnpm dev

dev-firefox: ## Development build with reload in Firefox
	pnpm dev:firefox

run-firefox: build ## Firefox with the production build loaded as a temporary add-on
	pnpm exec web-ext run --source-dir .output/firefox-mv3

fixtures: ## Serve the e2e fixture site on http://127.0.0.1:4310 for manual tests
	node e2e/support/serve-site.mjs

build: ## Production builds for Chromium and Firefox (.output/)
	pnpm build

build-e2e: ## Chromium build for e2e tests (.output/chrome-mv3-e2e)
	pnpm build:e2e

zip: ## Store archives for Chromium and Firefox, plus the Firefox source archive
	pnpm zip

lint: ## ESLint, Stylelint, Prettier and type check
	pnpm lint
	pnpm format:check
	pnpm typecheck

lint-ext: build ## Mozilla add-on linter on the Firefox build
	pnpm lint:ext

typecheck: ## Type check (vue-tsc)
	pnpm typecheck

test: ## Vitest with coverage gate (90%)
	pnpm test:coverage

e2e: build-e2e ## Playwright with the unpacked extension in Chromium
	pnpm e2e $(ARGS)

e2e-ui: build-e2e ## Playwright UI mode
	pnpm e2e --ui

e2e-container: build-e2e ## Playwright inside the official image (hosts without Playwright system deps)
	$(CONTAINER) run --rm --ipc=host -v "$(CURDIR):/work:Z" -w /work -e CI \
		mcr.microsoft.com/playwright:v$(PLAYWRIGHT_VERSION)-noble node node_modules/@playwright/test/cli.js test $(ARGS)

size: build ## Bundle size budgets
	pnpm size

agents-check: ## Project rule guards (emojis, attribution, memory caps, translations)
	pnpm agents:check

docs: ## Build the documentation site (strict)
	$(CONTAINER) run --rm -v "$(CURDIR):/docs:Z" docker.io/squidfunk/mkdocs-material:9.8.1 build --strict

docs-serve: ## Serve the documentation on http://localhost:8000
	$(CONTAINER) run --rm -p 8000:8000 -v "$(CURDIR):/docs:Z" docker.io/squidfunk/mkdocs-material:9.8.1

workflows: ## Lint the GitHub Actions workflows
	$(CONTAINER) run --rm -v "$(CURDIR):/repo:Z" --workdir /repo docker.io/rhysd/actionlint:1.7.12 -color

check: agents-check lint test size lint-ext docs workflows ## Everything CI runs, except e2e

clean: ## Remove build and test outputs
	rm -rf .output coverage site dist playwright-report test-results
