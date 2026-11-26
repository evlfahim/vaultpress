import esbuild from 'esbuild';

const prod = process.argv.includes('production');

await esbuild.build({
  entryPoints: ['plugin/main.ts'],
  bundle: true,
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  format: 'cjs',
  target: 'es2020',
  platform: 'node',
  outfile: 'dist/plugin/main.js',
  sourcemap: prod ? false : 'inline',
  minify: prod,
  logLevel: 'info',
});
