#!/usr/bin/env node
/**
 * Cut out a pure-white-background grid sprite sheet (e.g. generated via ChatGPT/Gemini)
 * into a clean transparent PNG atlas using local Edge Headless Canvas BFS flood-fill.
 *
 * Usage:
 *   node scripts/cutout-grid.mjs \
 *     --src <input.jpg|png> \
 *     --out <output.png> \
 *     --cols 4 --rows 4 --cell 96 \
 *     [--white-thresh 34] [--fill-ratio 0.88] [--edge-speck]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const key = k.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.src || !opts.out || !opts.cols || !opts.rows) {
  console.error('Usage: node scripts/cutout-grid.mjs --src <in> --out <out.png> --cols <N> --rows <M> [--cell 128] [--white-thresh 34] [--fill-ratio 0.88] [--edge-speck]');
  process.exit(1);
}

const SRC_PATH = path.resolve(opts.src);
const OUT_PATH = path.resolve(opts.out);
const COLS = Number(opts.cols);
const ROWS = Number(opts.rows);
const CELL = Number(opts.cell || 128);
const WHITE_THRESH = Number(opts['white-thresh'] || 34);
const FILL_RATIO = Number(opts['fill-ratio'] || 0.88);
const EDGE_SPECK = Boolean(opts['edge-speck']);

if (!fs.existsSync(SRC_PATH) || !fs.statSync(SRC_PATH).isFile()) {
  console.error(`Source image not found: ${SRC_PATH}`);
  process.exit(1);
}
if (!Number.isInteger(COLS) || COLS < 1 || !Number.isInteger(ROWS) || ROWS < 1) {
  console.error(`--cols and --rows must be positive integers (got cols=${opts.cols}, rows=${opts.rows})`);
  process.exit(1);
}
if (!Number.isInteger(CELL) || CELL < 16 || CELL > 2048) {
  console.error(`--cell must be an integer between 16 and 2048 (got ${opts.cell})`);
  process.exit(1);
}
if (!Number.isFinite(WHITE_THRESH) || WHITE_THRESH < 1 || WHITE_THRESH > 255) {
  console.error(`--white-thresh must be in [1, 255] (got ${opts['white-thresh']})`);
  process.exit(1);
}
if (!Number.isFinite(FILL_RATIO) || FILL_RATIO <= 0 || FILL_RATIO > 1) {
  console.error(`--fill-ratio must be in (0, 1] (got ${opts['fill-ratio']})`);
  process.exit(1);
}

const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
];
const BROWSER_EXE = EDGE_CANDIDATES.find(p => fs.existsSync(p));
if (!BROWSER_EXE) {
  console.error('Could not find Edge or Chrome executable.');
  process.exit(1);
}

const ext = path.extname(SRC_PATH).toLowerCase();
const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');

const HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>
const CFG = ${JSON.stringify({ COLS, ROWS, CELL, WHITE_THRESH, FILL_RATIO, EDGE_SPECK })};
function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}
function cutoutCell(img, sx, sy, sw, sh) {
  const c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  const imgData = ctx.getImageData(0, 0, sw, sh);
  const d = imgData.data;
  function whiteDist(p) {
    const dr = 255 - d[p], dg = 255 - d[p + 1], db = 255 - d[p + 2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }
  const n = sw * sh;
  const visited = new Uint8Array(n);
  const isBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  function tryPush(x, y) {
    const idx = y * sw + x;
    if (visited[idx]) return;
    if (whiteDist(idx * 4) < CFG.WHITE_THRESH) {
      visited[idx] = 1; isBg[idx] = 1; queue[tail++] = idx;
    }
  }
  for (let x = 0; x < sw; x++) { tryPush(x, 0); tryPush(x, sh - 1); }
  for (let y = 0; y < sh; y++) { tryPush(0, y); tryPush(sw - 1, y); }
  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % sw, cy = (cur - cx) / sw;
    if (cx > 0) tryPush(cx - 1, cy);
    if (cx + 1 < sw) tryPush(cx + 1, cy);
    if (cy > 0) tryPush(cx, cy - 1);
    if (cy + 1 < sh) tryPush(cx, cy + 1);
  }

  // Optional connected-component filter to strip tiny neighbor-cell edge specks
  if (CFG.EDGE_SPECK) {
    const compId = new Int32Array(n);
    const compSizes = [0];
    const compEdge = [false];
    let curId = 0;
    for (let i = 0; i < n; i++) {
      if (isBg[i] || compId[i]) continue;
      curId += 1;
      let qh = 0, qt = 0, sz = 0, touchesEdge = false;
      compId[i] = curId;
      queue[qt++] = i;
      while (qh < qt) {
        const cur = queue[qh++];
        sz += 1;
        const cx = cur % sw, cy = (cur - cx) / sw;
        if (cx === 0 || cy === 0 || cx === sw - 1 || cy === sh - 1) touchesEdge = true;
        const nbrs = [];
        if (cx > 0) nbrs.push(cur - 1);
        if (cx + 1 < sw) nbrs.push(cur + 1);
        if (cy > 0) nbrs.push(cur - sw);
        if (cy + 1 < sh) nbrs.push(cur + sw);
        for (let k = 0; k < nbrs.length; k++) {
          const nb = nbrs[k];
          if (!isBg[nb] && !compId[nb]) { compId[nb] = curId; queue[qt++] = nb; }
        }
      }
      compSizes.push(sz);
      compEdge.push(touchesEdge);
    }
    let maxComp = 0;
    for (let id = 1; id < compSizes.length; id++) if (compSizes[id] > maxComp) maxComp = compSizes[id];
    for (let i = 0; i < n; i++) {
      const id = compId[i];
      if (id && compEdge[id] && compSizes[id] < maxComp * 0.08) isBg[i] = 1;
    }
  }

  let minX = sw, minY = sh, maxX = -1, maxY = -1;
  const featherHi = CFG.WHITE_THRESH + 26;
  const featherLo = Math.max(8, CFG.WHITE_THRESH - 12);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = y * sw + x, p = idx * 4;
      if (isBg[idx]) {
        d[p + 3] = 0;
      } else {
        const touchesBg = (x > 0 && isBg[idx - 1]) || (x + 1 < sw && isBg[idx + 1]) || (y > 0 && isBg[idx - sw]) || (y + 1 < sh && isBg[idx + sw]);
        if (touchesBg) {
          const dist = whiteDist(p);
          if (dist < featherHi) {
            d[p + 3] = Math.max(0, Math.round(((dist - featherLo) / (featherHi - featherLo)) * 255));
          }
        }
        if (d[p + 3] > 20) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const out = document.createElement('canvas');
  out.width = CFG.CELL; out.height = CFG.CELL;
  const octx = out.getContext('2d');
  if (maxX > minX && maxY > minY) {
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    const target = CFG.CELL * CFG.FILL_RATIO;
    const scale = Math.min(target / bw, target / bh);
    const dw = bw * scale, dh = bh * scale;
    octx.imageSmoothingEnabled = true; octx.imageSmoothingQuality = 'high';
    octx.drawImage(c, minX, minY, bw, bh, (CFG.CELL - dw) / 2, (CFG.CELL - dh) / 2, dw, dh);
  }
  return out;
}
async function run() {
  const img = await loadImg('/src');
  const atlas = document.createElement('canvas');
  atlas.width = CFG.COLS * CFG.CELL;
  atlas.height = CFG.ROWS * CFG.CELL;
  const ctx = atlas.getContext('2d');
  for (let r = 0; r < CFG.ROWS; r++) {
    const sy = Math.round((r * img.height) / CFG.ROWS);
    const sh = Math.round(((r + 1) * img.height) / CFG.ROWS) - sy;
    for (let c = 0; c < CFG.COLS; c++) {
      const sx = Math.round((c * img.width) / CFG.COLS);
      const sw = Math.round(((c + 1) * img.width) / CFG.COLS) - sx;
      const tile = cutoutCell(img, sx, sy, sw, sh);
      ctx.drawImage(tile, c * CFG.CELL, r * CFG.CELL);
    }
  }
  await fetch('/save', { method: 'POST', body: atlas.toDataURL('image/png') });
}
run().catch(err => fetch('/error', { method: 'POST', body: String(err && err.stack || err) }));
</script></body></html>`;

let saved = false;
const server = http.createServer((req, res) => {
  if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(HTML); }
  if (req.url === '/src') { res.writeHead(200, { 'Content-Type': mime }); return fs.createReadStream(SRC_PATH).pipe(res); }
  if (req.url === '/error' && req.method === 'POST') {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      console.error('Browser cutout error:', Buffer.concat(chunks).toString('utf8'));
      res.writeHead(200); res.end('OK');
      setTimeout(() => server.close(), 100);
    });
    return;
  }
  if (req.url === '/save' && req.method === 'POST') {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const dataUrl = Buffer.concat(chunks).toString('utf8');
      const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
      fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
      fs.writeFileSync(OUT_PATH, buf);
      console.log(`WROTE ${path.basename(OUT_PATH)} (${COLS}x${ROWS} @ ${CELL}px): ${(buf.length / 1024).toFixed(1)} KB`);
      saved = true;
      res.writeHead(200); res.end('OK');
      setTimeout(() => server.close(), 150);
    });
    return;
  }
  res.writeHead(404); res.end();
});

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  const child = spawn(BROWSER_EXE, ['--headless=new', '--disable-gpu', '--virtual-time-budget=12000', '--dump-dom', `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  child.on('exit', () => {
    if (!saved) { console.error('Cutout timed out or failed.'); process.exit(1); }
    process.exit(0);
  });
});
