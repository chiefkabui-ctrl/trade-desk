const { contextBridge, ipcRenderer } = require('electron');

const on = (channel, cb) => {
  const listener = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('app:load'),
  save: (data) => ipcRenderer.invoke('app:save', data),

  setMode: (mode) => ipcRenderer.invoke('win:mode', mode),
  pin: (pinned) => ipcRenderer.invoke('win:pin', pinned),
  windowState: () => ipcRenderer.invoke('win:state'),
  hide: () => ipcRenderer.invoke('win:hide'),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  quit: () => ipcRenderer.invoke('win:quit'),

  exportData: (format) => ipcRenderer.invoke('data:export', format),
  importData: () => ipcRenderer.invoke('data:import'),
  openDataFolder: () => ipcRenderer.invoke('app:openData'),

  pickMediaDir: () => ipcRenderer.invoke('media:pickDir'),
  openMediaRoot: () => ipcRenderer.invoke('media:openRoot'),
  mediaRootPath: () => ipcRenderer.invoke('media:rootPath'),

  hotkeyStatus: () => ipcRenderer.invoke('hotkey:status'),

  captureSources: (type) => ipcRenderer.invoke('capture:sources', type),
  captureRegion: (payload) => ipcRenderer.invoke('capture:region', payload),
  captureDisplay: (payload) => ipcRenderer.invoke('capture:display', payload),
  captureWindow: (payload) => ipcRenderer.invoke('capture:window', payload),
  attachClip: (payload) => ipcRenderer.invoke('capture:attachClip', payload),

  mediaOpen: (rel) => ipcRenderer.invoke('media:open', rel),
  mediaOpenFolder: (rel) => ipcRenderer.invoke('media:openFolder', rel),
  mediaDelete: (rel) => ipcRenderer.invoke('media:delete', rel),

  clipStart: (payload) => ipcRenderer.invoke('clip:start', payload),
  clipAppend: (payload) => ipcRenderer.invoke('clip:append', payload),
  clipFinish: (payload) => ipcRenderer.invoke('clip:finish', payload),
  clipCancel: (payload) => ipcRenderer.invoke('clip:cancel', payload),

  onHotkeyStatus: (cb) => on('trade:hotkey-status', cb),
  onNavigate: (cb) => on('ui:navigate', cb),
  onSetMode: (cb) => on('ui:set-mode', cb),
  onModeChanged: (cb) => on('win:mode-changed', cb),
  onCaptured: (cb) => on('trade:captured', cb),
  onCaptureError: (cb) => on('trade:capture-error', cb),
  onPickCapture: (cb) => on('trade:pick', cb),
});
