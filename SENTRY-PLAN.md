# VaultPress

> A local-first Obsidian publishing engine that turns a vault into a beautiful, searchable static site or PDF with custom themes, auto-generated table of contents, and scheduled exports — built as a reusable core library wrapped in an Obsidian plugin.

Task: VaultPress: Obsidian plugin that converts a vault into a beautiful, searchable static site or PDF with custom themes, table of contents, and export schedules, solving Obsidian's weak publishing workflow and making notes shareable. #obsidian #web _(idea from Jarvis)_

## Why it is better than what exists
- Existing tools only export raw markdown or push files; VaultPress produces a finished, themed, searchable site/PDF in one step
- No built-in PDF export or scheduled/recurring publishing in any of the surveyed tools
- Image handling is bolted on; VaultPress treats images, mermaid, and assets as first-class pipeline stages
- Privacy/draft control is ad hoc; VaultPress has explicit published/draft frontmatter gating and per-note visibility
- No live preview/watch mode in most tools; VaultPress ships watch + serve + build in one workflow

## Features
- Vault-wide static site generator: HTML build with custom themes (light/dark/brandable CSS), responsive layout, and search (client-side index)
- PDF export of a note, folder, or full vault with TOC, page numbers, and theme-consistent styling
- Auto table of contents from headings and folder structure, with per-note and per-vault TOCs
- Frontmatter-driven publishing: published/draft/private flags, explicit opt-in, drafts excluded by default
- Include resolution: recursively inline [[includes]] with cycle detection, like obsidian-blog
- Image pipeline: detect markdown/wiki-link images, copy/optimize assets, optional mermaid-to-PNG conversion, optional remote upload hooks
- Export schedules: cron-like schedules (daily/weekly/on-change) triggering builds and PDF exports
- Watch + serve mode for local preview while writing, plus one-shot build command
- Push/pull sync with an external static-site project (Astro/Next/Hugo-style), borrowing markdown-blogger's two-way sync
- Title detection from [[note | alt]], frontmatter title, or filename; drafts mode for local-only rendering
- CLI and Obsidian plugin front-ends over one shared core (TypeScript/Node), with unit tests

## Stack
TypeScript + Node.js (core engine), esbuild for bundling, Vitest for tests, plain HTML/CSS/JS output (no paid services); Obsidian plugin wrapper via the Obsidian sample plugin template

## Becoming a plugin
Obsidian plugin: the core engine (vault scanning, markdown rendering, theme application, TOC generation, PDF export, scheduling) lives in a framework-agnostic TypeScript package with zero Obsidian imports; the plugin is a thin UI layer (commands, settings tab, status bar) that calls the core via its public API, so the same core can be driven by a CLI or CI.

## Steps
- [x] 1. Scaffold TypeScript project (package.json, tsconfig, esbuild, Vitest) and write a failing test for vault scanning
- [x] 2. Implement core vault scanner: walk vault, parse frontmatter, classify notes (published/draft/private), detect includes and cycle-check them
- [x] 3. Implement markdown renderer: wiki-links, [[includes]] inlining, title detection, mermaid detection, image detection
- [x] 4. Implement theme engine: theme presets (default/minimal/dark), CSS injection, per-note and per-vault TOC generation
- [x] 5. Implement static site builder: HTML pages, navigation, client-side search index, asset copying
- [x] 6. Implement PDF export: render pages to print-ready HTML with TOC and page numbers, export via headless renderer
- [x] 7. Implement image pipeline: copy local images, optional mermaid-to-PNG, optional remote upload hook interface
- [x] 8. Implement push/pull sync with external static-site project folders (Astro/Next/Hugo-style)
- [x] 9. Implement export scheduler: on-change/daily/weekly triggers with a local state file
- [x] 10. Implement watch + serve mode for local preview
- [x] 11. Build CLI (vaultpress build/serve/export/schedule) over the core API
- [x] 12. Wrap core as Obsidian plugin: commands, settings tab, status bar, thin UI only
- [x] 13. Add end-to-end tests (build a fixture vault, assert HTML/PDF/search output) and CI
- [x] 14. Write README with install, CLI usage, plugin install, and how to turn the core into a plugin/CLI
- [x] 15. Fix search-index hrefs to be site-root-relative or relative to the current page, and make sidebar nav/search index use the same draft/private filtering as the build.
- [x] 16. Wire the image pipeline (copyLocalImages, mermaid-to-PNG, remote-upload hooks) into the builder and pass noteToc into renderPage so per-note TOCs render.
- [x] 17. Align scanner classification with the README (absence of draft/private flags = published) and fix findCycles to follow all includes, not just includes[0].
- [ ] 18. Make syncPull import pushed HTML/assets (or round-trip .md/.html) and replace the hardcoded PDF pageCount with a real count.
