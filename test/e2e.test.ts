import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../src/builder';
import { buildPdfHtml, exportPdf } from '../src/pdf';
import { scanVault } from '../src/scanner';

let vault: string;
let out: string;
let pdfOut: string;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'vp-e2e-vault-'));
  out = await mkdtemp(join(tmpdir(), 'vp-e2e-site-'));
  pdfOut = await mkdtemp(join(tmpdir(), 'vp-e2e-pdf-'));
  await mkdir(join(vault, 'guides'), { recursive: true });
  await mkdir(join(vault, 'assets'), { recursive: true });
  await writeFile(join(vault, 'home.md'), `---\npublished: true\ntitle: Home\n---\n# Welcome\n\nThis is the [[guides/intro|intro guide]].\n`);
  await writeFile(join(vault, 'guides', 'intro.md'), `---\npublished: true\n---\n# Intro\n\nSee [[home]].\n\n![diagram](../assets/diagram.png)\n`);
  await writeFile(join(vault, 'assets', 'diagram.png'), 'fakepng');
  await writeFile(join(vault, 'draft.md'), `---\ndraft: true\n---\n# Draft\n`);
  await writeFile(join(vault, 'secret.md'), `---\nprivate: true\n---\n# Secret\n`);
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
  await rm(out, { recursive: true, force: true });
  await rm(pdfOut, { recursive: true, force: true });
});

describe('end-to-end vault build', () => {
  it('builds a searchable static site from a fixture vault', async () => {
    const result = await buildSite({ vaultPath: vault, outDir: out, siteTitle: 'E2E Vault' });
    expect(result.pages).toContain('index.html');
    expect(result.pages).toContain('home.html');
    expect(result.pages).toContain('guides/intro.html');
    expect(result.pages).not.toContain('draft.html');
    expect(result.pages).not.toContain('secret.html');

    const home = await readFile(join(out, 'home.html'), 'utf8');
    expect(home).toContain('Welcome');
    expect(home).toContain('guides/intro.html');

    const intro = await readFile(join(out, 'guides', 'intro.html'), 'utf8');
    expect(intro).toContain('../home.html');
    expect(intro).toContain('assets/diagram.png');

    const index = JSON.parse(await readFile(join(out, 'search-index.json'), 'utf8'));
    expect(index.map((e: any) => e.path).sort()).toEqual(['guides/intro.html', 'home.html']);
    const introEntry = index.find((e: any) => e.path === 'guides/intro.html');
    expect(introEntry.headings).toContain('Intro');
    expect(introEntry.excerpt).toBeTruthy();

    // search JS + index wiring present in every page
    expect(intro).toContain('vp-search');
    expect(intro).toContain('search-index.json');

    // asset copied
    await access(join(out, 'assets', 'assets', 'diagram.png'));
  });

  it('builds print-ready PDF HTML with TOC and page numbers', async () => {
    const { html, noteCount } = await buildPdfHtml({ vaultPath: vault, outDir: pdfOut, title: 'E2E PDF' });
    expect(noteCount).toBe(2);
    expect(html).toContain('Table of Contents');
    expect(html).toContain('Welcome');
    expect(html).toContain('Intro');
    expect(html).not.toContain('Draft');
    expect(html).not.toContain('Secret');
    expect(html).toContain('counter(page)');
    expect(html).toContain('@page');
  });

  it('exportPdf writes the HTML file and reports headless status', async () => {
    const result = await exportPdf({ vaultPath: vault, outDir: pdfOut });
    expect(result.noteCount).toBe(2);
    await access(result.htmlPath);
    expect(result.pdfPath === null || typeof result.pdfPath === 'string').toBe(true);
  });

  it('scanner classifies fixture notes correctly', async () => {
    const { notes } = await scanVault(vault);
    const byPath = Object.fromEntries(notes.map((n) => [n.path, n]));
    expect(byPath['home.md'].status).toBe('published');
    expect(byPath['draft.md'].status).toBe('draft');
    expect(byPath['secret.md'].status).toBe('private');
  });
});
