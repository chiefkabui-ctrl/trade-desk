const {
  app,
  BrowserWindow,
  ipcMain,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  protocol,
  net,
  dialog,
  shell,
  screen,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

app.setName('Trade Desk');
app.setPath(
  'userData',
  process.env.TRADE_DESK_USER_DATA || path.join(app.getPath('appData'), 'Trade Desk'),
);
if (process.platform === 'win32') app.setAppUserModelId('com.tradedesk.widget');
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-transparent-visuals');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'trade-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

const { Store, defaultData, DEFAULT_HOTKEYS } = require('./store.cjs');
const { Capturer, localDayKey } = require('./capture.cjs');

const FULL_DEFAULT = { width: 1180, height: 790 };
const FULL_MIN = { width: 920, height: 620 };
const MINI = { width: 320, height: 140 };
const MARGIN = 24;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) showWindow();
  });
}

let win = null;
let tray = null;
let store = null;
let capturer = null;
let quitting = false;
let applyingMode = false;
let captureBusy = false;
let hotkeyStatus = {};

const isDev = !app.isPackaged;

function log(...args) {
  console.log('[trade-desk]', ...args);
}

function clampToWorkArea(bounds, minSize = null) {
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  const width = Math.max(
    minSize ? Math.min(minSize.width, area.width) : 1,
    Math.min(bounds.width, area.width),
  );
  const height = Math.max(
    minSize ? Math.min(minSize.height, area.height) : 1,
    Math.min(bounds.height, area.height),
  );
  const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
  return { width, height, x, y };
}

function defaultFullBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(FULL_DEFAULT.width, Math.max(FULL_MIN.width, area.width - 40));
  const height = Math.min(FULL_DEFAULT.height, Math.max(FULL_MIN.height, area.height - 40));
  return {
    width,
    height,
    x: area.x + Math.floor((area.width - width) / 2),
    y: area.y + Math.floor((area.height - height) / 2),
  };
}

function miniBoundsFrom(fullBounds) {
  const full = clampToWorkArea(fullBounds, FULL_MIN);
  return clampToWorkArea(
    {
      width: MINI.width,
      height: MINI.height,
      x: full.x + full.width - MINI.width,
      y: full.y + full.height - MINI.height,
    },
    null,
  );
}

function effectiveAlwaysOnTop(_mode, settingValue) {
  // Both the full dashboard and the mini widget respect the pin toggle.
  return !!settingValue;
}

