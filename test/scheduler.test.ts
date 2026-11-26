import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runScheduledJob, shouldRun, loadState, saveState } from '../src/scheduler';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vp-sched-'));
  await mkdir(join(dir, 'vault'), { recursive: true });
  await writeFile(join(dir, 'vault', 'note.md'), '---\ntitle: Hello\npublished: true\n---\n# Hello\n\nSome content.\n');
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('shouldRun', () => {
  it('on-change runs first time and skips when unchanged', () => {
    const now = new Date();
    expect(shouldRun('on-change', { runs: 0 }, now, 'h1').run).toBe(true);
    expect(shouldRun('on-change', { runs: 1, lastHash: 'h1' }, now, 'h1').run).toBe(false);
    expect(shouldRun('on-change', { runs: 1, lastHash: 'h1' }, now, 'h2').run).toBe(true);
  });
  it('daily runs when never run, skips within a day', () => {
    const now = new Date();
    expect(shouldRun('daily', { runs: 0 }, now, 'h').run).toBe(true);
    const recent = { runs: 1, lastRun: new Date(now.getTime() - 1000).toISOString() };
    expect(shouldRun('daily', recent, now, 'h').run).toBe(false);
    const old = { runs: 1, lastRun: new Date(now.getTime() - 25 * 3600 * 1000).toISOString() };
    expect(shouldRun('daily', old, now, 'h').run).toBe(true);
  });
  it('weekly runs after 7 days', () => {
    const now = new Date();
    const old = { runs: 1, lastRun: new Date(now.getTime() - 8 * 24 * 3600 * 1000).toISOString() };
    expect(shouldRun('weekly', old, now, 'h').run).toBe(true);
    const recent = { runs: 1, lastRun: new Date(now.getTime() - 2 * 24 * 3600 * 1000).toISOString() };
    expect(shouldRun('weekly', recent, now, 'h').run).toBe(false);
  });
});

describe('runScheduledJob', () => {
  it('builds site on first on-change run and skips on second', async () => {
    const vaultPath = join(dir, 'vault');
    const outDir = join(dir, 'out');
    const r1 = await runScheduledJob({ trigger: 'on-change', action: 'build', vaultPath, outDir });
    expect(r1.ran).toBe(true);
    expect(r1.state.runs).toBe(1);
    const r2 = await runScheduledJob({ trigger: 'on-change', action: 'build', vaultPath, outDir });
    expect(r2.ran).toBe(false);
  });
  it('runs pdf action and writes state file', async () => {
    const vaultPath = join(dir, 'vault');
    const pdfOutDir = join(dir, 'pdf');
    const r = await runScheduledJob({ trigger: 'daily', action: 'pdf', vaultPath, pdfOutDir });
    expect(r.ran).toBe(true);
    const state = await loadState(join(vaultPath, '.vaultpress-schedule.json'));
    expect(state.runs).toBe(1);
    expect(state.lastRun).toBeTruthy();
    const html = await readFile(join(pdfOutDir, 'print.html'), 'utf8');
    expect(html).toContain('Hello');
  });
  it('daily trigger skips within interval', async () => {
    const vaultPath = join(dir, 'vault');
    const outDir = join(dir, 'out');
    await runScheduledJob({ trigger: 'daily', action: 'build', vaultPath, outDir });
    const r2 = await runScheduledJob({ trigger: 'daily', action: 'build', vaultPath, outDir });
    expect(r2.ran).toBe(false);
  });
});
