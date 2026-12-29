export type IconName =
  | 'zap'
  | 'play'
  | 'sparkles'
  | 'radio'
  | 'camera'
  | 'sliders'
  | 'terminal'
  | 'bot'
  | 'message-square'
  | 'cloud'
  | 'refresh';

export type ButtonLocation = 'sidebar_header' | 'sidebar_actions' | 'custom_tab';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'accent';

export type ConfigFieldType =
  | 'boolean'
  | 'string'
  | 'number'
  | 'select'
  | 'password'
  | 'textarea';

export type DriveStatus = 'idle' | 'pending' | 'uploading' | 'synced' | 'failed';

export type ClipType = 'manual' | 'instant_replay' | 'screenshot';

export type AudioTrackRole = 'mix' | 'system' | 'microphone' | 'other';

export type LogLevel = 'info' | 'warn' | 'error' | 'success';

export type NotificationType = 'info' | 'success' | 'warning' | 'error' | 'recording';

export type WindowMode = 'window' | 'panel';

export interface ConfigFieldSchema {
  label: string;
  type: ConfigFieldType;
  default?: unknown;
  options?: string[];
  description?: string;
}

export interface PluginUIButton {
  id: string;
  label: string;
  location: ButtonLocation;
  actionId: string;
  openTabId?: string;
  icon?: IconName | string;
  tooltip?: string;
  variant?: ButtonVariant;
}

export interface PluginUITab {
  id: string;
  title: string;
  icon?: IconName | string;
  content?: string;
  actions?: PluginUIButton[];
}

export interface HydroClipsManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  icon?: IconName | string;
  main?: string;
  enabled: boolean;
  config?: Record<string, unknown>;
  configSchema?: Record<string, ConfigFieldSchema>;
  ui?: {
    buttons?: PluginUIButton[];
    tabs?: PluginUITab[];
  };
  [key: string]: unknown;
}

export interface ClipAudioTrack {
  index: number;
  role: AudioTrackRole;
  label: string;
}

export interface ClipEditInfo {
  start: number;
  end: number;
  systemGain: number;
  microphoneGain: number;
  mixedGain: number;
}

export interface HydroClipsClip {
  id: string;
  name: string;
  filePath?: string;
  duration: number;
  size: number;
  createdAt: string;
  type: ClipType;
  driveStatus?: DriveStatus;
  thumbnailPath?: string;
  thumbnailDataUrl?: string;
  durationFormatted?: string;
  driveProgress?: number;
  driveFileId?: string;
  driveLink?: string;
  error?: string;
  audioTracks?: ClipAudioTrack[];
  sourceClipId?: string;
  edit?: ClipEditInfo;
}

export interface PluginFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface PluginFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  headers: {
    get(name: string): string | null;
  };
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export interface PluginStorageContext {
  get<T = unknown>(key: string, fallback?: T): Promise<T>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  all(): Promise<Record<string, unknown>>;
  clear(): Promise<void>;
}

export interface PluginUIContext {
  registerButton(button: PluginUIButton): Promise<void>;
  removeButton(id: string): Promise<void>;
  registerTab(tab: PluginUITab): Promise<void>;
  updateTab(id: string, updates: Partial<PluginUITab>): Promise<void>;
  setTabContent(id: string, html: string): Promise<void>;
  removeTab(id: string): Promise<void>;
  injectCss(css: string): Promise<void>;
  removeCss(): Promise<void>;
  setAccent(hex: string): Promise<void>;
  resetAccent(): Promise<void>;
}

export interface PluginWindowModeContext {
  getMode(): Promise<WindowMode>;
  setMode(mode: WindowMode): Promise<void>;
  hide(): Promise<void>;
}

export interface PluginWindowOptions {
  title?: string;
  url?: string;
  html?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  alwaysOnTop?: boolean;
  frameless?: boolean;
  resizable?: boolean;
  opacity?: number;
  showInTaskbar?: boolean;
}

export interface PluginOverlayOptions {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  clickThrough?: boolean;
  opacity?: number;
  html?: string;
}

export interface PluginWindowInfo extends PluginWindowOptions {
  id: string;
  isOverlay: boolean;
  messages?: unknown[];
}

export interface PluginWindowsContext {
  open(id: string, options: PluginWindowOptions): Promise<void>;
  update(id: string, updates: Partial<PluginWindowOptions>): Promise<void>;
  close(id: string): Promise<void>;
  post(id: string, data: unknown): Promise<void>;
  list(): Promise<PluginWindowInfo[]>;
  closeAll(): Promise<void>;
}

export interface PluginOverlaysContext {
  open(id: string, options: PluginOverlayOptions): Promise<void>;
  update(id: string, updates: Partial<PluginOverlayOptions>): Promise<void>;
  close(id: string): Promise<void>;
  post(id: string, data: unknown): Promise<void>;
  list(): Promise<PluginWindowInfo[]>;
  closeAll(): Promise<void>;
}

export interface PluginShortcutsContext {
  register(id: string, accelerator: string): Promise<void>;
  unregister(id: string): Promise<void>;
}

export interface PluginTrayContext {
  addItem(id: string, label: string): Promise<void>;
  removeItem(id: string): Promise<void>;
}

export interface PluginClipsContext {
  list(limit?: number): Promise<HydroClipsClip[]>;
  open(id: string): Promise<void>;
  showInFolder(id: string): Promise<void>;
}

