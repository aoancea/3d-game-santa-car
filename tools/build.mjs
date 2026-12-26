// node tools/build.mjs
//   dist/Twelve Before Midnight.html  one self-contained file: double-click to play, no server needed
//   dist/web/                         the same game as a small static site (for hosting)
import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path';
const src = fs.readFileSync('index.html', 'utf8'), b64 = f => fs.readFileSync(f).toString('base64');
fs.mkdirSync('dist/web/assets/tex', { recursive: true }); fs.mkdirSync('dist/web/assets/fonts', { recursive: true });
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'inline', alias: { three: path.resolve('node_modules/three/build/three.module.js') } });
const js = r.outputFiles[0].text;
const noMap = src.replace(/<script type="importmap">.*?<\/script>\n/s, '');
fs.mkdirSync('dist/web/src', { recursive: true }); for (const f of fs.readdirSync('src')) fs.copyFileSync('src/' + f, 'dist/web/src/' + f); // readable modules, three.js from the CDN
fs.writeFileSync('dist/web/index.html', src.replace('./node_modules/three/build/three.module.js', 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js'));
// Some hosts do not serve .bin files to every visitor, so the web copy carries the car as base64 text in a .json file.
fs.writeFileSync('dist/web/assets/car.json', JSON.stringify([b64('assets/car.bin')])); fs.rmSync('dist/web/assets/car.bin', { force: true });
{ const m = fs.readFileSync('src/main.js', 'utf8'), from = "fetch(globalThis.ASSET_URLS ? globalThis.ASSET_URLS['car'] : 'assets/car.bin').then(r => r.arrayBuffer())";
  if (!m.includes(from)) throw new Error('car.bin loader not found in src/main.js');
  fs.writeFileSync('dist/web/src/main.js', m.replace(from, () => "fetch('assets/car.json').then(r => r.json()).then(([t]) => Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer)")); }
 for (const d of ['tex', 'fonts']) for (const f of fs.readdirSync('assets/' + d)) fs.copyFileSync(`assets/${d}/${f}`, `dist/web/assets/${d}/${f}`);
const urls = { car: 'data:application/octet-stream;base64,' + b64('assets/car.bin') }; for (const f of fs.readdirSync('assets/tex')) urls[f.replace('.webp', '')] = 'data:image/webp;base64,' + b64('assets/tex/' + f);
let one = noMap.replace(/url\((assets\/fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${b64(f)})`);
one = one.replace('<script type="module" src="./src/main.js"></script>', () => `<script>globalThis.ASSET_URLS=${JSON.stringify(urls)}</script>\n<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`);
fs.writeFileSync('dist/Twelve Before Midnight.html', one); console.log('single file', (one.length / 1e6).toFixed(1), 'MB; game.js', (js.length / 1e6).toFixed(2), 'MB');
