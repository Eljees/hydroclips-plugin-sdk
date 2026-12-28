'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  validatePluginDir,
  createPluginSandbox,
  scaffoldPlugin,
  packPlugin
} = require('../src');

const CLI_PATH = path.resolve(__dirname, '..', 'bin', 'hydroclips-plugin.js');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writePlugin(dir, manifest, code) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify(manifest, null, 2), 'utf8');
  if (code !== undefined) {
    fs.writeFileSync(path.join(dir, manifest.main || 'index.js'), code, 'utf8');
  }
}

test('validator passes a valid HydroClips plugin with 0 errors and 0 warnings', () => {
  const dir = makeTempDir('hc-valid-');
  try {
    writePlugin(
      dir,
      {
        id: 'sample-plugin',
        name: 'Sample Plugin',
        version: '1.0.0',
        description: 'Valid sample plugin',
        author: 'Tester',
        icon: 'terminal',
        main: 'index.js',
        enabled: true,
        config: { threshold: 10 },
        configSchema: {
          threshold: { label: 'Threshold', type: 'number', default: 10 }
        }
      },
      'module.exports = { onInit(ctx) { ctx.log("ready"); } };'
    );
    const result = validatePluginDir(dir);
    assert.equal(result.valid, true);
    assert.equal(result.errors.length, 0);
    assert.equal(result.warnings.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validator catches invalid JSON, missing entry, secret password, and forbidden APIs', () => {
  const dirInvalidJson = makeTempDir('hc-badjson-');
  const dirMissingEntry = makeTempDir('hc-noentry-');
  const dirSecret = makeTempDir('hc-secret-');
  const dirForbidden = makeTempDir('hc-forbidden-');
  try {
    fs.writeFileSync(path.join(dirInvalidJson, 'plugin.json'), '{ bad json', 'utf8');
    const r1 = validatePluginDir(dirInvalidJson);
    assert.equal(r1.valid, false);
    assert.ok(r1.errors.some((e) => e.code === 'INVALID_JSON'));

    writePlugin(dirMissingEntry, {
      id: 'missing-entry',
      name: 'Missing Entry',
      version: '1.0.0',
      description: 'desc',
      main: 'nope.js',
      enabled: true
    });
    const r2 = validatePluginDir(dirMissingEntry);
    assert.equal(r2.valid, false);
    assert.ok(r2.errors.some((e) => e.code === 'MISSING_ENTRY'));

    writePlugin(
      dirSecret,
      {
        id: 'secret-plugin',
        name: 'Secret Plugin',
        version: '1.0.0',
        description: 'desc',
        main: 'index.js',
        enabled: true,
        config: { webhookUrl: 'https://discord.com/api/webhooks/123/secret' },
        configSchema: {
          webhookUrl: { label: 'Webhook URL', type: 'password', default: '' }
        }
      },
      'module.exports = {};'
    );
    const r3 = validatePluginDir(dirSecret);
    assert.equal(r3.valid, false);
    assert.ok(r3.errors.some((e) => e.code === 'SECRET_IN_MANIFEST'));

    writePlugin(
      dirForbidden,
      {
        id: 'bad-apis',
        name: 'Bad APIs',
        version: '1.0.0',
        description: 'desc',
        main: 'index.js',
        enabled: true
      },
      `
      // require("allowed-in-comment")
      const x = require("fs");
      const y = process.env.HOME;
      const z = window.location;
      const w = document.body;
      const ac = new AbortController();
      setInterval(() => {}, 1000);
      module.exports = { x, y, z, w, ac };
      `
    );
    const r4 = validatePluginDir(dirForbidden);
    assert.equal(r4.valid, false);
    assert.ok(r4.errors.some((e) => e.code === 'FORBIDDEN_REQUIRE'));
    assert.ok(r4.errors.some((e) => e.code === 'FORBIDDEN_PROCESS'));
    assert.ok(r4.errors.some((e) => e.code === 'FORBIDDEN_WINDOW'));
    assert.ok(r4.errors.some((e) => e.code === 'FORBIDDEN_DOCUMENT'));
    assert.ok(r4.errors.some((e) => e.code === 'FORBIDDEN_ABORT_CONTROLLER'));
    assert.ok(r4.warnings.some((w) => w.code === 'TIMER_LEAK_RISK'));
  } finally {
    fs.rmSync(dirInvalidJson, { recursive: true, force: true });
    fs.rmSync(dirMissingEntry, { recursive: true, force: true });
    fs.rmSync(dirSecret, { recursive: true, force: true });
    fs.rmSync(dirForbidden, { recursive: true, force: true });
  }
});

test('sandbox isolates forbidden globals and supports hooks, shallow saveConfig, and UI state', async () => {
  const dir = makeTempDir('hc-sandbox-');
  try {
    writePlugin(
      dir,
      {
        id: 'sandbox-check',
        name: 'Sandbox Check',
        version: '1.0.0',
        description: 'Checks isolation and APIs',
        main: 'index.js',
        enabled: true,
        config: { keepMe: true, count: 0 },
        configSchema: {
          keepMe: { label: 'Keep', type: 'boolean', default: true },
          count: { label: 'Count', type: 'number', default: 0 }
        }
      },
      `
      module.exports = {
        onInit(ctx) {
          ctx.ui.registerTab({ id: 'status', title: 'Status', icon: 'terminal', actions: [] });
          ctx.ui.registerButton({ id: 'open', label: 'Open', location: 'sidebar_actions', actionId: 'check', openTabId: 'status' });
          ctx.ui.setTabContent('status', '<p>init</p>');
          ctx.log('req=' + typeof require + ',proc=' + typeof process + ',win=' + typeof window + ',ac=' + typeof AbortController);
        },
        onClipSaved(clip, ctx) {
          const next = Number(ctx.getConfig().count) + 1;
          ctx.saveConfig({ count: next });
          ctx.ui.setTabContent('status', '<p>' + clip.name + ':' + next + '</p>');
        },
        onAction(actionId, ctx) {
          if (actionId !== 'check') throw new Error('unknown');
          return {
            hasRequire: typeof require !== 'undefined',
            hasProcess: typeof process !== 'undefined',
            hasWindow: typeof window !== 'undefined',
            hasFs: typeof fs !== 'undefined',
            hasPath: typeof path !== 'undefined',
            hasBuffer: typeof Buffer !== 'undefined',
            count: ctx.getConfig().count,
            keepMe: ctx.getConfig().keepMe
          };
        }
      };
      `
    );

    const sandbox = createPluginSandbox(dir, { mockOnlyFetch: true });
    sandbox.load();
    await sandbox.init();
    await sandbox.emitClipSaved({
      id: 'c1',
      name: 'ClipOne',
      duration: 5,
      size: 1000,
      createdAt: '2026-10-09T12:00:00.000Z',
      type: 'manual',
      driveStatus: 'idle'
    });

    const actionRes = await sandbox.invokeAction('check');
    assert.equal(actionRes.success, true);
    assert.deepEqual(JSON.parse(JSON.stringify(actionRes.result)), {
      hasRequire: false,
      hasProcess: false,
      hasWindow: false,
      hasFs: true,
      hasPath: true,
      hasBuffer: true,
      count: 1,
      keepMe: true
    });

    const state = sandbox.getState();
    assert.equal(state.buttons.length, 1);
    assert.equal(state.tabs.length, 1);
    assert.equal(state.tabs[0].content, '<p>ClipOne:1</p>');
    assert.equal(state.logs[0].message, 'req=undefined,proc=undefined,win=undefined,ac=undefined');
    sandbox.cleanupTimers();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('scaffoldPlugin creates a valid plugin and packPlugin excludes runtime artifacts and scrubs secrets', () => {
  const work = makeTempDir('hc-pack-');
  const pluginDir = path.join(work, 'demo-plugin');
  const outDir = path.join(work, 'dist');
  try {
    scaffoldPlugin(pluginDir, {
      id: 'demo-plugin',
      name: 'Demo Plugin',
      description: 'Demo description',
      author: 'Tester'
    });

    const validation = validatePluginDir(pluginDir);
    assert.equal(validation.valid, true);
    assert.equal(validation.errors.length, 0);

    // Add a secret field and runtime artifacts
    const manifestPath = path.join(pluginDir, 'plugin.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.config.apiToken = 'super-secret-token';
    manifest.configSchema.apiToken = { label: 'API Token', type: 'password', default: '' };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    fs.writeFileSync(path.join(pluginDir, 'history.jsonl'), '{"a":1}\n', 'utf8');
    fs.writeFileSync(path.join(pluginDir, 'debug.log'), 'log\n', 'utf8');
    fs.writeFileSync(path.join(pluginDir, 'export.csv'), 'a,b\n', 'utf8');

    const packed = packPlugin(pluginDir, outDir);
    assert.ok(packed.scrubbedFields.includes('apiToken'));
    assert.ok(packed.excludedFiles.includes('history.jsonl'));
    assert.ok(packed.excludedFiles.includes('debug.log'));
    assert.ok(packed.excludedFiles.includes('export.csv'));

    const packedManifest = JSON.parse(fs.readFileSync(path.join(outDir, 'plugin.json'), 'utf8'));
    assert.equal(packedManifest.config.apiToken, '');
    assert.equal(fs.existsSync(path.join(outDir, 'history.jsonl')), false);
    assert.equal(validatePluginDir(outDir).valid, true);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('CLI validate and test exit 0 on scaffolded plugin and non-zero on invalid path', () => {
  const work = makeTempDir('hc-cli-');
  const pluginDir = path.join(work, 'cli-demo');
  try {
    execFileSync(process.execPath, [CLI_PATH, 'init', pluginDir, '--name', 'CLI Demo'], { encoding: 'utf8' });
    const validateOut = execFileSync(process.execPath, [CLI_PATH, 'validate', pluginDir], { encoding: 'utf8' });
    assert.match(validateOut, /\[PASS\]/);
    const testOut = execFileSync(process.execPath, [CLI_PATH, 'test', pluginDir], { encoding: 'utf8' });
    assert.match(testOut, /\[PASS\]/);

    assert.throws(() => {
      execFileSync(process.execPath, [CLI_PATH, 'validate', path.join(work, 'does-not-exist')], { stdio: 'pipe' });
    });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
