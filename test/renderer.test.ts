import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanVault } from '../src/scanner';
import { renderNote, detectImages, detectMermaid } from '../src/renderer';

describe('renderer', () => {
  let vault: string;
  beforeEach(async () => { vault = await mkdtemp(join(tmpdir(), 'vaultpress-render-')); });
  afterEach(async () => { await rm(vault, { recursive: true, force: true }); });

  it('inlines [[includes]] recursively and detects mermaid/images', async () => {
    await mkdir(join(vault, 'assets'), { recursive: true });
    await writeFile(join(vault, 'assets', 'pic.png'), 'x');
    await writeFile(join(vault, 'inc.md'), 'Included **content**\n');
    await writeFile(join(vault, 'main.md'), '---\npublished: true\n---\n# Title\n\n![[inc.md]]\n\n```mermaid\ngraph TD; A-->B;\n```\n\n![pic](assets/pic.png)\n');

    const { notes } = await scanVault(vault);
    const main = notes.find((n) => n.path === 'main.md')!;
    const rendered = await renderNote(main, { vaultPath: vault, notes });

    expect(rendered.html).toContain('Included <strong>content</strong>');
    expect(rendered.mermaidBlocks).toHaveLength(1);
    expect(rendered.images).toContain('assets/pic.png');
    expect(rendered.includesInlined).toContain('inc.md');
  });

  it('converts wiki-links to internal hrefs and detects wiki-image links', async () => {
    await writeFile(join(vault, 'a.md'), '---\npublished: true\n---\nSee [[b|the other note]] and ![[assets/x.png]]\n');
    await writeFile(join(vault, 'b.md'), '# B\n');
    const { notes } = await scanVault(vault);
    const a = notes.find((n) => n.path === 'a.md')!;
    const rendered = await renderNote(a, { vaultPath: vault, notes });
    expect(rendered.html).toContain('<a href="b.html">the other note</a>');
    expect(rendered.images).toContain('assets/x.png');
  });

  it('detects mermaid blocks and images standalone', () => {
    expect(detectMermaid('```mermaid\ngraph LR;\n```')).toEqual(['graph LR;']);
    expect(detectImages('![a](b.png) ![[c.png]]', 'folder/note.md')).toEqual(['folder/b.png', 'folder/c.png']);
  });
});
