import { create } from 'zustand';
import type {
  AppData,
  Direction,
  Hotkeys,
  MediaKind,
  RuleResult,
  Settings,
  Trade,
  TradeMedia,
  TradeRule,
  TradeRuleCheck,
  TradeStatus,
  WindowMode,
} from './types';
import { DEFAULT_HOTKEYS, STATUS_LABEL } from './types';
import { todayKey } from './lib/date';
import type { CaptureResult, HotkeyStatus } from './api';

export type Tab = 'trade' | 'history' | 'rules' | 'settings';

interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'err';
}

export interface ClipState {
  sessionId: string;
  startedAt: number;
  sourceName: string;
  date: string;
}

interface StoreState {
  data: AppData | null;
  loaded: boolean;
  tab: Tab;
  mode: WindowMode;
  toast: Toast | null;
  hotkeyStatus: HotkeyStatus;
  picker: 'window' | 'clip' | null;
  captureBusy: string | null;
  clip: ClipState | null;
  clipBusy: boolean;

  init: () => Promise<void>;
  setTab: (tab: Tab) => void;
  setMode: (mode: WindowMode) => void;
  syncMode: (mode: WindowMode) => void;
  patchSettings: (patch: Partial<Settings>) => void;
  adoptData: (next: AppData) => void;
  update: (fn: (draft: AppData) => void, persist?: boolean) => void;
  showToast: (text: string, kind?: 'ok' | 'err') => void;
  refreshHotkeyStatus: () => Promise<void>;

  openPicker: (mode: 'window' | 'clip') => void;
  closePicker: () => void;

  startDraft: (date?: string) => Trade | null;
  editTrade: (id: string) => boolean;
  updateDraft: (patch: Partial<Trade>) => void;
  discardDraft: () => void;
  saveDraft: () => Promise<{ ok: boolean; id?: string; error?: string }>;
  deleteTrade: (id: string) => void;
  setRuleResult: (ruleId: string, result: RuleResult) => void;
  setStatusOverride: (status: TradeStatus | null) => void;

  addRule: (text: string) => void;
  updateRule: (id: string, text: string) => void;
  toggleRuleArchived: (id: string) => void;
  removeRule: (id: string) => void;
  moveRule: (id: string, delta: number) => void;

  addCapturedMedia: (result: CaptureResult, defaultKind?: MediaKind) => void;
  captureRegion: () => Promise<void>;
  captureDisplay: () => Promise<void>;
  attachClip: () => Promise<void>;
  captureWindowSource: (sourceId: string) => Promise<boolean>;
  removeMedia: (mediaId: string, alsoDelete?: boolean) => Promise<void>;
  openMedia: (path: string) => void;
  openMediaFolder: (path?: string) => void;

  startClip: (sourceId: string, sourceName: string) => Promise<{ ok: boolean; error?: string }>;
  stopClip: () => Promise<void>;
  cancelClip: () => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let toastId = 0;

let activeRecorder: MediaRecorder | null = null;
let activeStream: MediaStream | null = null;
let activeSessionId: string | null = null;
let activeSessionDate = '';
let clipWriteChain: Promise<void> = Promise.resolve();
let clipWriteError: string | null = null;
let clipCancelled = false;

function schedulePersist(get: () => StoreState) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const data = get().data;
    if (data) window.api.save(data).catch((err) => console.error('save failed', err));
  }, 250);
}

async function flush(get: () => StoreState) {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const data = get().data;
  if (!data) return;
  try {
    await window.api.save(data);
  } catch (err) {
    console.error('save failed', err);
  }
}

export function derivedStatus(trade: Pick<Trade, 'ruleChecks'>): TradeStatus {
  const relevant = (trade.ruleChecks || []).filter((c) => c.result !== 'na');
  if (relevant.some((c) => c.result === 'broken')) return 'broken';
  if (relevant.length > 0 && relevant.every((c) => c.result === 'followed')) return 'followed';
  return 'unrated';
}

export function effectiveStatus(trade: Pick<Trade, 'ruleChecks' | 'statusOverride'>): TradeStatus {
  return trade.statusOverride || derivedStatus(trade);
}

