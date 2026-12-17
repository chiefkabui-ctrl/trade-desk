const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_HOTKEYS = {
  toggle: 'CommandOrControl+Alt+H',
  region: 'CommandOrControl+Shift+T',
  window: 'CommandOrControl+Shift+2',
  full: 'CommandOrControl+Shift+3',
  clip: 'CommandOrControl+Shift+4',
};

const defaultData = () => ({
  version: 1,
  settings: {
    startWithWindows: true,
    alwaysOnTop: false,
    opacity: 0.98,
    mode: 'full',
    bounds: null,
    accent: '#7dd3fc',
    mediaDir: '',
    hotkeys: { ...DEFAULT_HOTKEYS },
  },
  trades: [],
  rules: [],
  draft: null,
  symbols: [],
  setups: [],
  meta: { createdAt: new Date().toISOString() },
});

function deepMerge(base, patch) {
  if (!patch || typeof patch !== 'object') return base;
  const out = Array.isArray(base) ? base : { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      base &&
      typeof base[key] === 'object' &&
      !Array.isArray(base[key])
    ) {
      out[key] = deepMerge(base[key], value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'data.json');
    this.backupDir = path.join(dir, 'backups');
    fs.mkdirSync(this.backupDir, { recursive: true });
    this.data = this.load();
  }

  load() {
    const defaults = defaultData();
    if (!fs.existsSync(this.file)) {
      this.data = defaults;
      this.persist();
      return defaults;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const merged = deepMerge(defaults, raw);

      if (!Array.isArray(merged.trades)) merged.trades = [];
      merged.trades = merged.trades.filter((t) => t && typeof t === 'object' && typeof t.id === 'string');
      for (const t of merged.trades) {
        if (!Array.isArray(t.media)) t.media = [];
        if (!Array.isArray(t.ruleChecks)) t.ruleChecks = [];
      }

      if (!Array.isArray(merged.rules)) merged.rules = [];
      merged.rules = merged.rules.filter((r) => r && typeof r === 'object' && typeof r.id === 'string');
      merged.rules.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

      if (!merged.draft || typeof merged.draft !== 'object' || typeof merged.draft.id !== 'string') {
        merged.draft = null;
      } else {
        if (!Array.isArray(merged.draft.media)) merged.draft.media = [];
        if (!Array.isArray(merged.draft.ruleChecks)) merged.draft.ruleChecks = [];
      }

      if (!Array.isArray(merged.symbols)) merged.symbols = [];
      if (!Array.isArray(merged.setups)) merged.setups = [];
      if (!merged.settings || typeof merged.settings !== 'object') merged.settings = defaults.settings;
      if (!merged.settings.hotkeys || typeof merged.settings.hotkeys !== 'object') {
        merged.settings.hotkeys = { ...DEFAULT_HOTKEYS };
      } else {
        merged.settings.hotkeys = { ...DEFAULT_HOTKEYS, ...merged.settings.hotkeys };
      }
      if (merged.settings.mode !== 'full' && merged.settings.mode !== 'mini') merged.settings.mode = 'full';
      if (!merged.meta || typeof merged.meta !== 'object') merged.meta = defaults.meta;

      this.data = merged;
      return merged;
    } catch (err) {
      console.error('Failed to read data.json, starting fresh:', err);
      this.data = defaults;
      return defaults;
    }
  }

  get() {
    return this.data;
  }

  set(next) {
    this.data = deepMerge(this.data, next);
    this.persist();
    return this.data;
  }

  /** Replace the whole dataset from a renderer save/import, keeping defaults for any missing keys. */
  replace(next) {
    this.data = deepMerge(defaultData(), next);
    this.persist();
    return this.data;
  }

  persist() {
    const tmp = `${this.file}.tmp`;
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
    this.dailyBackup();
  }

  dailyBackup() {
    const day = new Date().toISOString().slice(0, 10);
    const target = path.join(this.backupDir, `data-${day}.json`);
    if (fs.existsSync(target)) return;
    try {
      fs.copyFileSync(this.file, target);
      const files = fs.readdirSync(this.backupDir).filter((f) => f.startsWith('data-')).sort();
      while (files.length > 14) {
        const old = files.shift();
        if (old) fs.unlinkSync(path.join(this.backupDir, old));
      }
    } catch (err) {
      console.error('Backup failed:', err);
    }
  }
}

module.exports = { Store, defaultData, DEFAULT_HOTKEYS };
