const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { convert, FORMATS } = require('./convert');

let win = null;
let format = 'mp4';
const queue = [];          // jobs waiting to run
let running = null;        // { job, handle }
let nextId = 1;
const pendingOpen = [];    // files opened from Finder before the window was ready

// ---- remember the chosen format between launches ----
const prefsFile = () => path.join(app.getPath('userData'), 'prefs.json');
function loadPrefs() {
  try {
    const p = JSON.parse(fs.readFileSync(prefsFile(), 'utf8'));
    if (FORMATS[p.format]) format = p.format;
  } catch { /* first run */ }
}
function savePrefs() {
  try { fs.writeFileSync(prefsFile(), JSON.stringify({ format })); } catch { /* not important */ }
}

// ---- job queue (one conversion at a time keeps the Mac responsive) ----
function send(job) {
  if (win && !win.isDestroyed()) win.webContents.send('job-update', job);
}

function enqueue(files) {
  for (const file of files) {
    const job = { id: nextId++, input: file, name: path.basename(file), format, status: 'waiting' };
    queue.push(job);
    send(job);
  }
  runNext();
}

function runNext() {
  if (running || queue.length === 0) return;
  const job = queue.shift();
  let handle;
  try {
    handle = convert(job.input, job.format, ({ fraction, seconds }) => {
      Object.assign(job, { fraction, seconds });
      send(job);
    });
  } catch (err) {
    Object.assign(job, { status: 'error', error: err.message });
    send(job);
    return runNext();
  }
  running = { job, handle };
  Object.assign(job, { status: 'working', output: handle.output, outputName: path.basename(handle.output) });
  send(job);

  handle.promise
    .then(() => Object.assign(job, { status: 'done', fraction: 1 }))
    .catch((err) => Object.assign(job, { status: err.message === 'Cancelled' ? 'cancelled' : 'error', error: err.message }))
    .finally(() => {
      send(job);
      running = null;
      runNext();
    });
}

// ---- IPC ----
ipcMain.handle('get-state', () => ({
  format,
  formats: Object.entries(FORMATS).map(([key, f]) => ({ key, label: f.label, hint: f.hint })),
}));

ipcMain.on('set-format', (_e, key) => {
  if (FORMATS[key]) { format = key; savePrefs(); }
});

ipcMain.handle('choose-files', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Choose videos to convert',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Videos', extensions: ['webm', 'mkv', 'mov', 'mp4', 'm4v', 'avi', 'ogv'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (!res.canceled) enqueue(res.filePaths);
});

ipcMain.on('add-files', (_e, files) => {
  enqueue(files.filter((f) => typeof f === 'string' && fs.existsSync(f) && fs.statSync(f).isFile()));
});

ipcMain.on('reveal', (_e, file) => shell.showItemInFolder(file));

ipcMain.on('cancel', (_e, id) => {
  if (running && running.job.id === id) return running.handle.cancel();
  const i = queue.findIndex((j) => j.id === id);
  if (i >= 0) {
    const [job] = queue.splice(i, 1);
    job.status = 'cancelled';
    send(job);
  }
});

// ---- opening files from Finder / Explorer ----
const VIDEO_EXT = /\.(webm|mkv|mov|mp4|m4v|avi|ogv)$/i;
function openFiles(files) {
  if (win && !win.webContents.isLoading()) enqueue(files);
  else pendingOpen.push(...files);
}
// Windows passes files as command-line arguments ("Open with", or dropped on the shortcut).
function filesFromArgv(argv) {
  return argv.slice(1).filter((a) => VIDEO_EXT.test(a) && fs.existsSync(a) && fs.statSync(a).isFile());
}

// Only one window: a second launch hands its files to the running app.
const isPrimary = app.requestSingleInstanceLock();
if (!isPrimary) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    const files = filesFromArgv(argv);
    if (files.length) openFiles(files);
  });
}

// macOS: Finder "Open With" or dropping on the Dock icon.
app.on('open-file', (event, file) => {
  event.preventDefault();
  openFiles([file]);
});

// ---- window ----
function createWindow() {
  win = new BrowserWindow({
    width: 620,
    height: 640,
    minWidth: 480,
    minHeight: 480,
    title: 'WebM Converter',
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' } : { autoHideMenuBar: true }),
    backgroundColor: '#fff8ef',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Never navigate away (e.g. if a file is dropped outside the drop zone).
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.once('did-finish-load', () => {
    if (pendingOpen.length) enqueue(pendingOpen.splice(0));
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  if (!isPrimary) return;
  loadPrefs();
  if (process.platform !== 'darwin') pendingOpen.push(...filesFromArgv(process.argv));
  createWindow();
  app.on('activate', () => { if (!win) createWindow(); });
});

app.on('window-all-closed', () => app.quit());

app.on('before-quit', () => {
  queue.length = 0;
  if (running) running.handle.cancel();
});