function createWindow() {
  const settings = store.get().settings;
  const mode = settings.mode === 'mini' ? 'mini' : 'full';
  const storedFull = settings.bounds ? clampToWorkArea(settings.bounds, FULL_MIN) : defaultFullBounds();
  const bounds = mode === 'full' ? storedFull : miniBoundsFrom(storedFull);

  win = new BrowserWindow({
    ...bounds,
    minWidth: MINI.width,
    minHeight: MINI.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: mode === 'full',
    resizable: mode === 'full',
    maximizable: mode === 'full',
    fullscreenable: mode === 'full',
    skipTaskbar: mode === 'mini',
    alwaysOnTop: effectiveAlwaysOnTop(mode, settings.alwaysOnTop),
    show: false,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  if (effectiveAlwaysOnTop(mode, settings.alwaysOnTop)) {
    win.setAlwaysOnTop(true, 'floating');
  }
  win.setOpacity(settings.opacity ?? 0.98);
  win.setMenuBarVisibility(false);
  if (mode === 'full') {
    win.setMinimumSize(FULL_MIN.width, FULL_MIN.height);
    win.setBounds(storedFull);
  } else {
    win.setResizable(false);
    win.setMinimumSize(MINI.width, MINI.height);
    win.setBounds(bounds);
  }

  if (process.platform === 'darwin') {
    app.dock?.hide();
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  const devUrl = 'http://127.0.0.1:5173';
  if (process.argv.includes('--dev')) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  win.once('ready-to-show', () => {
    if (!process.argv.includes('--hidden')) win.show();
    win.webContents.send('win:mode-changed', store.get().settings.mode);
    if (Object.keys(hotkeyStatus).length) {
      win.webContents.send('trade:hotkey-status', hotkeyStatus);
    }
  });

  const persistBounds = debounce(() => {
    if (!win || win.isDestroyed() || applyingMode) return;
    if (store.get().settings.mode !== 'full') return;
    store.set({ settings: { bounds: win.getBounds() } });
  }, 400);
  win.on('moved', persistBounds);
  win.on('resized', persistBounds);

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function debounce(fn, ms) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function applyMode(mode, persist = true) {
  const nextMode = mode === 'mini' ? 'mini' : 'full';
  if (!win || win.isDestroyed()) return;
  const currentMode = store.get().settings.mode === 'mini' ? 'mini' : 'full';

  if (currentMode === 'full' && nextMode === 'mini') {
    const current = win.getBounds();
    if (current.width > MINI.width && current.height > MINI.height) {
      store.set({ settings: { bounds: current } });
    }
  }

  applyingMode = true;
  try {
    const setting = store.get().settings;
    if (nextMode === 'full') {
      win.setResizable(true);
      win.setMinimumSize(FULL_MIN.width, FULL_MIN.height);
      win.setMaximizable(true);
      win.setFullScreenable(true);
      win.setSkipTaskbar(false);
      const full = clampToWorkArea(
        setting.bounds ? setting.bounds : win.getBounds(),
        FULL_MIN,
      );
      win.setBounds(full);
      win.setAlwaysOnTop(!!setting.alwaysOnTop, 'floating');
    } else {
      const full = clampToWorkArea(setting.bounds || win.getBounds(), FULL_MIN);
      const mini = miniBoundsFrom(full);
      win.setResizable(false);
      win.setMinimumSize(MINI.width, MINI.height);
      win.setMaximizable(false);
      win.setFullScreenable(false);
      win.setSkipTaskbar(true);
      win.setBounds(mini);
      win.setAlwaysOnTop(!!setting.alwaysOnTop, 'floating');
    }
  } finally {
    applyingMode = false;
  }

  if (persist) store.set({ settings: { mode: nextMode } });
  rebuildTray();
}

function sendMode(mode) {
  if (!win || win.isDestroyed()) return;
  applyMode(mode);
  win.webContents.send('ui:set-mode', mode);
}

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function toggleWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible() && win.isFocused()) {
    win.hide();
  } else {
    showWindow();
  }
}

function applyAutostart(enabled) {
  if (isDev) return;
  if (process.platform === 'linux') {
    const dir = path.join(os.homedir(), '.config', 'autostart');
    const file = path.join(dir, 'trade-desk.desktop');
    try {
      if (!enabled) {
        fs.rmSync(file, { force: true });
        return;
      }
      fs.mkdirSync(dir, { recursive: true });
      const exe = process.env.APPIMAGE || app.getPath('exe');
      fs.writeFileSync(
        file,
        [
          '[Desktop Entry]',
          'Type=Application',
          'Name=Trade Desk',
          'Comment=Private trading journal with chart capture',
          `Exec="${exe}"`,
          'Icon=trade-desk',
          'Terminal=false',
          'X-GNOME-Autostart-enabled=true',
          '',
        ].join('\n'),
        'utf8',
      );
    } catch (err) {
      log('autostart failed', err);
    }
    return;
  }
  try {
    if (process.platform === 'darwin') {
      app.setLoginItemSettings({ openAtLogin: enabled });
    } else {
      app.setLoginItemSettings({ openAtLogin: enabled, path: process.execPath, args: [] });
    }
  } catch (err) {
    log('autostart failed', err);
  }
}

function trayImage() {
  const isMac = process.platform === 'darwin';
  const file = path.join(__dirname, '..', 'assets', isMac ? 'trayTemplate.png' : 'tray.png');
  if (!fs.existsSync(file)) return nativeImage.createEmpty();
  const size = isMac ? 32 : 20;
  const image = nativeImage.createFromPath(file).resize({ width: size, height: size });
  if (isMac) image.setTemplateImage(true);
  return image;
}

function rebuildTray() {
  if (!tray) return;
  const settings = store.get().settings;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show / hide', click: toggleWindow },
      { label: 'Open Trade Desk', click: () => { showWindow(); sendMode('full'); win?.webContents.send('ui:navigate', 'trade'); } },
      { type: 'separator' },
      { label: 'Capture region', click: () => triggerCapture('region') },
      { label: 'Capture window', click: () => triggerCapture('window') },
      { label: 'Capture full display', click: () => triggerCapture('full') },
      { label: 'Record clip', click: () => triggerCapture('clip') },
      { type: 'separator' },
      {
        label: 'Pin on top',
        type: 'checkbox',
        checked: !!settings.alwaysOnTop,
        click: (item) => {
          store.set({ settings: { alwaysOnTop: item.checked } });
          const mode = store.get().settings.mode === 'mini' ? 'mini' : 'full';
          win?.setAlwaysOnTop(effectiveAlwaysOnTop(mode, item.checked), 'floating');
          rebuildTray();
        },
      },
      {
        label: 'Start at login',
        type: 'checkbox',
        checked: !!settings.startWithWindows,
        click: (item) => {
          store.set({ settings: { startWithWindows: item.checked } });
          applyAutostart(item.checked);
          rebuildTray();
        },
      },
      { label: 'Settings', click: () => { showWindow(); sendMode('full'); win?.webContents.send('ui:navigate', 'settings'); } },
      { type: 'separator' },
      { label: 'Quit Trade Desk', click: () => { quitting = true; app.quit(); } },
    ]),
  );
  tray.setToolTip('Trade Desk');
}