export function statusLabel(status: TradeStatus): string {
  return STATUS_LABEL[status] || 'Unrated';
}

export function mediaUrl(rel: string): string {
  const clean = String(rel || '')
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `trade-media://local/${clean}`;
}

const activeRules = (rules: TradeRule[]) =>
  rules.filter((r) => !r.archived).sort((a, b) => (a.order || 0) - (b.order || 0));

function freshChecks(rules: TradeRule[]): TradeRuleCheck[] {
  return activeRules(rules).map((r) => ({ ruleId: r.id, text: r.text, result: '' }));
}

function reconcileChecks(checks: TradeRuleCheck[], rules: TradeRule[], keepArchived = false): TradeRuleCheck[] {
  const active = activeRules(rules);
  const byId = new Map(checks.map((c) => [c.ruleId, c]));
  const next: TradeRuleCheck[] = active.map((r) => {
    const existing = byId.get(r.id);
    return existing ? { ...existing } : { ruleId: r.id, text: r.text, result: '' as RuleResult };
  });
  if (keepArchived) {
    for (const check of checks) {
      if (!active.some((r) => r.id === check.ruleId)) {
        next.push({ ...check });
      }
    }
  }
  return next;
}

function isSavedDraft(d: AppData): boolean {
  return !!(d.draft && d.trades.some((t) => t.id === d.draft?.id));
}

function reconcileDraft(d: AppData) {
  if (!d.draft) return;
  d.draft.ruleChecks = reconcileChecks(d.draft.ruleChecks || [], d.rules, isSavedDraft(d));
}

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function freshDraft(rules: TradeRule[], date: string): Trade {
  const now = new Date().toISOString();
  return {
    id: newId('trade'),
    date,
    createdAt: now,
    updatedAt: now,
    symbol: '',
    setup: '',
    direction: '' as Direction,
    entryPrice: '',
    exitPrice: '',
    entryTime: '',
    exitTime: '',
    notes: '',
    ruleChecks: freshChecks(rules),
    statusOverride: null,
    media: [],
  };
}

function remember(list: string[], value: string): string[] {
  const clean = value.trim();
  if (!clean) return list;
  const lower = clean.toLowerCase();
  return [clean, ...list.filter((item) => item.toLowerCase() !== lower)].slice(0, 60);
}

function baseName(filePath: string) {
  return String(filePath || '').split(/[\\/]/).pop() || 'media';
}

function normalizedData(raw: AppData): AppData {
  const safe: AppData = {
    ...raw,
    settings: {
      ...raw.settings,
      mode: raw.settings?.mode === 'mini' ? 'mini' : 'full',
      hotkeys: { ...DEFAULT_HOTKEYS, ...(raw.settings?.hotkeys || {}) },
    },
    trades: Array.isArray(raw.trades) ? raw.trades : [],
    rules: Array.isArray(raw.rules) ? raw.rules : [],
    draft: raw.draft && typeof raw.draft === 'object' ? raw.draft : null,
    symbols: Array.isArray(raw.symbols) ? raw.symbols : [],
    setups: Array.isArray(raw.setups) ? raw.setups : [],
  };
  if (safe.draft) {
    safe.draft = {
      ...safe.draft,
      direction: safe.draft.direction || '',
      entryPrice: safe.draft.entryPrice || '',
      exitPrice: safe.draft.exitPrice || '',
      entryTime: safe.draft.entryTime || '',
      exitTime: safe.draft.exitTime || '',
      notes: safe.draft.notes || '',
      symbol: safe.draft.symbol || '',
      setup: safe.draft.setup || '',
      media: Array.isArray(safe.draft.media) ? safe.draft.media : [],
      ruleChecks: Array.isArray(safe.draft.ruleChecks) ? safe.draft.ruleChecks : [],
      statusOverride: safe.draft.statusOverride || null,
    };
  }
  return safe;
}

