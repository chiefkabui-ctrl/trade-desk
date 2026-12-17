const { contextBridge, ipcRenderer } = require('electron');

const params = new URLSearchParams(location.search);
const displayId = params.get('displayId') || '';

contextBridge.exposeInMainWorld('captureOverlay', {
  displayId,
  select: (rect) => ipcRenderer.send('capture:overlay-select', { displayId, rect }),
  cancel: () => ipcRenderer.send('capture:overlay-cancel', { displayId }),
});
