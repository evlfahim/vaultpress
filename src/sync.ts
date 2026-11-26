import { mkdtemp, mkdir, readFile, writeFile, copyFile, readdir, rm, stat, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, dirname, posix } from 'node:path';
import { buildSite, type BuildOptions } from './builder';

export interface PushOptions extends BuildOptions {
  targetDir: string; // external static-site project folder (e.g. Astro public/, Hugo content/)
  clean?: boolean; // remove previously-pushed files that no longer exist (default true)
}

export interface PushResult {
  targetDir: string;
  files: string[]; // vault-relative html paths written
  copied: string[]; // all files copied into targetDir (relative paths)
  removed: string[]; // stale files removed (clean mode)
  cycles: string[][];
}

export interface PullOptions {
  targetDir: string; // external project folder containing .md files
  vaultPath: string; // vault to import into
  overwrite?: boolean; // overwrite existing vault files (default false)
}

export interface PullResult {
  files: string[]; // vault-relative paths written
  skipped: string[]; // paths skipped (existing, no overwrite)
}

const MANIFEST = '.vaultpress-manifest.json';

async function walkFiles(dir: string, base: string, out: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      await walkFiles(full, base, out);
    } else if (e.isFile()) {
      out.push(relative(base, full).split('\\').join('/'));
    }
  }
}

async function readManifest(targetDir: string): Promise<string[]> {
  try {
    const raw = await readFile(join(targetDir, MANIFEST), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function writeManifest(targetDir: string, files: string[]): Promise<void> {
  await writeFile(join(targetDir, MANIFEST), JSON.stringify(files.sort(), null, 2), 'utf8');
}

/** Build the vault site and copy it into an external static-site project folder. */
export async function syncPush(options: PushOptions): Promise<PushResult> {
  const { targetDir, clean = true, ...buildOpts } = options;
  const staging = await mkdtemp(join(tmpdir(), 'vp-sync-'));
  try {
    const build = await buildSite({ ...buildOpts, outDir: staging });

    const files: string[] = [];
    await walkFiles(staging, staging, files);

    const copied: string[] = [];
    for (const rel of files) {
      const dest = join(targetDir, rel);
      await mkdir(dirname(dest), { recursive: true });
      await copyFile(join(staging, rel), dest);
      copied.push(rel);
    }

    const removed: string[] = [];
    if (clean) {
      const prev = await readManifest(targetDir);
      const keep = new Set(copied);
      for (const rel of prev) {
        if (rel === MANIFEST) continue;
        if (!keep.has(rel)) {
          const full = join(targetDir, rel);
          try {
            await rm(full, { force: true });
            removed.push(rel);
          } catch {
            // ignore
          }
        }
      }
    }

    await writeManifest(targetDir, copied);
    return { targetDir, files: build.pages, copied, removed, cycles: build.cycles };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

/** Import pushed files (markdown, HTML, and assets) from an external project folder into the vault. */
export async function syncPull(options: PullOptions): Promise<PullResult> {
  const { targetDir, vaultPath, overwrite = false } = options;
  const files: string[] = [];
  const skipped: string[] = [];

  const all: string[] = [];
  await walkFiles(targetDir, targetDir, all);
  const importable = all
    .filter((f) => f !== MANIFEST)
    .filter((f) => {
      const lower = f.toLowerCase();
      return lower.endsWith('.md') || lower.endsWith('.html') || !lower.endsWith('.json');
    })
    .sort();

  for (const rel of importable) {
    const dest = join(vaultPath, rel);
    try {
      await access(dest);
      if (!overwrite) {
        skipped.push(rel);
        continue;
      }
    } catch {
      // does not exist
    }
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(targetDir, rel), dest);
    files.push(rel);
  }

  return { files, skipped };
}
