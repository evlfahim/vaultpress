# VaultPress

Turn an Obsidian vault into a beautiful, searchable static site or PDF — one command, no paid services.

![Desktop](docs/screenshots/desktop.png)
![Mobile](docs/screenshots/mobile.png)

VaultPress is a local-first publishing engine: a framework-agnostic TypeScript core (vault scanning, markdown rendering, themes, TOC, static-site build, PDF export, image pipeline, sync, scheduler, watch/serve) wrapped in a thin Obsidian plugin and a CLI. Output is plain HTML/CSS/JS — no servers, no accounts, no SaaS.

## Why VaultPress

Existing tools export raw markdown or push files; VaultPress produces a finished, themed, searchable site/PDF in one step.

| Capability | VaultPress | Raw markdown exporters | obsidian-blog / markdown-blogger style tools |
| --- | --- | --- | --- |
| Finished themed site (not raw files) | ✅ | ❌ | Partial |
| Client-side search index | ✅ | ❌ | ❌ |
| PDF export with TOC + page numbers | ✅ | ❌ | ❌ |
| Scheduled/recurring exports | ✅ | ❌ | ❌ |
| Frontmatter draft/private gating | ✅ | Ad hoc | Ad hoc |
| Image/mermaid pipeline (first-class) | ✅ | Bolted on | Bolted on |
| Watch + serve local preview | ✅ | ❌ | ❌ |
| Two-way push/pull sync | ✅ | ❌ | Partial |

## Features

- Vault-wide static site generator: themed HTML (default/minimal/dark), responsive layout, client-side search index
- PDF export of a note, folder, or full vault with TOC, page numbers, and theme-consistent print styling
- Auto table of contents from headings and folder structure (per-note and per-vault)
- Frontmatter-driven publishing: `published` / `draft` / `private` flags; drafts excluded by default
- `[[include]]` resolution with cycle detection
- Image pipeline: markdown/wiki-link image detection, asset copying, optional mermaid-to-PNG, remote-upload hook interface
- Export schedules: on-change / daily / weekly triggers with a local state file
- Watch + serve mode for local preview while writing
- Push/pull sync with an external static-site project (Astro/Next/Hugo-style)
- Title detection from `[[note | alt]]`, frontmatter `title`, or filename
- CLI and Obsidian plugin front-ends over one shared core, with unit tests

## Install

```sh
npm install
npm run build        # bundles dist/index.js + dist/cli.js
```

Requires Node.js 18+.

## CLI usage

```sh
node dist/cli.js --help
```

Commands:

- `build` — build a static site from a vault
- `serve` — build and serve the site locally with watch mode
- `export` — export a PDF (or print-ready HTML) from a vault or single note
- `schedule` — run a scheduled job once (on-change/daily/weekly)

Common options: `--vault <path>`, `--out <path>`, `--theme <name>`, `--title <text>`, `--drafts`, `--private`, `--note <path>`, `--port <n>`, `--trigger <t>`, `--action <a>`, `--state <path>`.

Examples:

```sh
node dist/cli.js build --vault /path/to/vault --out /tmp/site --theme dark --title "My Vault"
node dist/cli.js export --vault /path/to/vault --note notes/hello.md
node dist/cli.js serve --vault /path/to/vault --port 4173
node dist/cli.js schedule --vault /path/to/vault --trigger daily --action build
```

Notes are gated by frontmatter: `published: true` (or absence of draft/private flags) is required to appear; `private: true` hides notes unless `--private` is passed; drafts are excluded unless `--drafts`.

The CLI is also exposed as a bin entry (`vaultpress`) when installed as a package.

## Obsidian plugin

The plugin lives in `plugin/` and wraps the core engine as a thin UI layer (commands, settings tab, status bar) — no Obsidian imports in the core.

Build:

```sh
npm run build:plugin   # bundles plugin/main.ts -> dist/plugin/main.js
```

Install: copy `dist/plugin/main.js`, `plugin/manifest.json`, and `plugin/styles.css` into `<vault>/.obsidian/plugins/vaultpress/`, then enable "VaultPress" in Obsidian's community plugins settings.

Commands: Build static site, Export PDF, Build current note (PDF), Run scheduled job. The settings tab exposes theme, title, draft/private inclusion, output folders, and schedule trigger/action.

## Library / core API

`src/index.ts` exports the core API: scanner, renderer, theme, builder, PDF, images, sync, scheduler, watch.

```ts
import { scanVault, buildSite, exportPdf } from 'vaultpress';

const vault = await scanVault('/path/to/vault');
await buildSite({ vaultPath: '/path/to/vault', outDir: '/tmp/site', theme: 'dark', siteTitle: 'My Vault' });
await exportPdf({ vaultPath: '/path/to/vault', outDir: '/tmp/pdf', title: 'My Vault' });
```

## How to turn the core into a plugin or CLI

The core (`src/`) is framework-agnostic TypeScript with zero Obsidian imports. To build a front-end:

1. Import the core API from `src/index.ts` (or the bundled `dist/index.js`).
2. Thin UI layer:
   - **CLI**: parse argv, call the core, print results (see `src/cli.ts`).
   - **Obsidian plugin**: register commands/settings/status bar, call the core with the vault path from `this.app.vault.adapter` (see `plugin/main.ts`).
3. Keep all logic in the core; the front-end only wires UI to the API.
4. Build with esbuild (`npm run build`, `npm run build:plugin`) and typecheck with `tsc`.

## Tests

```sh
npm test          # vitest (unit + e2e against fixture vaults)
npm run typecheck # core typecheck
npm run typecheck:plugin
npm run build     # esbuild bundle (dist/index.js + dist/cli.js)
```

CI runs typecheck, tests, and build on push/PR (see `.github/workflows/ci.yml`).
