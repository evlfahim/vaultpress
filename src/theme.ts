import type { RenderedNote } from './renderer';
import type { ScannedNote } from './scanner';

export type ThemeName = 'default' | 'minimal' | 'dark';

export interface Theme {
  name: ThemeName;
  label: string;
  css: string;
}

const BASE_CSS = `
:root { --vp-bg: #ffffff; --vp-fg: #1f2328; --vp-muted: #57606a; --vp-accent: #2563eb; --vp-border: #d0d7de; --vp-code-bg: #f6f8fa; --vp-header-bg: #f6f8fa; }
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; background: var(--vp-bg); color: var(--vp-fg); line-height: 1.65; }
.vp-layout { display: flex; max-width: 1200px; margin: 0 auto; }
.vp-sidebar { width: 260px; flex-shrink: 0; padding: 24px 16px; border-right: 1px solid var(--vp-border); position: sticky; top: 0; height: 100vh; overflow-y: auto; }
.vp-main { flex: 1; padding: 24px 40px; min-width: 0; }
.vp-sidebar h1 { font-size: 1.1rem; margin: 0 0 16px; }
.vp-nav a { display: block; padding: 4px 8px; color: var(--vp-fg); text-decoration: none; border-radius: 6px; font-size: 0.9rem; }
.vp-nav a:hover { background: var(--vp-code-bg); color: var(--vp-accent); }
.vp-toc { font-size: 0.85rem; color: var(--vp-muted); margin: 0 0 24px; padding-left: 18px; }
.vp-toc a { color: var(--vp-muted); text-decoration: none; }
.vp-toc a:hover { color: var(--vp-accent); }
h1, h2, h3, h4, h5, h6 { line-height: 1.3; margin-top: 1.6em; }
h1 { border-bottom: 1px solid var(--vp-border); padding-bottom: 0.3em; }
code { background: var(--vp-code-bg); padding: 2px 5px; border-radius: 4px; font-size: 0.9em; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
pre { background: var(--vp-code-bg); padding: 16px; border-radius: 8px; overflow-x: auto; }
pre code { background: none; padding: 0; }
blockquote { border-left: 4px solid var(--vp-accent); margin: 0; padding: 4px 16px; color: var(--vp-muted); }
img { max-width: 100%; border-radius: 8px; }
a { color: var(--vp-accent); }
table { border-collapse: collapse; }
th, td { border: 1px solid var(--vp-border); padding: 6px 10px; }
`;

const THEMES: Record<ThemeName, Theme> = {
  default: {
    name: 'default', label: 'Default',
    css: BASE_CSS + `\n:root { --vp-accent: #2563eb; }\n.vp-sidebar { background: var(--vp-header-bg); }\n`,
  },
  minimal: {
    name: 'minimal', label: 'Minimal',
    css: BASE_CSS + `\n:root { --vp-accent: #111111; --vp-code-bg: #f5f5f5; --vp-border: #e5e5e5; }\n.vp-sidebar { border-right: none; border-bottom: 1px solid var(--vp-border); position: static; height: auto; }\n.vp-layout { flex-direction: column; }\n`,
  },
  dark: {
    name: 'dark', label: 'Dark',
    css: BASE_CSS + `\n:root { --vp-bg: #0d1117; --vp-fg: #e6edf3; --vp-muted: #9da7b3; --vp-accent: #58a6ff; --vp-border: #30363d; --vp-code-bg: #161b22; --vp-header-bg: #161b22; }\n.vp-sidebar { background: var(--vp-header-bg); }\n`,
  },
};

export function getTheme(name: ThemeName | string = 'default'): Theme {
  return THEMES[(name as ThemeName)] ?? THEMES.default;
}

export function listThemes(): Theme[] {
  return Object.values(THEMES);
}

export interface TocEntry { level: number; text: string; id: string; }

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
}

export function extractHeadings(html: string): TocEntry[] {
  const out: TocEntry[] = [];
  const re = /<h([1-6])>([\s\S]*?)<\/h\1>/g;
  let m: RegExpExecArray | null;
  const seen = new Map<string, number>();
  while ((m = re.exec(html))) {
    const level = Number(m[1]);
    const text = m[2]!.replace(/<[^>]+>/g, '').trim();
    if (!text) continue;
    let id = slugify(text);
    const count = seen.get(id) ?? 0;
    seen.set(id, count + 1);
    if (count > 0) id = `${id}-${count}`;
    out.push({ level, text, id });
  }
  return out;
}

export function renderTocHtml(entries: TocEntry[]): string {
  if (entries.length === 0) return '';
  const items = entries.map((e) => `<li class="vp-toc-l${e.level}"><a href="#${e.id}">${e.text}</a></li>`).join('\n');
  return `<nav class="vp-toc" aria-label="Table of contents"><ol>${items}</ol></nav>`;
}

export function injectHeadingIds(html: string): string {
  const entries = extractHeadings(html);
  let i = 0;
  return html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_, lvl, inner) => {
    const e = entries[i++];
    return `<h${lvl} id="${e ? e.id : ''}">${inner}</h${lvl}>`;
  });
}

export interface VaultTocEntry { path: string; title: string; }

export function buildVaultToc(notes: ScannedNote[]): VaultTocEntry[] {
  return notes
    .filter((n) => n.status === 'published')
    .map((n) => ({ path: n.path, title: n.title }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function renderVaultTocHtml(entries: VaultTocEntry[], base = ''): string {
  const items = entries.map((e) => `<li><a href="${base}${e.path.replace(/\.md$/i, '.html')}">${e.title}</a></li>`).join('\n');
  return `<nav class="vp-nav" aria-label="Vault"><ul>${items}</ul></nav>`;
}

export interface PageOptions {
  title: string;
  bodyHtml: string;
  theme?: ThemeName | string;
  vaultToc?: VaultTocEntry[];
  noteToc?: TocEntry[];
  currentPath?: string;
  vaultTocBase?: string;
  extraHead?: string;
}

export function renderPage(opts: PageOptions): string {
  const theme = getTheme(opts.theme);
  const vaultTocHtml = opts.vaultToc ? renderVaultTocHtml(opts.vaultToc, opts.vaultTocBase ?? '') : '';
  const noteTocHtml = opts.noteToc ? renderTocHtml(opts.noteToc) : '';
  const body = injectHeadingIds(opts.bodyHtml);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)}</title>
<style>${theme.css}</style>
${opts.extraHead ?? ''}
</head>
<body>
<div class="vp-layout">
<aside class="vp-sidebar"><h1>${escapeHtml(opts.title)}</h1>${vaultTocHtml}</aside>
<main class="vp-main">
${noteTocHtml}
<article class="vp-content">
${body}
</article>
</main>
</div>
</body>
</html>`;
}

export function renderNotePage(note: RenderedNote, opts: Omit<PageOptions, 'title' | 'bodyHtml'> = {}): string {
  return renderPage({ ...opts, title: note.title, bodyHtml: note.html });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
