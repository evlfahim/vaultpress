export interface VaultPressPluginSettings {
  theme: string;
  title: string;
  includeDrafts: boolean;
  includePrivate: boolean;
  outDir: string;
  pdfOutDir: string;
  scheduleTrigger: 'on-change' | 'daily' | 'weekly';
  scheduleAction: 'build' | 'pdf';
}

export const DEFAULT_SETTINGS: VaultPressPluginSettings = {
  theme: 'default',
  title: 'VaultPress',
  includeDrafts: false,
  includePrivate: false,
  outDir: '_site',
  pdfOutDir: '_pdf',
  scheduleTrigger: 'on-change',
  scheduleAction: 'build',
};

export function mergeSettings(partial: Partial<VaultPressPluginSettings> | null | undefined): VaultPressPluginSettings {
  return { ...DEFAULT_SETTINGS, ...(partial ?? {}) };
}