function setupTray() {
  tray = new Tray(trayImage());
  tray.on('click', toggleWindow);
  rebuildTray();
}

function getMediaDir() {
  const configured = String((store.get().settings.mediaDir || '')).trim();
  if (configured) return configured;
  return path.join(app.getPath('documents'), 'Trade Desk Media');
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const status = {};
  const bind = (key, accel, handler) => {
    const text = String(accel || '').trim();
    if (!text) {
      status[key] = { ok: false, accelerator: '', error: 'Not set' };
      return;
    }
    try {
      const ok = globalShortcut.register(text, handler);
      status[key] = { ok: !!ok, accelerator: text, error: ok ? '' : 'Already in use or not a valid shortcut' };
    } catch (err) {
      status[key] = { ok: false, accelerator: text, error: err.message || 'Invalid shortcut' };
    }
  };
  const hk = { ...DEFAULT_HOTKEYS, ...(store.get().settings.hotkeys || {}) };
  bind('toggle', hk.toggle, toggleWindow);
  bind('region', hk.region, () => triggerCapture('region'));
  bind('window', hk.window, () => triggerCapture('window'));
  bind('full', hk.full, () => triggerCapture('full'));
  bind('clip', hk.clip, () => triggerCapture('clip'));
  hotkeyStatus = status;
  if (win && !win.isDestroyed()) {
    win.webContents.send('trade:hotkey-status', status);
  }
  return status;
}

function toCapturePayload(res, date, kind) {
  return {
    ok: true,
    path: res.path,
    name: res.name,
    width: res.width || 0,
    height: res.height || 0,
    date,
    kind: kind || 'chart',
    at: new Date().toISOString(),
  };
}

function triggerCapture(mode) {
  if (!win || win.isDestroyed() || captureBusy) return;
  showWindow();
  sendMode('full');
  win.webContents.send('ui:navigate', 'trade');

  if (mode === 'window' || mode === 'clip') {
    win.webContents.send('trade:pick', { mode });
    return;
  }

  captureBusy = true;
  const day = localDayKey();
  const run = mode === 'region' ? capturer.captureRegion(day) : capturer.captureDisplay(day);
  run
    .then((res) => {
      captureBusy = false;
      const current = win;
      if (!current || current.isDestroyed()) return;
      showWindow();
      current.webContents.send('ui:navigate', mode === 'full' || mode === 'region' ? 'trade' : 'history');
      if (res.ok) {
        current.webContents.send('trade:captured', toCapturePayload(res, day, 'chart'));
      } else if (!res.cancelled) {
        current.webContents.send('trade:capture-error', res.error || 'Capture failed.');
      }
    })
    .catch((err) => {
      captureBusy = false;
      if (win && !win.isDestroyed()) {
        showWindow();
        win.webContents.send('trade:capture-error', err.message || String(err));
      }
    });
}

