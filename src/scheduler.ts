import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { buildSite, type BuildOptions } from './builder';
import { exportPdf, type PdfOptions } from './pdf';

export type Trigger = 'on-change' | 'daily' | 'weekly';
export type ScheduleAction = 'build' | 'pdf';

export interface ScheduleJob {
  trigger: Trigger;
  action: ScheduleAction;
  vaultPath: string;
  stateFile?: string; // default <vaultPath>/.vaultpress-schedule.json
  outDir?: string; // build output (default <vaultPath>/_site)
  pdfOutDir?: string; // pdf output dir (default <vaultPath>/_pdf)
  theme?: string;
  includeDrafts?: boolean;
  includePrivate?: boolean;
  siteTitle?: string;
}

export interface ScheduleState {
  lastRun?: string; // ISO timestamp of last successful run
  lastHash?: string; // content hash of vault at last run (on-change)
  runs: number;
}

export interface ScheduleResult {
  ran: boolean;
  reason: string;
  state: ScheduleState;
  output?: string; // path of produced artifact (site dir or pdf path)
}

const DEFAULT_STATE = '.vaultpress-schedule.json';
const DAY_MS = 24 * 60 * 60 * 1000;

export async function loadState(stateFile: string): Promise<ScheduleState> {
  try {
    const raw = await readFile(stateFile, 'utf8');
    const parsed = JSON.parse(raw);
    return { lastRun: parsed.lastRun, lastHash: parsed.lastHash, runs: typeof parsed.runs === 'number' ? parsed.runs : 0 };
  } catch {
    return { runs: 0 };
  }
}

export async function saveState(stateFile: string, state: ScheduleState): Promise<void> {
  await mkdir(dirname(stateFile), { recursive: true });
  await writeFile(stateFile, JSON.stringify(state, null, 2), 'utf8');
}

async function hashVault(vaultPath: string): Promise<string> {
  const hash = createHash('sha256');
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.name === DEFAULT_STATE || e.name === '_site' || e.name === '_pdf' || e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile()) {
        const content = await readFile(full);
        hash.update(full);
        hash.update(content);
      }
    }
  }
  await walk(vaultPath);
  return hash.digest('hex');
}

export function shouldRun(trigger: Trigger, state: ScheduleState, now: Date, vaultHash: string): { run: boolean; reason: string } {
  switch (trigger) {
    case 'on-change':
      if (state.lastHash && state.lastHash === vaultHash) return { run: false, reason: 'vault unchanged' };
      return { run: true, reason: state.lastHash ? 'vault changed' : 'first run' };
    case 'daily': {
      if (!state.lastRun) return { run: true, reason: 'never run' };
      const age = now.getTime() - new Date(state.lastRun).getTime();
      return age >= DAY_MS ? { run: true, reason: 'daily interval elapsed' } : { run: false, reason: `next run in ${Math.ceil((DAY_MS - age) / 60000)} min` };
    }
    case 'weekly': {
      if (!state.lastRun) return { run: true, reason: 'never run' };
      const age = now.getTime() - new Date(state.lastRun).getTime();
      return age >= 7 * DAY_MS ? { run: true, reason: 'weekly interval elapsed' } : { run: false, reason: `next run in ${Math.ceil((7 * DAY_MS - age) / 60000)} min` };
    }
  }
}

export async function runScheduledJob(job: ScheduleJob, now: Date = new Date()): Promise<ScheduleResult> {
  const stateFile = job.stateFile ?? join(job.vaultPath, DEFAULT_STATE);
  const state = await loadState(stateFile);
  const vaultHash = await hashVault(job.vaultPath);
  const decision = shouldRun(job.trigger, state, now, vaultHash);
  if (!decision.run) return { ran: false, reason: decision.reason, state };

  let output: string | undefined;
  if (job.action === 'build') {
    const outDir = job.outDir ?? join(job.vaultPath, '_site');
    const opts: BuildOptions = { vaultPath: job.vaultPath, outDir, theme: job.theme, includeDrafts: job.includeDrafts, includePrivate: job.includePrivate, siteTitle: job.siteTitle };
    const res = await buildSite(opts);
    output = res.outDir;
  } else {
    const pdfOutDir = job.pdfOutDir ?? join(job.vaultPath, '_pdf');
    const opts: PdfOptions = { vaultPath: job.vaultPath, outDir: pdfOutDir, theme: job.theme, includeDrafts: job.includeDrafts, includePrivate: job.includePrivate, title: job.siteTitle };
    const res = await exportPdf(opts);
    output = res.pdfPath ?? res.htmlPath;
  }

  const newState: ScheduleState = { lastRun: now.toISOString(), lastHash: vaultHash, runs: state.runs + 1 };
  await saveState(stateFile, newState);
  return { ran: true, reason: decision.reason, state: newState, output };
}
