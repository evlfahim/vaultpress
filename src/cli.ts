import { buildSite } from './builder';
import { exportPdf } from './pdf';
import { startWatch } from './watch';
import { runScheduledJob, type Trigger, type ScheduleAction } from './scheduler';
import { join } from 'node:path';

const USAGE = `VaultPress CLI — Obsidian vault -> static site / PDF

Usage: vaultpress <command> [options]

Commands:
  build     Build a static site from a vault
  serve     Build and serve the site locally with watch mode
  export    Export a PDF from a vault (or single note)
  schedule  Run a scheduled job once (on-change/daily/weekly)

Options:
  --vault <path>      Vault path (default: .)
  --out <path>        Output dir (build: <vault>/_site, export: <vault>/_pdf)
  --theme <name>      Theme (default: default)
  --title <text>      Site/document title
  --drafts            Include draft notes
  --private           Include private notes
  --note <path>       Restrict export to a single note (vault-relative)
  --port <n>          Port for serve (default: 4173)
  --trigger <t>       on-change|daily|weekly (schedule)
  --action <a>        build|pdf (schedule)
  --state <path>      Schedule state file (default: <vault>/.vaultpress-schedule.json)
  --help              Show this help
`;

interface Args { _: string[]; [k: string]: string | boolean | string[] | undefined }

function parseArgs(argv: string[]): Args {
  const args: Args = { _: [] as string[] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[key] = true;
      else { args[key] = next; i++; }
    } else args._.push(a);
  }
  return args;
}

function str(v: unknown, fallback?: string): string | undefined {
  return typeof v === 'string' ? v : fallback;
}

export async function run(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  const cmd = args._[0];
  if (!cmd || args.help || args.h) { console.log(USAGE); return cmd ? 0 : 1; }
  const vaultPath = str(args.vault, '.')!;
  const theme = str(args.theme, 'default');
  const title = str(args.title);
  const includeDrafts = args.drafts === true;
  const includePrivate = args.private === true;

  try {
    if (cmd === 'build') {
      const outDir = str(args.out, join(vaultPath, '_site'))!;
      const res = await buildSite({ vaultPath, outDir, theme, includeDrafts, includePrivate, siteTitle: title });
      console.log(`Built ${res.pages.length} pages -> ${res.outDir}`);
      if (res.cycles.length) console.log(`Warning: ${res.cycles.length} include cycle(s) detected`);
      return 0;
    }
    if (cmd === 'serve') {
      const port = Number(str(args.port, '4173'));
      const handle = await startWatch({ vaultPath, outDir: str(args.out, join(vaultPath, '_site'))!, theme, includeDrafts, includePrivate, siteTitle: title, port, onBuild: (r) => {
        if (r instanceof Error) console.error('Rebuild failed:', r.message);
        else console.log(`Rebuilt ${r.pages.length} pages`);
      }});
      console.log(`Serving ${vaultPath} at ${handle.url} (Ctrl+C to stop)`);
      await new Promise<void>((resolve) => {
        const stop = async () => { await handle.close(); resolve(); };
        process.on('SIGINT', stop); process.on('SIGTERM', stop);
      });
      return 0;
    }
    if (cmd === 'export') {
      const outDir = str(args.out, join(vaultPath, '_pdf'))!;
      const res = await exportPdf({ vaultPath, outDir, theme, includeDrafts, includePrivate, title, notePath: str(args.note) });
      console.log(`PDF HTML: ${res.htmlPath} (${res.noteCount} notes)`);
      if (res.pdfPath) console.log(`PDF: ${res.pdfPath}`);
      else console.log(`PDF not rendered: ${res.reason ?? 'headless renderer unavailable'}`);
      return 0;
    }
    if (cmd === 'schedule') {
      const trigger = (str(args.trigger, 'on-change') as Trigger);
      const action = (str(args.action, 'build') as ScheduleAction);
      if (!['on-change', 'daily', 'weekly'].includes(trigger)) { console.error(`Invalid trigger: ${trigger}`); return 2; }
      if (!['build', 'pdf'].includes(action)) { console.error(`Invalid action: ${action}`); return 2; }
      const res = await runScheduledJob({
        trigger, action, vaultPath,
        stateFile: str(args.state),
        outDir: str(args.out),
        pdfOutDir: str(args.out),
        theme, includeDrafts, includePrivate, siteTitle: title,
      });
      if (!res.ran) { console.log(`Skipped: ${res.reason}`); return 0; }
      console.log(`Ran ${action}: ${res.output}`);
      return 0;
    }
    console.error(`Unknown command: ${cmd}\n`); console.log(USAGE); return 2;
  } catch (err) {
    console.error('Error:', err instanceof Error ? err.message : err);
    return 1;
  }
}

// Run only when executed directly (not imported by tests)
const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  run(process.argv.slice(2)).then((code) => process.exit(code));
}
