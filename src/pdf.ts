import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { scanVault } from './scanner';
import { renderVault } from './renderer';
import { getTheme, type ThemeName } from './theme';

export interface PdfOptions {
  vaultPath: string;
  outDir: string;
  theme?: ThemeName | string;
  includeDrafts?: boolean;
  includePrivate?: boolean;
  title?: string;
  notePath?: string; // restrict to a single note (vault-relative)
}

export interface PdfResult {
  htmlPath: string;
  pdfPath: string | null;
  pageCount: number | null; // real page count when a headless renderer produced the PDF; null otherwise
  noteCount: number;
  headless: boolean;
  reason?: string;
}

const PRINT_CSS = `
@page { size: A4; margin: 2cm 2cm 2.2cm 2cm; @bottom-center { content: "Page " counter(page) " of " counter(pages); font-size: 9pt; color: #57606a; } @top-right { content: string(document-title); font-size: 8pt; color: #57606a; } }
html, body { background: #fff; }
.vp-cover { page-break-after: always; text-align: center; padding-top: 30vh; }
.vp-cover h1 { font-size: 2.6rem; border: none; margin: 0 0 12px; }
.vp-cover .vp-cover-sub { color: #57606a; font-size: 1.1rem; }
.vp-toc-page { page-break-after: always; }
.vp-toc-page h1 { border-bottom: 2px solid #2563eb; padding-bottom: 8px; }
.vp-toc-page ol { padding-left: 1.4em; }
.vp-toc-page li { margin: 6px 0; font-size: 1.05rem; }
.vp-toc-page a { color: inherit; text-decoration: none; }
.vp-note { page-break-before: always; }
.vp-note:first-of-type { page-break-before: auto; }
.vp-note h1 { border-bottom: 1px solid #d0d7de; padding-bottom: 6px; }
.vp-note img { max-width: 100%; }
@media print { .vp-no-print { display: none; } }
`;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function buildPdfHtml(options: PdfOptions): Promise<{ html: string; noteCount: number }> {
  const { vaultPath, theme = 'default', includeDrafts = false, includePrivate = false, title, notePath } = options;
  const { notes } = await scanVault(vaultPath);
  let visible = notes.filter((n) => {
    if (n.status === 'private') return includePrivate;
    if (n.status === 'draft') return includeDrafts;
    return true;
  });
  if (notePath) visible = visible.filter((n) => n.path === notePath);
  const rendered = await renderVault(visible, vaultPath);
  const t = getTheme(theme);
  const docTitle = title ?? 'VaultPress Export';
  const date = new Date().toISOString().slice(0, 10);

  const tocItems = rendered.map((n, i) => `<li><a href="#note-${i}">${escapeHtml(n.title)}</a></li>`).join('\n');
  const noteSections = rendered.map((n, i) => `<section class="vp-note" id="note-${i}">
<h1>${escapeHtml(n.title)}</h1>
${n.html}
</section>`).join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(docTitle)}</title>
<style>${t.css}</style>
<style>${PRINT_CSS}</style>
</head>
<body>
<section class="vp-cover">
<h1>${escapeHtml(docTitle)}</h1>
<p class="vp-cover-sub">${rendered.length} note${rendered.length === 1 ? '' : 's'} &middot; ${date}</p>
</section>
<section class="vp-toc-page">
<h1>Table of Contents</h1>
<ol>
${tocItems}
</ol>
</section>
${noteSections}
</body>
</html>`;
  return { html, noteCount: rendered.length };
}

function countPdfPages(buf: Buffer): number {
  const text = buf.toString('latin1');
  const matches = text.match(/\/Type\s*\/Page(?!s)/g);
  return matches ? matches.length : 0;
}

async function tryHeadlessPdf(htmlPath: string, pdfPath: string): Promise<{ ok: boolean; reason?: string; pageCount?: number }> {
  // Optional headless renderer: puppeteer or playwright if installed.
  try {
    const mod = await import('puppeteer' as string).catch(() => null) as any;
    if (mod?.default ?? mod) {
      const puppeteer = mod.default ?? mod;
      const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
      try {
        const page = await browser.newPage();
        await page.goto(`file://${htmlPath}`, { waitUntil: 'networkidle0' });
        const buf = await page.pdf({ format: 'A4', printBackground: true });
        const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
        await writeFile(pdfPath, data);
        return { ok: true, pageCount: countPdfPages(data) };
      } finally {
        await browser.close();
      }
    }
  } catch { /* fall through */ }
  try {
    const mod = await import('playwright' as string).catch(() => null) as any;
    if (mod?.chromium) {
      const browser = await mod.chromium.launch();
      try {
        const page = await browser.newPage();
        await page.goto(`file://${htmlPath}`, { waitUntil: 'networkidle' });
        const buf = await page.pdf({ format: 'A4', printBackground: true });
        const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
        await writeFile(pdfPath, data);
        return { ok: true, pageCount: countPdfPages(data) };
      } finally {
        await browser.close();
      }
    }
  } catch { /* fall through */ }
  return { ok: false, reason: 'No headless renderer available (install puppeteer or playwright); print-ready HTML written instead.' };
}

export async function exportPdf(options: PdfOptions): Promise<PdfResult> {
  const { outDir } = options;
  const { html, noteCount } = await buildPdfHtml(options);
  const htmlPath = join(outDir, 'print.html');
  const pdfPath = join(outDir, 'vaultpress.pdf');
  await mkdir(dirname(htmlPath), { recursive: true });
  await writeFile(htmlPath, html, 'utf8');
  const headless = await tryHeadlessPdf(htmlPath, pdfPath);
  return {
    htmlPath,
    pdfPath: headless.ok ? pdfPath : null,
    pageCount: headless.ok ? (headless.pageCount ?? null) : null,
    noteCount,
    headless: headless.ok,
    reason: headless.reason,
  };
}
