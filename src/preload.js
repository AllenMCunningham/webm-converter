const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('converter', {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('get-state'),
  setFormat: (key) => ipcRenderer.send('set-format', key),
  chooseFiles: () => ipcRenderer.invoke('choose-files'),
  addFiles: (fileList) => ipcRenderer.send('add-files', Array.from(fileList, (f) => webUtils.getPathForFile(f))),
  reveal: (file) => ipcRenderer.send('reveal', file),
  cancel: (id) => ipcRenderer.send('cancel', id),
  onJobUpdate: (cb) => ipcRenderer.on('job-update', (_e, job) => cb(job)),
});
