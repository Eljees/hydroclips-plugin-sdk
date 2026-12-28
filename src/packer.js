'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validatePluginDir } = require('./validator');

const EXCLUDED_DIRS = new Set(['node_modules', '.git']);
const EXCLUDED_EXTENSIONS = new Set(['.jsonl', '.log', '.csv', '.tmp']);

function packPlugin(sourceDir, outDir, options = {}) {
  const resolvedSource = path.resolve(sourceDir);
  if (!fs.existsSync(resolvedSource) || !fs.statSync(resolvedSource).isDirectory()) {
    throw new Error(`Source plugin directory does not exist: ${resolvedSource}`);
  }

  const manifestPath = path.join(resolvedSource, 'plugin.json');
  const rawManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  if (!options.skipValidation) {
    const validation = validatePluginDir(resolvedSource);
    const blockingErrors = validation.errors.filter((issue) => issue.code !== 'SECRET_IN_MANIFEST');
    if (blockingErrors.length > 0) {
      const summary = blockingErrors.map((e) => `${e.code}: ${e.message}`).join('; ');
      throw new Error(`Plugin validation failed: ${summary}`);
    }
  }

  const resolvedOut = path.resolve(outDir);
  fs.mkdirSync(resolvedOut, { recursive: true });

  const copiedFiles = [];
  const excludedFiles = [];
  const scrubbedFields = [];

  function walk(currentSrc, relPrefix) {
    const entries = fs.readdirSync(currentSrc, { withFileTypes: true });
    for (const entry of entries) {
      const srcPath = path.join(currentSrc, entry.name);
      const relPath = relPrefix ? path.join(relPrefix, entry.name) : entry.name;

      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) {
          excludedFiles.push(relPath);
          continue;
        }
        fs.mkdirSync(path.join(resolvedOut, relPath), { recursive: true });
        walk(srcPath, relPath);
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (EXCLUDED_EXTENSIONS.has(ext)) {
        excludedFiles.push(relPath);
        continue;
      }

      const destPath = path.join(resolvedOut, relPath);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });

      if (relPath === 'plugin.json') {
        const cleanManifest = JSON.parse(JSON.stringify(rawManifest));
        if (cleanManifest.configSchema && cleanManifest.config && typeof cleanManifest.config === 'object') {
          for (const [key, schema] of Object.entries(cleanManifest.configSchema)) {
            if (schema && schema.type === 'password' && key in cleanManifest.config) {
              if (cleanManifest.config[key] !== '') {
                scrubbedFields.push(key);
              }
              cleanManifest.config[key] = '';
            }
          }
        }
        fs.writeFileSync(destPath, JSON.stringify(cleanManifest, null, 2) + '\n', 'utf8');
      } else {
        fs.copyFileSync(srcPath, destPath);
      }

      copiedFiles.push(relPath);
    }
  }

  walk(resolvedSource, '');

  return {
    outputDir: resolvedOut,
    copiedFiles,
    excludedFiles,
    scrubbedFields
  };
}

module.exports = {
  packPlugin
};
