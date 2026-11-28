#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sharedDir = path.join(repoRoot, 'shared');
const checkOnly = process.argv.includes('--check');

const SHARED_FILES = ['xhs-bridge.js', 'ui-icons.js'];

function bannerFor(file) {
  return `// AUTO-SYNCED FROM shared/${file} — DO NOT EDIT DIRECTLY (run \`node scripts/sync-shared.mjs\`)\n`;
}

function listGameAssetDirs() {
  return readdirSync(repoRoot)
    .filter(name => /^\d{2}-/.test(name))
    .map(name => path.join(repoRoot, name, 'dist', 'assets'))
    .filter(dir => existsSync(dir) && statSync(dir).isDirectory());
}

const targets = listGameAssetDirs();
let outOfSync = 0;

for (const file of SHARED_FILES) {
  const srcPath = path.join(sharedDir, file);
  const expected = bannerFor(file) + readFileSync(srcPath, 'utf8');
  for (const assetsDir of targets) {
    const destPath = path.join(assetsDir, file);
    const current = existsSync(destPath) ? readFileSync(destPath, 'utf8') : null;
    if (current === expected) continue;
    if (checkOnly) {
      outOfSync += 1;
      console.error(`OUT OF SYNC: ${path.relative(repoRoot, destPath)}`);
    } else {
      writeFileSync(destPath, expected, 'utf8');
      console.log(`SYNCED: ${path.relative(repoRoot, destPath)}`);
    }
  }
}

if (checkOnly) {
  if (outOfSync > 0) {
    console.error(`\n${outOfSync} file(s) out of sync. Run: node scripts/sync-shared.mjs`);
    process.exit(1);
  }
  console.log(`OK: ${targets.length} game target(s) in sync with shared/`);
}
