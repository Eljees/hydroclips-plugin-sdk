'use strict';

const SUPPORTED_ICONS = Object.freeze([
  'zap',
  'play',
  'sparkles',
  'radio',
  'camera',
  'sliders',
  'terminal',
  'bot',
  'message-square',
  'cloud',
  'refresh'
]);

const BUTTON_LOCATIONS = Object.freeze([
  'sidebar_header',
  'sidebar_actions',
  'custom_tab'
]);

const BUTTON_VARIANTS = Object.freeze([
  'default',
  'primary',
  'danger',
  'accent'
]);

const CONFIG_FIELD_TYPES = Object.freeze([
  'boolean',
  'string',
  'number',
  'select',
  'password',
  'textarea'
]);

const SUPPORTED_HOOKS = Object.freeze([
  'onInit',
  'onClipSaved',
  'onScreenshot',
  'onRecordingStart',
  'onRecordingStop',
  'onAction',
  'onButtonAction',
  'onShortcut',
  'onTrayClick',
  'onWindowMessage',
  'onWindowClosed'
]);

const LOG_LEVELS = Object.freeze([
  'info',
  'warn',
  'error',
  'success'
]);

const NOTIFICATION_TYPES = Object.freeze([
  'info',
  'success',
  'warning',
  'error',
  'recording'
]);

const MAX_ENTRY_BYTES = 5 * 1024 * 1024;
const MAX_STORAGE_BYTES = 5 * 1024 * 1024;
const MAX_WINDOWS = 20;

module.exports = {
  SUPPORTED_ICONS,
  BUTTON_LOCATIONS,
  BUTTON_VARIANTS,
  CONFIG_FIELD_TYPES,
  SUPPORTED_HOOKS,
  LOG_LEVELS,
  NOTIFICATION_TYPES,
  MAX_ENTRY_BYTES,
  MAX_STORAGE_BYTES,
  MAX_WINDOWS
};
