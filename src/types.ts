export type WindowMode = 'mini' | 'full';
export type TradeStatus = 'followed' | 'broken' | 'unrated';
export type RuleResult = 'followed' | 'broken' | 'na' | '';
export type MediaKind = 'chart' | 'entry' | 'exit' | 'clip';
export type Direction = '' | 'long' | 'short' | 'other';

export interface TradeMedia {
  id: string;
  kind: MediaKind;
  /** Path relative to the media root (year/date/images/... or year/date/clips/...). */
  path: string;
  name: string;
  createdAt: string;
  width?: number;
  height?: number;
  bytes?: number;
  clip?: boolean;
}

export interface TradeRule {
  id: string;
  text: string;
  archived?: boolean;
  order: number;
  createdAt: string;
  updatedAt?: string;
}

export interface TradeRuleCheck {
  ruleId: string;
  /** Snapshot of the rule text at the time the trade was saved. */
  text: string;
  result: RuleResult;
}

export interface Trade {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  symbol: string;
  setup: string;
  direction: Direction;
  entryPrice: string;
  exitPrice: string;
  entryTime: string;
  exitTime: string;
  notes: string;
  ruleChecks: TradeRuleCheck[];
  /** Manual status override; null means use the derived rule status. */
  statusOverride: TradeStatus | null;
  media: TradeMedia[];
}

export interface Hotkeys {
  toggle: string;
  region: string;
  window: string;
  full: string;
  clip: string;
}

export interface Settings {
  startWithWindows: boolean;
  alwaysOnTop: boolean;
  opacity: number;
  mode: WindowMode;
  bounds: { x: number; y: number; width: number; height: number } | null;
  accent: string;
  mediaDir: string;
  hotkeys: Hotkeys;
}

export interface AppData {
  version: number;
  settings: Settings;
  trades: Trade[];
  rules: TradeRule[];
  draft: Trade | null;
  symbols: string[];
  setups: string[];
  meta: {
    createdAt: string;
  };
}

export const DEFAULT_HOTKEYS: Hotkeys = {
  toggle: 'CommandOrControl+Alt+H',
  region: 'CommandOrControl+Shift+T',
  window: 'CommandOrControl+Shift+2',
  full: 'CommandOrControl+Shift+3',
  clip: 'CommandOrControl+Shift+4',
};

export const STATUS_LABEL: Record<TradeStatus, string> = {
  followed: 'Followed',
  broken: 'Broken',
  unrated: 'Unrated',
};
