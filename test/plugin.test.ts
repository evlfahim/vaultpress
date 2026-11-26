import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, mergeSettings } from '../plugin/defaults';

describe('plugin settings', () => {
  it('merges partial settings with defaults', () => {
    const s = mergeSettings({ theme: 'dark', includeDrafts: true });
    expect(s.theme).toBe('dark');
    expect(s.includeDrafts).toBe(true);
    expect(s.title).toBe(DEFAULT_SETTINGS.title);
    expect(s.outDir).toBe(DEFAULT_SETTINGS.outDir);
  });

  it('returns defaults for null/undefined', () => {
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('does not mutate defaults', () => {
    const s = mergeSettings({ theme: 'minimal' });
    s.theme = 'dark';
    expect(DEFAULT_SETTINGS.theme).toBe('default');
  });
});
