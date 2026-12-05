import { readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('./', import.meta.url));
const publicDir = join(root, 'public');
const mediaTypes = {
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};
const media = {};

async function embedMedia(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await embedMedia(path);
    } else if (entry.isFile() && Object.hasOwn(mediaTypes, extname(entry.name).toLowerCase())) {
      const type = mediaTypes[extname(entry.name).toLowerCase()];
      const key = relative(publicDir, path).split(sep).join('/');
      media[key] = `data:${type};base64,${(await readFile(path)).toString('base64')}`;
    }
  }
}

await embedMedia(join(publicDir, 'assets'));
const result = await build({
  root,
  base: './',
  publicDir: false,
  define: { __STANDALONE_MEDIA__: JSON.stringify(media) },
  build: {
    write: false,
    modulePreload: false,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const output = result.output;
const document = output.find((file) => file.fileName === 'index.html');
const script = output.find((file) => file.type === 'chunk' && file.isEntry);
const stylesheet = output.find((file) => file.fileName.endsWith('.css'));

if (!document || !script || !stylesheet || output.length !== 3 ||
    script.imports.length || script.dynamicImports.length) {
  throw new Error('Expected only HTML, one bundled script, and one stylesheet from Vite.');
}

const scriptTag = `<script type="module" crossorigin src="./${script.fileName}"></script>`;
const styleTag = `<link rel="stylesheet" crossorigin href="./${stylesheet.fileName}">`;
const html = String(document.source);
if (!html.includes(scriptTag) || !html.includes(styleTag)) {
  throw new Error('Vite output changed: could not locate the entry script and stylesheet.');
}

const threeLicense = (await readFile(join(root, 'node_modules', 'three', 'LICENSE'), 'utf8')).trim();
const standalone = html
  .replace('<head>', () => `<head>\n    <!-- Three.js license\n${threeLicense}\n    -->`)
  .replace(scriptTag, () => `<script type="module">\n${script.code.replace(/<\/script/gi, '<\\/script')}\n</script>`)
  .replace(styleTag, () => `<style>\n${String(stylesheet.source).replace(/<\/style/gi, '<\\/style')}\n</style>`);
await writeFile(join(root, 'BERSERK.html'), standalone);
console.log(`Created BERSERK.html (${Buffer.byteLength(standalone).toLocaleString('en-US')} bytes).`);
