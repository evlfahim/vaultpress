import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanVault } from '../src/scanner';
import { renderVault } from '../src/renderer';
import { copyLocalImages, uploadAssets, renderMermaidBlocks, processImages } from '../src/images';

let vault: string;
let out: string;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'vp-img-vault-'));
  out = await mkdtemp(join(tmpdir(), 'vp-img-out-'));
  await mkdir(join(vault, 'assets'), { recursive: true });
  await writeFile(join(vault, 'assets', 'pic.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await writeFile(join(vault, 'note.md'), '---\npublished: true\n---\n# Hello\n![pic](assets/pic.png)\n```mermaid\ngraph TD; A-->B;\n```\n');
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
  await rm(out, { recursive: true, force: true });
});

async function rendered() {
  const { notes } = await scanVault(vault);
  return renderVault(notes, vault);
}

describe('image pipeline', () => {
  it('copies local images and warns on missing', async () => {
    const r = await rendered();
    const { assets, warnings } = await copyLocalImages(vault, out, r);
    expect(assets).toContain('assets/assets/pic.png');
    expect(warnings).toEqual([]);
    const buf = await readFile(join(out, 'assets', 'assets', 'pic.png'));
    expect(buf.length).toBe(4);
  });

  it('uploads via remote hook and records rewrites', async () => {
    const r = await rendered();
    const { assets } = await copyLocalImages(vault, out, r);
    const warnings: string[] = [];
    const rewrites = await uploadAssets(out, assets, { upload: async ({ path }) => `https://cdn.example.com/${path}` }, warnings);
    expect(rewrites.get('assets/pic.png')).toBe('https://cdn.example.com/assets/pic.png');
    expect(warnings).toEqual([]);
  });

  it('renders mermaid via hook and writes png', async () => {
    const r = await rendered();
    const srcPng = join(vault, 'rendered.png');
    await writeFile(srcPng, Buffer.from([1, 2, 3]));
    const { mermaidImages, warnings } = await renderMermaidBlocks(out, r, {
      enabled: true,
      render: async () => srcPng,
    });
    expect(warnings).toEqual([]);
    expect(mermaidImages).toHaveLength(1);
    expect(mermaidImages[0]!.dest).toMatch(/^assets\/mermaid\//);
  });

  it('warns when mermaid enabled without hook', async () => {
    const r = await rendered();
    const { warnings } = await renderMermaidBlocks(out, r, { enabled: true });
    expect(warnings.some((w) => w.includes('no render hook'))).toBe(true);
  });

  it('processImages runs full pipeline', async () => {
    const r = await rendered();
    const result = await processImages({ vaultPath: vault, outDir: out, rendered: r });
    expect(result.assets).toContain('assets/assets/pic.png');
    expect(result.warnings.some((w) => w.includes('mermaid disabled'))).toBe(true);
  });
});
