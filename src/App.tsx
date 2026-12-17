import { useEffect, useRef } from 'react';
import {
  History,
  ListChecks,
  Minimize2,
  Pin,
  PinOff,
  ScanLine,
  Settings,
  X,
} from 'lucide-react';
import { useStore, type Tab } from './store';
import { TradeView } from './components/TradeView';
import { HistoryView } from './components/HistoryView';
import { RulesView } from './components/RulesView';
import { SettingsView } from './components/SettingsView';
import { MiniView } from './components/MiniView';
import { PickerModal } from './components/PickerModal';
import { Toast } from './components/Toast';

const TABS: { id: Tab; label: string; icon: typeof History }[] = [
  { id: 'trade', label: 'Trade', icon: ScanLine },
  { id: 'history', label: 'History', icon: History },
  { id: 'rules', label: 'Rules', icon: ListChecks },
];

export default function App() {
  const data = useStore((s) => s.data);
  const loaded = useStore((s) => s.loaded);
  const tab = useStore((s) => s.tab);
  const mode = useStore((s) => s.mode);
  const picker = useStore((s) => s.picker);
  const init = useStore((s) => s.init);
  const setTab = useStore((s) => s.setTab);
  const setMode = useStore((s) => s.setMode);
  const syncMode = useStore((s) => s.syncMode);
  const patchSettings = useStore((s) => s.patchSettings);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void init();
    const unsubs = [
      window.api.onCaptured((payload) => {
        if (payload?.ok) useStore.getState().addCapturedMedia(payload, 'chart');
      }),
      window.api.onCaptureError((message) => {
        useStore.getState().showToast(message || 'Capture failed.', 'err');
      }),
      window.api.onPickCapture((payload) => {
        if (payload?.mode === 'window' || payload?.mode === 'clip') {
          useStore.getState().openPicker(payload.mode);
        }
      }),
      window.api.onSetMode((next) => useStore.getState().syncMode(next)),
      window.api.onModeChanged((next) => useStore.getState().syncMode(next)),
      window.api.onNavigate((target) => {
        if (target === 'trade' || target === 'history' || target === 'rules' || target === 'settings') {
          useStore.getState().setTab(target);
        }
      }),
      window.api.onHotkeyStatus((status) => {
        if (status) useStore.setState({ hotkeyStatus: status });
      }),
    ];
    return () => unsubs.forEach((off) => off());
  }, [init]);

  if (!loaded || !data) {
    return (
      <div className="shell shell-loading">
        <div className="loading-mark">TD</div>
        <span>Loading Trade Desk…</span>
      </div>
    );
  }

  if (mode === 'mini') {
    return (
      <div className="shell shell-mini">
        <MiniView />
        <Toast />
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="app-header drag">
        <div className="brand">
          <div className="brand-mark">TD</div>
          <div>
            <h1>Trade Desk</h1>
            <p>Local trading journal</p>
          </div>
        </div>
        <div className="header-actions no-drag">
          <button
            type="button"
            className={`icon-btn ${data.settings.alwaysOnTop ? 'icon-active' : ''}`}
            title={data.settings.alwaysOnTop ? 'Unpin from top' : 'Pin on top'}
            aria-label={data.settings.alwaysOnTop ? 'Unpin from top' : 'Pin on top'}
            aria-pressed={data.settings.alwaysOnTop}
            onClick={() => patchSettings({ alwaysOnTop: !data.settings.alwaysOnTop })}
          >
            {data.settings.alwaysOnTop ? <Pin size={14} /> : <PinOff size={14} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Collapse to mini widget"
            aria-label="Collapse to mini widget"
            onClick={() => setMode('mini')}
          >
            <Minimize2 size={14} />
          </button>
          <button
            type="button"
            className={`icon-btn ${tab === 'settings' ? 'icon-active' : ''}`}
            title="Settings"
            aria-label="Settings"
            onClick={() => setTab('settings')}
          >
            <Settings size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Hide to tray"
            aria-label="Hide to tray"
            onClick={() => void window.api.hide()}
          >
            <X size={14} />
          </button>
        </div>
      </header>

      <nav className="tabs tabs-trade no-drag" aria-label="Sections">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`tab ${tab === id ? 'tab-active' : ''}`}
            onClick={() => {
              setTab(id);
            }}
            data-tab={id}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </nav>

      <main className="content">
        {tab === 'trade' && <TradeView />}
        {tab === 'history' && <HistoryView />}
        {tab === 'rules' && <RulesView />}
        {tab === 'settings' && <SettingsView />}
      </main>

      {picker && <PickerModal mode={picker} />}
      <Toast />
    </div>
  );
}
