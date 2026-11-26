import { mkdir, readFile, copyFile, writeFile, readdir, rm } from 'node:fs/promises';
import { join, dirname, relative } from 'node:path';
import { scanVault, type ScannedNote } from './scanner';
import { renderVault, type RenderedNote } from './renderer';
import { getTheme, renderPage, buildVaultToc, type ThemeName } from './theme';

export interface BuildOptions {
  vaultPath: string;
  outDir: string;
  theme?: ThemeName | string;
  includeDrafts?: boolean; // include draft notes (default false)
  includePrivate?: boolean; // include private notes (default false)
  siteTitle?: string;
}

export interface BuildResult {
  outDir: string;
  pages: string[]; // vault-relative html paths
  assets: string[];
  searchIndex: SearchEntry[];
  cycles: string[][];
}

export interface SearchEntry {
  path: string; // html path
  title: string;
  excerpt: string;
  headings: string[];
}

const SEARCH_JS = `
(function () {
  var input = document.getElementById('vp-search');
  var results = document.getElementById('vp-search-results');
  if (!input || !results) return;
  var index = [];
  var indexUrl = document.body.getAttribute('data-search-index') || 'search-index.json';
  var prefix = indexUrl.replace(/search-index\.json$/, '');
  fetch(indexUrl).then(function (r) { return r.json(); }).then(function (d) { index = d; }).catch(function () {});
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  input.addEventListener('input', function () {
    var q = input.value.trim().toLowerCase();
    if (!q) { results.innerHTML = ''; return; }
    var hits = index.filter(function (e) {
      return (e.title + ' ' + e.excerpt + ' ' + e.headings.join(' ')).toLowerCase().indexOf(q) !== -1;
    }).slice(0, 20);
    results.innerHTML = hits.map(function (e) {
      return '<a href="' + esc(prefix + e.path) + '"><strong>' + esc(e.title) + '</strong><br><small>' + esc(e.excerpt) + '</small></a>';
    }).join('') || '<p class="vp-no-results">No results</p>';
  });
})();
`;

const SEARCH_CSS = `
.vp-search { margin: 0 0 16px; }
.vp-search input { width: 100%; padding: 8px 10px; border: 1px solid var(--vp-border); border-radius: 6px; background: var(--vp-bg); color: var(--vp-fg); font-size: 0.9rem; }
.vp-search-results { margin-top: 8px; font-size: 0.85rem; }
.vp-search-results a { display: block; padding: 6px 8px; border-radius: 6px; text-decoration: none; color: var(--vp-fg); }
.vp-search-results a:hover { background: var(--vp-code-bg); }
.vp-search-results small { color: var(--vp-muted); }
`;

function excerpt(html: string, max = 200): string {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max).trimEnd() + '…' : text;
}

function headingsOf(html: string): string[] {
  const out: string[] = [];
  const re = /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const t = m[1]!.replace(/<[^>]+>/g, '').trim();
    if (t) out.push(t);
  }
  return out;
}

function htmlPathFor(notePath: string): string {
  return notePath.replace(/\.md$/i, '.html');
}

async function copyAssets(vaultPath: string, outDir: string, rendered: RenderedNote[]): Promise<string[]> {
  const copied: string[] = [];
  const seen = new Set<string>();
  for (const note of rendered) {
    for (const img of note.images) {
      if (seen.has(img)) continue;
      seen.add(img);
      const src = join(vaultPath, img);
      const dest = join(outDir, 'assets', img);
      try {
        await mkdir(dirname(dest), { recursive: true });
        await copyFile(src, dest);
        copied.push(`assets/${img}`);
      } catch {
        // missing asset: skip (broken image link left as-is)
      }
    }
  }
  return copied;
}

