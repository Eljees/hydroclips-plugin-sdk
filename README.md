# hydroclips-plugin-sdk

Zero-dependency SDK, TypeScript definitions, static validator, Node VM sandbox simulator, scaffolder, and packager for **HydroClips Native 2.0.5+** plugins.

Built directly against the public [HydroClips Plugin Documentation](https://hydroclips.com/docs).

## Features

- **TypeScript Definitions** (`types/index.d.ts`) — complete types for `plugin.json`, `PluginContext`, `HydroClipsClip`, hooks, UI buttons/tabs, validator results, and sandbox APIs.
- **Static Validator** (`validatePluginDir`) — checks manifest schema, entry-file path traversal, JavaScript syntax via `vm.Script`, forbidden globals (`require`, `import`, `process`, `window`, `document`, `AbortController`, Electron APIs), timer leak warnings, unrecognized icons, and non-empty `password` config secrets.
- **VM Sandbox Runner** (`createPluginSandbox`) — executes plugins inside an isolated `vm.Script` context exposing only the globals HydroClips Native provides (`module`, `exports`, routed `console`, timers, `Buffer`, `path`, `fs`, `__dirname`).
- **Scaffolder** (`scaffoldPlugin`) — creates a minimal, XSS-safe starter plugin.
- **Packager** (`packPlugin`) — validates, excludes runtime logs/journals (`*.jsonl`, `*.log`, `*.csv`, `*.tmp`, `node_modules`, `.git`), and scrubs `password` fields before distribution.
- **CLI** (`hydroclips-plugin`) — `init`, `validate`, `test`, and `pack` commands.

## Quick Start

Requires Node.js >= 18.0.0. Zero runtime dependencies.

```bash
# Scaffold a new plugin
node ./bin/hydroclips-plugin.js init ./my-plugin --id my-plugin --name "My Plugin" --author "Your Name"

# Validate manifest, sandbox compatibility, and syntax
node ./bin/hydroclips-plugin.js validate ./my-plugin

# Run a lifecycle smoke test inside the HydroClips VM sandbox
node ./bin/hydroclips-plugin.js test ./my-plugin

# Package cleanly for release (scrubs password fields, excludes *.jsonl/*.csv/*.log)
node ./bin/hydroclips-plugin.js pack ./my-plugin ./dist/my-plugin
```

## Programmatic API

```js
const {
  validatePluginDir,
  createPluginSandbox,
  scaffoldPlugin,
  packPlugin
} = require('hydroclips-plugin-sdk');

const report = validatePluginDir('./my-plugin');
if (!report.valid) {
  console.error(report.errors);
  process.exit(1);
}

const sandbox = createPluginSandbox('./my-plugin', { mockOnlyFetch: true });
sandbox.load();
await sandbox.init();
await sandbox.emitClipSaved({
  id: 'clip-1',
  name: 'Ace Clutch',
  duration: 15,
  size: 4200000,
  createdAt: new Date().toISOString(),
  type: 'instant_replay',
  driveStatus: 'idle'
});
console.log(sandbox.getState());
sandbox.cleanupTimers();
```

## HydroClips Native 2.0.5+ Sandbox Summary

| Available | Absent |
| --- | --- |
| `module`, `exports`, routed `console` | `require`, ES-module `import` |
| `setTimeout`, `clearTimeout`, `setInterval`, `clearInterval` | Automatic timer cleanup on reload |
| `Buffer`, `fs`, `path`, `__dirname` | `process`, `window`, `document`, `navigator` |
| `context.fetch`, `context.ui`, documented hooks | Global `fetch`, `AbortController`, Electron APIs |

## Running Tests

```bash
npm test
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
