import { useCallback, useEffect, useState } from 'react';
import { AppWindow, Monitor, RefreshCw, Video, X } from 'lucide-react';
import { useStore } from '../store';
import type { CaptureSource } from '../api';

export function PickerModal({ mode }: { mode: 'window' | 'clip' }) {
  const closePicker = useStore((s) => s.closePicker);
  const captureWindowSource = useStore((s) => s.captureWindowSource);
  const startClip = useStore((s) => s.startClip);
  const [clipKind, setClipKind] = useState<'screen' | 'window'>('screen');
  const [sources, setSources] = useState<CaptureSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const kind = mode === 'window' ? 'window' : clipKind;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await window.api.captureSources(kind);
      if (res.ok) setSources(res.sources || []);
      else {
        setSources([]);
        setError(res.error || 'Could not list capture sources.');
      }
    } catch (err) {
      setSources([]);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePicker();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closePicker]);

  const pick = async (source: CaptureSource) => {
    if (busyId) return;
    setBusyId(source.id);
    try {
      if (mode === 'window') {
        const ok = await captureWindowSource(source.id);
        if (ok) closePicker();
      } else {
        const res = await startClip(source.id, source.name);
        if (res.ok) closePicker();
      }
    } finally {
      setBusyId('');
    }
  };

  return (
    <div
      className="modal-backdrop modal-center"
      onMouseDown={(e) => e.target === e.currentTarget && closePicker()}
    >
      <div className="modal picker-modal" role="dialog" aria-label="Choose a capture source">
        <div className="modal-head">
          <div>
            <h2>{mode === 'window' ? 'Capture a window' : 'Record a clip'}</h2>
            <span className="modal-sub">
              {mode === 'window'
                ? 'Trade Desk is hidden while the window is captured.'
                : 'Pick a screen or window to record. The clip is saved as WebM.'}
            </span>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={closePicker}>
            <X size={14} />
          </button>
        </div>

        {mode === 'clip' && (
          <div className="picker-toolbar">
            <div className="segmented">
              <button
                type="button"
                className={`seg ${clipKind === 'screen' ? 'seg-active' : ''}`}
                onClick={() => setClipKind('screen')}
              >
                <Monitor size={12} /> Screen
              </button>
              <button
                type="button"
                className={`seg ${clipKind === 'window' ? 'seg-active' : ''}`}
                onClick={() => setClipKind('window')}
              >
                <AppWindow size={12} /> Window
              </button>
            </div>
            <button type="button" className="ghost-btn" onClick={() => void load()} disabled={loading}>
              <RefreshCw size={12} /> Refresh
            </button>
          </div>
        )}

        {loading ? (
          <div className="picker-empty">Looking for sources…</div>
        ) : error ? (
          <div className="picker-empty picker-error">{error}</div>
        ) : sources.length === 0 ? (
          <div className="picker-empty">
            No {kind === 'screen' ? 'screens' : 'capturable windows'} found.
          </div>
        ) : (
          <div className="picker-grid">
            {sources.map((source) => (
              <button
                key={source.id}
                type="button"
                className={`picker-card ${busyId === source.id ? 'picker-busy' : ''}`}
                disabled={!!busyId}
                onClick={() => void pick(source)}
                data-source-id={source.id}
              >
                <div className="picker-thumb">
                  {source.thumbnail ? (
                    <img src={source.thumbnail} alt="" draggable={false} />
                  ) : mode === 'clip' ? (
                    <Video size={22} />
                  ) : (
                    <Monitor size={22} />
                  )}
                  <span className="picker-badge">
                    {busyId === source.id ? 'Working…' : mode === 'clip' ? 'Record' : 'Capture'}
                  </span>
                </div>
                <div className="picker-name" title={source.name}>
                  {source.appIcon && <img className="picker-appicon" src={source.appIcon} alt="" />}
                  <span>{source.name}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
