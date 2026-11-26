import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanVault } from '../src/scanner';

describe('scanVault', () => {
  let vault: string;

  beforeEach(async () => {
    vault = await mkdtemp(join(tmpdir(), 'vaultpress-scan-'));
  });

  afterEach(async () => {
    await rm(vault, { recursive: true, force: true });
  });

  it('walks the vault and classifies notes by frontmatter flags', async () => {
    await mkdir(join(vault, 'folder'), { recursive: true });
    await writeFile(join(vault, 'published.md'), '---\npublished: true\ntitle: Hello\n---\n# Hi\n');
    await writeFile(join(vault, 'draft.md'), '---\npublished: false\n---\n# Draft\n');
    await writeFile(join(vault, 'folder', 'private.md'), '---\nprivate: true\n---\n# Secret\n');
    await writeFile(join(vault, 'no-frontmatter.md'), '# Plain\n');

    const result = await scanVault(vault);

    expect(result.notes).toHaveLength(4);
    const byPath = new Map(result.notes.map((n) => [n.path, n]));
    expect(byPath.get('published.md')?.status).toBe('published');
    expect(byPath.get('published.md')?.title).toBe('Hello');
    expect(byPath.get('draft.md')?.status).toBe('draft');
    expect(byPath.get('folder/private.md')?.status).toBe('private');
    expect(byPath.get('no-frontmatter.md')?.status).toBe('draft');
  });

  it('detects [[includes]] and reports cycles', async () => {
    await writeFile(join(vault, 'a.md'), '---\npublished: true\n---\n![[b.md]]\n');
    await writeFile(join(vault, 'b.md'), '---\npublished: true\n---\n![[a.md]]\n');

    const result = await scanVault(vault);
    const a = result.notes.find((n) => n.path === 'a.md')!;
    expect(a.includes).toContain('b.md');
    expect(result.cycles.length).toBeGreaterThan(0);
  });
});