export interface PluginContext {
  readonly manifest: HydroClipsManifest;
  getConfig(): Record<string, unknown>;
  saveConfig(values: Record<string, unknown>): Promise<void>;
  log(message: string, level?: LogLevel): void;
  showNotification(title: string, message: string, type?: NotificationType): Promise<void>;
  fetch(url: string, options?: PluginFetchOptions): Promise<PluginFetchResponse>;
  openExternal(url: string): Promise<void>;
  storage: PluginStorageContext;
  ui: PluginUIContext;
  window: PluginWindowModeContext;
  windows: PluginWindowsContext;
  overlays: PluginOverlaysContext;
  shortcuts: PluginShortcutsContext;
  tray: PluginTrayContext;
  clips: PluginClipsContext;
}

export interface HydroClipsPlugin {
  onInit?(context: PluginContext): void | Promise<void>;
  onClipSaved?(clip: HydroClipsClip, context: PluginContext): void | Promise<void>;
  onScreenshot?(clip: HydroClipsClip, context: PluginContext): void | Promise<void>;
  onRecordingStart?(context: PluginContext): void | Promise<void>;
  onRecordingStop?(context: PluginContext): void | Promise<void>;
  onAction?(actionId: string, context: PluginContext, data?: unknown): unknown | Promise<unknown>;
  onButtonAction?(actionId: string, context: PluginContext, data?: unknown): unknown | Promise<unknown>;
  onShortcut?(id: string, context: PluginContext): void | Promise<void>;
  onTrayClick?(id: string, context: PluginContext): void | Promise<void>;
  onWindowMessage?(windowId: string, data: unknown, context: PluginContext): void | Promise<void>;
  onWindowClosed?(windowId: string, context: PluginContext): void | Promise<void>;
}

export interface ValidationIssue {
  code: string;
  message: string;
  file?: string;
  field?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  manifest: HydroClipsManifest | null;
}

export interface SandboxLogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
}

export interface SandboxNotification {
  title: string;
  message: string;
  type: NotificationType;
  timestamp: string;
}

export interface SandboxState {
  manifest: HydroClipsManifest;
  config: Record<string, unknown>;
  storage: Record<string, unknown>;
  logs: SandboxLogEntry[];
  notifications: SandboxNotification[];
  buttons: PluginUIButton[];
  tabs: PluginUITab[];
  injectedCss: string;
  accent: string | null;
  windowMode: WindowMode;
  windows: PluginWindowInfo[];
  overlays: PluginWindowInfo[];
  shortcuts: Array<{ id: string; accelerator: string }>;
  trayItems: Array<{ id: string; label: string }>;
  externalUrls: string[];
  openedClips: string[];
  revealedClips: string[];
  activeTimers: {
    timeouts: number;
    intervals: number;
  };
}

export interface SandboxOptions {
  fetchImpl?: (url: string, options?: PluginFetchOptions) => Promise<PluginFetchResponse | Response>;
  persistManifest?: boolean;
  initialConfigOverride?: Record<string, unknown>;
  initialStorage?: Record<string, unknown>;
  initialClips?: HydroClipsClip[];
  mockOnlyFetch?: boolean;
}

export interface ActionInvocationResult {
  success: boolean;
  result?: unknown;
  error?: string;
}

export interface PluginSandbox {
  load(): HydroClipsPlugin;
  init(): Promise<void>;
  emitRecordingStart(): Promise<void>;
  emitRecordingStop(): Promise<void>;
  emitClipSaved(clip: HydroClipsClip): Promise<void>;
  emitScreenshot(clip: HydroClipsClip): Promise<void>;
  emitShortcut(id: string): Promise<void>;
  emitTrayClick(id: string): Promise<void>;
  emitWindowMessage(windowId: string, data: unknown): Promise<void>;
  emitWindowClosed(windowId: string): Promise<void>;
  invokeAction(actionId: string, data?: unknown): Promise<ActionInvocationResult>;
  getState(): SandboxState;
  cleanupTimers(): void;
}

export interface ScaffoldOptions {
  id?: string;
  name?: string;
  description?: string;
  author?: string;
}

export interface PackOptions {
  skipValidation?: boolean;
}

export interface PackResult {
  outputDir: string;
  copiedFiles: string[];
  excludedFiles: string[];
  scrubbedFields: string[];
}

export const SUPPORTED_ICONS: readonly IconName[];
export const BUTTON_LOCATIONS: readonly ButtonLocation[];
export const BUTTON_VARIANTS: readonly ButtonVariant[];
export const CONFIG_FIELD_TYPES: readonly ConfigFieldType[];
export const SUPPORTED_HOOKS: readonly string[];
export const LOG_LEVELS: readonly LogLevel[];
export const NOTIFICATION_TYPES: readonly NotificationType[];
export const MAX_ENTRY_BYTES: number;
export const MAX_STORAGE_BYTES: number;
export const MAX_WINDOWS: number;

export function validatePluginDir(dirPath: string): ValidationResult;
export function createPluginSandbox(dirPath: string, options?: SandboxOptions): PluginSandbox;
export function scaffoldPlugin(targetDir: string, options?: ScaffoldOptions): { targetDir: string; files: string[] };
export function packPlugin(sourceDir: string, outDir: string, options?: PackOptions): PackResult;
