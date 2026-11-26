import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, posix } from 'node:path';

export type NoteStatus = 'published' | 'draft' | 'private';

export interface ScannedNote {
  path: string; // vault-relative POSIX path
  title: string;
  status: NoteStatus;
  includes: string[]; // vault-relative paths of [[includes]] targets
  frontmatter: Record<string, unknown>;
  body: string;
}

export interface ScanResult {
  notes: ScannedNote[];
  cycles: string[][];
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function parseFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  const m = raw.match(FRONTMATTER_RE);
  if (!m) return { data: {}, body: raw };
  const data: Record<string, unknown> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1]!;
    let val: unknown = kv[2]!.trim();
    if (val === '') val = null;
    else if (/^(true|false)$/i.test(val as string)) val = (val as string).toLowerCase() === 'true';
    else if (/^-?\d+(\.\d+)?$/.test(val as string)) val = Number(val);
    else if ((val as string).startsWith('"') && (val as string).endsWith('"')) val = (val as string).slice(1, -1);
    else if ((val as string).startsWith("'") && (val as string).endsWith("'")) val = (val as string).slice(1, -1);
    data[key] = val;
  }
  return { data, body: raw.slice(m[0].length) };
}

function detectTitle(frontmatter: Record<string, unknown>, body: string, path: string): string {
  if (typeof frontmatter.title === 'string' && frontmatter.title.trim()) return frontmatter.title.trim();
  const h = body.match(/^#\s+(.+)$/m);
  if (h && h[1]) return h[1].trim();
  const base = path.split('/').pop()!.replace(/\.md$/i, '');
  return base;
}

function detectIncludes(body: string): string[] {
  const out: string[] = [];
  const re = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const target = m[1]!.trim();
    if (target && /\.md$/i.test(target)) out.push(target);
  }
  return out;
}

async function walk(dir: string, vault: string, out: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name.startsWith('.')) continue;
      await walk(full, vault, out);
    } else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
      out.push(relative(vault, full).split('\\').join('/'));
    }
  }
}

function resolveInclude(target: string, fromPath: string): string {
  const dir = fromPath.includes('/') ? fromPath.slice(0, fromPath.lastIndexOf('/')) : '';
  const raw = target.endsWith('.md') ? target : `${target}.md`;
  const resolved = raw.startsWith('/') ? raw.slice(1) : dir ? `${dir}/${raw}` : raw;
  // normalize
  const parts: string[] = [];
  for (const p of resolved.split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') parts.pop();
    else parts.push(p);
  }
  return parts.join('/');
}

function findCycles(notes: ScannedNote[]): string[][] {
  const byPath = new Map(notes.map((n) => [n.path, n]));
  const cycles: string[][] = [];
  const reported = new Set<string>();
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, number>();
  const stack: string[] = [];

  function dfs(start: string) {
    const stackLocal: string[] = [];
    const path = new Set<string>();
    const visit = (cur: string) => {
      color.set(cur, GRAY);
      stackLocal.push(cur);
      path.add(cur);
      const n = byPath.get(cur);
      if (n) {
        for (const inc of n.includes) {
          if (!byPath.has(inc)) continue;
          const c = color.get(inc) ?? WHITE;
          if (c === WHITE) {
            visit(inc);
          } else if (c === GRAY && path.has(inc)) {
            const idx = stackLocal.indexOf(inc);
            const cycle = stackLocal.slice(idx);
            const key = [...cycle].sort().join('|');
            if (!reported.has(key)) {
              reported.add(key);
              cycles.push(cycle);
            }
          }
        }
      }
      stackLocal.pop();
      path.delete(cur);
      color.set(cur, BLACK);
    };
    visit(start);
  }

  for (const note of notes) {
    if ((color.get(note.path) ?? WHITE) === WHITE) dfs(note.path);
  }
  return cycles;
}

export async function scanVault(vaultPath: string): Promise<ScanResult> {
  const files: string[] = [];
  await walk(vaultPath, vaultPath, files);
  files.sort();

  const notes: ScannedNote[] = [];
  for (const rel of files) {
    const raw = await readFile(join(vaultPath, rel), 'utf8');
    const { data, body } = parseFrontmatter(raw);
    const status: NoteStatus = data.private === true
      ? 'private'
      : data.draft === true || data.published === false
        ? 'draft'
        : 'published';
    const includes = detectIncludes(body).map((t) => resolveInclude(t, rel));
    notes.push({
      path: rel,
      title: detectTitle(data, body, rel),
      status,
      includes,
      frontmatter: data,
      body,
    });
  }

  return { notes, cycles: findCycles(notes) };
}
