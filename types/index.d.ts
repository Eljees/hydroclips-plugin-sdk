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

export type LogLevel = 'info' | 'warn' | 'error' | 'success';

export type NotificationType = 'info' | 'success' | 'warning' | 'error' | 'recording';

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
}

export interface PluginUIContext {
  registerButton(button: PluginUIButton): void;
  removeButton(id: string): void;
  registerTab(tab: PluginUITab): void;
  removeTab(id: string): void;
  updateTab(id: string, updates: Partial<PluginUITab>): void;
  setTabContent(id: string, html: string): void;
}

export interface PluginContext {
  readonly manifest: HydroClipsManifest;
  getConfig(): Record<string, unknown>;
  saveConfig(values: Record<string, unknown>): void;
  log(message: string, level?: LogLevel): void;
  showNotification(title: string, message: string, type?: NotificationType): void;
  fetch(url: string, options?: RequestInit): Promise<Response>;
  ui: PluginUIContext;
}

export interface HydroClipsPlugin {
  onInit?(context: PluginContext): void | Promise<void>;
  onClipSaved?(clip: HydroClipsClip, context: PluginContext): void | Promise<void>;
  onScreenshot?(clip: HydroClipsClip, context: PluginContext): void | Promise<void>;
  onRecordingStart?(context: PluginContext): void | Promise<void>;
  onRecordingStop?(context: PluginContext): void | Promise<void>;
  onAction?(actionId: string, context: PluginContext, data?: unknown): unknown | Promise<unknown>;
  onButtonAction?(actionId: string, context: PluginContext, data?: unknown): unknown | Promise<unknown>;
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
  logs: SandboxLogEntry[];
  notifications: SandboxNotification[];
  buttons: PluginUIButton[];
  tabs: PluginUITab[];
  activeTimers: {
    timeouts: number;
    intervals: number;
  };
}

export interface SandboxOptions {
  fetchImpl?: (url: string, options?: RequestInit) => Promise<Response>;
  persistManifest?: boolean;
  initialConfigOverride?: Record<string, unknown>;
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

export function validatePluginDir(dirPath: string): ValidationResult;
export function createPluginSandbox(dirPath: string, options?: SandboxOptions): PluginSandbox;
export function scaffoldPlugin(targetDir: string, options?: ScaffoldOptions): { targetDir: string; files: string[] };
export function packPlugin(sourceDir: string, outDir: string, options?: PackOptions): PackResult;
