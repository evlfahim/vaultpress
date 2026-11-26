import { watch, type FSWatcher } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, resolve, relative } from 'node:path';
import { buildSite, type BuildOptions, type BuildResult } from './builder';

export interface WatchOptions extends BuildOptions {
  port?: number; // default 4173
  debounceMs?: number; // default 200
  onBuild?: (result: BuildResult | Error) => void;
}

export interface WatchHandle {
  url: string;
  port: number;
  outDir: string;
  rebuild: () => Promise<BuildResult>;
  close: () => Promise<void>;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function safeJoin(root: string, urlPath: string): string | null {
  const decoded = decodeURIComponent(urlPath.split('?')[0]!);
  const rel = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const abs = resolve(join(root, rel));
  if (!abs.startsWith(resolve(root))) return null;
  return abs;
}

async function serveFile(root: string, urlPath: string): Promise<{ status: number; body: Buffer | string; contentType: string }> {
  let abs = safeJoin(root, urlPath);
  if (!abs) return { status: 403, body: 'Forbidden', contentType: 'text/plain' };
  try {
    const st = await stat(abs);
    if (st.isDirectory()) abs = join(abs, 'index.html');
  } catch {
    if (!extname(abs)) abs = join(abs, 'index.html');
  }
  try {
    const body = await readFile(abs);
    const contentType = MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream';
    return { status: 200, body, contentType };
  } catch {
    // SPA-ish fallback: serve index.html for unknown paths
    try {
      const body = await readFile(join(root, 'index.html'));
      return { status: 200, body, contentType: MIME['.html']! };
    } catch {
      return { status: 404, body: 'Not found', contentType: 'text/plain' };
    }
  }
}

export async function startWatch(options: WatchOptions): Promise<WatchHandle> {
  const outDir = options.outDir ?? join(options.vaultPath, '_site');
  const debounceMs = options.debounceMs ?? 200;
  const port = options.port ?? 4173;

  let building = false;
  let pending = false;
  let lastResult: BuildResult | null = null;

  async function rebuild(): Promise<BuildResult> {
    if (building) { pending = true; return lastResult as BuildResult; }
    building = true;
    try {
      const result = await buildSite({ ...options, outDir });
      lastResult = result;
      options.onBuild?.(result);
      return result;
    } catch (err) {
      options.onBuild?.(err as Error);
      throw err;
    } finally {
      building = false;
      if (pending) { pending = false; void rebuild().catch(() => {}); }
    }
  }

  await rebuild();

  const server: Server = createServer((req, res) => {
    serveFile(outDir, req.url ?? '/').then(({ status, body, contentType }) => {
      res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
      res.end(body);
    }).catch(() => {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Internal error');
    });
  });

  await new Promise<void>((resolveListen) => server.listen(port, '127.0.0.1', resolveListen));
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  let timer: NodeJS.Timeout | null = null;
  let watcher: FSWatcher | null = null;
  try {
    watcher = watch(options.vaultPath, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      const name = String(filename);
      if (name.includes('_site') || name.includes('_pdf') || name.includes('node_modules') || name.startsWith('.')) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void rebuild().catch(() => {}); }, debounceMs);
    });
  } catch {
    // recursive watch unsupported on some platforms; fall back to non-recursive
    try {
      watcher = watch(options.vaultPath, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { void rebuild().catch(() => {}); }, debounceMs);
      });
    } catch {
      watcher = null;
    }
  }

  return {
    url: `http://127.0.0.1:${actualPort}/`,
    port: actualPort,
    outDir,
    rebuild,
    close: () => new Promise<void>((resolveClose) => {
      if (timer) clearTimeout(timer);
      watcher?.close();
      server.close(() => resolveClose());
    }),
  };
}
