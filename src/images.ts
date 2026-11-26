import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import type { RenderedNote } from './renderer';

/** A remote upload hook: given a local asset, return the public URL to use. */
export interface RemoteUploader {
  upload(asset: { path: string; localPath: string }): Promise<string>;
}

export interface MermaidOptions {
  enabled?: boolean;
  /** Custom renderer: returns a data URL or vault-relative path for the rendered diagram. */
  render?: (code: string, index: number, notePath: string) => Promise<string | null>;
}

export interface ImagePipelineOptions {
  vaultPath: string;
  outDir: string;
  rendered: RenderedNote[];
  upload?: RemoteUploader;
  mermaid?: MermaidOptions;
}

export interface ImagePipelineResult {
  assets: string[]; // outDir-relative paths of copied/uploaded assets
  /** vault-relative image path -> public URL/path to use in HTML */
  rewrites: Map<string, string>;
  mermaidImages: { notePath: string; index: number; dest: string }[];
  warnings: string[];
}

/** Copy local images referenced by rendered notes into <outDir>/assets/<vault-path>. */
export async function copyLocalImages(
  vaultPath: string,
  outDir: string,
  rendered: RenderedNote[],
): Promise<{ assets: string[]; warnings: string[] }> {
  const assets: string[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const note of rendered) {
    for (const img of note.images) {
      if (seen.has(img)) continue;
      seen.add(img);
      const src = join(vaultPath, img);
      const dest = join(outDir, 'assets', img);
      try {
        await mkdir(dirname(dest), { recursive: true });
        await copyFile(src, dest);
        assets.push(`assets/${img}`);
      } catch {
        warnings.push(`missing image: ${img} (referenced by ${note.path})`);
      }
    }
  }
  return { assets, warnings };
}

/** Optionally upload copied assets via a remote hook; returns vault-relative -> URL map. */
export async function uploadAssets(
  outDir: string,
  assets: string[],
  upload: RemoteUploader,
  warnings: string[],
): Promise<Map<string, string>> {
  const rewrites = new Map<string, string>();
  for (const asset of assets) {
    const vaultRel = asset.replace(/^assets\//, '');
    try {
      const url = await upload.upload({ path: vaultRel, localPath: join(outDir, asset) });
      if (url) rewrites.set(vaultRel, url);
    } catch (err) {
      warnings.push(`upload failed for ${vaultRel}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return rewrites;
}

/**
 * Render mermaid blocks to images. Uses the provided render hook; without one,
 * mermaid blocks are left as code blocks and a warning is recorded.
 */
export async function renderMermaidBlocks(
  outDir: string,
  rendered: RenderedNote[],
  options: MermaidOptions = {},
): Promise<{ mermaidImages: { notePath: string; index: number; dest: string }[]; warnings: string[] }> {
  const warnings: string[] = [];
  const mermaidImages: { notePath: string; index: number; dest: string }[] = [];
  if (!options.enabled) {
    for (const note of rendered) {
      if (note.mermaidBlocks.length) warnings.push(`mermaid disabled: ${note.mermaidBlocks.length} block(s) in ${note.path} left as code`);
    }
    return { mermaidImages, warnings };
  }
  if (!options.render) {
    for (const note of rendered) {
      if (note.mermaidBlocks.length) warnings.push(`mermaid enabled but no render hook provided: ${note.mermaidBlocks.length} block(s) in ${note.path} left as code`);
    }
    return { mermaidImages, warnings };
  }
  for (const note of rendered) {
    for (let i = 0; i < note.mermaidBlocks.length; i++) {
      try {
        const result = await options.render(note.mermaidBlocks[i]!, i, note.path);
        if (!result) { warnings.push(`mermaid render returned nothing for ${note.path} block ${i + 1}`); continue; }
        if (/^(https?:)?\/\//.test(result) || result.startsWith('data:')) {
          // remote/data URL: record as-is, no file written
          mermaidImages.push({ notePath: note.path, index: i, dest: result });
          continue;
        }
        // treat as vault-relative or absolute path to a rendered file
        const src = result.startsWith('/') ? result : join(outDir, result);
        const dest = join(outDir, 'assets', 'mermaid', note.path.replace(/\.md$/i, '').replace(/[^\w.-]+/g, '-') + `-${i}.png`);
        await mkdir(dirname(dest), { recursive: true });
        const buf = await readFile(src);
        await writeFile(dest, buf);
        mermaidImages.push({ notePath: note.path, index: i, dest: `assets/mermaid/${note.path.replace(/\.md$/i, '').replace(/[^\w.-]+/g, '-')}-${i}.png` });
      } catch (err) {
        warnings.push(`mermaid render failed for ${note.path} block ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  return { mermaidImages, warnings };
}

/** Full pipeline: copy local images, optionally upload, optionally render mermaid. */
export async function processImages(options: ImagePipelineOptions): Promise<ImagePipelineResult> {
  const warnings: string[] = [];
  const { assets, warnings: copyWarnings } = await copyLocalImages(options.vaultPath, options.outDir, options.rendered);
  warnings.push(...copyWarnings);
  let rewrites = new Map<string, string>();
  if (options.upload) {
    rewrites = await uploadAssets(options.outDir, assets, options.upload, warnings);
  }
  const { mermaidImages, warnings: mermaidWarnings } = await renderMermaidBlocks(options.outDir, options.rendered, options.mermaid);
  warnings.push(...mermaidWarnings);
  return { assets, rewrites, mermaidImages, warnings };
}
