'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  SUPPORTED_ICONS,
  BUTTON_LOCATIONS,
  BUTTON_VARIANTS,
  CONFIG_FIELD_TYPES,
  MAX_ENTRY_BYTES
} = require('./constants');

function stripCommentsAndStrings(source) {
  let result = '';
  let i = 0;
  let lastSig = '';
  const len = source.length;
  const regexPrevChars = new Set(['', '(', ',', '=', ':', '[', '{', '!', '&', '|', '?', ';', '\n', '+', '-', '*', '%', '~', '^', '<', '>']);

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      result += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') result += '\n';
        i++;
      }
      i += 2;
      result += ' ';
      continue;
    }
    if (ch === '/' && regexPrevChars.has(lastSig)) {
      i++;
      let inClass = false;
      while (i < len && source[i] !== '\n') {
        if (source[i] === '\\') { i += 2; continue; }
        if (source[i] === '[') { inClass = true; i++; continue; }
        if (source[i] === ']') { inClass = false; i++; continue; }
        if (source[i] === '/' && !inClass) { i++; break; }
        i++;
      }
      while (i < len && /[a-z]/i.test(source[i])) i++;
      result += '""';
      lastSig = 'r';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < len) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i++;
          break;
        }
        if (source[i] === '\n') result += '\n';
        i++;
      }
      result += '""';
      lastSig = 's';
      continue;
    }
    result += ch;
    if (!/\s/.test(ch)) lastSig = ch;
    i++;
  }
  return result;
}

function isInsideDir(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget === resolvedBase || resolvedTarget.startsWith(resolvedBase + path.sep);
}

