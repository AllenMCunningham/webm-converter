# WebM Converter

A simple app for **Mac and Windows** that turns `.webm` videos into **MP4**, **MOV** (for iMovie), **GIF**, or **MP3**.
The new file is saved in the same folder as the original, and existing files are never overwritten:
if `clip.mp4` already exists you get `clip (1).mp4`.

Everything it needs, including ffmpeg, is inside the app. Nothing else has to be installed and it works offline.

- **Mac:** one download runs on both Apple Silicon (M1 and later) and older Intel Macs.
- **Windows:** 64-bit Windows 10/11 (also runs on Windows-on-ARM PCs).

## Using it

1. Pick a format. The app remembers your choice next time.
2. Drag videos onto the window, or click the box to choose them.
3. Click **Show in Finder** / **Show in folder** when it says *All done!*

You can also start from the file browser: right-click a `.webm` file → **Open With** → **WebM Converter**.
It converts right away to the last format you picked.

It also accepts `.mkv`, `.mov`, `.mp4` and `.avi` files.

## Installing (one time per computer)

### Download (easiest)

Get the installers from this repo's **Releases** page:

- **Mac:** `WebM-Converter-x.y.z-Mac.dmg`. Open it and drag **WebM Converter** into **Applications**.
- **Windows:** `WebM-Converter-x.y.z-Windows-Setup.exe`. Run it. It installs for that user only (no admin password needed) and adds a desktop shortcut.

The app isn't signed with a paid Apple or Microsoft certificate, so each computer shows a warning the first time it runs:

- **Mac:** Open the app. When macOS says it can't verify it, click **Done**. Then go to **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**.
  Or run this in Terminal: `xattr -dr com.apple.quarantine "/Applications/WebM Converter.app"`
- **Windows:** If SmartScreen says "Windows protected your PC", click **More info → Run anyway**.

After that first time, it opens normally.

### Build it yourself

You need [Node.js](https://nodejs.org) (LTS).

```sh
git clone <this repo>
cd webm-converter
npm install          # also downloads ffmpeg
npm run dist         # on a Mac:   dist/WebM-Converter-x.y.z-Mac.dmg (Apple Silicon + Intel)
npm run dist:win     # Windows installer: dist/WebM-Converter-x.y.z-Windows-Setup.exe
```

A Mac app you build yourself doesn't trigger the warning on that Mac. If you copy it to another Mac with a USB drive it usually opens without a warning too. AirDrop and downloads mark it as "from the internet", and then the steps above apply.

### Releasing with GitHub Actions

```sh
git tag v1.0.1 && git push --tags
```

This builds the Mac DMG and the Windows installer, runs the conversion tests on both, and attaches the installers to a GitHub Release.

## Development

```sh
npm start    # run the app from source
npm test     # convert generated sample videos to every format and check the results
```

- `src/convert.js`: ffmpeg settings per format, progress parsing, safe output names
- `src/main.js`: window, one-at-a-time job queue, opening files from Finder/Explorer
- `src/renderer/`: the UI
- `scripts/fetch-ffmpeg.js`: downloads ffmpeg into `vendor/` (universal Mac binary via `lipo`, plus Windows x64)

To add a format, add an entry to `FORMATS` in `src/convert.js`.

ffmpeg binaries come from the [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) project's releases and are GPL licensed. Their license is bundled with the app.
