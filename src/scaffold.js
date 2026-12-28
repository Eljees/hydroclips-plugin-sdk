'use strict';

const fs = require('node:fs');
const path = require('node:path');

function toSlug(value) {
  return String(value || 'my-hydroclips-plugin')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'my-hydroclips-plugin';
}

function scaffoldPlugin(targetDir, options = {}) {
  const resolvedDir = path.resolve(targetDir);
  const folderName = path.basename(resolvedDir);
  const id = toSlug(options.id || folderName);
  const name = String(options.name || folderName).trim() || id;
  const description = String(options.description || 'A HydroClips Native plugin.').trim();
  const author = String(options.author || 'Your Name').trim();

  fs.mkdirSync(resolvedDir, { recursive: true });

  const manifest = {
    id,
    name,
    version: '1.0.0',
    description,
    author,
    icon: 'terminal',
    main: 'index.js',
    enabled: true,
    config: {
      showNotifications: true
    },
    configSchema: {
      showNotifications: {
        label: 'Show notification on clip save',
        type: 'boolean',
        default: true
      }
    }
  };

  const entryCode = `function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, function (ch) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch];
  });
}

function renderPanel(context, message) {
  const safeMessage = escapeHTML(message || 'Ready.');
  context.ui.setTabContent(
    'main',
    '<div style="padding:12px;font-family:sans-serif;">' +
      '<h3 style="margin:0 0 8px;">${name.replace(/['\\]/g, '')}</h3>' +
      '<p style="margin:0;">' + safeMessage + '</p>' +
    '</div>'
  );
}

module.exports = {
  onInit(context) {
    context.ui.registerTab({
      id: 'main',
      title: '${name.replace(/['\\]/g, '')}',
      icon: 'terminal',
      actions: [
        { id: 'refresh', label: 'Refresh', location: 'custom_tab', actionId: 'refresh', variant: 'primary' }
      ]
    });
    context.ui.registerButton({
      id: 'open-main',
      label: '${name.replace(/['\\]/g, '')}',
      icon: 'terminal',
      location: 'sidebar_actions',
      actionId: 'refresh',
      openTabId: 'main'
    });
    renderPanel(context, 'Plugin initialized.');
  },
  onClipSaved(clip, context) {
    const cfg = context.getConfig();
    const label = clip && clip.name ? clip.name : 'Unnamed clip';
    renderPanel(context, 'Last clip: ' + label);
    if (cfg.showNotifications === true) {
      context.showNotification('${name.replace(/['\\]/g, '')}', 'Saved: ' + label, 'success');
    }
    context.log('Processed clip ' + (clip && clip.id ? clip.id : 'unknown'), 'info');
  },
  onAction(actionId, context) {
    if (actionId !== 'refresh') {
      throw new Error('Unknown action: ' + actionId);
    }
    renderPanel(context, 'Updated at ' + new Date().toISOString());
    return { ok: true };
  }
};
`;

  const readme = `# ${name}

${description}

## Installation

Copy this folder directly into \`%APPDATA%\\Hydro Clips\\plugins\\${id}\` and reload plugins in HydroClips Native 2.0.5+.

## License

MIT
`;

  const license = `MIT License

Copyright (c) 2026 ${author}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

  const files = ['plugin.json', 'index.js', 'README.md', 'LICENSE'];
  fs.writeFileSync(path.join(resolvedDir, 'plugin.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(resolvedDir, 'index.js'), entryCode, 'utf8');
  fs.writeFileSync(path.join(resolvedDir, 'README.md'), readme, 'utf8');
  fs.writeFileSync(path.join(resolvedDir, 'LICENSE'), license, 'utf8');

  return { targetDir: resolvedDir, files };
}

module.exports = {
  scaffoldPlugin
};
