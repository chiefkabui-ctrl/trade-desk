import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  AppWindow,
  Check,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Monitor,
  Paperclip,
  Play,
  Plus,
  Save,
  ScanLine,
  Square,
  Trash2,
  Undo2,
  Unlink,
  Video,
  X,
} from 'lucide-react';
import {
  derivedStatus,
  effectiveStatus,
  mediaUrl,
  statusLabel,
  useStore,
} from '../store';
import type { MediaKind, TradeMedia, TradeStatus } from '../types';
import { prettyDate, todayKey } from '../lib/date';

const KIND_LABEL: Record<MediaKind, string> = {
  chart: 'Chart',
  entry: 'Entry',
  exit: 'Exit',
  clip: 'Clip',
};

function formatElapsed(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isVideoMedia(media: TradeMedia) {
  return media.clip || media.kind === 'clip' || /\.(webm|mp4|mov|mkv|avi|m4v)$/i.test(media.name || media.path);
}

export function TradeView() {
  const data = useStore((s) => s.data);
  const draft = data?.draft || null;
  const clip = useStore((s) => s.clip);
  const clipBusy = useStore((s) => s.clipBusy);
  const captureBusy = useStore((s) => s.captureBusy);
  const startDraft = useStore((s) => s.startDraft);
  const updateDraft = useStore((s) => s.updateDraft);
  const discardDraft = useStore((s) => s.discardDraft);
  const saveDraft = useStore((s) => s.saveDraft);
  const setRuleResult = useStore((s) => s.setRuleResult);
  const setStatusOverride = useStore((s) => s.setStatusOverride);
  const captureRegion = useStore((s) => s.captureRegion);
  const captureDisplay = useStore((s) => s.captureDisplay);
  const attachClip = useStore((s) => s.attachClip);
  const openPicker = useStore((s) => s.openPicker);
  const removeMedia = useStore((s) => s.removeMedia);
  const openMedia = useStore((s) => s.openMedia);
  const openMediaFolder = useStore((s) => s.openMediaFolder);
  const stopClip = useStore((s) => s.stopClip);
  const cancelClip = useStore((s) => s.cancelClip);
  const setTab = useStore((s) => s.setTab);
  const showToast = useStore((s) => s.showToast);

  const [saving, setSaving] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<TradeMedia | null>(null);
  const [deleteFile, setDeleteFile] = useState(false);
  const [tick, setTick] = useState(Date.now());

  useEffect(() => {
    if (!clip) return;
    const timer = setInterval(() => setTick(Date.now()), 250);
    return () => clearInterval(timer);
  }, [clip]);

  if (!data) return null;

  const isSaved = !!draft && data.trades.some((t) => t.id === draft.id);
  const locked = () => {
    if (clip) {
      showToast('Stop or cancel the clip recording first.', 'err');
      return true;
    }
    return false;
  };

  const onCapture = (action: () => void | Promise<void>) => {
    if (locked()) return;
    void action();
  };

  if (!draft) {
    return (
      <div className="view trade-view">
        <section className="card trade-zero">
          <div className="trade-zero-head">
            <div className="trade-zero-icon">
              <ScanLine size={20} />
            </div>
            <div>
              <h2>Capture first, log after</h2>
              <p>
                A capture or clip starts a draft trade. Add your rules, entry and exit when you are
                ready — the draft is saved locally as you go.
              </p>
            </div>
          </div>

          <div className="capture-actions">
            <button
              type="button"
              className="capture-btn capture-btn-primary"
              data-testid="capture-region"
              disabled={!!captureBusy || !!clip}
              onClick={() => onCapture(captureRegion)}
            >
              <ScanLine size={20} />
              <span>
                <strong>{captureBusy === 'region' ? 'Selecting region…' : 'Capture region'}</strong>
                <em>Ctrl/Cmd + Shift + T</em>
              </span>
            </button>
            <div className="capture-grid">
              <button
                type="button"
                className="capture-btn"
                data-testid="capture-window"
                disabled={!!captureBusy || !!clip}
                onClick={() => onCapture(() => openPicker('window'))}
              >
                <AppWindow size={16} />
                <span>
                  <strong>Window</strong>
                  <em>Pick a window</em>
                </span>
              </button>
              <button
                type="button"
                className="capture-btn"
                data-testid="capture-display"
                disabled={!!captureBusy || !!clip}
                onClick={() => onCapture(captureDisplay)}
              >
                <Monitor size={16} />
                <span>
                  <strong>{captureBusy === 'display' ? 'Capturing…' : 'Full display'}</strong>
                  <em>Display under cursor</em>
                </span>
              </button>
              <button
                type="button"
                className="capture-btn"
                data-testid="capture-clip"
                disabled={!!captureBusy || !!clip}
                onClick={() => onCapture(() => openPicker('clip'))}
              >
                <Video size={16} />
                <span>
                  <strong>Record clip</strong>
                  <em>Save WebM</em>
                </span>
              </button>
              <button
                type="button"
                className="capture-btn"
                data-testid="attach-clip"
                disabled={!!captureBusy || !!clip}
                onClick={() => onCapture(attachClip)}
              >
                <Paperclip size={16} />
                <span>
                  <strong>Attach clip file</strong>
                  <em>Existing video</em>
                </span>
              </button>
            </div>
          </div>

          <div className="trade-zero-foot">
            <button
              type="button"
              className="ghost-btn"
              data-testid="new-empty-trade"
              onClick={() => {
                if (locked()) return;
                startDraft(todayKey());
              }}
            >
              <Plus size={13} /> Start an empty trade
            </button>
            <span className="hint">
              {data.trades.length} saved · {data.rules.filter((r) => !r.archived).length} active rules
            </span>
          </div>
        </section>
      </div>
    );
  }

  const derived = derivedStatus(draft);
  const effective = effectiveStatus(draft);
  const override = draft.statusOverride;
  const activeRules = data.rules.filter((r) => !r.archived);
  const symbolChips = data.symbols.slice(0, 8);
  const setupChips = data.setups.slice(0, 8);
  const hasEntry = !!(draft.entryPrice.trim() || draft.entryTime.trim());
  const hasExit = !!(draft.exitPrice.trim() || draft.exitTime.trim());
  const pairState =
    hasEntry && hasExit ? 'paired' : hasEntry ? 'entry-only' : hasExit ? 'exit-only' : 'none';

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveDraft();
    } finally {
      setSaving(false);
    }
  };

  const setKind = (mediaId: string, kind: MediaKind) => {
    updateDraft({
      media: draft.media.map((m) => (m.id === mediaId ? { ...m, kind } : m)),
    });
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    const target = removeTarget;
    setRemoveTarget(null);
    await removeMedia(target.id, deleteFile);
    setDeleteFile(false);
  };

  return (
    <div className="view trade-view">
      <div className="trade-top">
        <div className="trade-top-title">
          <span className={`draft-badge ${isSaved ? 'draft-badge-saved' : ''}`}>
            {isSaved ? 'Editing saved trade' : 'Unsaved draft'}
          </span>
          <strong>
            {draft.symbol || 'New trade'} · {prettyDate(draft.date)}
          </strong>
        </div>
        <button
          type="button"
          className="ghost-btn"
          data-testid="discard-draft"
          onClick={discardDraft}
        >
          <Undo2 size={13} /> {isSaved ? 'Cancel edit' : 'Discard draft'}
        </button>
      </div>

      <section className="card capture-strip">
        <div className="capture-strip-row">
          <button
            type="button"
            className="capture-mini capture-mini-primary"
            data-testid="draft-capture-region"
            disabled={!!captureBusy || !!clip}
            onClick={() => onCapture(captureRegion)}
          >
            <ScanLine size={14} /> {captureBusy === 'region' ? 'Selecting…' : 'Region'}
          </button>
          <button
            type="button"
            className="capture-mini"
            data-testid="draft-capture-window"
            disabled={!!captureBusy || !!clip}
            onClick={() => onCapture(() => openPicker('window'))}
          >
            <AppWindow size={14} /> Window
          </button>
          <button
            type="button"
            className="capture-mini"
            data-testid="draft-capture-display"
            disabled={!!captureBusy || !!clip}
            onClick={() => onCapture(captureDisplay)}
          >
            <Monitor size={14} /> {captureBusy === 'display' ? 'Capturing…' : 'Display'}
          </button>
          <button
            type="button"
            className="capture-mini"
            data-testid="draft-capture-clip"
            disabled={!!captureBusy || !!clip}
            onClick={() => onCapture(() => openPicker('clip'))}
          >
            <Video size={14} /> Record clip
          </button>
          <button
            type="button"
            className="capture-mini"
            data-testid="draft-attach-clip"
            disabled={!!captureBusy || !!clip}
            onClick={() => onCapture(attachClip)}
          >
            <Paperclip size={14} /> Attach file
          </button>
        </div>
      </section>

      {clip && (
        <div className="clip-bar" role="status">
          <span className="clip-dot" />
          <strong>Recording {clip.sourceName}</strong>
          <span className="clip-time">{formatElapsed(tick - clip.startedAt)}</span>
          <div className="clip-bar-actions">
            <button
              type="button"
              className="ghost-btn clip-stop"
              disabled={clipBusy}
              onClick={() => void stopClip()}
              data-testid="clip-stop"
            >
              <Square size={12} /> Stop &amp; attach
            </button>
            <button
              type="button"
              className="ghost-btn"
              disabled={clipBusy}
              onClick={() => void cancelClip()}
              data-testid="clip-cancel"
            >
              <X size={12} /> Cancel
            </button>
          </div>
        </div>
      )}

      {draft.media.length > 0 && (
        <section className="card media-section">
          <div className="section-head">
            <span>Media · {draft.media.length}</span>
            <button
              type="button"
              className="link-btn"
              onClick={() => openMediaFolder()}
              title="Open the Trade Desk media folder"
            >
              <FolderOpen size={11} /> Media folder
            </button>
          </div>
          <div className="media-grid">
            {draft.media.map((m) => {
              const video = isVideoMedia(m);
              return (
                <div className="media-card" key={m.id} data-media-kind={m.kind}>
                  <button
                    type="button"
                    className="media-thumb"
                    title={`Open ${m.name}`}
                    onClick={() => openMedia(m.path)}
                  >
                    {video ? (
                      <>
                        <video src={mediaUrl(m.path)} muted preload="metadata" />
                        <span className="media-play">
                          <Play size={13} />
                        </span>
                      </>
                    ) : (
                      <img src={mediaUrl(m.path)} alt={m.name} loading="lazy" draggable={false} />
                    )}
                  </button>
                  <div className="media-meta">
                    <span className="media-kind">
                      {video ? (
                        <>
                          <Video size={10} /> Clip
                        </>
                      ) : (
                        <>
                          <ImageIcon size={10} />
                          <select
                            aria-label="Media kind"
                            value={m.kind === 'clip' ? 'chart' : m.kind}
                            onChange={(e) => setKind(m.id, e.target.value as MediaKind)}
                          >
                            <option value="chart">Chart</option>
                            <option value="entry">Entry</option>
                            <option value="exit">Exit</option>
                          </select>
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      className="icon-btn subtle"
                      title="Show in folder"
                      aria-label="Show media in folder"
                      onClick={() => openMediaFolder(m.path)}
                    >
                      <FolderOpen size={12} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn subtle"
                      title="Remove media"
                      aria-label="Remove media"
                      onClick={() => {
                        setRemoveTarget(m);
                        setDeleteFile(false);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="trade-grid">
        <div className="trade-main">
          <section className="card trade-card">
            <div className="card-title">Trade details</div>
            <div className="field-row">
              <label className="field">
                <span>Symbol</span>
                <input
                  id="trade-symbol"
                  className="text-input"
                  list="symbol-options"
                  placeholder="e.g. ES, NQ, EURUSD…"
                  value={draft.symbol}
                  onChange={(e) => updateDraft({ symbol: e.target.value })}
                />
                <datalist id="symbol-options">
                  {data.symbols.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </label>
              <label className="field">
                <span>Date</span>
                <input
                  className="text-input"
                  type="date"
                  value={draft.date}
                  onChange={(e) => updateDraft({ date: e.target.value || todayKey() })}
                />
              </label>
            </div>
            {symbolChips.length > 0 && (
              <div className="remember-row">
                <span className="remember-label">Recent symbols</span>
                <div className="remember-chips">
                  {symbolChips.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`chip ${draft.symbol === s ? 'chip-active' : ''}`}
                      onClick={() => updateDraft({ symbol: s })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="field">
              <span>Setup</span>
              <input
                id="trade-setup"
                className="text-input"
                list="setup-options"
                placeholder="e.g. Opening range breakout"
                value={draft.setup}
                onChange={(e) => updateDraft({ setup: e.target.value })}
              />
              <datalist id="setup-options">
                {data.setups.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
            {setupChips.length > 0 && (
              <div className="remember-row">
                <span className="remember-label">Recent setups</span>
                <div className="remember-chips">
                  {setupChips.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`chip ${draft.setup === s ? 'chip-active' : ''}`}
                      onClick={() => updateDraft({ setup: s })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="field">
              <span>Direction</span>
              <div className="segmented direction-seg">
                {(
                  [
                    ['long', 'Long'],
                    ['short', 'Short'],
                    ['other', 'Other'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`seg ${draft.direction === value ? `seg-active dir-${value}` : ''}`}
                    aria-pressed={draft.direction === value}
                    onClick={() =>
                      updateDraft({ direction: draft.direction === value ? '' : value })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="card trade-card">
            <div className="card-title-row">
              <div className="card-title">Entry &amp; exit (optional)</div>
              <span className={`pair-pill pair-${pairState}`}>
                {pairState === 'paired' && (
                  <>
                    <Link2 size={10} /> Entry + exit paired
                  </>
                )}
                {pairState === 'entry-only' && 'Entry only · exit not paired'}
                {pairState === 'exit-only' && 'Exit only · entry not paired'}
                {pairState === 'none' && 'Neither side added'}
              </span>
            </div>
            <div className="pair-grid">
              <div className="pair-side">
                <div className="pair-side-head">
                  <strong>Entry</strong>
                  {hasEntry && (
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => updateDraft({ entryPrice: '', entryTime: '' })}
                    >
                      <Unlink size={10} /> Unpair entry
                    </button>
                  )}
                </div>
                <div className="field-row">
                  <label className="field">
                    <span>Price</span>
                    <input
                      id="entry-price"
                      className="text-input"
                      inputMode="decimal"
                      placeholder="Optional"
                      value={draft.entryPrice}
                      onChange={(e) => updateDraft({ entryPrice: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Time</span>
                    <input
                      className="text-input"
                      type="time"
                      value={draft.entryTime}
                      onChange={(e) => updateDraft({ entryTime: e.target.value })}
                    />
                  </label>
                </div>
              </div>
              <div className="pair-side">
                <div className="pair-side-head">
                  <strong>Exit</strong>
                  {hasExit && (
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => updateDraft({ exitPrice: '', exitTime: '' })}
                    >
                      <Unlink size={10} /> Unpair exit
                    </button>
                  )}
                </div>
                <div className="field-row">
                  <label className="field">
                    <span>Price</span>
                    <input
                      id="exit-price"
                      className="text-input"
                      inputMode="decimal"
                      placeholder="Optional"
                      value={draft.exitPrice}
                      onChange={(e) => updateDraft({ exitPrice: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Time</span>
                    <input
                      className="text-input"
                      type="time"
                      value={draft.exitTime}
                      onChange={(e) => updateDraft({ exitTime: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            </div>
            <p className="pair-hint">
              {pairState === 'entry-only' && 'Add an exit price or time to pair the exit side.'}
              {pairState === 'exit-only' && 'Add an entry price or time to pair the entry side.'}
              {pairState === 'paired' && 'Both sides are on this trade. Unpairing one side keeps the other.'}
              {pairState === 'none' && 'Fill either side now and add the other later — nothing is lost.'}
              {(pairState === 'entry-only' || pairState === 'exit-only') && (
                <button
                  type="button"
                  className="link-btn pair-repair"
                  onClick={() =>
                    document
                      .getElementById(pairState === 'entry-only' ? 'exit-price' : 'entry-price')
                      ?.focus()
                  }
                >
                  Repair
                </button>
              )}
            </p>
          </section>

          <section className="card trade-card">
            <label className="field">
              <span>Notes</span>
              <textarea
                id="trade-notes"
                className="text-input trade-notes"
                rows={3}
                placeholder="What happened, what you saw, what to repeat…"
                value={draft.notes}
                onChange={(e) => updateDraft({ notes: e.target.value })}
              />
            </label>
          </section>
        </div>

        <aside className="trade-side">
          <section className="card trade-card">
            <div className="card-title-row">
              <div className="card-title">Rule checks</div>
              <button type="button" className="link-btn" onClick={() => setTab('rules')}>
                Manage rules
              </button>
            </div>
            {draft.ruleChecks.length === 0 ? (
              <div className="empty-note">
                No rules yet. Add rules in the Rules tab and they will appear here on each trade.
              </div>
            ) : (
              <div className="rule-check-list">
                {draft.ruleChecks.map((check) => {
                  const current = data.rules.find((r) => r.id === check.ruleId);
                  const archived = !current || current.archived;
                  const reworded = !!current && current.text !== check.text;
                  return (
                    <div
                      key={check.ruleId}
                      className={`rule-check ${check.result === 'followed' ? 'rule-check-followed' : ''} ${
                        check.result === 'broken' ? 'rule-check-broken' : ''
                      }`}
                      data-rule-id={check.ruleId}
                      data-result={check.result}
                    >
                      <div className="rule-check-text">
                        <span>{check.text}</span>
                        {(archived || reworded) && (
                          <em>{archived ? 'snapshot · archived' : 'snapshot · earlier wording'}</em>
                        )}
                      </div>
                      <div className="rule-check-actions">
                        <button
                          type="button"
                          className={`check-btn check-follow ${check.result === 'followed' ? 'check-on' : ''}`}
                          aria-pressed={check.result === 'followed'}
                          title="Followed"
                          data-check="followed"
                          onClick={() => setRuleResult(check.ruleId, 'followed')}
                        >
                          <Check size={12} /> Followed
                        </button>
                        <button
                          type="button"
                          className={`check-btn check-break ${check.result === 'broken' ? 'check-on' : ''}`}
                          aria-pressed={check.result === 'broken'}
                          title="Broken"
                          data-check="broken"
                          onClick={() => setRuleResult(check.ruleId, 'broken')}
                        >
                          <X size={12} /> Broken
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {activeRules.length === 0 && draft.ruleChecks.length > 0 && (
              <p className="hint">No active rules in the library; checks shown are snapshots from this trade.</p>
            )}
          </section>

          <section className="card trade-card status-card">
            <div className="card-title">Status</div>
            <div className="status-now">
              <span className={`status-badge status-${effective}`} data-testid="effective-status">
                {statusLabel(effective)}
              </span>
              <span className="status-derive">
                Derived: <strong>{statusLabel(derived)}</strong>
                {override ? ' · overridden manually' : ''}
              </span>
            </div>
            <p className="hint status-hint">
              {derived === 'followed' && 'Every checked rule is followed.'}
              {derived === 'broken' && 'At least one rule is marked broken.'}
              {derived === 'unrated' &&
                (draft.ruleChecks.length === 0
                  ? 'No rules apply to this trade yet.'
                  : 'No rule is fully satisfied yet — mark each rule followed or broken.')}
            </p>
            <div className="field">
              <span>Override</span>
              <div className="segmented override-seg">
                <button
                  type="button"
                  className={`seg ${!override ? 'seg-active' : ''}`}
                  data-testid="override-auto"
                  onClick={() => setStatusOverride(null)}
                >
                  Auto
                </button>
                {(['followed', 'broken', 'unrated'] as TradeStatus[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`seg ${override === s ? `seg-active override-${s}` : ''}`}
                    data-testid={`override-${s}`}
                    onClick={() => setStatusOverride(override === s ? null : s)}
                  >
                    {statusLabel(s)}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="card trade-card save-card">
            <button
              type="button"
              className="primary-btn save-btn"
              data-testid="save-trade"
              disabled={saving || !!clip}
              onClick={() => void save()}
            >
              <Save size={14} /> {isSaved ? 'Update trade' : 'Save trade'}
            </button>
            <p className="hint">
              Needs at least a symbol, a note, or media. Rule checks are stored as snapshots.
            </p>
          </section>
        </aside>
      </div>

      {removeTarget &&
        createPortal(
          <div
            className="modal-backdrop"
            onMouseDown={(e) => e.target === e.currentTarget && setRemoveTarget(null)}
          >
            <div className="modal confirm-modal" role="dialog" aria-label="Remove media">
              <div className="modal-head">
                <h2>Remove media?</h2>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close"
                  onClick={() => setRemoveTarget(null)}
                >
                  <X size={14} />
                </button>
              </div>
              <p className="confirm-text">
                <strong>{removeTarget.name}</strong> will be removed from this trade. By default the
                file stays on disk.
              </p>
              <label className="confirm-check">
                <input
                  type="checkbox"
                  checked={deleteFile}
                  onChange={(e) => setDeleteFile(e.target.checked)}
                />
                <span>Also delete the file from disk</span>
              </label>
              {clip && (
                <div className="banner">
                  <AlertTriangle size={13} />
                  <span>A clip is recording — stop or cancel it first.</span>
                </div>
              )}
              <div className="modal-actions">
                <button type="button" className="ghost-btn" onClick={() => setRemoveTarget(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger-btn"
                  data-testid="confirm-remove-media"
                  onClick={() => void confirmRemove()}
                >
                  {deleteFile ? 'Remove & delete file' : 'Remove from trade'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

