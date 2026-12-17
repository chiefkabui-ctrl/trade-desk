const { BrowserWindow, desktopCapturer, dialog, ipcMain, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pad = (n) => String(n).padStart(2, '0');

function localDayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function stamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${pad(d.getMilliseconds())}`;
}

function safeDate(value) {
  const text = String(value || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : localDayKey();
}

function cleanFileName(name) {
  const base = path.basename(String(name || 'clip'));
  const safe = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return safe || 'clip';
}

class Capturer {
  constructor({ getMediaDir, getMainWindow }) {
    this.getMediaDir = getMediaDir;
    this.getMainWindow = getMainWindow;
    this.pendingOverlay = null;
    this.clips = new Map();

    ipcMain.on('capture:overlay-select', (event, payload) => {
      if (!this.pendingOverlay) return;
      const sender = BrowserWindow.fromWebContents(event.sender);
      if (!sender || !this.pendingOverlay.windows.includes(sender)) return;
      const displayId = String(payload && payload.displayId !== undefined ? payload.displayId : '');
      const r = payload && payload.rect;
      if (!r || typeof r !== 'object') return;
      const rect = {
        x: Math.max(0, Number(r.x) || 0),
        y: Math.max(0, Number(r.y) || 0),
        width: Math.max(1, Number(r.width) || 0),
        height: Math.max(1, Number(r.height) || 0),
      };
      const resolve = this.pendingOverlay.resolve;
      this.pendingOverlay = null;
      resolve({ type: 'select', displayId, rect });
    });

    ipcMain.on('capture:overlay-cancel', (event) => {
      if (!this.pendingOverlay) return;
      const sender = BrowserWindow.fromWebContents(event.sender);
      if (sender && !this.pendingOverlay.windows.includes(sender)) return;
      const resolve = this.pendingOverlay.resolve;
      this.pendingOverlay = null;
      resolve({ type: 'cancel' });
    });
  }

  mediaRoot() {
    return path.resolve(this.getMediaDir());
  }

  resolveMedia(rel) {
    const root = this.mediaRoot();
    const abs = path.resolve(root, String(rel || ''));
    if (abs !== root && !abs.startsWith(root + path.sep)) return null;
    return abs;
  }

  relOf(abs) {
    return path.relative(this.mediaRoot(), abs).split(path.sep).join('/');
  }

  dayDir(date, sub) {
    const day = safeDate(date);
    const dir = path.join(this.mediaRoot(), day.slice(0, 4), day, sub);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  savePng(image, date, kind) {
    const dir = this.dayDir(date, 'images');
    const name = `trade-${stamp()}-${kind}.png`;
    const file = path.join(dir, name);
    fs.writeFileSync(file, image.toPNG());
    const size = image.getSize();
    return {
      ok: true,
      path: this.relOf(file),
      name,
      width: size.width,
      height: size.height,
    };
  }

  hideMain() {
    const win = this.getMainWindow();
    const visible = !!(win && !win.isDestroyed() && win.isVisible());
    if (visible) win.hide();
    return () => {
      const current = this.getMainWindow();
      if (current && !current.isDestroyed()) {
        if (!current.isVisible()) current.show();
        current.focus();
      }
    };
  }

  ownWindowIds() {
    const ids = new Set();
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue;
      try {
        const id = w.getMediaSourceId();
        if (id) ids.add(id);
      } catch {}
    }
    return ids;
  }

  async thumbSources(type) {
    const kind = type === 'screen' ? 'screen' : 'window';
    const sources = await desktopCapturer.getSources({
      types: [kind],
      thumbnailSize: { width: 360, height: 220 },
      fetchWindowIcons: true,
    });
    const own = kind === 'window' ? this.ownWindowIds() : new Set();
    return sources
      .filter((s) => {
        if (kind === 'window') {
          if (own.has(s.id)) return false;
          if (!s.name || !String(s.name).trim()) return false;
        }
        return true;
      })
      .map((s) => ({
        id: s.id,
        name: s.name || (kind === 'screen' ? 'Display' : 'Window'),
        thumbnail: s.thumbnail && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : '',
        appIcon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : '',
      }));
  }

  async grabDisplay(display) {
    const width = Math.max(1, Math.round(display.size.width * display.scaleFactor));
    const height = Math.max(1, Math.round(display.size.height * display.scaleFactor));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height },
      fetchWindowIcons: false,
    });
    if (!sources.length) throw new Error('No display source could be captured.');
    const allDisplays = screen.getAllDisplays();
    const byId = sources.find((s) => s.display_id && String(s.display_id) === String(display.id));
    const index = Math.max(0, allDisplays.findIndex((d) => String(d.id) === String(display.id)));
    const source = byId || sources[index] || sources[0];
    if (!source || source.thumbnail.isEmpty()) throw new Error('The display could not be captured.');
    return source.thumbnail;
  }

  async captureDisplay(date) {
    const day = safeDate(date);
    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    const restore = this.hideMain();
    await sleep(180);
    try {
      const image = await this.grabDisplay(display);
      return this.savePng(image, day, 'display');
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    } finally {
      restore();
    }
  }

  async captureWindow(sourceId, date) {
    const day = safeDate(date);
    if (!sourceId) return { ok: false, error: 'No window selected.' };
    const restore = this.hideMain();
    await sleep(180);
    try {
      const cursor = screen.getCursorScreenPoint();
      const display = screen.getDisplayNearestPoint(cursor);
      const width = Math.max(1280, Math.round(display.size.width * display.scaleFactor));
      const height = Math.max(720, Math.round(display.size.height * display.scaleFactor));
      const sources = await desktopCapturer.getSources({
        types: ['window'],
        thumbnailSize: { width, height },
        fetchWindowIcons: false,
      });
      const source = sources.find((s) => s.id === sourceId);
      if (!source) return { ok: false, error: 'That window is no longer open.' };
      if (!source.thumbnail || source.thumbnail.isEmpty()) {
        return { ok: false, error: 'That window could not be captured (it may be minimized).' };
      }
      return this.savePng(source.thumbnail, day, 'window');
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    } finally {
      restore();
    }
  }

  async captureRegion(date) {
    const day = safeDate(date);
    if (this.pendingOverlay) return { ok: false, error: 'A region capture is already open.' };
    const displays = screen.getAllDisplays();
    if (!displays.length) return { ok: false, error: 'No displays found.' };
    const cursor = screen.getCursorScreenPoint();
    const cursorDisplay = screen.getDisplayNearestPoint(cursor);
    const restore = this.hideMain();
    await sleep(120);

    const overlayFile = path.join(__dirname, 'capture-overlay.html');
    const overlayPreload = path.join(__dirname, 'capture-preload.cjs');
    const windows = [];

    try {
      for (const display of displays) {
        const overlay = new BrowserWindow({
          x: display.bounds.x,
          y: display.bounds.y,
          width: display.bounds.width,
          height: display.bounds.height,
          frame: false,
          transparent: true,
          backgroundColor: '#00000000',
          alwaysOnTop: true,
          skipTaskbar: true,
          resizable: false,
          movable: false,
          minimizable: false,
          maximizable: false,
          fullscreenable: false,
          hasShadow: false,
          show: false,
          webPreferences: {
            preload: overlayPreload,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            backgroundThrottling: false,
          },
        });
        overlay.setAlwaysOnTop(true, 'screen-saver');
        if (process.platform === 'darwin') {
          overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        }
        windows.push(overlay);
      }

      await Promise.all(
        windows.map((overlay, index) =>
          overlay.loadFile(overlayFile, { query: { displayId: String(displays[index].id) } }),
        ),
      );

      const resultPromise = new Promise((resolve) => {
        this.pendingOverlay = { windows, resolve };
      });

      const cursorIndex = Math.max(
        0,
        displays.findIndex((d) => String(d.id) === String(cursorDisplay.id)),
      );
      windows.forEach((overlay, index) => {
        if (overlay.isDestroyed()) return;
        if (index === cursorIndex) {
          overlay.show();
          overlay.focus();
        } else {
          overlay.showInactive();
        }
      });

      const result = await resultPromise;
      this.pendingOverlay = null;
      for (const overlay of windows) {
        if (!overlay.isDestroyed()) overlay.destroy();
      }
      await sleep(160);

      if (result.type !== 'select') {
        restore();
        return { ok: false, cancelled: true };
      }

      const display =
        displays.find((d) => String(d.id) === String(result.displayId)) ||
        displays.find((d) => String(d.id) === String(cursorDisplay.id)) ||
        displays[0];
      const image = await this.grabDisplay(display);
      const size = image.getSize();
      const sx = size.width / display.size.width;
      const sy = size.height / display.size.height;
      const r = result.rect;
      const x = Math.max(0, Math.min(size.width - 1, Math.round(r.x * sx)));
      const y = Math.max(0, Math.min(size.height - 1, Math.round(r.y * sy)));
      const width = Math.max(1, Math.min(size.width - x, Math.round(r.width * sx)));
      const height = Math.max(1, Math.min(size.height - y, Math.round(r.height * sy)));
      const cropped = image.crop({ x, y, width, height });
      const saved = this.savePng(cropped, day, 'region');
      restore();
      return saved;
    } catch (err) {
      if (this.pendingOverlay) {
        this.pendingOverlay = null;
      }
      for (const overlay of windows) {
        if (!overlay.isDestroyed()) overlay.destroy();
      }
      restore();
      return { ok: false, error: err.message || String(err) };
    }
  }

  async attachClip(date) {
    const day = safeDate(date);
    const parent = this.getMainWindow();
    const result = await dialog.showOpenDialog(parent && !parent.isDestroyed() ? parent : undefined, {
      title: 'Attach a clip',
      properties: ['openFile'],
      filters: [
        { name: 'Video clips', extensions: ['webm', 'mp4', 'mov', 'mkv', 'avi', 'm4v'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, cancelled: true };
    try {
      const source = result.filePaths[0];
      const dir = this.dayDir(day, 'clips');
      const clean = cleanFileName(source);
      let name = clean;
      let dest = path.join(dir, name);
      let n = 1;
      while (fs.existsSync(dest)) {
        n += 1;
        const ext = path.extname(clean);
        const base = clean.slice(0, clean.length - ext.length);
        name = `${base}-${n}${ext}`;
        dest = path.join(dir, name);
      }
      fs.copyFileSync(source, dest);
      return { ok: true, path: this.relOf(dest), name, clip: true };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  }

  async deleteMedia(rel) {
    const abs = this.resolveMedia(rel);
    if (!abs) return { ok: false, error: 'Invalid media path.' };
    try {
      fs.rmSync(abs, { force: true });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  }

  openMedia(rel) {
    const abs = this.resolveMedia(rel);
    if (!abs) return { ok: false, error: 'Invalid media path.' };
    if (!fs.existsSync(abs)) return { ok: false, error: 'That media file is missing.' };
    shell.openPath(abs).then((err) => {
      if (err) console.error('Could not open media:', err);
    });
    return { ok: true };
  }

  openMediaFolder(rel) {
    const root = this.mediaRoot();
    try {
      fs.mkdirSync(root, { recursive: true });
    } catch {}
    if (rel) {
      const abs = this.resolveMedia(rel);
      if (abs && fs.existsSync(abs)) {
        shell.showItemInFolder(abs);
        return { ok: true };
      }
    }
    shell.openPath(root);
    return { ok: true, path: root };
  }

  // ---- screen clip recording (chunks streamed from the renderer) ----

  clipStart(date) {
    const day = safeDate(date);
    const dir = this.dayDir(day, 'clips');
    const file = path.join(dir, `clip-${stamp()}.webm`);
    const id = `clip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const stream = fs.createWriteStream(file);
    const session = { id, file, rel: this.relOf(file), day, stream, bytes: 0 };
    this.clips.set(id, session);
    return { ok: true, id, path: session.rel, name: path.basename(file) };
  }

  clipAppend(id, chunk) {
    const session = this.clips.get(id);
    if (!session) return Promise.resolve({ ok: false, error: 'No active clip recording.' });
    if (session.stream.destroyed) return Promise.resolve({ ok: false, error: 'The recording stream closed.' });
    let buf;
    try {
      if (Buffer.isBuffer(chunk)) buf = chunk;
      else if (chunk instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(chunk));
      else if (ArrayBuffer.isView(chunk)) buf = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      else buf = Buffer.from(chunk || []);
    } catch (err) {
      return Promise.resolve({ ok: false, error: err.message || String(err) });
    }
    session.bytes += buf.length;
    return new Promise((resolve) => {
      try {
        session.stream.write(buf, (err) => {
          if (err) resolve({ ok: false, error: err.message || String(err) });
          else resolve({ ok: true });
        });
      } catch (err) {
        resolve({ ok: false, error: err.message || String(err) });
      }
    });
  }

  clipFinish(id) {
    const session = this.clips.get(id);
    if (!session) return Promise.resolve({ ok: false, error: 'No active clip recording.' });
    return new Promise((resolve) => {
      try {
        session.stream.end(() => {
          this.clips.delete(id);
          let bytes = 0;
          try {
            bytes = fs.statSync(session.file).size;
          } catch {}
          if (!bytes) {
            fs.rmSync(session.file, { force: true });
            resolve({ ok: false, error: 'The clip was empty.' });
            return;
          }
          resolve({
            ok: true,
            path: session.rel,
            name: path.basename(session.file),
            bytes,
            clip: true,
          });
        });
      } catch (err) {
        this.clips.delete(id);
        resolve({ ok: false, error: err.message || String(err) });
      }
    });
  }

  clipCancel(id) {
    const session = this.clips.get(id);
    if (!session) return { ok: true };
    this.clips.delete(id);
    try {
      session.stream.destroy();
    } catch {}
    try {
      fs.rmSync(session.file, { force: true });
    } catch {}
    return { ok: true };
  }

  cleanup() {
    if (this.pendingOverlay) {
      const pending = this.pendingOverlay;
      this.pendingOverlay = null;
      for (const overlay of pending.windows) {
        if (!overlay.isDestroyed()) overlay.destroy();
      }
      pending.resolve({ type: 'cancel' });
    }
    for (const [id, session] of this.clips) {
      try {
        session.stream.destroy();
      } catch {}
      try {
        fs.rmSync(session.file, { force: true });
      } catch {}
      this.clips.delete(id);
    }
  }
}

module.exports = { Capturer, localDayKey };
