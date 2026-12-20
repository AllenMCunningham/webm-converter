// Conversion engine: wraps the bundled ffmpeg binary. No Electron imports here,
// so it can be tested with plain Node.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// Packaged app: <Resources>/ffmpeg/ffmpeg[.exe]. From source: vendor/ffmpeg/<mac|win>/
// (filled by scripts/fetch-ffmpeg.js). FFMPEG_PATH overrides both, for tests.
function ffmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates = [
    process.resourcesPath && path.join(process.resourcesPath, 'ffmpeg', exe),
    path.join(__dirname, '..', 'vendor', 'ffmpeg', process.platform === 'win32' ? 'win' : 'mac', exe),
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('ffmpeg is missing. Run: npm install');
  return found;
}

// H.264 needs even width/height; screen recordings are often odd-sized.
const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';
const H264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-vf', EVEN];

const FORMATS = {
  mp4: { label: 'MP4', hint: 'Plays everywhere', ext: 'mp4',
    args: [...H264, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'] },
  mov: { label: 'MOV', hint: 'For iMovie', ext: 'mov',
    args: [...H264, '-c:a', 'aac', '-b:a', '160k'] },
  gif: { label: 'GIF', hint: 'Silent animation', ext: 'gif',
    args: ['-vf', "fps=12,scale='min(640,iw)':-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse",
      '-an', '-loop', '0'] },
  mp3: { label: 'MP3', hint: 'Just the sound', ext: 'mp3',
    args: ['-vn', '-c:a', 'libmp3lame', '-q:a', '2'] },
};

// "clip.webm" -> "clip.mp4", or "clip (1).mp4" etc. if that already exists. Never overwrites.
function outputPathFor(input, ext) {
  const dir = path.dirname(input);
  const base = path.basename(input, path.extname(input));
  let candidate = path.join(dir, `${base}.${ext}`);
  for (let i = 1; fs.existsSync(candidate) || candidate === input; i++) {
    candidate = path.join(dir, `${base} (${i}).${ext}`);
  }
  return candidate;
}

function parseClock(s) {
  const m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/**
 * Convert one file. Returns { promise, cancel }.
 * onProgress({ fraction|null, seconds }) — fraction is null when the duration is unknown
 * (common for browser-recorded WebM).
 */
function convert(input, formatKey, onProgress = () => {}) {
  const fmt = FORMATS[formatKey];
  if (!fmt) throw new Error(`Unknown format: ${formatKey}`);
  const output = outputPathFor(input, fmt.ext);

  const args = ['-hide_banner', '-nostdin', '-n', '-i', input, ...fmt.args,
    '-progress', 'pipe:1', '-nostats', output];
  const child = spawn(ffmpegPath(), args, { stdio: ['ignore', 'pipe', 'pipe'] });

  let duration = null;
  let stderrTail = '';
  let cancelled = false;

  child.stderr.on('data', (buf) => {
    const text = buf.toString();
    stderrTail = (stderrTail + text).slice(-4000);
    if (duration === null) {
      const m = /Duration:\s*([\d:.]+)/.exec(stderrTail);
      if (m) duration = parseClock(m[1]);
    }
  });

  let stdoutBuf = '';
  child.stdout.on('data', (buf) => {
    stdoutBuf += buf.toString();
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop();
    for (const line of lines) {
      const m = /^out_time_us=(\d+)/.exec(line);
      if (m) {
        const seconds = Number(m[1]) / 1e6;
        const fraction = duration ? Math.min(1, seconds / duration) : null;
        onProgress({ fraction, seconds });
      }
    }
  });

  const promise = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) return resolve(output);
      fs.rm(output, { force: true }, () => {}); // remove partial file
      if (cancelled) return reject(new Error('Cancelled'));
      reject(new Error(friendlyError(stderrTail)));
    });
  });

  return {
    output,
    promise,
    cancel() { cancelled = true; child.kill('SIGKILL'); },
  };
}

function friendlyError(stderr) {
  if (/Invalid data found|could not find codec|moov atom not found/i.test(stderr)) {
    return "This file doesn't look like a video we can read.";
  }
  if (/does not contain any stream|Output file .* does not contain/i.test(stderr)) {
    return 'There was no sound in this video to save.';
  }
  if (/Permission denied/i.test(stderr)) return "Can't save into that folder (permission denied).";
  if (/No space left/i.test(stderr)) return 'The disk is full.';
  const last = stderr.trim().split('\n').filter(Boolean).pop();
  return last || 'Conversion failed.';
}

module.exports = { convert, FORMATS, outputPathFor, ffmpegPath };
