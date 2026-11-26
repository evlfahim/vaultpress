import { App, PluginSettingTab, Setting } from 'obsidian';
import type { VaultPressPluginSettings } from './defaults';

export class VaultPressSettingTab extends PluginSettingTab {
  plugin: { settings: VaultPressPluginSettings; saveSettings: () => Promise<void> };

  constructor(app: App, plugin: { settings: VaultPressPluginSettings; saveSettings: () => Promise<void> }) {
    super(app, plugin as never);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'VaultPress' });

    new Setting(containerEl)
      .setName('Theme')
      .setDesc('Theme preset for builds and PDFs')
      .addDropdown((d) => d
        .addOption('default', 'Default')
        .addOption('minimal', 'Minimal')
        .addOption('dark', 'Dark')
        .setValue(this.plugin.settings.theme)
        .onChange(async (v) => { this.plugin.settings.theme = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Site title')
      .setDesc('Title used in the built site and PDF cover')
      .addText((t) => t
        .setValue(this.plugin.settings.title)
        .onChange(async (v) => { this.plugin.settings.title = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Include drafts')
      .setDesc('Include notes marked draft in frontmatter')
      .addToggle((t) => t
        .setValue(this.plugin.settings.includeDrafts)
        .onChange(async (v) => { this.plugin.settings.includeDrafts = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Include private notes')
      .setDesc('Include notes marked private in frontmatter')
      .addToggle((t) => t
        .setValue(this.plugin.settings.includePrivate)
        .onChange(async (v) => { this.plugin.settings.includePrivate = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Output folder')
      .setDesc('Vault-relative folder for the built site')
      .addText((t) => t
        .setValue(this.plugin.settings.outDir)
        .onChange(async (v) => { this.plugin.settings.outDir = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('PDF output folder')
      .setDesc('Vault-relative folder for PDF exports')
      .addText((t) => t
        .setValue(this.plugin.settings.pdfOutDir)
        .onChange(async (v) => { this.plugin.settings.pdfOutDir = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Schedule trigger')
      .setDesc('When the scheduled job should run')
      .addDropdown((d) => d
        .addOption('on-change', 'On change')
        .addOption('daily', 'Daily')
        .addOption('weekly', 'Weekly')
        .setValue(this.plugin.settings.scheduleTrigger)
        .onChange(async (v) => { this.plugin.settings.scheduleTrigger = v as VaultPressPluginSettings['scheduleTrigger']; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName('Schedule action')
      .setDesc('What the scheduled job does')
      .addDropdown((d) => d
        .addOption('build', 'Build site')
        .addOption('pdf', 'Export PDF')
        .setValue(this.plugin.settings.scheduleAction)
        .onChange(async (v) => { this.plugin.settings.scheduleAction = v as VaultPressPluginSettings['scheduleAction']; await this.plugin.saveSettings(); }));
  }
}
