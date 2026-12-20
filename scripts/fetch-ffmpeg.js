#!/usr/bin/env node
// Downloads the ffmpeg binaries the app bundles into vendor/ffmpeg/<target>/.
//
//   node scripts/fetch-ffmpeg.js          -> what this machine needs to build (runs on npm install)
//   node scripts/fetch-ffmpeg.js mac win  -> specific targets
//
// mac: Apple Silicon + Intel binaries, merged into one universal binary with lipo.
// win: 64-bit Windows binary (also runs on Windows-on-ARM via emulation).
//
// Binaries come from the ffmpeg-static project's GitHub releases (GPL builds with
// libx264, libmp3lame, libvpx, libopus).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const RELEASE = 'b6.1.1';
const BASE = `https://github.com/eugeneware/ffmpeg-static/releases/download/${RELEASE}`;
const VENDOR = path.join(__dirname, '..', 'vendor', 'ffmpeg');

async function download(name, dest) {
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${name}`);
  let buf = Buffer.from(await res.arrayBuffer());
  if (name.endsWith('.gz')) buf = zlib.gunzipSync(buf);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.tmp', buf);
  fs.renameSync(dest + '.tmp', dest);
}

async function fetchMac() {
  const dir = path.join(VENDOR, 'mac');
  const out = path.join(dir, 'ffmpeg');
  if (fs.existsSync(out)) return console.log('ffmpeg (mac universal) already present');
  const tmp = path.join(VENDOR, '.tmp');
  fs.mkdirSync(tmp, { recursive: true });
  for (const arch of ['arm64', 'x64']) {
    console.log(`Downloading ffmpeg for macOS ${arch}…`);
    await download(`ffmpeg-darwin-${arch}.gz`, path.join(tmp, `ffmpeg-${arch}`));
  }
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('lipo', ['-create', '-output', out, path.join(tmp, 'ffmpeg-arm64'), path.join(tmp, 'ffmpeg-x64')]);
  fs.chmodSync(out, 0o755);
  await download('darwin-arm64.LICENSE', path.join(dir, 'LICENSE'));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('ffmpeg (mac universal) ready');
}

async function fetchWin() {
  const dir = path.join(VENDOR, 'win');
  const out = path.join(dir, 'ffmpeg.exe');
  if (fs.existsSync(out)) return console.log('ffmpeg (windows) already present');
  console.log('Downloading ffmpeg for Windows x64…');
  await download('ffmpeg-win32-x64.gz', out);
  await download('win32-x64.LICENSE', path.join(dir, 'LICENSE'));
  console.log('ffmpeg (windows) ready');
}

async function main() {
  let targets = process.argv.slice(2);
  if (targets.length === 0) {
    if (process.platform === 'darwin') targets = ['mac'];
    else if (process.platform === 'win32') targets = ['win'];
    else return console.log('fetch-ffmpeg: nothing to do on', process.platform);
  }
  for (const t of targets) {
    if (t === 'mac') {
      if (process.platform !== 'darwin') throw new Error('Building the mac binary needs lipo (run on a Mac)');
      await fetchMac();
    } else if (t === 'win') await fetchWin();
    else throw new Error(`Unknown target: ${t}`);
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
