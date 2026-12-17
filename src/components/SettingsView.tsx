import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  Keyboard,
  RotateCcw,
  Upload,
  XCircle,
} from 'lucide-react';
import { useStore } from '../store';
import { DEFAULT_HOTKEYS, type Hotkeys } from '../types';

const HOTKEY_ROWS: { key: keyof Hotkeys; label: string; note: string }[] = [
  { key: 'toggle', label: 'Show / hide Trade Desk', note: 'Toggle the widget from anywhere' },
  { key: 'region', label: 'Capture region', note: 'Drag a rectangle across any display' },
  { key: 'window', label: 'Capture window', note: 'Pick a window, then capture it' },
  { key: 'full', label: 'Capture full display', note: 'Captures the display under the cursor' },
  { key: 'clip', label: 'Record clip', note: 'Pick a screen or window to record as WebM' },
];

export function SettingsView() {
  const data = useStore((s) => s.data);
  const hotkeyStatus = useStore((s) => s.hotkeyStatus);
  const setTab = useStore((s) => s.setTab);
  const patchSettings = useStore((s) => s.patchSettings);
  const refreshHotkeyStatus = useStore((s) => s.refreshHotkeyStatus);
  const adoptData = useStore((s) => s.adoptData);
  const showToast = useStore((s) => s.showToast);

  const [hotkeys, setHotkeys] = useState<Hotkeys>(data?.settings.hotkeys || DEFAULT_HOTKEYS);
  const [mediaRoot, setMediaRoot] = useState('');
  const mediaDirSetting = data?.settings.mediaDir || '';

  useEffect(() => {
    if (data?.settings.hotkeys) setHotkeys({ ...DEFAULT_HOTKEYS, ...data.settings.hotkeys });
  }, [data?.settings.hotkeys]);

  useEffect(() => {
    let alive = true;
    window.api
      .mediaRootPath()
      .then((res) => {
        if (alive && res.ok && res.path) setMediaRoot(res.path);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [mediaDirSetting]);

  if (!data) return null;

  const commitHotkey = (key: keyof Hotkeys, value: string) => {
    const clean = value.trim();
    if (clean === (data.settings.hotkeys[key] || '')) return;
    patchSettings({ hotkeys: { ...data.settings.hotkeys, [key]: clean } });
  };

  const chooseMediaDir = async () => {
    const res = await window.api.pickMediaDir();
    if (res.ok && res.path) {
      patchSettings({ mediaDir: res.path });
      showToast('Media folder updated');
    }
  };

  const resetHotkeys = () => {
    setHotkeys({ ...DEFAULT_HOTKEYS });
    patchSettings({ hotkeys: { ...DEFAULT_HOTKEYS } });
    showToast('Hotkeys reset to defaults');
  };

  const exportData = async (format: 'json' | 'csv') => {
    const res = await window.api.exportData(format);
    if (res.ok) showToast(`Exported ${format.toUpperCase()}`);
    else if (res.error) showToast(res.error, 'err');
  };

  const importData = async () => {
    if (data.draft) {
      showToast('Save or discard your draft before importing a backup.', 'err');
      return;
    }
    const res = await window.api.importData();
    if (res.ok && res.data) {
      adoptData(res.data);
      showToast('Backup imported');
    } else if (res.error) {
      showToast(res.error, 'err');
    }
  };

  return (
    <div className="view settings">
      <div className="settings-head">
        <button type="button" className="ghost-btn" onClick={() => setTab('trade')}>
          <ArrowLeft size={13} /> Back to Trade
        </button>
        <div>
          <h2 className="settings-title">Setup</h2>
          <span className="settings-subtitle">Window, capture hotkeys, media and local data</span>
        </div>
      </div>

      <section className="settings-section">
        <h3>Window</h3>
        <div className="setting-row">
          <div>
            <strong>Pin on top</strong>
            <span>Keep the dashboard or mini widget above other windows. Toggle this any time; it is off by default.</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data.settings.alwaysOnTop}
            aria-label="Pin on top"
            className={`switch ${data.settings.alwaysOnTop ? 'switch-on' : ''}`}
            onClick={() => patchSettings({ alwaysOnTop: !data.settings.alwaysOnTop })}
          >
            <span className="switch-knob" />
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>Start at login</strong>
            <span>Launch Trade Desk when you sign in.</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data.settings.startWithWindows}
            aria-label="Start at login"
            className={`switch ${data.settings.startWithWindows ? 'switch-on' : ''}`}
            onClick={() => patchSettings({ startWithWindows: !data.settings.startWithWindows })}
          >
            <span className="switch-knob" />
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>Opacity</strong>
            <span>{Math.round((data.settings.opacity ?? 0.98) * 100)}%</span>
          </div>
          <input
            className="slider"
            type="range"
            min={0.55}
            max={1}
            step={0.01}
            value={data.settings.opacity ?? 0.98}
            aria-label="Window opacity"
            onChange={(e) => patchSettings({ opacity: Number(e.target.value) })}
          />
        </div>
        <div className="setting-row">
          <div>
            <strong>Window layout</strong>
            <span>Large dashboard, or collapse to the floating mini widget.</span>
          </div>
          <div className="segmented mini-seg">
            <button
              type="button"
              className={`seg ${data.settings.mode === 'full' ? 'seg-active' : ''}`}
              onClick={() => useStore.getState().setMode('full')}
            >
              Full
            </button>
            <button
              type="button"
              className={`seg ${data.settings.mode === 'mini' ? 'seg-active' : ''}`}
              onClick={() => useStore.getState().setMode('mini')}
            >
              Mini
            </button>
          </div>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-head">
          <h3>
            <Keyboard size={12} /> Trade capture
          </h3>
          <button type="button" className="ghost-btn" onClick={resetHotkeys}>
            <RotateCcw size={12} /> Reset defaults
          </button>
        </div>
        <p className="section-note">
          Global shortcuts work even while Trade Desk is hidden or collapsed. Use Electron
          accelerator syntax, e.g. <code>CommandOrControl+Shift+T</code>. Press Enter or leave a
          field to apply.
        </p>
        <div className="hotkey-list">
          {HOTKEY_ROWS.map(({ key, label, note }) => {
            const status = hotkeyStatus[key];
            const saved = data.settings.hotkeys[key] || '';
            const active = status && status.ok && status.accelerator === saved;
            const failed = status && !status.ok && status.accelerator === saved;
            const dirty = hotkeys[key] !== saved;
            return (
              <div className="hotkey-row" key={key} data-hotkey={key}>
                <div className="hotkey-info">
                  <strong>{label}</strong>
                  <span>{note}</span>
                </div>
                <input
                  className="text-input hotkey-input"
                  data-testid={`hotkey-${key}`}
                  value={hotkeys[key]}
                  spellCheck={false}
                  onChange={(e) => setHotkeys((h) => ({ ...h, [key]: e.target.value }))}
                  onBlur={(e) => commitHotkey(key, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitHotkey(key, (e.target as HTMLInputElement).value);
                      (e.target as HTMLInputElement).blur();
                    }
                    if (e.key === 'Escape') {
                      setHotkeys((h) => ({ ...h, [key]: saved }));
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  aria-label={`${label} hotkey`}
                />
                <div
                  className={`hotkey-status ${active ? 'hotkey-ok' : failed ? 'hotkey-err' : 'hotkey-pending'}`}
                  title={status?.error || ''}
                  data-testid={`hotkey-status-${key}`}
                >
                  {dirty ? (
                    'Enter to save'
                  ) : active ? (
                    <>
                      <CheckCircle2 size={12} /> Active
                    </>
                  ) : failed ? (
                    <>
                      <XCircle size={12} /> {status?.accelerator ? 'Unavailable' : 'Not set'}
                    </>
                  ) : (
                    'Pending…'
                  )}
                </div>
                {failed && (
                  <div className="hotkey-error">
                    {status?.accelerator ? `"${status.accelerator}" could not be registered — ${status.error}` : 'Registering…'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="link-btn settings-refresh"
          onClick={() => void refreshHotkeyStatus()}
        >
          Refresh registration status
        </button>
      </section>

      <section className="settings-section">
        <h3>
          <HardDrive size={12} /> Media storage
        </h3>
        <p className="section-note">
          Screenshots (PNG) go to <code>year/date/images</code>; recorded and attached clips go to{' '}
          <code>year/date/clips</code> under the media root. Files stay on disk when a trade is
          deleted.
        </p>
        <div className="path-row">
          <input
            className="text-input"
            readOnly
            value={mediaRoot || mediaDirSetting || 'Documents/Trade Desk Media'}
            aria-label="Media folder"
            title={mediaRoot}
          />
        </div>
        <div className="media-actions">
          <button type="button" className="ghost-btn" onClick={() => void window.api.openMediaRoot()}>
            <FolderOpen size={12} /> Open folder
          </button>
          <button type="button" className="ghost-btn" onClick={() => void chooseMediaDir()}>
            Change folder…
          </button>
          <button
            type="button"
            className="ghost-btn"
            disabled={!mediaDirSetting}
            onClick={() => {
              patchSettings({ mediaDir: '' });
              showToast('Using default media folder');
            }}
          >
            Use default
          </button>
        </div>
        <p className="hint">
          Default: Documents / Trade Desk Media{mediaDirSetting ? ' · custom folder selected' : ''}
        </p>
      </section>

      <section className="settings-section">
        <h3>
          <Database size={12} /> Local data
        </h3>
        <p className="section-note">
          Trades, rules and settings live in a local <code>data.json</code> inside the Trade Desk
          app data folder. Nothing is sent to a broker or to any journal.
        </p>
        <div className="data-actions">
          <button type="button" className="ghost-btn" onClick={() => void exportData('json')}>
            <Download size={12} /> Export JSON
          </button>
          <button type="button" className="ghost-btn" onClick={() => void exportData('csv')}>
            <Download size={12} /> Export CSV
          </button>
          <button type="button" className="ghost-btn" onClick={() => void importData()}>
            <Upload size={12} /> Import backup
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => void window.api.openDataFolder()}
          >
            <FolderOpen size={12} /> Data folder
          </button>
        </div>
      </section>

      <section className="settings-section">
        <h3>About</h3>
        <div className="about-row">
          <span>Trade Desk</span>
          <span>v0.1.0 · local-only</span>
        </div>
        <div className="about-row">
          <span>Data folder</span>
          <span>%APPDATA%\Trade Desk</span>
        </div>
        <button
          type="button"
          className="danger-btn about-quit"
          onClick={() => void window.api.quit()}
        >
          Quit Trade Desk
        </button>
      </section>
    </div>
  );
}
