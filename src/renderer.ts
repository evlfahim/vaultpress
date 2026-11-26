import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScannedNote } from './scanner';

export interface RenderedNote {
  path: string;
  title: string;
  html: string;
  mermaidBlocks: string[];
  images: string[]; // vault-relative image paths
  includesInlined: string[]; // paths inlined
}

export interface RenderOptions {
  vaultPath: string;
  notes: ScannedNote[];
  maxIncludeDepth?: number;
}

const IMAGE_MD_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const IMAGE_WIKI_RE = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
const WIKILINK_RE = /(?<!!)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g;
const MERMAID_RE = /```mermaid\s*\n([\s\S]*?)```/g;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function resolveVaultPath(target: string, fromPath: string): string {
  const dir = fromPath.includes('/') ? fromPath.slice(0, fromPath.lastIndexOf('/')) : '';
  const raw = target.startsWith('/') ? target.slice(1) : dir ? `${dir}/${target}` : target;
  const parts: string[] = [];
  for (const p of raw.split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') parts.pop();
    else parts.push(p);
  }
  return parts.join('/');
}

function notePathToHref(path: string): string {
  return path.replace(/\.md$/i, '.html');
}

export function detectImages(body: string, fromPath: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  IMAGE_MD_RE.lastIndex = 0;
  while ((m = IMAGE_MD_RE.exec(body))) {
    const src = m[2]!;
    if (/^(https?:)?\/\//.test(src) || src.startsWith('data:')) continue;
    out.push(resolveVaultPath(src, fromPath));
  }
  IMAGE_WIKI_RE.lastIndex = 0;
  while ((m = IMAGE_WIKI_RE.exec(body))) {
    const target = m[1]!.trim();
    if (/^(https?:)?\/\//.test(target)) continue;
    out.push(resolveVaultPath(target, fromPath));
  }
  return [...new Set(out)];
}

export function detectMermaid(body: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  MERMAID_RE.lastIndex = 0;
  while ((m = MERMAID_RE.exec(body))) out.push(m[1]!.trim());
  return out;
}

async function inlineIncludes(
  body: string,
  fromPath: string,
  vaultPath: string,
  notesByPath: Map<string, ScannedNote>,
  seen: Set<string>,
  depth: number,
  maxDepth: number,
  inlined: string[],
): Promise<string> {
  const re = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
  const matches: { start: number; end: number; target: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const target = m[1]!.trim();
    if (!target) continue;
    // Only treat as include if the target itself is a markdown note; otherwise it's an image
    if (!/\.md$/i.test(target)) continue;
    const resolved = resolveVaultPath(target, fromPath);
    matches.push({ start: m.index, end: m.index + m[0].length, target: resolved });
  }
  if (matches.length === 0) return body;
  let out = '';
  let cursor = 0;
  for (const match of matches) {
    out += body.slice(cursor, match.start);
    cursor = match.end;
    if (depth >= maxDepth) { out += `<!-- include depth limit: ${escapeHtml(match.target)} -->`; continue; }
    if (seen.has(match.target)) { out += `<!-- include cycle: ${escapeHtml(match.target)} -->`; continue; }
    const targetNote = notesByPath.get(match.target);
    if (!targetNote) {
      // try reading raw file even if not scanned (e.g., non-md)
      try {
        const raw = await readFile(join(vaultPath, match.target), 'utf8');
        out += `\n${raw}\n`;
        inlined.push(match.target);
      } catch {
        out += `<!-- missing include: ${escapeHtml(match.target)} -->`;
      }
      continue;
    }
    inlined.push(match.target);
    const nextSeen = new Set(seen);
    nextSeen.add(match.target);
    const inner = await inlineIncludes(targetNote.body, match.target, vaultPath, notesByPath, nextSeen, depth + 1, maxDepth, inlined);
    out += `\n${inner}\n`;
  }
  out += body.slice(cursor);
  return out;
}

function markdownToHtml(md: string, fromPath: string): string {
  // Escape HTML first (except code blocks handled below)
  const codeBlocks: string[] = [];
  let text = md.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    codeBlocks.push(`<pre><code class="language-${escapeHtml(lang || 'text')}">${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`);
    return `\x00CODE${codeBlocks.length - 1}\x00`;
  });
  text = escapeHtml(text);

  // Inline code
  text = text.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  // Bold / italic
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  // Images (markdown)
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, alt, src) => {
    return `<img src="${src}" alt="${alt}" loading="lazy">`;
  });
  // Links
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  // Wiki-links -> internal links
  text = text.replace(/(?<!!)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, target, label) => {
    const t = target.trim();
    const href = notePathToHref(t.endsWith('.md') ? t : `${t}.md`);
    const text = label || t.split('/').pop()!.replace(/\.md$/i, '');
    return `<a href="${href}">${text}</a>`;
  });
  // Headings
  text = text.replace(/^(#{1,6})\s+(.+)$/gm, (_, hashes, title) => {
    const level = hashes.length;
    return `<h${level}>${title.trim()}</h${level}>`;
  });
  // Paragraphs: split on blank lines
  const blocks = text.split(/\n{2,}/);
  const html = blocks.map((block: string) => {
    const trimmed = block.trim();
    if (!trimmed) return '';
    if (/^<(h[1-6]|pre|ul|ol|blockquote|hr)/.test(trimmed)) return trimmed;
    if (/^(\x00CODE\d+\x00)$/.test(trimmed)) return trimmed;
    // lists
    if (/^([-*]|\d+\.)\s+/m.test(trimmed)) {
      const isOrdered = /^\d+\./m.test(trimmed);
      const items = trimmed.split(/\n/).filter((l) => l.trim()).map((l) => `<li>${l.replace(/^([-*]|\d+\.)\s+/, '')}</li>`).join('');
      return `<${isOrdered ? 'ol' : 'ul'}>${items}</${isOrdered ? 'ol' : 'ul'}>`;
    }
    return `<p>${trimmed.replace(/\n/g, '<br>')}</p>`;
  }).filter(Boolean).join('\n');

  return html.replace(/\x00CODE(\d+)\x00/g, (_, i) => codeBlocks[Number(i)]!);
}

export async function renderNote(note: ScannedNote, options: RenderOptions): Promise<RenderedNote> {
  const notesByPath = new Map(options.notes.map((n) => [n.path, n]));
  const inlined: string[] = [];
  const body = await inlineIncludes(note.body, note.path, options.vaultPath, notesByPath, new Set([note.path]), 0, options.maxIncludeDepth ?? 10, inlined);
  const mermaidBlocks = detectMermaid(body);
  const images = detectImages(body, note.path);
  const html = markdownToHtml(body, note.path);
  return { path: note.path, title: note.title, html, mermaidBlocks, images, includesInlined: [...new Set(inlined)] };
}

export async function renderVault(notes: ScannedNote[], vaultPath: string): Promise<RenderedNote[]> {
  const out: RenderedNote[] = [];
  for (const note of notes) {
    out.push(await renderNote(note, { vaultPath, notes }));
  }
  return out;
}
