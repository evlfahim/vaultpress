import { describe, it, expect } from 'vitest';
import { getTheme, listThemes, extractHeadings, renderTocHtml, buildVaultToc, renderPage, injectHeadingIds } from '../src/theme';

describe('theme engine', () => {
  it('provides default/minimal/dark presets', () => {
    expect(listThemes().map((t) => t.name).sort()).toEqual(['dark', 'default', 'minimal']);
    expect(getTheme('dark').css).toContain('--vp-bg');
    expect(getTheme('nonexistent').name).toBe('default');
  });

  it('extracts headings and builds TOC with slug ids', () => {
    const html = '<h1>Hello World</h1><p>x</p><h2>Second Section</h2><h2>Second Section</h2>';
    const toc = extractHeadings(html);
    expect(toc.map((t) => t.id)).toEqual(['hello-world', 'second-section', 'second-section-1']);
    const tocHtml = renderTocHtml(toc);
    expect(tocHtml).toContain('href="#hello-world"');
    const withIds = injectHeadingIds(html);
    expect(withIds).toContain('<h1 id="hello-world">');
  });

  it('builds vault TOC from the given notes (caller filters visibility)', () => {
    const toc = buildVaultToc([
      { path: 'b.md', title: 'B', status: 'published', includes: [], frontmatter: {}, body: '' },
      { path: 'a.md', title: 'A', status: 'draft', includes: [], frontmatter: {}, body: '' },
      { path: 'c.md', title: 'C', status: 'private', includes: [], frontmatter: {}, body: '' },
    ]);
    expect(toc.map((t) => t.path)).toEqual(['a.md', 'b.md', 'c.md']);
  });

  it('renders a full page with theme CSS and TOC', () => {
    const page = renderPage({ title: 'T', bodyHtml: '<h1>Hi</h1><p>body</p>', theme: 'dark', noteToc: extractHeadings('<h1>Hi</h1>') });
    expect(page).toContain('<!DOCTYPE html>');
    expect(page).toContain('--vp-bg');
    expect(page).toContain('vp-toc');
    expect(page).toContain('id="hi"');
  });
});
