// Run with: npm test
// Generates sample WebM files with the bundled ffmpeg, converts them to every format,
// and checks the results. No Electron needed.
const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { convert, FORMATS, outputPathFor, ffmpegPath } = require('../src/convert');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webm-converter-test-'));
const ff = ffmpegPath();

function makeWebm(name, { size = '321x241', audio = true } = {}) {
  const file = path.join(dir, name);
  const args = ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=24:duration=2`];
  if (audio) args.push('-f', 'lavfi', '-i', 'sine=frequency=440:duration=2');
  args.push('-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-b:v', '300k');
  if (audio) args.push('-c:a', 'libopus');
  args.push(file);
  execFileSync(ff, args);
  return file;
}

function probe(file) {
  // ffmpeg -i exits non-zero with no output file; we only want its stream info.
  try { execFileSync(ff, ['-hide_banner', '-i', file], { stdio: 'pipe' }); } catch (e) { return e.stderr.toString(); }
  return '';
}

(async () => {
  const odd = makeWebm('odd size clip.webm');
  const silent = makeWebm('silent.webm', { audio: false });

  for (const key of Object.keys(FORMATS)) {
    let lastProgress = null;
    const job = convert(odd, key, (p) => { lastProgress = p; });
    const out = await job.promise;
    assert.ok(fs.statSync(out).size > 1000, `${key}: output too small`);
    assert.strictEqual(path.dirname(out), dir, `${key}: written next to original`);
    assert.ok(lastProgress && lastProgress.seconds > 0, `${key}: progress reported`);
    const info = probe(out);
    if (key === 'mp4' || key === 'mov') {
      assert.match(info, /h264/, `${key}: h264 video`);
      assert.match(info, /aac/, `${key}: aac audio`);
      assert.match(info, /320x240 \[SAR 1:1/, `${key}: dimensions rounded to even`);
    }
    if (key === 'mp3') assert.match(info, /mp3/);
    if (key === 'gif') assert.match(info, /gif/);
    console.log(`ok  ${key.padEnd(4)} -> ${path.basename(out)}`);
  }

  // Second conversion must not overwrite the first.
  const again = await convert(odd, 'mp4').promise;
  assert.strictEqual(path.basename(again), 'odd size clip (1).mp4');
  console.log('ok  no overwrite -> ' + path.basename(again));
  assert.strictEqual(outputPathFor(odd, 'mp4'), path.join(dir, 'odd size clip (2).mp4'));

  // Video without sound still converts to MP4.
  await convert(silent, 'mp4').promise;
  console.log('ok  silent video -> mp4');

  // Asking for MP3 from a silent video gives a friendly error and leaves no junk file.
  await assert.rejects(convert(silent, 'mp3').promise, /no sound/);
  assert.ok(!fs.existsSync(path.join(dir, 'silent.mp3')));
  console.log('ok  silent video -> mp3 gives friendly error');

  // Garbage input gives a friendly error.
  const junk = path.join(dir, 'junk.webm');
  fs.writeFileSync(junk, 'not a video');
  await assert.rejects(convert(junk, 'mp4').promise, /doesn't look like a video/);
  console.log('ok  junk file -> friendly error');

  // Cancel mid-way removes the partial output.
  const long = path.join(dir, 'long.webm');
  execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=30:duration=60',
    '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '500k', long]);
  const c = convert(long, 'mp4');
  setTimeout(() => c.cancel(), 300);
  await assert.rejects(c.promise, /Cancelled/);
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!fs.existsSync(c.output), 'partial file removed');
  console.log('ok  cancel removes partial file');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nAll tests passed.');
})().catch((err) => {
  console.error(err);
  console.error('Test files left in', dir);
  process.exit(1);
});
