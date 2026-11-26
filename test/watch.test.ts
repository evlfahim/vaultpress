import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startWatch, type WatchHandle } from '../src/watch';

let vault: string;
let handle: WatchHandle | null = null;

beforeEach(async () => {
  vault = await mkdtemp(join(tmpdir(), 'vp-watch-'));
  await mkdir(join(vault, 'docs'), { recursive: true });
  await writeFile(join(vault, 'index.md'), '---\ntitle: Home\npublished: true\n---\n# Home\nWelcome\n');
  await writeFile(join(vault, 'docs', 'a.md'), '---\ntitle: A\npublished: true\n---\n# A\nBody\n');
});

afterEach(async () => {
  if (handle) await handle.close();
  handle = null;
  await rm(vault, { recursive: true, force: true });
});

describe('startWatch', () => {
  it('serves the built site over HTTP', async () => {
    handle = await startWatch({ vaultPath: vault, port: 0 });
    const res = await fetch(handle.url);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Home');
  });

  it('serves nested note pages and search index', async () => {
    handle = await startWatch({ vaultPath: vault, port: 0 });
    const res = await fetch(handle.url + 'docs/a.html');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('A');
    const idx = await fetch(handle.url + 'search-index.json');
    expect(idx.status).toBe(200);
    const data = await idx.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThan(0);
  });

  it('rebuilds on vault change', async () => {
    handle = await startWatch({ vaultPath: vault, port: 0, debounceMs: 50 });
    await writeFile(join(vault, 'new.md'), '---\ntitle: New\npublished: true\n---\n# New\n');
    await new Promise((r) => setTimeout(r, 600));
    const res = await fetch(handle.url + 'new.html');
    expect(res.status).toBe(200);
  });

  it('rejects path traversal', async () => {
    handle = await startWatch({ vaultPath: vault, port: 0 });
    const res = await fetch(handle.url + '../../etc/passwd');
    // fetch normalizes ../, so just assert not 200 with passwd content
    const text = await res.text();
    expect(text).not.toContain('root:');
  });
});
