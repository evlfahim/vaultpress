# VaultPress

Local-first Obsidian publishing engine: turn a vault into a themed, searchable static site or PDF.

## CLI

```sh
npm install
npm run build
node dist/cli.js --help
```

Commands: `build` (static site), `serve` (watch + local preview), `export` (PDF/print HTML), `schedule` (on-change/daily/weekly).

Example:

```sh
node dist/cli.js build --vault /path/to/vault --out /tmp/site --theme dark --title "My Vault"
node dist/cli.js export --vault /path/to/vault --note notes/hello.md
node dist/cli.js serve --vault /path/to/vault --port 4173
node dist/cli.js schedule --vault /path/to/vault --trigger daily --action build
```

Notes are gated by frontmatter: `published: true` (or absence of draft/private flags) is required to appear; `private: true` hides notes unless `--private` is passed; drafts are excluded unless `--drafts`.

## Library

`src/index.ts` exports the core API (scan, render, theme, build, PDF, images, sync, scheduler, watch). The Obsidian plugin wraps this core as a thin UI layer.

## Development

```sh
npm test          # vitest
npm run typecheck
npm run build     # esbuild bundle (dist/index.js + dist/cli.js)
```

## Obsidian plugin

The plugin lives in `plugin/` and wraps the core engine as a thin UI layer (commands, settings tab, status bar).

Build:

```sh
npm run build:plugin   # bundles plugin/main.ts -> dist/plugin/main.js
```

Install: copy `dist/plugin/main.js`, `plugin/manifest.json`, and `plugin/styles.css` into `<vault>/.obsidian/plugins/vaultpress/`, then enable "VaultPress" in Obsidian's community plugins settings.

Commands: Build static site, Export PDF, Build current note (PDF), Run scheduled job. Settings tab exposes theme, title, draft/private inclusion, output folders, and schedule trigger/action.
