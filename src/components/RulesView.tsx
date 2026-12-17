import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../store';
import type { TradeRule } from '../types';

export function RulesView() {
  const data = useStore((s) => s.data);
  const addRule = useStore((s) => s.addRule);
  const updateRule = useStore((s) => s.updateRule);
  const toggleRuleArchived = useStore((s) => s.toggleRuleArchived);
  const removeRule = useStore((s) => s.removeRule);
  const moveRule = useStore((s) => s.moveRule);

  const [text, setText] = useState('');
  const [editId, setEditId] = useState('');
  const [editText, setEditText] = useState('');
  const [removeTarget, setRemoveTarget] = useState<TradeRule | null>(null);

  if (!data) return null;
  const sorted = [...data.rules].sort((a, b) => (a.order || 0) - (b.order || 0));
  const active = sorted.filter((r) => !r.archived);
  const archived = sorted.filter((r) => r.archived);
  const draftHasUnsaved = !!data.draft && !data.trades.some((t) => t.id === data.draft?.id);

  const submitNew = () => {
    const clean = text.trim();
    if (!clean) return;
    addRule(clean);
    setText('');
  };

  const startEdit = (rule: TradeRule) => {
    setEditId(rule.id);
    setEditText(rule.text);
  };

  const saveEdit = () => {
    if (!editId) return;
    const clean = editText.trim();
    if (clean) updateRule(editId, clean);
    setEditId('');
    setEditText('');
  };

  const rowActions = (rule: TradeRule, index: number, list: TradeRule[], archivedList: boolean) => (
    <div className="rule-actions">
      {!archivedList && (
        <>
          <button
            type="button"
            className="icon-btn"
            title="Move up"
            aria-label="Move rule up"
            disabled={index === 0}
            onClick={() => moveRule(rule.id, -1)}
          >
            <ChevronUp size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Move down"
            aria-label="Move rule down"
            disabled={index === list.length - 1}
            onClick={() => moveRule(rule.id, 1)}
          >
            <ChevronDown size={13} />
          </button>
        </>
      )}
      {!archivedList && (
        <button
          type="button"
          className="icon-btn"
          title="Edit rule"
          aria-label="Edit rule"
          onClick={() => startEdit(rule)}
        >
          <Pencil size={13} />
        </button>
      )}
      <button
        type="button"
        className="icon-btn"
        title={rule.archived ? 'Restore rule' : 'Archive rule'}
        aria-label={rule.archived ? 'Restore rule' : 'Archive rule'}
        onClick={() => toggleRuleArchived(rule.id)}
      >
        {rule.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
      </button>
      <button
        type="button"
        className="icon-btn danger-icon"
        title="Delete rule"
        aria-label="Delete rule"
        onClick={() => setRemoveTarget(rule)}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );

  return (
    <div className="view rules-view">
      <section className="card rules-intro">
        <div className="rules-intro-head">
          <div className="trade-zero-icon">
            <ListChecks size={18} />
          </div>
          <div>
            <h2>Your rules library</h2>
            <p>
              Define the rules you want every trade judged against. Each saved trade snapshots the
              rules it was checked against, so editing or archiving a rule never rewrites history.
            </p>
          </div>
        </div>
        <form
          className="rule-add"
          onSubmit={(e) => {
            e.preventDefault();
            submitNew();
          }}
        >
          <input
            className="text-input"
            data-testid="rule-input"
            placeholder="e.g. Waited for the first 5-minute candle to close"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={220}
          />
          <button
            type="submit"
            className="primary-btn rule-add-btn"
            data-testid="add-rule"
            disabled={!text.trim()}
          >
            <Plus size={14} /> Add rule
          </button>
        </form>
        {data.draft && (
          <p className="hint">
            {draftHasUnsaved
              ? 'Your unsaved draft picks up rule changes automatically.'
              : 'Rule changes apply to new checks on your open draft; existing checks keep their snapshot.'}
          </p>
        )}
      </section>

      <section className="rules-section">
        <div className="section-head">
          <span>Active rules · {active.length}</span>
        </div>
        {active.length === 0 ? (
          <div className="empty-note">
            No active rules yet. Add one above — for example a checklist item you want to follow on
            every trade.
          </div>
        ) : (
          <div className="rule-list">
            {active.map((rule, index) => (
              <div className="rule-row" key={rule.id} data-rule-id={rule.id}>
                <span className="rule-order">{index + 1}</span>
                {editId === rule.id ? (
                  <div className="rule-edit">
                    <input
                      className="text-input"
                      autoFocus
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEdit();
                        if (e.key === 'Escape') setEditId('');
                      }}
                    />
                    <button type="button" className="ghost-btn" onClick={saveEdit}>
                      Save
                    </button>
                    <button type="button" className="ghost-btn" onClick={() => setEditId('')}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="rule-text">{rule.text}</span>
                    {draftHasUnsaved && data.draft?.ruleChecks.some((c) => c.ruleId === rule.id) && (
                      <span className="rule-on-draft" title="Included in the open draft">
                        in draft
                      </span>
                    )}
                    {rowActions(rule, index, active, false)}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {archived.length > 0 && (
        <section className="rules-section">
          <div className="section-head">
            <span>Archived · {archived.length}</span>
          </div>
          <div className="rule-list rule-list-archived">
            {archived.map((rule, index) => (
              <div className="rule-row rule-row-archived" key={rule.id} data-rule-id={rule.id}>
                <span className="rule-order">
                  <Archive size={12} />
                </span>
                <span className="rule-text">{rule.text}</span>
                {rowActions(rule, index, archived, true)}
              </div>
            ))}
          </div>
        </section>
      )}

      {removeTarget &&
        createPortal(
          <div
            className="modal-backdrop"
            onMouseDown={(e) => e.target === e.currentTarget && setRemoveTarget(null)}
          >
            <div className="modal confirm-modal" role="dialog" aria-label="Delete rule">
              <div className="modal-head">
                <h2>Delete rule from library?</h2>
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
                <strong>{removeTarget.text}</strong> will be removed from the library. Trades that
                already snapshotted this rule keep their check and wording.
              </p>
              <div className="modal-actions">
                <button type="button" className="ghost-btn" onClick={() => setRemoveTarget(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger-btn"
                  data-testid="confirm-delete-rule"
                  onClick={() => {
                    removeRule(removeTarget.id);
                    setRemoveTarget(null);
                  }}
                >
                  Delete rule
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
