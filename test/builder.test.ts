import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../src/builder';

let vault: string;
let out: string;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'vp-vault-'));
  out = await mkdtemp(join(tmpdir(), 'vp-out-'));
  await mkdir(join(vault, 'sub'), { recursive: true });
  await writeFile(join(vault, 'note1.md'), `---\npublished: true\ntitle: First Note\n---\n# Hello\n\nSome **bold** text with [[note2]].\n\n![alt](img.png)\n`);
  await writeFile(join(vault, 'note2.md'), `---\npublished: true\n---\n# Second\n\nBody of second.\n`);
  await writeFile(join(vault, 'draft.md'), `---\npublished: false\n---\n# Draft\n`);
  await writeFile(join(vault, 'private.md'), `---\nprivate: true\n---\n# Secret\n`);
  await writeFile(join(vault, 'sub', 'nested.md'), `---\npublished: true\n---\n# Nested\n\n[[note1]]\n`);
  await writeFile(join(vault, 'img.png'), 'fakepng');
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
  await rm(out, { recursive: true, force: true });
});

describe('buildSite', () => {
  it('builds pages for published notes only, with search index and assets', async () => {
    const result = await buildSite({ vaultPath: vault, outDir: out, theme: 'default' });
    expect(result.pages).toContain('index.html');
    expect(result.pages).toContain('note1.html');
    expect(result.pages).toContain('note2.html');
    expect(result.pages).toContain('sub/nested.html');
    expect(result.pages).not.toContain('draft.html');
    expect(result.pages).not.toContain('private.html');

    const home = await readFile(join(out, 'index.html'), 'utf8');
    expect(home).toContain('vp-search');
    expect(home).toContain('search-index.json');

    const note1 = await readFile(join(out, 'note1.html'), 'utf8');
    expect(note1).toContain('Hello');
    expect(note1).toContain('note2.html');
    expect(note1).toContain('assets/img.png');

    const nested = await readFile(join(out, 'sub', 'nested.html'), 'utf8');
    expect(nested).toContain('../note1.html');
    expect(nested).toContain('../search-index.json');

    const index = JSON.parse(await readFile(join(out, 'search-index.json'), 'utf8'));
    expect(index.map((e: any) => e.path).sort()).toEqual(['note1.html', 'note2.html', 'sub/nested.html']);
    expect(index[0].excerpt).toBeTruthy();

    const asset = await readFile(join(out, 'assets', 'img.png'), 'utf8');
    expect(asset).toBe('fakepng');
  });

  it('includes drafts when includeDrafts is set', async () => {
    const result = await buildSite({ vaultPath: vault, outDir: out, includeDrafts: true });
    expect(result.pages).toContain('draft.html');
    expect(result.pages).not.toContain('private.html');
  });
});

describe('search index hrefs', () => {
  it('emits prefix-relative hrefs in search JS and root-relative index paths', async () => {
    const result = await buildSite({ vaultPath: vault, outDir: out });
    const nested = await readFile(join(out, 'sub', 'nested.html'), 'utf8');
    expect(nested).toContain('data-search-index="../search-index.json"');
    expect(nested).toContain('prefix + e.path');
    const index = JSON.parse(await readFile(join(out, 'search-index.json'), 'utf8'));
    expect(index.every((e: any) => !e.path.startsWith('../'))).toBe(true);
    expect(result.searchIndex.map((e) => e.path).sort()).toEqual(['note1.html', 'note2.html', 'sub/nested.html']);
  });
});

describe('image pipeline wiring', () => {
  it('renders per-note TOC and mermaid images', async () => {
    const vault = await mkdtemp(join(tmpdir(), 'vp-pipe-'));
    const out = join(tmpdir(), `vp-pipe-out-${Date.now()}`);
    await writeFile(join(vault, 'a.md'), '---\npublished: true\n---\n# Title\n\n## Section\n\n```mermaid\ngraph TD; A-->B\n```\n');
    const pngPath = join(vault, 'diagram.png');
    await writeFile(pngPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const result = await buildSite({
      vaultPath: vault, outDir: out,
      mermaid: { enabled: true, render: async () => pngPath },
    });
    const html = await readFile(join(out, 'a.html'), 'utf8');
    expect(html).toContain('vp-toc');
    expect(html).toContain('Section');
    expect(html).toContain('vp-mermaid');
    expect(result.warnings).toBeDefined();
    await rm(vault, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
  });
});
