#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sharedDir = path.join(repoRoot, 'shared');
const sharedArtDir = path.join(sharedDir, 'art');
const artManifestPath = path.join(sharedArtDir, 'manifest.json');
const checkOnly = process.argv.includes('--check');

const SHARED_FILES = ['xhs-bridge.js', 'ui-icons.js'];

function bannerFor(file) {
  return `// AUTO-SYNCED FROM shared/${file} — DO NOT EDIT DIRECTLY (run \`node scripts/sync-shared.mjs\`)\n`;
}

function listGameAssetDirs() {
  return readdirSync(repoRoot)
    .filter(name => /^\d{2}-/.test(name))
    .map(name => ({ name, assetsDir: path.join(repoRoot, name, 'dist', 'assets') }))
    .filter(item => existsSync(item.assetsDir) && statSync(item.assetsDir).isDirectory());
}

const targets = listGameAssetDirs();
let outOfSync = 0;
let syncedArtCount = 0;

function normalizeEol(str) {
  return str.replace(/\r\n/g, '\n');
}

// 1. Sync shared JS modules to every built game target
for (const file of SHARED_FILES) {
  const srcPath = path.join(sharedDir, file);
  const expected = normalizeEol(bannerFor(file) + readFileSync(srcPath, 'utf8'));
  for (const { assetsDir } of targets) {
    const destPath = path.join(assetsDir, file);
    const current = existsSync(destPath) ? normalizeEol(readFileSync(destPath, 'utf8')) : null;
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

function isInsideDir(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir) + path.sep;
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase);
}

// 2. Sync declared shared art packs on demand (zero bloat for games that do not use them)
if (existsSync(artManifestPath)) {
  const manifest = JSON.parse(readFileSync(artManifestPath, 'utf8'));
  const artTargets = manifest.targets || {};
  for (const [gameSlug, entries] of Object.entries(artTargets)) {
    const gameAssetsDir = path.join(repoRoot, gameSlug, 'dist', 'assets');
    if (!existsSync(gameAssetsDir) || !statSync(gameAssetsDir).isDirectory()) continue;
    for (const entry of entries) {
      const srcPath = path.resolve(sharedArtDir, entry.src);
      const destPath = path.resolve(gameAssetsDir, entry.dest);
      if (!isInsideDir(sharedArtDir, srcPath)) {
        console.error(`INVALID ART SRC (path escapes shared/art/): ${entry.src}`);
        process.exit(1);
      }
      if (!isInsideDir(gameAssetsDir, destPath)) {
        console.error(`INVALID ART DEST (path escapes ${gameSlug}/dist/assets/): ${entry.dest}`);
        process.exit(1);
      }
      if (!existsSync(srcPath)) {
        console.error(`MISSING SHARED ART SOURCE: ${path.relative(repoRoot, srcPath)}`);
        process.exit(1);
      }
      const expectedBuf = readFileSync(srcPath);
      const currentBuf = existsSync(destPath) ? readFileSync(destPath) : null;
      syncedArtCount += 1;
      if (currentBuf && currentBuf.equals(expectedBuf)) continue;
      if (checkOnly) {
        outOfSync += 1;
        console.error(`OUT OF SYNC ART: ${path.relative(repoRoot, destPath)} (from shared/art/${entry.src})`);
      } else {
        mkdirSync(path.dirname(destPath), { recursive: true });
        copyFileSync(srcPath, destPath);
        console.log(`SYNCED ART: ${path.relative(repoRoot, destPath)} <- shared/art/${entry.src}`);
      }
    }
  }
}

if (checkOnly) {
  if (outOfSync > 0) {
    console.error(`\n${outOfSync} file(s) out of sync. Run: node scripts/sync-shared.mjs`);
    process.exit(1);
  }
  console.log(`OK: ${targets.length} game target(s) + ${syncedArtCount} shared art asset(s) in sync with shared/`);
}