function rewriteLinks(html: string, notePath: string): string {
  const dir = notePath.includes('/') ? notePath.slice(0, notePath.lastIndexOf('/')) : '';
  const depth = dir ? dir.split('/').length : 0;
  const prefix = '../'.repeat(depth);
  return html.replace(/(<a[^>]+href=")([^"#]+)(")/g, (_, pre, href, post) => {
    if (/^(https?:)?\/\//.test(href) || href.startsWith('data:') || href.startsWith('#')) return `${pre}${href}${post}`;
    return `${pre}${prefix}${href}${post}`;
  });
}

function rewriteImageSrcs(html: string, notePath: string): string {
  // rewrite relative image srcs to assets/<path>
  return html.replace(/(<img[^>]+src=")([^"]+)(")/g, (_, pre, src, post) => {
    if (/^(https?:)?\/\//.test(src) || src.startsWith('data:') || src.startsWith('assets/')) return `${pre}${src}${post}`;
    const dir = notePath.includes('/') ? notePath.slice(0, notePath.lastIndexOf('/')) : '';
    const raw = src.startsWith('/') ? src.slice(1) : dir ? `${dir}/${src}` : src;
    const parts: string[] = [];
    for (const p of raw.split('/')) {
      if (p === '' || p === '.') continue;
      if (p === '..') parts.pop();
      else parts.push(p);
    }
    const depth = dir ? dir.split('/').length : 0;
    return `${pre}${'../'.repeat(depth)}assets/${parts.join('/')}${post}`;
  });
}

export async function buildSite(options: BuildOptions): Promise<BuildResult> {
  const { vaultPath, outDir, theme = 'default', includeDrafts = false, includePrivate = false, siteTitle } = options;
  const { notes, cycles } = await scanVault(vaultPath);
  const visible = notes.filter((n) => {
    if (n.status === 'private') return includePrivate;
    if (n.status === 'draft') return includeDrafts;
    return true;
  });

  const rendered = await renderVault(visible, vaultPath);
  const assets = await copyAssets(vaultPath, outDir, rendered);

  const vaultToc = buildVaultToc(visible);
  const title = siteTitle ?? 'VaultPress';
  const pages: string[] = [];
  const searchIndex: SearchEntry[] = [];

  for (const note of rendered) {
    const htmlPath = htmlPathFor(note.path);
    const dest = join(outDir, htmlPath);
    await mkdir(dirname(dest), { recursive: true });
    const bodyHtml = rewriteLinks(rewriteImageSrcs(note.html, note.path), note.path);
    const depth = htmlPath.split('/').length - 1;
    const rel = '../'.repeat(depth) + 'search-index.json';
    const tocBase = '../'.repeat(depth);
    const page = renderPage({
      title: note.title,
      bodyHtml,
      theme,
      vaultToc,
      vaultTocBase: tocBase,
      currentPath: htmlPath,
      extraHead: `<style>${SEARCH_CSS}</style><script>${SEARCH_JS}</script>`,
    });
    const withSearch = page.replace(
      '<body>',
      `<body data-search-index="${rel}">`,
    ).replace(
      /<aside class="vp-sidebar">/,
      `<aside class="vp-sidebar"><div class="vp-search"><input id="vp-search" type="search" placeholder="Search…" aria-label="Search"><div id="vp-search-results" class="vp-search-results"></div></div>`,
    );
    await writeFile(dest, withSearch, 'utf8');
    pages.push(htmlPath);
    searchIndex.push({ path: htmlPath, title: note.title, excerpt: excerpt(note.html), headings: headingsOf(note.html) });
  }

  // home page with search
  const homeHtml = renderPage({
    title,
    bodyHtml: `<h1>${escapeHtml(title)}</h1><p>${visible.length} note${visible.length === 1 ? '' : 's'} published.</p>`,
    theme,
    vaultToc,
    extraHead: `<style>${SEARCH_CSS}</style><script>${SEARCH_JS}</script>`,
  });
  const homeWithSearch = homeHtml.replace(
    '<body>',
    '<body data-search-index="search-index.json">',
  ).replace(
    /<aside class="vp-sidebar">/,
    `<aside class="vp-sidebar"><div class="vp-search"><input id="vp-search" type="search" placeholder="Search…" aria-label="Search"><div id="vp-search-results" class="vp-search-results"></div></div>`,
  );
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'index.html'), homeWithSearch, 'utf8');
  pages.unshift('index.html');

  await writeFile(join(outDir, 'search-index.json'), JSON.stringify(searchIndex, null, 2), 'utf8');

  return { outDir, pages, assets, searchIndex, cycles };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function cleanOutDir(outDir: string): Promise<void> {
  await rm(outDir, { recursive: true, force: true });
}