function setupMediaProtocol() {
  protocol.handle('trade-media', async (request) => {
    try {
      const url = new URL(request.url);
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const abs = capturer.resolveMedia(rel);
      if (!abs || !fs.existsSync(abs)) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(abs).toString());
    } catch (err) {
      log('media protocol error', err);
      return new Response('Error', { status: 500 });
    }
  });
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function registerIpc() {
  ipcMain.handle('app:load', () => ({ data: store.get() }));

  ipcMain.handle('app:save', (_e, data) => {
    if (!data || typeof data !== 'object') return { ok: false, error: 'Invalid data.' };
    const prev = store.get();
    // Window bounds are owned by the main process; a renderer save must not
    // overwrite newer bounds with its stale copy.
    if (data.settings && typeof data.settings === 'object') {
      data.settings.bounds = prev.settings.bounds;
    }
    const next = store.replace(data);
    try {
      const prevMode = prev.settings.mode === 'mini' ? 'mini' : 'full';
      const nextMode = next.settings.mode === 'mini' ? 'mini' : 'full';
      if (prevMode !== nextMode) applyMode(nextMode, false);
      else if (prev.settings.alwaysOnTop !== next.settings.alwaysOnTop && win && !win.isDestroyed()) {
        win.setAlwaysOnTop(effectiveAlwaysOnTop(nextMode, next.settings.alwaysOnTop), 'floating');
      }
      if (prev.settings.opacity !== next.settings.opacity && win && !win.isDestroyed()) {
        win.setOpacity(next.settings.opacity);
      }
      if (prev.settings.startWithWindows !== next.settings.startWithWindows) {
        applyAutostart(next.settings.startWithWindows);
      }
      if (JSON.stringify(prev.settings.hotkeys || {}) !== JSON.stringify(next.settings.hotkeys || {})) {
        registerShortcuts();
      }
    } catch (err) {
      log('save side-effects failed', err);
    }
    rebuildTray();
    return { ok: true };
  });

  ipcMain.handle('win:mode', (_e, mode) => {
    if (mode === 'full' || mode === 'mini') {
      applyMode(mode);
      return { ok: true, mode };
    }
    return { ok: false };
  });

  ipcMain.handle('win:pin', (_e, pinned) => {
    store.set({ settings: { alwaysOnTop: !!pinned } });
    const mode = store.get().settings.mode === 'mini' ? 'mini' : 'full';
    if (win && !win.isDestroyed()) {
      win.setAlwaysOnTop(effectiveAlwaysOnTop(mode, !!pinned), 'floating');
    }
    rebuildTray();
    return { ok: true };
  });

  ipcMain.handle('win:state', () => {
    if (!win || win.isDestroyed()) return { ok: false };
    const mode = store.get().settings.mode === 'mini' ? 'mini' : 'full';
    return {
      ok: true,
      mode,
      alwaysOnTop: win.isAlwaysOnTop(),
      visible: win.isVisible(),
      bounds: win.getBounds(),
    };
  });

  ipcMain.handle('win:hide', () => {
    win?.hide();
    return { ok: true };
  });

  ipcMain.handle('win:minimize', () => {
    win?.minimize();
    return { ok: true };
  });

  ipcMain.handle('win:quit', () => {
    quitting = true;
    app.quit();
    return { ok: true };
  });

  ipcMain.handle('data:export', async (_e, format) => {
    const data = store.get();
    const day = localDayKey();
    const result = await dialog.showSaveDialog(win, {
      title: 'Export data',
      defaultPath: `trade-desk-${day}.${format === 'csv' ? 'csv' : 'json'}`,
      filters:
        format === 'csv'
          ? [{ name: 'CSV', extensions: ['csv'] }]
          : [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false };
    try {
      if (format === 'csv') {
        const rows = [
          [
            'date',
            'symbol',
            'setup',
            'direction',
            'entry',
            'exit',
            'entry_time',
            'exit_time',
            'status',
            'rules_followed',
            'rules_broken',
            'media_count',
            'media',
            'notes',
          ],
        ];
        for (const t of data.trades || []) {
          const followed = (t.ruleChecks || []).filter((c) => c.result === 'followed').length;
          const broken = (t.ruleChecks || []).filter((c) => c.result === 'broken').length;
          const derived =
            !t.ruleChecks ||
            !t.ruleChecks.some((c) => c.result === 'followed' || c.result === 'broken')
              ? 'unrated'
              : broken > 0
                ? 'broken'
                : (t.ruleChecks || []).every((c) => c.result === 'na' || c.result === 'followed')
                  ? 'followed'
                  : 'unrated';
          const status = t.statusOverride || derived;
          rows.push([
            t.date,
            t.symbol,
            t.setup,
            t.direction,
            t.entryPrice,
            t.exitPrice,
            t.entryTime,
            t.exitTime,
            status,
            followed,
            broken,
            (t.media || []).length,
            (t.media || []).map((m) => `${m.kind}:${m.path}`).join(' | '),
            t.notes,
          ]);
        }
        const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
        fs.writeFileSync(result.filePath, csv, 'utf8');
      } else {
        fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf8');
      }
      return { ok: true, path: result.filePath };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('data:import', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: 'Import Trade Desk backup',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePaths.length) return { ok: false };
    try {
      const raw = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'));
      if (!raw || typeof raw !== 'object' || (!Array.isArray(raw.trades) && !Array.isArray(raw.rules))) {
        return { ok: false, error: 'That file does not look like a Trade Desk backup.' };
      }
      const prev = store.get();
      const next = store.replace(raw);
      const nextMode = next.settings.mode === 'mini' ? 'mini' : 'full';
      if (win && !win.isDestroyed()) {
        applyMode(nextMode, false);
        win.webContents.send('ui:set-mode', nextMode);
        win.setAlwaysOnTop(effectiveAlwaysOnTop(nextMode, next.settings.alwaysOnTop), 'floating');
        win.setOpacity(next.settings.opacity ?? 0.98);
      }
      if (prev.settings.startWithWindows !== next.settings.startWithWindows) {
        applyAutostart(next.settings.startWithWindows);
      }
      registerShortcuts();
      rebuildTray();
      return { ok: true, data: next };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('app:openData', () => {
    shell.openPath(store.dir);
    return { ok: true, path: store.dir };
  });

  ipcMain.handle('media:pickDir', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose a media folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return { ok: false };
    return { ok: true, path: result.filePaths[0] };
  });

  ipcMain.handle('media:openRoot', () => capturer.openMediaFolder(''));
  ipcMain.handle('media:rootPath', () => ({ ok: true, path: getMediaDir() }));
  ipcMain.handle('hotkey:status', () => hotkeyStatus);

  ipcMain.handle('capture:sources', async (_e, type) => {
    try {
      return { ok: true, sources: await capturer.thumbSources(type) };
    } catch (err) {
      return { ok: false, error: err.message || String(err), sources: [] };
    }
  });

  ipcMain.handle('capture:region', async (_e, payload) => {
    if (captureBusy) return { ok: false, error: 'A capture is already in progress.' };
    captureBusy = true;
    try {
      const res = await capturer.captureRegion(payload?.date);
      return res;
    } finally {
      captureBusy = false;
    }
  });

  ipcMain.handle('capture:display', async (_e, payload) => {
    if (captureBusy) return { ok: false, error: 'A capture is already in progress.' };
    captureBusy = true;
    try {
      return await capturer.captureDisplay(payload?.date);
    } finally {
      captureBusy = false;
    }
  });

  ipcMain.handle('capture:window', async (_e, payload) => {
    if (captureBusy) return { ok: false, error: 'A capture is already in progress.' };
    captureBusy = true;
    try {
      return await capturer.captureWindow(payload?.sourceId, payload?.date);
    } finally {
      captureBusy = false;
    }
  });

  ipcMain.handle('capture:attachClip', async (_e, payload) => {
    return capturer.attachClip(payload?.date);
  });

  ipcMain.handle('media:open', (_e, rel) => capturer.openMedia(rel));
  ipcMain.handle('media:openFolder', (_e, rel) => capturer.openMediaFolder(rel));
  ipcMain.handle('media:delete', (_e, rel) => capturer.deleteMedia(rel));

  ipcMain.handle('clip:start', (_e, payload) => {
    const res = capturer.clipStart(payload?.date);
    if (res.ok && win && !win.isDestroyed()) {
      try {
        win.setContentProtection(true);
      } catch {}
    }
    return res;
  });

  ipcMain.handle('clip:append', (_e, payload) => capturer.clipAppend(payload?.id, payload?.chunk));

  ipcMain.handle('clip:finish', async (_e, payload) => {
    const res = await capturer.clipFinish(payload?.id);
    if (win && !win.isDestroyed()) {
      try {
        win.setContentProtection(false);
      } catch {}
    }
    return res;
  });

  ipcMain.handle('clip:cancel', (_e, payload) => {
    const res = capturer.clipCancel(payload?.id);
    if (win && !win.isDestroyed()) {
      try {
        win.setContentProtection(false);
      } catch {}
    }
    return res;
  });
}

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  capturer = new Capturer({
    getMediaDir,
    getMainWindow: () => win,
  });
  setupMediaProtocol();
  registerIpc();
  createWindow();
  setupTray();
  registerShortcuts();
  applyAutostart(!!store.get().settings.startWithWindows);
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showWindow();
  });
});

app.on('before-quit', () => {
  quitting = true;
  if (capturer) capturer.cleanup();
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  // Keep running in the tray until Quit.
});

app.on('second-instance', () => {
  if (win) showWindow();
});
