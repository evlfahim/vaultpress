import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncPush, syncPull } from '../src/sync';

let vault: string;
let target: string;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'vp-sync-vault-'));
  target = await mkdtemp(join(tmpdir(), 'vp-sync-target-'));
  await mkdir(join(vault, 'sub'), { recursive: true });
  await writeFile(join(vault, 'note1.md'), `---\npublished: true\ntitle: One\n---\n# One\n\nBody [[note2]].\n`);
  await writeFile(join(vault, 'note2.md'), `---\npublished: true\n---\n# Two\n`);
  await writeFile(join(vault, 'draft.md'), `---\npublished: false\n---\n# Draft\n`);
  await writeFile(join(vault, 'sub', 'nested.md'), `---\npublished: true\n---\n# Nested\n`);
});

afterEach(async () => {
  await rm(vault, { recursive: true, force: true });
  await rm(target, { recursive: true, force: true });
});

describe('syncPush', () => {
  it('copies built site into external project folder', async () => {
    const r = await syncPush({ vaultPath: vault, targetDir: target, theme: 'default' });
    expect(r.files).toContain('index.html');
    expect(r.files).toContain('note1.html');
    expect(r.files).toContain('sub/nested.html');
    const html = await readFile(join(target, 'note1.html'), 'utf8');
    expect(html).toContain('One');
    await access(join(target, 'search-index.json'));
  });

  it('cleans stale files on re-push', async () => {
    await syncPush({ vaultPath: vault, targetDir: target });
    await rm(join(vault, 'note2.md'));
    const r = await syncPush({ vaultPath: vault, targetDir: target });
    expect(r.removed).toContain('note2.html');
    await expect(access(join(target, 'note2.html'))).rejects.toThrow();
  });
});

describe('syncPull', () => {
  it('imports markdown files into vault, skipping existing', async () => {
    await writeFile(join(target, 'imported.md'), `---\npublished: true\n---\n# Imported\n`);
    await writeFile(join(target, 'note1.md'), `---\npublished: true\n---\n# Changed\n`);
    const r = await syncPull({ targetDir: target, vaultPath: vault });
    expect(r.files).toContain('imported.md');
    expect(r.skipped).toContain('note1.md');
    const content = await readFile(join(vault, 'note1.md'), 'utf8');
    expect(content).toContain('One');
  });

  it('overwrites with overwrite: true', async () => {
    await writeFile(join(target, 'note1.md'), `---\npublished: true\n---\n# Changed\n`);
    const r = await syncPull({ targetDir: target, vaultPath: vault, overwrite: true });
    expect(r.files).toContain('note1.md');
    const content = await readFile(join(vault, 'note1.md'), 'utf8');
    expect(content).toContain('Changed');
  });
});

describe('sync round-trip', () => {
  it('push then pull imports pushed HTML and assets back', async () => {
    await syncPush({ vaultPath: vault, targetDir: target });
    const vault2 = await mkdtemp(join(tmpdir(), 'vp-sync-vault2-'));
    try {
      const r = await syncPull({ targetDir: target, vaultPath: vault2 });
      expect(r.files).toContain('note1.html');
      expect(r.files).toContain('index.html');
      await access(join(vault2, 'note1.html'));
    } finally {
      await rm(vault2, { recursive: true, force: true });
    }
  });
});
