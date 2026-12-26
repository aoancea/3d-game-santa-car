// Builds the Windows download: release/TwelveBeforeMidnight-v<version>-windows-x64.zip. Needs Windows and an internet connection.
import fs from 'node:fs'; import path from 'node:path'; import { execSync } from 'node:child_process'; import sharp from 'sharp';
const ELECTRON = '45.8.2', PACKAGER = '20.3.1', ID = 'TwelveBeforeMidnight', NAME = 'Twelve Before Midnight', pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')), out = path.resolve('release'), app = path.join(out, 'app'), run = c => execSync(c, { stdio: 'inherit' });
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(app, 'dist'), { recursive: true });
run('node tools/build.mjs'); fs.copyFileSync(`dist/${NAME}.html`, path.join(app, 'dist/index.html'));
for (const f of ['main.cjs', 'preload.cjs']) fs.copyFileSync('desktop/' + f, path.join(app, f));
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'twelve-before-midnight', productName: NAME, version: pkg.version, main: 'main.cjs', license: pkg.license }));

// An .ico is a small directory followed by PNG images.
const sizes = [16, 32, 48, 64, 128, 256], png = await Promise.all(sizes.map(s => sharp('desktop/icon.svg', { density: 288 }).resize(s, s).png().toBuffer())), head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
sizes.forEach((s, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = s & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += png[i].length; }); const ico = path.join(out, 'icon.ico'); fs.writeFileSync(ico, Buffer.concat([head, ...png]));

run(`npx --yes @electron/packager@${PACKAGER} "${app}" ${ID} --platform=win32 --arch=x64 --electron-version=${ELECTRON} --asar --icon="${ico}" --out="${out}" --overwrite --win32metadata.ProductName="${NAME}" --win32metadata.FileDescription="${NAME}" --win32metadata.CompanyName="${NAME}"`);
const dir = path.join(out, ID); fs.renameSync(path.join(out, ID + '-win32-x64'), dir);
for (const f of fs.readdirSync(path.join(dir, 'locales'))) if (f !== 'en-US.pak') fs.rmSync(path.join(dir, 'locales', f)); // the game is in English

fs.renameSync(path.join(dir, 'LICENSE'), path.join(dir, 'LICENSE.electron.txt')); fs.copyFileSync('LICENSE', path.join(dir, 'LICENSE.txt'));
const line = '='.repeat(70), part = (t, f) => `${line}\n${t}\n${line}\n${fs.readFileSync(f, 'utf8')}\n`;
fs.writeFileSync(path.join(dir, 'THIRD-PARTY-NOTICES.txt'), 'Textures: Poly Haven (https://polyhaven.com), CC0.\n\n' + part('three (MIT)', 'node_modules/three/LICENSE') + part('Alegreya Sans (OFL-1.1)', 'assets/fonts/OFL-alegreyasans.txt') + part('Grenze Gotisch (OFL-1.1)', 'assets/fonts/OFL-grenzegotisch.txt'));
fs.writeFileSync(path.join(dir, 'README.txt'), `${NAME} v${pkg.version}\n\nRun ${ID}.exe to play. Keep all the files in this folder together.\nFull screen on or off: F, F11 or Alt+Enter, or the pause menu (Esc). Lower the detail there if the game is slow.\n\nhttps://github.com/aoancea/3d-game-santa-car\n`.replace(/\n/g, '\r\n'));
const zip = `${ID}-v${pkg.version}-windows-x64.zip`; run(`C:\\Windows\\System32\\tar.exe -a -c -f "${path.join(out, zip)}" -C "${out}" ${ID}`);
console.log(zip, (fs.statSync(path.join(out, zip)).size / 1e6).toFixed(1) + ' MB');