function validatePluginDir(dirPath) {
  const errors = [];
  const warnings = [];
  let manifest = null;

  if (!dirPath || typeof dirPath !== 'string') {
    return {
      valid: false,
      errors: [{ code: 'INVALID_PATH', message: 'Plugin directory path must be a non-empty string.' }],
      warnings,
      manifest
    };
  }

  const resolvedDir = path.resolve(dirPath);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    return {
      valid: false,
      errors: [{ code: 'DIR_NOT_FOUND', message: `Plugin directory does not exist: ${resolvedDir}` }],
      warnings,
      manifest
    };
  }

  const manifestPath = path.join(resolvedDir, 'plugin.json');
  if (!fs.existsSync(manifestPath)) {
    return {
      valid: false,
      errors: [{ code: 'MISSING_MANIFEST', message: 'Missing plugin.json manifest file.', file: 'plugin.json' }],
      warnings,
      manifest
    };
  }

  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    manifest = JSON.parse(raw);
  } catch (error) {
    return {
      valid: false,
      errors: [{ code: 'INVALID_JSON', message: `Failed to parse plugin.json: ${error.message}`, file: 'plugin.json' }],
      warnings,
      manifest: null
    };
  }

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return {
      valid: false,
      errors: [{ code: 'INVALID_MANIFEST', message: 'plugin.json must be a JSON object.', file: 'plugin.json' }],
      warnings,
      manifest: null
    };
  }

  const recommendedStrings = ['id', 'name', 'version', 'description'];
  for (const field of recommendedStrings) {
    if (typeof manifest[field] !== 'string' || !manifest[field].trim()) {
      errors.push({
        code: 'MISSING_FIELD',
        field,
        file: 'plugin.json',
        message: `Manifest field "${field}" must be a non-empty string.`
      });
    }
  }

  if (typeof manifest.enabled !== 'boolean') {
    warnings.push({
      code: 'MISSING_ENABLED',
      field: 'enabled',
      file: 'plugin.json',
      message: 'Manifest field "enabled" should be explicitly set to a boolean.'
    });
  }

  if (manifest.icon !== undefined && !SUPPORTED_ICONS.includes(manifest.icon)) {
    warnings.push({
      code: 'UNKNOWN_ICON',
      field: 'icon',
      file: 'plugin.json',
      message: `Unrecognized icon "${manifest.icon}". HydroClips falls back to the Puzzle icon.`
    });
  }

  const mainRel = typeof manifest.main === 'string' && manifest.main.trim()
    ? manifest.main.trim()
    : 'index.js';

  if (typeof manifest.main !== 'string' || !manifest.main.trim()) {
    warnings.push({
      code: 'IMPLICIT_MAIN',
      field: 'main',
      file: 'plugin.json',
      message: 'Manifest field "main" is omitted; defaulting to "index.js".'
    });
  }

  const entryPath = path.resolve(resolvedDir, mainRel);
  if (!isInsideDir(resolvedDir, entryPath)) {
    errors.push({
      code: 'PATH_TRAVERSAL',
      field: 'main',
      file: 'plugin.json',
      message: `Entry file "${mainRel}" must stay inside the plugin directory.`
    });
  } else if (!fs.existsSync(entryPath) || !fs.statSync(entryPath).isFile()) {
    errors.push({
      code: 'MISSING_ENTRY',
      field: 'main',
      file: mainRel,
      message: `Entry file "${mainRel}" does not exist.`
    });
  }

  const config = manifest.config && typeof manifest.config === 'object' && !Array.isArray(manifest.config)
    ? manifest.config
    : {};

  if (manifest.config !== undefined && (typeof manifest.config !== 'object' || manifest.config === null || Array.isArray(manifest.config))) {
    errors.push({
      code: 'INVALID_CONFIG',
      field: 'config',
      file: 'plugin.json',
      message: 'Manifest field "config" must be a JSON object.'
    });
  }

  if (manifest.configSchema !== undefined) {
    if (!manifest.configSchema || typeof manifest.configSchema !== 'object' || Array.isArray(manifest.configSchema)) {
      errors.push({
        code: 'INVALID_CONFIG_SCHEMA',
        field: 'configSchema',
        file: 'plugin.json',
        message: 'Manifest field "configSchema" must be a JSON object.'
      });
    } else {
      for (const [key, schema] of Object.entries(manifest.configSchema)) {
        if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
          errors.push({
            code: 'INVALID_SCHEMA_ENTRY',
            field: `configSchema.${key}`,
            file: 'plugin.json',
            message: `configSchema.${key} must be an object.`
          });
          continue;
        }

        if (typeof schema.label !== 'string' || !schema.label.trim()) {
          errors.push({
            code: 'MISSING_SCHEMA_LABEL',
            field: `configSchema.${key}.label`,
            file: 'plugin.json',
            message: `configSchema.${key}.label must be a non-empty string.`
          });
        }

        if (!CONFIG_FIELD_TYPES.includes(schema.type)) {
          errors.push({
            code: 'INVALID_SCHEMA_TYPE',
            field: `configSchema.${key}.type`,
            file: 'plugin.json',
            message: `configSchema.${key}.type "${schema.type}" is not supported.`
          });
        }

        if (schema.type === 'select' && (!Array.isArray(schema.options) || schema.options.length === 0)) {
          errors.push({
            code: 'MISSING_SELECT_OPTIONS',
            field: `configSchema.${key}.options`,
            file: 'plugin.json',
            message: `configSchema.${key} has type "select" and requires a non-empty "options" array.`
          });
        }

        if (!(key in config)) {
          warnings.push({
            code: 'MISSING_CONFIG_DEFAULT',
            field: `config.${key}`,
            file: 'plugin.json',
            message: `config.${key} is missing; HydroClips does not auto-merge configSchema.default at runtime.`
          });
        }

        if (schema.type === 'password' && key in config && config[key] !== '' && config[key] !== null && config[key] !== undefined) {
          errors.push({
            code: 'SECRET_IN_MANIFEST',
            field: `config.${key}`,
            file: 'plugin.json',
            message: `Password field "config.${key}" must be empty ("") before publishing.`
          });
        }
      }
    }
  }

  if (manifest.ui !== undefined) {
    if (!manifest.ui || typeof manifest.ui !== 'object' || Array.isArray(manifest.ui)) {
      errors.push({
        code: 'INVALID_UI',
        field: 'ui',
        file: 'plugin.json',
        message: 'Manifest field "ui" must be an object.'
      });
    } else {
      const tabIds = new Set();
      const hasDeclaredTabs = Array.isArray(manifest.ui.tabs) && manifest.ui.tabs.length > 0;

      if (manifest.ui.tabs !== undefined) {
        if (!Array.isArray(manifest.ui.tabs)) {
          errors.push({
            code: 'INVALID_UI_TABS',
            field: 'ui.tabs',
            file: 'plugin.json',
            message: 'ui.tabs must be an array.'
          });
        } else {
          for (const tab of manifest.ui.tabs) {
            if (!tab || typeof tab !== 'object' || typeof tab.id !== 'string' || !tab.id.trim()) {
              errors.push({
                code: 'INVALID_TAB',
                field: 'ui.tabs',
                file: 'plugin.json',
                message: 'Each tab in ui.tabs requires a non-empty string id.'
              });
              continue;
            }
            if (tabIds.has(tab.id)) {
              errors.push({
                code: 'DUPLICATE_TAB_ID',
                field: 'ui.tabs',
                file: 'plugin.json',
                message: `Duplicate tab id "${tab.id}" in ui.tabs.`
              });
            }
            tabIds.add(tab.id);

            if (tab.icon !== undefined && !SUPPORTED_ICONS.includes(tab.icon)) {
              warnings.push({
                code: 'UNKNOWN_ICON',
                field: `ui.tabs[${tab.id}].icon`,
                file: 'plugin.json',
                message: `Unrecognized tab icon "${tab.icon}".`
              });
            }

            if (Array.isArray(tab.actions)) {
              const actionBtnIds = new Set();
              for (const act of tab.actions) {
                if (!act || typeof act.id !== 'string' || !act.id.trim()) {
                  errors.push({
                    code: 'INVALID_TAB_ACTION',
                    field: `ui.tabs[${tab.id}].actions`,
                    file: 'plugin.json',
                    message: `Tab "${tab.id}" contains an action without a valid id.`
                  });
                  continue;
                }
                if (actionBtnIds.has(act.id)) {
                  errors.push({
                    code: 'DUPLICATE_ACTION_ID',
                    field: `ui.tabs[${tab.id}].actions`,
                    file: 'plugin.json',
                    message: `Duplicate action button id "${act.id}" in tab "${tab.id}".`
                  });
                }
                actionBtnIds.add(act.id);

                if (act.location !== undefined && !BUTTON_LOCATIONS.includes(act.location)) {
                  errors.push({
                    code: 'INVALID_LOCATION',
                    field: `ui.tabs[${tab.id}].actions[${act.id}].location`,
                    file: 'plugin.json',
                    message: `Invalid location "${act.location}".`
                  });
                }
                if (act.variant !== undefined && !BUTTON_VARIANTS.includes(act.variant)) {
                  errors.push({
                    code: 'INVALID_VARIANT',
                    field: `ui.tabs[${tab.id}].actions[${act.id}].variant`,
                    file: 'plugin.json',
                    message: `Invalid variant "${act.variant}".`
                  });
                }
                if (act.icon !== undefined && !SUPPORTED_ICONS.includes(act.icon)) {
                  warnings.push({
                    code: 'UNKNOWN_ICON',
                    field: `ui.tabs[${tab.id}].actions[${act.id}].icon`,
                    file: 'plugin.json',
                    message: `Unrecognized icon "${act.icon}".`
                  });
                }
              }
            }
          }
        }
      }

      if (manifest.ui.buttons !== undefined) {
        if (!Array.isArray(manifest.ui.buttons)) {
          errors.push({
            code: 'INVALID_UI_BUTTONS',
            field: 'ui.buttons',
            file: 'plugin.json',
            message: 'ui.buttons must be an array.'
          });
        } else {
          const btnIds = new Set();
          for (const btn of manifest.ui.buttons) {
            if (!btn || typeof btn !== 'object' || typeof btn.id !== 'string' || !btn.id.trim()) {
              errors.push({
                code: 'INVALID_BUTTON',
                field: 'ui.buttons',
                file: 'plugin.json',
                message: 'Each button in ui.buttons requires a non-empty string id.'
              });
              continue;
            }
            if (btnIds.has(btn.id)) {
              errors.push({
                code: 'DUPLICATE_BUTTON_ID',
                field: 'ui.buttons',
                file: 'plugin.json',
                message: `Duplicate button id "${btn.id}" in ui.buttons.`
              });
            }
            btnIds.add(btn.id);

            if (!BUTTON_LOCATIONS.includes(btn.location)) {
              errors.push({
                code: 'INVALID_LOCATION',
                field: `ui.buttons[${btn.id}].location`,
                file: 'plugin.json',
                message: `Invalid button location "${btn.location}".`
              });
            }
            if (btn.variant !== undefined && !BUTTON_VARIANTS.includes(btn.variant)) {
              errors.push({
                code: 'INVALID_VARIANT',
                field: `ui.buttons[${btn.id}].variant`,
                file: 'plugin.json',
                message: `Invalid button variant "${btn.variant}".`
              });
            }
            if (btn.icon !== undefined && !SUPPORTED_ICONS.includes(btn.icon)) {
              warnings.push({
                code: 'UNKNOWN_ICON',
                field: `ui.buttons[${btn.id}].icon`,
                file: 'plugin.json',
                message: `Unrecognized button icon "${btn.icon}".`
              });
            }
            if (btn.openTabId && hasDeclaredTabs && !tabIds.has(btn.openTabId)) {
              errors.push({
                code: 'UNKNOWN_OPEN_TAB',
                field: `ui.buttons[${btn.id}].openTabId`,
                file: 'plugin.json',
                message: `Button "${btn.id}" references undeclared openTabId "${btn.openTabId}".`
              });
            }
          }
        }
      }
    }
  }

  if (isInsideDir(resolvedDir, entryPath) && fs.existsSync(entryPath) && fs.statSync(entryPath).isFile()) {
    const stat = fs.statSync(entryPath);
    if (stat.size > MAX_ENTRY_BYTES) {
      errors.push({
        code: 'ENTRY_TOO_LARGE',
        file: mainRel,
        message: `Entry file "${mainRel}" (${stat.size} bytes) exceeds HydroClips v2.1.5 5 MB limit.`
      });
    }

    const code = fs.readFileSync(entryPath, 'utf8');

    try {
      new vm.Script(code, { filename: entryPath });
    } catch (error) {
      errors.push({
        code: 'SYNTAX_ERROR',
        file: mainRel,
        message: `JavaScript syntax error in ${mainRel}: ${error.message}`
      });
    }

    const stripped = stripCommentsAndStrings(code);

    const forbiddenChecks = [
      {
        code: 'FORBIDDEN_FS',
        regex: /\bfs\s*\./,
        message: 'fs was removed in HydroClips Native v2.1.5. Use context.storage instead.'
      },
      {
        code: 'FORBIDDEN_BUFFER',
        regex: /\bBuffer\s*\./,
        message: 'Buffer was removed in HydroClips Native v2.1.5. Use TextEncoder/Uint8Array instead.'
      },
      {
        code: 'FORBIDDEN_REQUIRE',
        regex: /\brequire\s*\(/,
        message: 'require() is not available in the HydroClips v2.1.5 Web Worker sandbox.'
      },
      {
        code: 'FORBIDDEN_IMPORT',
        regex: /(^|[\s;])import\s+(?:[\w*{}\s,]+\s+from\s+|["'])/m,
        message: 'ES module import statements are not supported in the HydroClips v2.1.5 Web Worker sandbox.'
      },
      {
        code: 'FORBIDDEN_PROCESS',
        regex: /\bprocess\s*\./,
        message: 'The global "process" object is not available in the HydroClips v2.1.5 Web Worker sandbox.'
      },
      {
        code: 'FORBIDDEN_WINDOW',
        regex: /\bwindow\s*\./,
        message: 'Browser global "window" is not available in the HydroClips v2.1.5 Web Worker sandbox.'
      },
      {
        code: 'FORBIDDEN_DOCUMENT',
        regex: /\bdocument\s*\./,
        message: 'Browser global "document" is not available in the HydroClips v2.1.5 Web Worker sandbox.'
      },
      {
        code: 'FORBIDDEN_LOCAL_STORAGE',
        regex: /\blocalStorage\b/,
        message: 'localStorage is not available in the HydroClips v2.1.5 Web Worker sandbox. Use context.storage instead.'
      },
      {
        code: 'FORBIDDEN_XHR',
        regex: /\bXMLHttpRequest\b/,
        message: 'XMLHttpRequest is not available in the HydroClips v2.1.5 Web Worker sandbox. Use context.fetch instead.'
      },
      {
        code: 'FORBIDDEN_IMPORT_SCRIPTS',
        regex: /\bimportScripts\b/,
        message: 'importScripts is not available in the HydroClips v2.1.5 Web Worker sandbox.'
      },
      {
        code: 'FORBIDDEN_ABORT_CONTROLLER',
        regex: /\bAbortController\b/,
        message: 'AbortController is not supplied in the HydroClips sandbox. Use Promise.race with setTimeout instead.'
      },
      {
        code: 'FORBIDDEN_ELECTRON',
        regex: /\b(ipcRenderer|desktopCapturer|BrowserWindow)\b/,
        message: 'Electron APIs are not available in the HydroClips Native plugin sandbox.'
      }
    ];

    for (const check of forbiddenChecks) {
      if (check.regex.test(stripped)) {
        errors.push({
          code: check.code,
          file: mainRel,
          message: check.message
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    manifest
  };
}

module.exports = {
  validatePluginDir
};
