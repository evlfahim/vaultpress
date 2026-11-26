# Changelog

## 0.1.0

Initial release.

- Vault scanner: walks a vault, parses frontmatter, classifies notes (published/draft/private), detects and cycle-checks `[[includes]]`
- Markdown renderer: wiki-links, `[[include]]` inlining, title detection (`[[note | alt]]`, frontmatter `title`, filename), mermaid and image detection
- Theme engine: default/minimal/dark presets, CSS injection, per-note and per-vault TOC generation
- Static site builder: HTML pages, navigation, client-side search index, asset copying
- PDF export: print-ready HTML with TOC and page numbers, headless-renderer PDF output
- Image pipeline: local image copying, optional mermaid-to-PNG, remote-upload hook interface
- Push/pull sync with external static-site project folders (Astro/Next/Hugo-style)
- Export scheduler: on-change / daily / weekly triggers with a local state file
- Watch + serve mode for local preview
- CLI (`build` / `serve` / `export` / `schedule`) and Obsidian plugin (commands, settings tab, status bar) over one shared core
- Unit and end-to-end tests (Vitest), CI workflow
