// Egyetlen, önállóan is megnyitható index.html-t készít az src/ tartalmából.
// --serve: fejlesztői szerver, minden mentés után újraépít.
import * as esbuild from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const serve = process.argv.includes('--serve');

const inline = {
  name: 'inline-html',
  setup(build) {
    build.onEnd(async (result) => {
      if (result.errors.length) return;
      const js = result.outputFiles[0].text.replaceAll('</script', '<\\/script');
      const html = await readFile('src/index.html', 'utf8');
      await writeFile('index.html', html.replace('<!-- GAME -->', () => `<script>${js}</script>`));
      console.log('index.html kész');
    });
  },
};

const options = {
  entryPoints: ['src/main.js'],
  bundle: true, minify: true, write: false,
  format: 'iife', target: 'es2020', legalComments: 'inline',
  plugins: [inline],
};

if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const files = await esbuild.context({});
  await files.serve({ servedir: '.', host: '127.0.0.1', port: 8000 });
  console.log('http://localhost:8000');
} else {
  await esbuild.build(options);
}
