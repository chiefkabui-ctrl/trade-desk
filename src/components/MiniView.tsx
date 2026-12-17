import {
  AppWindow,
  Maximize2,
  Monitor,
  Paperclip,
  Pin,
  PinOff,
  ScanLine,
  Video,
} from 'lucide-react';
import { useStore, effectiveStatus, statusLabel } from '../store';
import { prettyDate, todayKey } from '../lib/date';

export function MiniView() {
  const data = useStore((s) => s.data);
  const draft = data?.draft || null;
  const setMode = useStore((s) => s.setMode);
  const openPicker = useStore((s) => s.openPicker);
  const captureRegion = useStore((s) => s.captureRegion);
  const captureDisplay = useStore((s) => s.captureDisplay);
  const captureBusy = useStore((s) => s.captureBusy);
  const clip = useStore((s) => s.clip);
  const patchSettings = useStore((s) => s.patchSettings);
  const pinned = !!data?.settings.alwaysOnTop;

  const expand = () => setMode('full');
  const status = draft ? draft.statusOverride || effectiveStatus(draft) : null;

  return (
    <div className="mini">
      <div className="mini-head drag">
        <div className="mini-title">
          <span className="mini-kicker">Trade Desk</span>
          <span className="mini-date">{prettyDate(todayKey())}</span>
        </div>
        <div className="mini-head-actions no-drag">
          <button
            type="button"
            className={`icon-btn ${pinned ? 'icon-active' : ''}`}
            title={pinned ? 'Unpin from top' : 'Pin on top'}
            aria-label={pinned ? 'Unpin from top' : 'Pin on top'}
            aria-pressed={pinned}
            data-testid="mini-pin"
            onClick={() => patchSettings({ alwaysOnTop: !pinned })}
          >
            {pinned ? <Pin size={13} /> : <PinOff size={13} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Open full Trade Desk"
            aria-label="Open full Trade Desk"
            onClick={expand}
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      <div className="mini-captures no-drag">
        <button
          type="button"
          className="mini-cap mini-cap-primary"
          title="Capture region (Ctrl/Cmd+Shift+T)"
          data-testid="mini-capture-region"
          disabled={!!captureBusy || !!clip}
          onClick={() => void captureRegion()}
        >
          <ScanLine size={15} />
          <span>Region</span>
        </button>
        <button
          type="button"
          className="mini-cap"
          title="Capture window (Ctrl/Cmd+Shift+2)"
          data-testid="mini-capture-window"
          disabled={!!clip}
          onClick={() => {
            expand();
            openPicker('window');
          }}
        >
          <AppWindow size={15} />
          <span>Window</span>
        </button>
        <button
          type="button"
          className="mini-cap"
          title="Capture full display (Ctrl/Cmd+Shift+3)"
          data-testid="mini-capture-full"
          disabled={!!captureBusy || !!clip}
          onClick={() => void captureDisplay()}
        >
          <Monitor size={15} />
          <span>Display</span>
        </button>
        <button
          type="button"
          className="mini-cap"
          title="Record clip (Ctrl/Cmd+Shift+4)"
          data-testid="mini-capture-clip"
          disabled={!!clip}
          onClick={() => {
            expand();
            openPicker('clip');
          }}
        >
          <Video size={15} />
          <span>Clip</span>
        </button>
      </div>

      <div className="mini-foot no-drag">
        {draft ? (
          <>
            <span className="mini-draft">
              <Paperclip size={11} />
              Draft{draft.symbol ? ` · ${draft.symbol}` : ''} · {draft.media.length} media
            </span>
            {status && (
              <span className={`status-dot status-${status}`}>{statusLabel(status)}</span>
            )}
          </>
        ) : (
          <span className="mini-draft">No draft — capture to start a trade</span>
        )}
        <button type="button" className="link-btn" onClick={expand}>
          Open
        </button>
      </div>
    </div>
  );
}
