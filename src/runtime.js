'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { MAX_STORAGE_BYTES, MAX_WINDOWS } = require('./constants');

function deepClone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function createTextOnlyPath(nodePath) {
  return {
    join: (...parts) => nodePath.join(...parts),
    resolve: (...parts) => nodePath.resolve(...parts),
    dirname: (p) => nodePath.dirname(p),
    basename: (p, ext) => nodePath.basename(p, ext),
    extname: (p) => nodePath.extname(p),
    normalize: (p) => nodePath.normalize(p),
    isAbsolute: (p) => nodePath.isAbsolute(p),
    relative: (from, to) => nodePath.relative(from, to),
    sep: nodePath.sep
  };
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
  const storageMap = new Map();
  if (options.initialStorage && typeof options.initialStorage === 'object') {
    for (const [k, v] of Object.entries(options.initialStorage)) {
      storageMap.set(k, deepClone(v));
    }
  }

  const logs = [];
  const notifications = [];
  const buttons = new Map();
  const tabs = new Map();
  const windows = new Map();
  const overlays = new Map();
  const shortcuts = new Map();
  const trayItems = new Map();
  const externalUrls = [];
  const openedClips = [];
  const revealedClips = [];
  const initialClips = Array.isArray(options.initialClips) ? deepClone(options.initialClips) : [];
  const activeTimeouts = new Set();
  const activeIntervals = new Set();

  let injectedCss = '';
  let accent = null;
  let windowMode = 'window';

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

  function storageObject() {
    const out = {};
    for (const [k, v] of storageMap.entries()) {
      out[k] = deepClone(v);
    }
    return out;
  }

  function assertStorageLimit(nextObj) {
    const bytes = new TextEncoder().encode(JSON.stringify(nextObj)).length;
    if (bytes > MAX_STORAGE_BYTES) {
      throw new Error(`Storage quota exceeded (${bytes} > ${MAX_STORAGE_BYTES} bytes).`);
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

  function normalizeResponse(resp, fallbackUrl) {
    if (!resp) {
      return {
        ok: false,
        status: 0,
        statusText: '',
        url: fallbackUrl,
        headers: { get: () => null },
        text: async () => '',
        json: async () => { throw new Error('Empty response'); }
      };
    }
    const headersObj = resp.headers && typeof resp.headers.get === 'function'
      ? { get: (name) => resp.headers.get(name) }
      : { get: () => null };
    return {
      ok: Boolean(resp.ok),
      status: typeof resp.status === 'number' ? resp.status : 0,
      statusText: String(resp.statusText || ''),
      url: String(resp.url || fallbackUrl),
      headers: headersObj,
      text: typeof resp.text === 'function' ? () => resp.text() : async () => '',
      json: typeof resp.json === 'function' ? () => resp.json() : async () => ({})
    };
  }

  const context = {
    get manifest() {
      return deepClone(manifest);
    },
    getConfig() {
      return deepClone(manifest.config || {});
    },
    async saveConfig(values) {
      if (!values || typeof values !== 'object' || Array.isArray(values)) return;
      manifest.config = Object.assign({}, manifest.config || {}, deepClone(values));
      if (persistManifest) {
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
      }
    },
    log(message, level = 'info') {
      pushLog(message, level);
    },
    async showNotification(title, message, type = 'success') {
      const allowed = new Set(['info', 'success', 'error', 'recording']);
      const normalized = allowed.has(type) ? type : 'info';
      notifications.push({
        title: String(title),
        message: String(message),
        type: normalized,
        timestamp: new Date().toISOString()
      });
    },
    async fetch(url, init) {
      const strUrl = String(url || '');
      if (!/^https?:\/\//i.test(strUrl)) {
        throw new Error('context.fetch only supports http(s) URLs.');
      }
      if (typeof options.fetchImpl === 'function') {
        const resp = await options.fetchImpl(strUrl, init);
        return normalizeResponse(resp, strUrl);
      }
      if (options.mockOnlyFetch) {
        throw new Error('Network fetch is disabled in mockOnlyFetch sandbox mode.');
      }
      if (typeof globalThis.fetch !== 'function') {
        throw new Error('global fetch is not available in this Node runtime.');
      }
      const resp = await globalThis.fetch(strUrl, init);
      return normalizeResponse(resp, strUrl);
    },
    async openExternal(url) {
      const strUrl = String(url || '');
      if (!/^https?:\/\//i.test(strUrl)) {
        throw new Error('openExternal only supports http(s) URLs.');
      }
      externalUrls.push(strUrl);
    },
    storage: {
      async get(key, fallback) {
        if (!storageMap.has(String(key))) {
          return fallback === undefined ? undefined : deepClone(fallback);
        }
        return deepClone(storageMap.get(String(key)));
      },
      async set(key, value) {
        const next = storageObject();
        next[String(key)] = deepClone(value);
        assertStorageLimit(next);
        storageMap.set(String(key), deepClone(value));
      },
      async remove(key) {
        storageMap.delete(String(key));
      },
      async all() {
        return storageObject();
      },
      async clear() {
        storageMap.clear();
      }
    },
    ui: {
      async registerButton(button) {
        if (!button || !button.id) return;
        buttons.set(button.id, deepClone(button));
        syncManifestUi();
      },
      async removeButton(id) {
        buttons.delete(id);
        syncManifestUi();
      },
      async registerTab(tab) {
        if (!tab || !tab.id) return;
        const existing = tabs.get(tab.id);
        const merged = Object.assign({ content: '', actions: [] }, existing || {}, deepClone(tab));
        tabs.set(tab.id, merged);
        syncManifestUi();
      },
      async removeTab(id) {
        tabs.delete(id);
        syncManifestUi();
      },
      async updateTab(id, updates) {
        const existing = tabs.get(id);
        if (!existing || !updates || typeof updates !== 'object') return;
        Object.assign(existing, deepClone(updates));
      },
      async setTabContent(id, html) {
        const existing = tabs.get(id);
        if (!existing) return;
        existing.content = String(html);
      },
      async injectCss(css) {
        injectedCss = String(css || '');
      },
      async removeCss() {
        injectedCss = '';
      },
      async setAccent(hex) {
        accent = String(hex || '');
      },
      async resetAccent() {
        accent = null;
      }
    },
    window: {
      async getMode() {
        return windowMode;
      },
      async setMode(mode) {
        if (mode !== 'window' && mode !== 'panel') {
          throw new Error(`Invalid window mode: ${mode}`);
        }
        windowMode = mode;
      },
      async hide() {
        // No-op in headless sandbox.
      }
    },
    windows: {
      async open(id, opts = {}) {
        const key = String(id || '');
        if (!key) throw new Error('Window id is required.');
        if (!windows.has(key) && windows.size + overlays.size >= MAX_WINDOWS) {
          throw new Error(`Window limit exceeded (max ${MAX_WINDOWS}).`);
        }
        windows.set(key, Object.assign({ id: key, isOverlay: false, messages: [] }, deepClone(opts)));
      },
      async update(id, updates = {}) {
        const existing = windows.get(String(id));
        if (!existing) return;
        Object.assign(existing, deepClone(updates));
      },
      async close(id) {
        windows.delete(String(id));
      },
      async post(id, data) {
        const existing = windows.get(String(id));
        if (!existing) return;
        existing.messages.push(deepClone(data));
      },
      async list() {
        return Array.from(windows.values()).map(deepClone);
      },
      async closeAll() {
        windows.clear();
      }
    },
    overlays: {
      async open(id, opts = {}) {
        const key = String(id || '');
        if (!key) throw new Error('Overlay id is required.');
        if (!overlays.has(key) && windows.size + overlays.size >= MAX_WINDOWS) {
          throw new Error(`Window/overlay limit exceeded (max ${MAX_WINDOWS}).`);
        }
        overlays.set(key, Object.assign({ id: key, isOverlay: true, clickThrough: false, messages: [] }, deepClone(opts)));
      },
      async update(id, updates = {}) {
        const existing = overlays.get(String(id));
        if (!existing) return;
        Object.assign(existing, deepClone(updates));
      },
      async close(id) {
        overlays.delete(String(id));
      },
      async post(id, data) {
        const existing = overlays.get(String(id));
        if (!existing) return;
        existing.messages.push(deepClone(data));
      },
      async list() {
        return Array.from(overlays.values()).map(deepClone);
      },
      async closeAll() {
        overlays.clear();
      }
    },
    shortcuts: {
      async register(id, accelerator) {
        if (!id || !accelerator) throw new Error('Shortcut id and accelerator are required.');
        shortcuts.set(String(id), { id: String(id), accelerator: String(accelerator) });
      },
      async unregister(id) {
        shortcuts.delete(String(id));
      }
    },
    tray: {
      async addItem(id, label) {
        if (!id || !label) throw new Error('Tray item id and label are required.');
        trayItems.set(String(id), { id: String(id), label: String(label) });
      },
      async removeItem(id) {
        trayItems.delete(String(id));
      }
    },
    clips: {
      async list(limit) {
        const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : initialClips.length;
        return deepClone(initialClips.slice(0, max));
      },
      async open(id) {
        openedClips.push(String(id));
      },
      async showInFolder(id) {
        revealedClips.push(String(id));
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
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      path: createTextOnlyPath(path),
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
      await mod.onInit(context);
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

  async function emitShortcut(id) {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onShortcut === 'function') {
      await mod.onShortcut(String(id), context);
    }
  }

  async function emitTrayClick(id) {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onTrayClick === 'function') {
      await mod.onTrayClick(String(id), context);
    }
  }

  async function emitWindowMessage(windowId, data) {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onWindowMessage === 'function') {
      await mod.onWindowMessage(String(windowId), deepClone(data), context);
    }
  }

  async function emitWindowClosed(windowId) {
    const mod = ensureLoaded();
    if (!manifest.enabled) return;
    if (typeof mod.onWindowClosed === 'function') {
      await mod.onWindowClosed(String(windowId), context);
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
      storage: storageObject(),
      logs: deepClone(logs),
      notifications: deepClone(notifications),
      buttons: Array.from(buttons.values()).map(deepClone),
      tabs: Array.from(tabs.values()).map(deepClone),
      injectedCss,
      accent,
      windowMode,
      windows: Array.from(windows.values()).map(deepClone),
      overlays: Array.from(overlays.values()).map(deepClone),
      shortcuts: Array.from(shortcuts.values()).map(deepClone),
      trayItems: Array.from(trayItems.values()).map(deepClone),
      externalUrls: deepClone(externalUrls),
      openedClips: deepClone(openedClips),
      revealedClips: deepClone(revealedClips),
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
    emitShortcut,
    emitTrayClick,
    emitWindowMessage,
    emitWindowClosed,
    invokeAction,
    getState,
    cleanupTimers
  };
}

module.exports = {
  createPluginSandbox
};
