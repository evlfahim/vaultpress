import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPdfHtml, exportPdf } from '../src/pdf';

let vault: string;
let out: string;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'vp-pdf-vault-'));
  out = await mkdtemp(join(tmpdir(), 'vp-pdf-out-'));
  await writeFile(join(vault, 'a.md'), '---\ntitle: Alpha\npublished: true\n---\n# Alpha\n\nBody text.\n');
  await writeFile(join(vault, 'b.md'), '---\ntitle: Beta\npublished: true\n---\n# Beta\n\nMore.\n');
  await writeFile(join(vault, 'c.md'), '---\ntitle: Draft\ndraft: true\n---\n# Draft\n');
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
  await rm(out, { recursive: true, force: true });
});

describe('buildPdfHtml', () => {
  it('renders cover, TOC and published notes only', async () => {
    const { html, noteCount } = await buildPdfHtml({ vaultPath: vault, outDir: out });
    expect(noteCount).toBe(2);
    expect(html).toContain('Table of Contents');
    expect(html).toContain('Alpha');
    expect(html).toContain('Beta');
    expect(html).not.toContain('Draft');
    expect(html).toContain('@page');
    expect(html).toContain('counter(page)');
  });

  it('restricts to a single note when notePath is given', async () => {
    const { html, noteCount } = await buildPdfHtml({ vaultPath: vault, outDir: out, notePath: 'a.md' });
    expect(noteCount).toBe(1);
    expect(html).toContain('Alpha');
    expect(html).not.toContain('Beta');
  });
});

describe('exportPdf', () => {
  it('writes print-ready HTML and reports headless status', async () => {
    const res = await exportPdf({ vaultPath: vault, outDir: out });
    expect(res.noteCount).toBe(2);
    const html = await readFile(res.htmlPath, 'utf8');
    expect(html).toContain('vp-cover');
    expect(res.pdfPath === null || typeof res.pdfPath === 'string').toBe(true);
  });
});

describe('exportPdf pageCount', () => {
  it('reports null pageCount when no headless renderer is available', async () => {
    const res = await exportPdf({ vaultPath: vault, outDir: out });
    if (!res.headless) {
      expect(res.pageCount).toBeNull();
    } else {
      expect(typeof res.pageCount).toBe('number');
      expect(res.pageCount!).toBeGreaterThan(0);
    }
  });
});
