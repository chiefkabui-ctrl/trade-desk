import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  CalendarDays,
  Film,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  derivedStatus,
  effectiveStatus,
  mediaUrl,
  statusLabel,
  useStore,
} from '../store';
import type { Trade, TradeStatus } from '../types';
import { longDate, prettyDate } from '../lib/date';

const STATUS_FILTERS: { id: 'all' | TradeStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'followed', label: 'Followed' },
  { id: 'broken', label: 'Broken' },
  { id: 'unrated', label: 'Unrated' },
];

function priceSide(label: string, price: string, time: string) {
  if (!price.trim() && !time.trim()) return null;
  return (
    <span className="trade-leg">
      <em>{label}</em>
      {price.trim() && <strong>{price}</strong>}
      {time.trim() && <span>{time}</span>}
    </span>
  );
}

export function HistoryView() {
  const data = useStore((s) => s.data);
  const editTrade = useStore((s) => s.editTrade);
  const deleteTrade = useStore((s) => s.deleteTrade);
  const openMedia = useStore((s) => s.openMedia);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | TradeStatus>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [removeTarget, setRemoveTarget] = useState<Trade | null>(null);

  const trades = data?.trades || [];

  const counts = useMemo(() => {
    const out: Record<'all' | TradeStatus, number> = {
      all: trades.length,
      followed: 0,
      broken: 0,
      unrated: 0,
    };
    for (const t of trades) out[effectiveStatus(t)] += 1;
    return out;
  }, [trades]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trades
      .filter((t) => {
        if (status !== 'all' && effectiveStatus(t) !== status) return false;
        if (dateFilter && t.date !== dateFilter) return false;
        if (!q) return true;
        return [t.symbol, t.setup, t.notes, t.direction, t.date]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const day = b.date.localeCompare(a.date);
        return day !== 0 ? day : b.createdAt.localeCompare(a.createdAt);
      });
  }, [trades, query, status, dateFilter]);

  const groups = useMemo(() => {
    const map = new Map<string, Trade[]>();
    for (const t of filtered) {
      const list = map.get(t.date) || [];
      list.push(t);
      map.set(t.date, list);
    }
    return [...map.entries()];
  }, [filtered]);

  if (!data) return null;

  return (
    <div className="view history-view">
      <div className="history-toolbar">
        <div className="search-box">
          <Search size={13} />
          <input
            className="search-input"
            placeholder="Search symbol, setup, notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search trades"
          />
        </div>
        <label className="date-filter">
          <CalendarDays size={13} />
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
          />
          {dateFilter && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Clear date filter"
              onClick={() => setDateFilter('')}
            >
              <X size={12} />
            </button>
          )}
        </label>
      </div>

      <div className="filter-chips">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`chip ${status === f.id ? 'chip-active' : ''}`}
            onClick={() => setStatus(f.id)}
            data-filter={f.id}
          >
            {f.label}
            <span className="chip-count">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {trades.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <ArrowUpRight size={20} />
          </div>
          <strong>No trades yet</strong>
          <p>
            Capture a chart or start a trade on the Trade tab. Trades are stored locally in this
            app's data folder.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-note">No trades match those filters.</div>
      ) : (
        groups.map(([date, list]) => (
          <section className="history-group" key={date}>
            <div className="history-group-head">
              <span className="history-group-date">{prettyDate(date)}</span>
              <span className="history-group-long">{longDate(date)}</span>
              <span className="history-group-count">
                {list.length} {list.length === 1 ? 'trade' : 'trades'}
              </span>
            </div>
            <div className="history-list">
              {list.map((t) => {
                const effective = effectiveStatus(t);
                const derived = derivedStatus(t);
                const followed = t.ruleChecks.filter((c) => c.result === 'followed').length;
                const broken = t.ruleChecks.filter((c) => c.result === 'broken').length;
                const entry = priceSide('Entry', t.entryPrice, t.entryTime);
                const exit = priceSide('Exit', t.exitPrice, t.exitTime);
                return (
                  <article
                    className={`card history-card history-${effective}`}
                    key={t.id}
                    data-trade-id={t.id}
                    data-status={effective}
                  >
                    <div className="history-card-main">
                      <div className="history-card-top">
                        <strong className="history-symbol">{t.symbol || 'Untitled trade'}</strong>
                        {t.direction && (
                          <span className={`dir-chip dir-${t.direction}`}>
                            {t.direction === 'long' ? 'Long' : t.direction === 'short' ? 'Short' : 'Other'}
                          </span>
                        )}
                        <span className={`status-badge status-${effective}`}>
                          {statusLabel(effective)}
                        </span>
                        {t.statusOverride && t.statusOverride !== derived && (
                          <span className="override-tag" title="Manual status override">
                            <Pencil size={9} /> override
                          </span>
                        )}
                      </div>
                      {t.setup && <div className="history-setup">{t.setup}</div>}
                      {(entry || exit) && (
                        <div className="history-legs">
                          {entry}
                          {exit}
                        </div>
                      )}
                      {t.notes && <p className="history-notes">{t.notes}</p>}
                      <div className="history-stats">
                        {(followed > 0 || broken > 0 || t.ruleChecks.length > 0) && (
                          <span className="history-rules">
                            Rules: {followed} followed · {broken} broken
                            {t.ruleChecks.length > followed + broken
                              ? ` · ${t.ruleChecks.length - followed - broken} unchecked`
                              : ''}
                          </span>
                        )}
                        {t.media.length > 0 && (
                          <span className="history-media-count">
                            {t.media.length} media
                          </span>
                        )}
                      </div>
                    </div>

                    {t.media.length > 0 && (
                      <div className="history-thumbs">
                        {t.media.slice(0, 4).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className="history-thumb"
                            title={`Open ${m.name}`}
                            onClick={() => openMedia(m.path)}
                          >
                            {m.clip || m.kind === 'clip' || /\.(webm|mp4|mov|mkv|avi|m4v)$/i.test(m.name || '') ? (
                              <span className="history-thumb-video">
                                <Film size={14} />
                              </span>
                            ) : (
                              <img src={mediaUrl(m.path)} alt={m.name} loading="lazy" draggable={false} />
                            )}
                          </button>
                        ))}
                        {t.media.length > 4 && (
                          <span className="history-thumb-more">+{t.media.length - 4}</span>
                        )}
                      </div>
                    )}

                    <div className="history-card-actions">
                      <button
                        type="button"
                        className="ghost-btn"
                        data-testid="edit-trade"
                        onClick={() => editTrade(t.id)}
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        className="ghost-btn danger-ghost"
                        data-testid="delete-trade"
                        onClick={() => setRemoveTarget(t)}
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      {removeTarget &&
        createPortal(
          <div
            className="modal-backdrop"
            onMouseDown={(e) => e.target === e.currentTarget && setRemoveTarget(null)}
          >
            <div className="modal confirm-modal" role="dialog" aria-label="Delete trade">
              <div className="modal-head">
                <h2>Delete trade?</h2>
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
                <strong>
                  {removeTarget.symbol || 'Untitled trade'} · {removeTarget.date}
                </strong>{' '}
                will be removed from your trade history. Attached media files stay on disk unless you
                remove them explicitly.
              </p>
              <div className="modal-actions">
                <button type="button" className="ghost-btn" onClick={() => setRemoveTarget(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger-btn"
                  data-testid="confirm-delete-trade"
                  onClick={() => {
                    deleteTrade(removeTarget.id);
                    setRemoveTarget(null);
                  }}
                >
                  Delete trade
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
