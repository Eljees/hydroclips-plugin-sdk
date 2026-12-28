'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createPluginSandbox(dirPath, options = {}) {
  const resolvedDir = path.resolve(dirPath);
  const manifestPath = path.join(resolvedDir, 'plugin.json');
  const rawManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  const manifest = deepClone(rawManifest);
  if (!manifest.id) manifest.id = path.basename(resolvedDir);
  if (!manifest.config || typeof manifest.config !== 'object' || Array.isArray(manifest.config)) {
    manifest.config = {};
  }
  if (options.initialConfigOverride && typeof options.initialConfigOverride === 'object') {
    manifest.config = Object.assign({}, manifest.config, deepClone(options.initialConfigOverride));
  }

  const persistManifest = Boolean(options.persistManifest);
  const logs = [];
  const notifications = [];
  const buttons = new Map();
  const tabs = new Map();
  const activeTimeouts = new Set();
  const activeIntervals = new Set();

  if (manifest.ui && Array.isArray(manifest.ui.buttons)) {
    for (const btn of manifest.ui.buttons) {
      if (btn && btn.id) buttons.set(btn.id, deepClone(btn));
    }
  }
  if (manifest.ui && Array.isArray(manifest.ui.tabs)) {
    for (const tab of manifest.ui.tabs) {
      if (tab && tab.id) tabs.set(tab.id, deepClone(tab));
    }
  }

  function syncManifestUi() {
    manifest.ui = {
      buttons: Array.from(buttons.values()).map(deepClone),
      tabs: Array.from(tabs.values()).map(deepClone)
    };
    if (persistManifest) {
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    }
  }

  function pushLog(message, level = 'info') {
    const entry = {
      level: String(level || 'info'),
      message: String(message),
      timestamp: new Date().toISOString()
    };
    logs.push(entry);
    if (logs.length > 200) logs.shift();
  }

  const routedConsole = {
    log: (...args) => pushLog(args.map(String).join(' '), 'info'),
    info: (...args) => pushLog(args.map(String).join(' '), 'info'),
    warn: (...args) => pushLog(args.map(String).join(' '), 'warn'),
    error: (...args) => pushLog(args.map(String).join(' '), 'error')
  };

  function trackedSetTimeout(fn, delay, ...args) {
    const handle = setTimeout(() => {
      activeTimeouts.delete(handle);
      fn(...args);
    }, delay);
    activeTimeouts.add(handle);
    return handle;
  }

  function trackedClearTimeout(handle) {
    activeTimeouts.delete(handle);
    clearTimeout(handle);
  }

  function trackedSetInterval(fn, delay, ...args) {
    const handle = setInterval(fn, delay, ...args);
    activeIntervals.add(handle);
    return handle;
  }

  function trackedClearInterval(handle) {
    activeIntervals.delete(handle);
    clearInterval(handle);
  }

  const context = {
    get manifest() {
      return deepClone(manifest);
    },
    getConfig() {
      return deepClone(manifest.config || {});
    },
    saveConfig(values) {
      if (!values || typeof values !== 'object' || Array.isArray(values)) return;
      manifest.config = Object.assign({}, manifest.config || {}, deepClone(values));
      if (persistManifest) {
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
      }
    },
    log(message, level = 'info') {
      pushLog(message, level);
    },
    showNotification(title, message, type = 'success') {
      const normalized = type === 'warning' ? 'info' : String(type || 'success');
      notifications.push({
        title: String(title),
        message: String(message),
        type: normalized,
        timestamp: new Date().toISOString()
      });
    },
    fetch(url, init) {
      if (typeof options.fetchImpl === 'function') {
        return options.fetchImpl(url, init);
      }
      if (options.mockOnlyFetch) {
        return Promise.reject(new Error('Network fetch is disabled in mockOnlyFetch sandbox mode.'));
      }
      if (typeof globalThis.fetch !== 'function') {
        return Promise.reject(new Error('global fetch is not available in this Node runtime.'));
      }
      return globalThis.fetch(url, init);
    },
    ui: {
      registerButton(button) {
        if (!button || !button.id) return;
        buttons.set(button.id, deepClone(button));
        syncManifestUi();
      },
      removeButton(id) {
        buttons.delete(id);
        syncManifestUi();
      },
      registerTab(tab) {
        if (!tab || !tab.id) return;
        const existing = tabs.get(tab.id);
        const merged = Object.assign({ content: '', actions: [] }, existing || {}, deepClone(tab));
        tabs.set(tab.id, merged);
        syncManifestUi();
      },
      removeTab(id) {
        tabs.delete(id);
        syncManifestUi();
      },
      updateTab(id, updates) {
        const existing = tabs.get(id);
        if (!existing || !updates || typeof updates !== 'object') return;
        Object.assign(existing, deepClone(updates));
      },
      setTabContent(id, html) {
        const existing = tabs.get(id);
        if (!existing) return;
        existing.content = String(html);
      }
    }
  };

  let pluginExports = null;

  function load() {
    const mainRel = typeof manifest.main === 'string' && manifest.main.trim()
      ? manifest.main.trim()
      : 'index.js';
    const entryPath = path.resolve(resolvedDir, mainRel);
    const code = fs.readFileSync(entryPath, 'utf8');

    const moduleObj = { exports: {} };
    const sandboxGlobals = {
      module: moduleObj,
      exports: moduleObj.exports,
      console: routedConsole,
      setTimeout: trackedSetTimeout,
      clearTimeout: trackedClearTimeout,
      setInterval: trackedSetInterval,
      clearInterval: trackedClearInterval,
      Buffer,
      path,
      fs,
      __dirname: resolvedDir
    };

    const vmContext = vm.createContext(sandboxGlobals);
    const script = new vm.Script(code, { filename: entryPath });
    script.runInContext(vmContext);
    pluginExports = moduleObj.exports || {};
    return pluginExports;
  }

  function ensureLoaded() {
    if (!pluginExports) load();
    return pluginExports;
  }

  async function init() {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onInit === 'function') {
      mod.onInit(context);
    }
  }

  async function emitRecordingStart() {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onRecordingStart === 'function') {
      await mod.onRecordingStart(context);
    }
  }

  async function emitRecordingStop() {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onRecordingStop === 'function') {
      await mod.onRecordingStop(context);
    }
  }

  async function emitClipSaved(clip) {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onClipSaved === 'function') {
      await mod.onClipSaved(deepClone(clip), context);
    }
  }

  async function emitScreenshot(clip) {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onScreenshot === 'function') {
      await mod.onScreenshot(deepClone(clip), context);
    }
  }

  async function invokeAction(actionId, data) {
    const mod = ensureLoaded();
    if (!manifest.enabled) {
      return { success: false, error: 'Plugin is disabled.' };
    }
    try {
      const handler = typeof mod.onAction === 'function'
        ? mod.onAction
        : (typeof mod.onButtonAction === 'function' ? mod.onButtonAction : null);
      if (!handler) {
        pushLog(`No action handler registered for "${actionId}"`, 'warn');
        return { success: true, result: undefined };
      }
      const result = await handler(actionId, context, data);
      return { success: true, result };
    } catch (error) {
      return { success: false, error: error && error.message ? error.message : String(error) };
    }
  }

  function getState() {
    return {
      manifest: deepClone(manifest),
      config: deepClone(manifest.config || {}),
      logs: deepClone(logs),
      notifications: deepClone(notifications),
      buttons: Array.from(buttons.values()).map(deepClone),
      tabs: Array.from(tabs.values()).map(deepClone),
      activeTimers: {
        timeouts: activeTimeouts.size,
        intervals: activeIntervals.size
      }
    };
  }

  function cleanupTimers() {
    for (const handle of activeTimeouts) {
      clearTimeout(handle);
    }
    activeTimeouts.clear();
    for (const handle of activeIntervals) {
      clearInterval(handle);
    }
    activeIntervals.clear();
  }

  return {
    load,
    init,
    emitRecordingStart,
    emitRecordingStop,
    emitClipSaved,
    emitScreenshot,
    invokeAction,
    getState,
    cleanupTimers
  };
}

module.exports = {
  createPluginSandbox
};
