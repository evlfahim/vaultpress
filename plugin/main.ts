import { Notice, Plugin } from 'obsidian';
import { join } from 'node:path';
import { buildSite } from '../src/builder';
import { exportPdf } from '../src/pdf';
import { runScheduledJob } from '../src/scheduler';
import { DEFAULT_SETTINGS, mergeSettings, type VaultPressPluginSettings } from './defaults';
import { VaultPressSettingTab } from './settings';

export default class VaultPressPlugin extends Plugin {
  settings: VaultPressPluginSettings = { ...DEFAULT_SETTINGS };
  private statusBarEl: HTMLElement | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.setText('VaultPress');

    this.addCommand({
      id: 'build-site',
      name: 'Build static site',
      callback: () => this.buildSite(),
    });

    this.addCommand({
      id: 'export-pdf',
      name: 'Export PDF',
      callback: () => this.exportPdf(),
    });

    this.addCommand({
      id: 'run-scheduled-job',
      name: 'Run scheduled job',
      callback: () => this.runScheduled(),
    });

    this.addCommand({
      id: 'build-current-note',
      name: 'Build current note (PDF)',
      callback: () => this.exportCurrentNote(),
    });

    this.addSettingTab(new VaultPressSettingTab(this.app, this));
  }

  onunload(): void {
    this.statusBarEl?.remove();
    this.statusBarEl = null;
  }

  async loadSettings(): Promise<void> {
    this.settings = mergeSettings(await this.loadData() as Partial<VaultPressPluginSettings> | null);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private vaultPath(): string {
    return (this.app.vault.adapter as { basePath?: string }).basePath ?? '';
  }

  private async buildSite(): Promise<void> {
    try {
      this.setStatus('Building…');
      const result = await buildSite({
        vaultPath: this.vaultPath(),
        outDir: join(this.vaultPath(), this.settings.outDir),
        theme: this.settings.theme,
        includeDrafts: this.settings.includeDrafts,
        includePrivate: this.settings.includePrivate,
        siteTitle: this.settings.title,
      });
      this.setStatus(`Built ${result.pages.length} pages`);
      new Notice(`VaultPress: built ${result.pages.length} pages`);
    } catch (err) {
      this.setStatus('Build failed');
      new Notice(`VaultPress build failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async exportPdf(): Promise<void> {
    try {
      this.setStatus('Exporting PDF…');
      const result = await exportPdf({
        vaultPath: this.vaultPath(),
        outDir: join(this.vaultPath(), this.settings.pdfOutDir),
        theme: this.settings.theme,
        includeDrafts: this.settings.includeDrafts,
        includePrivate: this.settings.includePrivate,
        title: this.settings.title,
      });
      this.setStatus('PDF exported');
      new Notice(`VaultPress: PDF exported (${result.noteCount} notes)`);
    } catch (err) {
      this.setStatus('PDF failed');
      new Notice(`VaultPress PDF failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async exportCurrentNote(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (!file) { new Notice('VaultPress: no active note'); return; }
    try {
      this.setStatus('Exporting note…');
      const result = await exportPdf({
        vaultPath: this.vaultPath(),
        outDir: join(this.vaultPath(), this.settings.pdfOutDir),
        theme: this.settings.theme,
        includeDrafts: true,
        includePrivate: true,
        title: this.settings.title,
        notePath: file.path,
      });
      this.setStatus('Note exported');
      new Notice(`VaultPress: exported "${file.basename}"`);
    } catch (err) {
      this.setStatus('Export failed');
      new Notice(`VaultPress export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async runScheduled(): Promise<void> {
    try {
      this.setStatus('Running schedule…');
      const result = await runScheduledJob({
        trigger: this.settings.scheduleTrigger,
        action: this.settings.scheduleAction,
        vaultPath: this.vaultPath(),
        outDir: join(this.vaultPath(), this.settings.outDir),
        pdfOutDir: join(this.vaultPath(), this.settings.pdfOutDir),
        theme: this.settings.theme,
        includeDrafts: this.settings.includeDrafts,
        includePrivate: this.settings.includePrivate,
        siteTitle: this.settings.title,
      });
      this.setStatus(result.ran ? 'Scheduled job ran' : 'Scheduled job skipped');
      new Notice(result.ran ? `VaultPress: ${this.settings.scheduleAction} ran` : `VaultPress: skipped (${result.reason})`);
    } catch (err) {
      this.setStatus('Schedule failed');
      new Notice(`VaultPress schedule failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private setStatus(text: string): void {
    if (this.statusBarEl) this.statusBarEl.setText(`VaultPress: ${text}`);
  }
}