export const useStore = create<StoreState>((set, get) => ({
  data: null,
  loaded: false,
  tab: 'trade',
  mode: 'full',
  toast: null,
  hotkeyStatus: {},
  picker: null,
  captureBusy: null,
  clip: null,
  clipBusy: false,

  init: async () => {
    try {
      const { data } = await window.api.load();
      const safe = normalizedData(data);
      set({
        data: safe,
        loaded: true,
        mode: safe.settings.mode,
      });
      document.documentElement.style.setProperty('--accent', safe.settings.accent || '#7dd3fc');
      void get().refreshHotkeyStatus();
    } catch (err) {
      console.error(err);
      set({ loaded: true });
      get().showToast('Could not load Trade Desk data', 'err');
    }
  },

  setTab: (tab) => set({ tab }),

  setMode: (mode) => {
    set({ mode });
    get().update((d) => {
      d.settings.mode = mode;
    }, false);
    window.api.setMode(mode).catch(() => {});
  },

  syncMode: (mode) => {
    if (mode !== 'full' && mode !== 'mini') return;
    set({ mode });
    get().update((d) => {
      d.settings.mode = mode;
    }, false);
  },

  patchSettings: (patch) => {
    get().update((d) => {
      d.settings = { ...d.settings, ...patch };
      if (patch.hotkeys) d.settings.hotkeys = { ...d.settings.hotkeys, ...patch.hotkeys };
    }, false);
    if (patch.accent) document.documentElement.style.setProperty('--accent', patch.accent);
    void flush(get);
    if (patch.hotkeys) {
      setTimeout(() => void get().refreshHotkeyStatus(), 350);
    }
  },

  adoptData: (next) => {
    const safe = normalizedData(next);
    set({ data: safe, loaded: true, mode: safe.settings.mode, tab: 'trade' });
    document.documentElement.style.setProperty('--accent', safe.settings.accent || '#7dd3fc');
    void get().refreshHotkeyStatus();
  },

  update: (fn, persist = true) => {
    const current = get().data;
    if (!current) return;
    const draft: AppData = structuredClone(current);
    fn(draft);
    set({ data: draft });
    if (persist) schedulePersist(get);
  },

  showToast: (text, kind = 'ok') => {
    const id = ++toastId;
    set({ toast: { id, text, kind } });
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 3200);
  },

  refreshHotkeyStatus: async () => {
    try {
      const status = await window.api.hotkeyStatus();
      if (status) set({ hotkeyStatus: status });
    } catch (err) {
      console.error('hotkey status failed', err);
    }
  },

  openPicker: (mode) => set({ picker: mode }),
  closePicker: () => set({ picker: null }),

  startDraft: (date) => {
    const data = get().data;
    if (!data) return null;
    if (data.draft) {
      set({ tab: 'trade' });
      return data.draft;
    }
    const draft = freshDraft(data.rules, date || todayKey());
    get().update((d) => {
      d.draft = draft;
    }, false);
    void flush(get);
    set({ tab: 'trade' });
    return draft;
  },

  editTrade: (id) => {
    const data = get().data;
    if (!data) return false;
    if (data.draft && data.draft.id !== id) {
      get().showToast('Save or discard your current draft first.', 'err');
      set({ tab: 'trade' });
      return false;
    }
    const trade = data.trades.find((t) => t.id === id);
    if (!trade) return false;
    get().update((d) => {
      if (!d.draft || d.draft.id !== id) d.draft = structuredClone(trade);
    }, false);
    void flush(get);
    set({ tab: 'trade' });
    return true;
  },

  updateDraft: (patch) => {
    get().update((d) => {
      if (!d.draft) return;
      d.draft = { ...d.draft, ...patch, updatedAt: new Date().toISOString() };
    });
  },

  discardDraft: () => {
    if (get().clip) {
      get().showToast('Stop or cancel the clip recording first.', 'err');
      return;
    }
    get().update((d) => {
      d.draft = null;
    }, false);
    void flush(get);
    get().showToast('Draft discarded');
  },

  saveDraft: async () => {
    if (get().clip) {
      const error = 'Stop or cancel the clip recording first.';
      get().showToast(error, 'err');
      return { ok: false, error };
    }
    const data = get().data;
    const draft = data?.draft;
    if (!data || !draft) return { ok: false, error: 'No draft to save.' };
    const symbol = draft.symbol.trim();
    const setup = draft.setup.trim();
    const notes = draft.notes.trim();
    if (!symbol && !notes && draft.media.length === 0) {
      const error = 'Add a symbol, a note, or capture media before saving.';
      get().showToast(error, 'err');
      return { ok: false, error };
    }
    const now = new Date().toISOString();
    const trade: Trade = {
      ...draft,
      id: draft.id || newId('trade'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? draft.date : todayKey(),
      createdAt: draft.createdAt || now,
      updatedAt: now,
      symbol,
      setup,
      direction: draft.direction || '',
      entryPrice: draft.entryPrice.trim(),
      exitPrice: draft.exitPrice.trim(),
      entryTime: draft.entryTime.trim(),
      exitTime: draft.exitTime.trim(),
      notes,
      ruleChecks: reconcileChecks(draft.ruleChecks || [], data.rules, true),
      statusOverride: draft.statusOverride || null,
      media: draft.media || [],
    };
    get().update((d) => {
      const idx = d.trades.findIndex((t) => t.id === trade.id);
      if (idx >= 0) d.trades[idx] = trade;
      else d.trades.push(trade);
      if (trade.symbol) d.symbols = remember(d.symbols, trade.symbol);
      if (trade.setup) d.setups = remember(d.setups, trade.setup);
      d.draft = null;
    }, false);
    await flush(get);
    get().showToast('Trade saved');
    return { ok: true, id: trade.id };
  },

  deleteTrade: (id) => {
    const trade = get().data?.trades.find((t) => t.id === id);
    get().update((d) => {
      d.trades = d.trades.filter((t) => t.id !== id);
      if (d.draft && d.draft.id === id) d.draft = null;
    }, false);
    void flush(get);
    get().showToast(trade?.symbol ? `Deleted ${trade.symbol}` : 'Trade deleted');
  },

  setRuleResult: (ruleId, result) => {
    get().update((d) => {
      if (!d.draft) return;
      d.draft.ruleChecks = d.draft.ruleChecks.map((c) =>
        c.ruleId === ruleId ? { ...c, result: c.result === result ? '' : result } : c,
      );
      d.draft.updatedAt = new Date().toISOString();
    });
  },

  setStatusOverride: (status) => {
    get().update((d) => {
      if (!d.draft) return;
      d.draft.statusOverride = status;
      d.draft.updatedAt = new Date().toISOString();
    });
  },

  addRule: (text) => {
    const clean = text.trim();
    if (!clean) return;
    get().update((d) => {
      const order = d.rules.reduce((max, r) => Math.max(max, r.order || 0), -1) + 1;
      d.rules.push({
        id: newId('rule'),
        text: clean,
        order,
        createdAt: new Date().toISOString(),
      });
      reconcileDraft(d);
    }, false);
    void flush(get);
    get().showToast('Rule added');
  },

  updateRule: (id, text) => {
    const clean = text.trim();
    if (!clean) return;
    get().update((d) => {
      const rule = d.rules.find((r) => r.id === id);
      if (!rule) return;
      rule.text = clean;
      rule.updatedAt = new Date().toISOString();
      if (d.draft) {
        if (!isSavedDraft(d)) {
          d.draft.ruleChecks = d.draft.ruleChecks.map((c) =>
            c.ruleId === id ? { ...c, text: clean } : c,
          );
        } else {
          reconcileDraft(d);
        }
      }
    }, false);
    void flush(get);
    get().showToast('Rule updated');
  },

  toggleRuleArchived: (id) => {
    get().update((d) => {
      const rule = d.rules.find((r) => r.id === id);
      if (!rule) return;
      rule.archived = !rule.archived;
      rule.updatedAt = new Date().toISOString();
      reconcileDraft(d);
    }, false);
    void flush(get);
    get().showToast('Rule updated');
  },

  removeRule: (id) => {
    get().update((d) => {
      d.rules = d.rules.filter((r) => r.id !== id);
      reconcileDraft(d);
    }, false);
    void flush(get);
    get().showToast('Rule deleted');
  },

  moveRule: (id, delta) => {
    get().update((d) => {
      const sorted = [...d.rules].sort((a, b) => (a.order || 0) - (b.order || 0));
      const idx = sorted.findIndex((r) => r.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= sorted.length) return;
      [sorted[idx], sorted[target]] = [sorted[target], sorted[idx]];
      sorted.forEach((r, i) => {
        r.order = i;
      });
      d.rules = sorted;
    }, false);
    void flush(get);
  },

  addCapturedMedia: (result, defaultKind) => {
    if (!result || !result.ok || !result.path) return;
    const data = get().data;
    if (!data) return;
    const path = result.path;
    const isClip = !!result.clip || path.includes('/clips/') || defaultKind === 'clip';
    const kind: MediaKind = defaultKind || result.kind || (isClip ? 'clip' : 'chart');
    const media: TradeMedia = {
      id: newId('media'),
      kind,
      path,
      name: result.name || baseName(path),
      createdAt: result.at || new Date().toISOString(),
      width: result.width || undefined,
      height: result.height || undefined,
      bytes: result.bytes || undefined,
      clip: isClip,
    };
    get().update((d) => {
      if (!d.draft) d.draft = freshDraft(d.rules, result.date || todayKey());
      d.draft.media.push(media);
      d.draft.updatedAt = new Date().toISOString();
    }, false);
    void flush(get);
    set({ tab: 'trade' });
    get().showToast(isClip ? 'Clip attached to draft' : 'Capture attached to draft');
  },

  captureRegion: async () => {
    if (get().captureBusy) return;
    set({ captureBusy: 'region' });
    try {
      const res = await window.api.captureRegion({ date: todayKey() });
      if (res.ok) get().addCapturedMedia(res, 'chart');
      else if (!res.cancelled) get().showToast(res.error || 'Region capture failed.', 'err');
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : String(err), 'err');
    } finally {
      set({ captureBusy: null });
    }
  },

  captureDisplay: async () => {
    if (get().captureBusy) return;
    set({ captureBusy: 'display' });
    try {
      const res = await window.api.captureDisplay({ date: todayKey() });
      if (res.ok) get().addCapturedMedia(res, 'chart');
      else if (!res.cancelled) get().showToast(res.error || 'Display capture failed.', 'err');
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : String(err), 'err');
    } finally {
      set({ captureBusy: null });
    }
  },

  attachClip: async () => {
    if (get().captureBusy) return;
    set({ captureBusy: 'attach' });
    try {
      const res = await window.api.attachClip({ date: todayKey() });
      if (res.ok) get().addCapturedMedia(res, 'clip');
      else if (!res.cancelled) get().showToast(res.error || 'Could not attach clip.', 'err');
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : String(err), 'err');
    } finally {
      set({ captureBusy: null });
    }
  },

  captureWindowSource: async (sourceId) => {
    if (get().captureBusy) return false;
    set({ captureBusy: 'window' });
    try {
      const res = await window.api.captureWindow({ sourceId, date: todayKey() });
      if (res.ok) {
        get().addCapturedMedia(res, 'chart');
        return true;
      }
      if (!res.cancelled) get().showToast(res.error || 'Window capture failed.', 'err');
      return false;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : String(err), 'err');
      return false;
    } finally {
      set({ captureBusy: null });
    }
  },

  removeMedia: async (mediaId, alsoDelete = false) => {
    const media = get().data?.draft?.media.find((m) => m.id === mediaId);
    if (!media) return;
    if (alsoDelete) {
      try {
        await window.api.mediaDelete(media.path);
      } catch {}
    }
    get().update((d) => {
      if (!d.draft) return;
      d.draft.media = d.draft.media.filter((m) => m.id !== mediaId);
      d.draft.updatedAt = new Date().toISOString();
    }, false);
    void flush(get);
    get().showToast(alsoDelete ? 'Media removed and file deleted' : 'Media removed from trade (file kept)');
  },

  openMedia: (path) => {
    window.api.mediaOpen(path).then((res) => {
      if (!res.ok) get().showToast(res.error || 'Could not open media.', 'err');
    });
  },

  openMediaFolder: (path) => {
    window.api.mediaOpenFolder(path);
  },

  startClip: async (sourceId, sourceName) => {
    if (get().clip || get().clipBusy) return { ok: false, error: 'A clip is already recording.' };
    const data = get().data;
    if (!data) return { ok: false, error: 'No data loaded.' };
    if (!data.draft) {
      const draft = freshDraft(data.rules, todayKey());
      get().update((d) => {
        d.draft = draft;
      }, false);
      void flush(get);
    }
    set({ clipBusy: true });
    const date = todayKey();
    let sessionId = '';
    try {
      const started = await window.api.clipStart({ date });
      if (!started.ok || !started.id) throw new Error(started.error || 'Could not start a clip file.');
      sessionId = started.id;
      const constraints = {
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
            maxFrameRate: 30,
          },
        },
      } as unknown as MediaStreamConstraints;
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      let recorder: MediaRecorder;
      try {
        const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) =>
          typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type),
        );
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch (err) {
        stream.getTracks().forEach((track) => track.stop());
        throw err;
      }
      activeRecorder = recorder;
      activeStream = stream;
      activeSessionId = sessionId;
      activeSessionDate = date;
      clipWriteChain = Promise.resolve();
      clipWriteError = null;
      clipCancelled = false;
      recorder.ondataavailable = (event) => {
        if (!event.data || !event.data.size) return;
        const blob = event.data;
        clipWriteChain = clipWriteChain
          .then(async () => {
            if (clipCancelled) return;
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const res = await window.api.clipAppend({ id: sessionId, chunk: bytes });
            if (!res?.ok) throw new Error(res?.error || 'Could not write clip data.');
          })
          .catch((err) => {
            clipWriteError = err instanceof Error ? err.message : String(err);
          });
      };
      recorder.start(1000);
      set({
        clip: { sessionId, startedAt: Date.now(), sourceName, date },
        clipBusy: false,
        tab: 'trade',
      });
      return { ok: true };
    } catch (err) {
      try {
        activeStream?.getTracks().forEach((track) => track.stop());
      } catch {}
      activeRecorder = null;
      activeStream = null;
      activeSessionId = null;
      if (sessionId) await window.api.clipCancel({ id: sessionId }).catch(() => {});
      set({ clipBusy: false });
      const message = err instanceof Error ? err.message : String(err);
      get().showToast(`Could not start clip: ${message}`, 'err');
      return { ok: false, error: message };
    }
  },

  stopClip: async () => {
    const clip = get().clip;
    if (!clip) return;
    const sessionId = activeSessionId || clip.sessionId;
    const recorder = activeRecorder;
    set({ clipBusy: true });
    try {
      if (recorder && recorder.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          const prev = recorder.onstop;
          recorder.onstop = (event) => {
            if (typeof prev === 'function') {
              try {
                (prev as (ev: Event) => void).call(recorder, event);
              } catch {}
            }
            resolve();
          };
          recorder.stop();
        });
      }
      await clipWriteChain.catch(() => {});
      const res = await window.api.clipFinish({ id: sessionId });
      if (clipWriteError) console.error('clip write error:', clipWriteError);
      if (res.ok) {
        get().addCapturedMedia({ ...res, ok: true, kind: 'clip', date: clip.date }, 'clip');
      } else {
        get().showToast(res.error || 'Clip could not be saved.', 'err');
      }
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : String(err), 'err');
    } finally {
      try {
        activeStream?.getTracks().forEach((track) => track.stop());
      } catch {}
      activeRecorder = null;
      activeStream = null;
      activeSessionId = null;
      activeSessionDate = '';
      set({ clip: null, clipBusy: false });
    }
  },

  cancelClip: async () => {
    const clip = get().clip;
    if (!clip) return;
    const sessionId = activeSessionId || clip.sessionId;
    clipCancelled = true;
    set({ clipBusy: true });
    try {
      const recorder = activeRecorder;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.stop();
      }
    } catch {}
    try {
      activeStream?.getTracks().forEach((track) => track.stop());
    } catch {}
    await clipWriteChain.catch(() => {});
    await window.api.clipCancel({ id: sessionId }).catch(() => {});
    activeRecorder = null;
    activeStream = null;
    activeSessionId = null;
    activeSessionDate = '';
    clipWriteChain = Promise.resolve();
    set({ clip: null, clipBusy: false });
    get().showToast('Clip discarded');
  },
}));

export type { Hotkeys };
