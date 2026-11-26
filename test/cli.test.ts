import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../src/cli';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vp-cli-'));
  await mkdir(join(dir, 'notes'), { recursive: true });
  await writeFile(join(dir, 'notes', 'a.md'), '---\ntitle: A\npublished: true\n---\n# A\n');
  await writeFile(join(dir, 'notes', 'b.md'), '---\nstatus: draft\n---\n# B\n');
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('CLI', () => {
  it('build produces site', async () => {
    const out = join(dir, 'out');
    const code = await run(['build', '--vault', dir, '--out', out]);
    expect(code).toBe(0);
    const idx = JSON.parse(await readFile(join(out, 'search-index.json'), 'utf8'));
    expect(idx).toHaveLength(1);
  });
  it('export writes print.html', async () => {
    const out = join(dir, 'pdf');
    const code = await run(['export', '--vault', dir, '--out', out]);
    expect(code).toBe(0);
    const html = await readFile(join(out, 'print.html'), 'utf8');
    expect(html).toContain('A');
  });
  it('schedule runs then skips on unchanged vault', async () => {
    const code1 = await run(['schedule', '--vault', dir, '--trigger', 'on-change', '--action', 'build']);
    expect(code1).toBe(0);
    const code2 = await run(['schedule', '--vault', dir, '--trigger', 'on-change', '--action', 'build']);
    expect(code2).toBe(0);
  });
  it('unknown command returns 2', async () => {
    expect(await run(['bogus'])).toBe(2);
  });
});
