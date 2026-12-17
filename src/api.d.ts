import type { AppData, MediaKind, WindowMode } from './types';

export interface CaptureSource {
  id: string;
  name: string;
  thumbnail: string;
  appIcon?: string;
}

export interface CaptureResult {
  ok: boolean;
  path?: string;
  name?: string;
  width?: number;
  height?: number;
  date?: string;
  kind?: MediaKind;
  at?: string;
  cancelled?: boolean;
  error?: string;
  clip?: boolean;
  bytes?: number;
}

export interface ClipStartResult {
  ok: boolean;
  id?: string;
  path?: string;
  name?: string;
  error?: string;
}

export interface HotkeyState {
  ok: boolean;
  accelerator: string;
  error: string;
}

export type HotkeyStatus = Record<string, HotkeyState>;

export interface CapturePayload {
  mode: 'window' | 'clip';
}

export interface TradeDeskApi {
  load: () => Promise<{ data: AppData }>;
  save: (data: AppData) => Promise<{ ok: boolean; error?: string }>;

  setMode: (mode: WindowMode) => Promise<{ ok: boolean; mode?: WindowMode }>;
  pin: (pinned: boolean) => Promise<{ ok: boolean }>;
  windowState: () => Promise<{
    ok: boolean;
    mode?: WindowMode;
    alwaysOnTop?: boolean;
    visible?: boolean;
    bounds?: { x: number; y: number; width: number; height: number };
  }>;
  hide: () => Promise<{ ok: boolean }>;
  minimize: () => Promise<{ ok: boolean }>;
  quit: () => Promise<{ ok: boolean }>;

  exportData: (format: 'json' | 'csv') => Promise<{ ok: boolean; path?: string; error?: string }>;
  importData: () => Promise<{ ok: boolean; data?: AppData; error?: string }>;
  openDataFolder: () => Promise<{ ok: boolean; path?: string }>;

  pickMediaDir: () => Promise<{ ok: boolean; path?: string }>;
  openMediaRoot: () => Promise<{ ok: boolean; path?: string }>;
  mediaRootPath: () => Promise<{ ok: boolean; path?: string }>;

  hotkeyStatus: () => Promise<HotkeyStatus>;

  captureSources: (type: 'window' | 'screen') => Promise<{ ok: boolean; sources: CaptureSource[]; error?: string }>;
  captureRegion: (payload: { date: string }) => Promise<CaptureResult>;
  captureDisplay: (payload: { date: string }) => Promise<CaptureResult>;
  captureWindow: (payload: { sourceId: string; date: string }) => Promise<CaptureResult>;
  attachClip: (payload: { date: string }) => Promise<CaptureResult>;

  mediaOpen: (rel: string) => Promise<{ ok: boolean; error?: string }>;
  mediaOpenFolder: (rel?: string) => Promise<{ ok: boolean; path?: string; error?: string }>;
  mediaDelete: (rel: string) => Promise<{ ok: boolean; error?: string }>;

  clipStart: (payload: { date: string }) => Promise<ClipStartResult>;
  clipAppend: (payload: { id: string; chunk: Uint8Array }) => Promise<{ ok: boolean; error?: string }>;
  clipFinish: (payload: { id: string }) => Promise<CaptureResult>;
  clipCancel: (payload: { id: string }) => Promise<{ ok: boolean; error?: string }>;

  onHotkeyStatus: (cb: (status: HotkeyStatus) => void) => () => void;
  onNavigate: (cb: (target: string) => void) => () => void;
  onSetMode: (cb: (mode: WindowMode) => void) => () => void;
  onModeChanged: (cb: (mode: WindowMode) => void) => () => void;
  onCaptured: (cb: (payload: CaptureResult) => void) => () => void;
  onCaptureError: (cb: (message: string) => void) => () => void;
  onPickCapture: (cb: (payload: CapturePayload) => void) => () => void;
}

declare global {
  interface Window {
    api: TradeDeskApi;
  }
}
