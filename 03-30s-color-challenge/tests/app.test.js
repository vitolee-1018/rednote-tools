const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const assets = path.join(__dirname, '../dist/assets');

// Minimal DOM and platform doubles: run the delivered scripts and real UI event
// handlers without a network, browser storage, audio device, or native motor.
class Element {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase(); this.attrs = attrs; this.children = [];
    this.parentNode = null; this.style = { setProperty(k, v) { this[k] = v; } };
    this.listeners = {}; this._text = ''; this.disabled = false;
    this.classList = {
      contains: c => this.className.split(' ').includes(c),
      add: (...cs) => { this.className = [...new Set(this.className.split(' ').filter(Boolean).concat(cs))].join(' '); },
      remove: (...cs) => { this.className = this.className.split(' ').filter(c => !cs.includes(c)).join(' '); },
      toggle: (c, on) => { on = on === undefined ? !this.classList.contains(c) : on; this.classList[on ? 'add' : 'remove'](c); return on; }
    };
  }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = v; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  appendChild(c) { if (c.tagName === '#FRAGMENT') { for (const child of [...c.children]) this.appendChild(child); return c; } c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; }
  matches(s) { if (s[0] === '.') return this.classList.contains(s.slice(1)); if (s[0] === '[') return this.getAttribute(s.slice(1, -1)) !== null; return this.tagName === s.toUpperCase(); }
  querySelectorAll(s) { return this.children.flatMap(c => (c.matches(s) ? [c] : []).concat(c.querySelectorAll(s))); }
  closest(s) { return this.matches(s) ? this : this.parentNode && this.parentNode.closest(s); }
  addEventListener(k, f) { (this.listeners[k] ||= []).push(f); }
  dispatch(k, detail = {}) { const ev = { target: this, preventDefault() {}, ...detail }; for (let e = this; e; e = e.parentNode) for (const f of e.listeners[k] || []) f(ev); }
  click() { if (!this.disabled) this.dispatch('click'); }
  focus() {}
  get scrollHeight() { return 1; }
  get offsetWidth() { return 320; }
}
function parseBody(html) {
  const root = new Element('body'), stack = [root], ids = {};
  for (const token of html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g)) {
    if (token.startsWith('<!--')) continue;
    if (token.startsWith('</')) { stack.pop(); continue; }
    if (!token.startsWith('<')) { stack.at(-1)._text += token; continue; }
    const tag = token.match(/^<([\w-]+)/)[1], attrs = {};
    for (const m of token.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = m[2];
    const el = new Element(tag, attrs); stack.at(-1).appendChild(el); if (attrs.id) ids[attrs.id] = el;
    if (!['meta', 'link', 'input', 'img', 'br'].includes(tag) && !token.endsWith('/>')) stack.push(el);
  }
  return { root, ids };
}
async function flush() { for (let i = 0; i < 30; i++) await Promise.resolve(); }
async function setup(options = {}) {
  const { root, ids } = parseBody(readFileSync(path.join(assets, '../index.html'), 'utf8'));
  const events = {}, timeouts = new Map(), intervals = new Map(); let id = 0, now = 1000, frame;
  const calls = { vibrate: [], score: [], keep: [], writes: [], intervals: [], tones: [], gains: [], renders: [], posters: [], tempFiles: [], savedImages: [], shares: [], notes: [], logs: [] };
  const document = { body: root, hidden: false, documentElement: new Element('html'),
    getElementById: x => ids[x], createElement: x => new Element(x), createElementNS: (_, x) => new Element(x), createDocumentFragment: () => new Element('#fragment'),
    querySelectorAll: s => root.querySelectorAll(s),
    addEventListener(k, f) { (events[k] ||= []).push(f); } };
  const param = () => ({ value: 1, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  class AudioContext {
    constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createGain() { const gain = { gain: param(), connect() {} }; calls.gains.push(gain); return gain; }
    createOscillator() { return { frequency: param(), connect() {}, start() { calls.tones.push(now); }, stop() {} }; }
    createBiquadFilter() { return { frequency: param(), Q: param(), connect() {} }; }
  }
  const sdk = {
    getLaunchOptions: async () => ({ miniToolEnv: { buildVersion: options.version || 9550001 } }),
    getStorage: async () => { if (options.storageWait) await options.storageWait; return { data: options.saved ? JSON.stringify(options.saved) : '' }; },
    setStorage: async data => { calls.writes.push(JSON.parse(data.data)); return { errMsg: 'setStorage:ok' }; },
    vibrateShort: async data => { calls.vibrate.push(data.type); },
    setKeepScreenOn: async data => { calls.keep.push(data.keepScreenOn); },
    submitScore: async data => { calls.score.push(data); if (options.rankError) throw { errCode: options.rankError }; return { score: data.score }; },
    getRankList: async () => { if (options.rankError) throw { errCode: options.rankError }; return { data: [] }; },
    getMyRank: async () => ({ status: 'NO_SCORE', rank: null, score: null }),
    writeTempFile: async data => { calls.tempFiles.push(data); return { filePath: 'xhsfile://tmp/poster.png' }; },
    saveImageToPhotosAlbum: async data => { calls.savedImages.push(data); return { errMsg: 'saveImageToPhotosAlbum:ok' }; },
    share: async data => { calls.shares.push(data); return { errMsg: 'share:ok' }; },
    postNote: async data => { calls.notes.push(data); return { errMsg: 'postNote:ok' }; }
  };
  if (options.noRank) delete sdk.getRankList;
  const ctx = { document, AudioContext, console: { warn: (...a) => calls.logs.push(a), log() {} },
    xhs: { miniTool: sdk }, innerHeight: 800, devicePixelRatio: 1,
    performance: { now: () => now }, Date: class extends Date { static now() { return now; } },
    addEventListener() {}, requestAnimationFrame(f) { frame = f; return ++id; }, cancelAnimationFrame() { frame = null; },
    setTimeout(f, ms) { timeouts.set(++id, { f, due: now + ms }); return id; }, clearTimeout(i) { timeouts.delete(i); },
    setInterval(f, ms) { intervals.set(++id, f); calls.intervals.push(ms); return id; }, clearInterval(i) { intervals.delete(i); } };
  if (options.noAudio) delete ctx.AudioContext;
  ctx.window = ctx; vm.createContext(ctx);
  for (const name of ['shades-data', 'color-math', 'xhs-bridge', 'ui-icons', 'audio-haptics']) vm.runInContext(readFileSync(path.join(assets, name + '.js'), 'utf8'), ctx);
  ctx.ColorChallenge.Render = {
    renderLipstickSwatch: (...a) => calls.renders.push(a),
    renderResultPoster: payload => { calls.posters.push(payload); return 'data:image/png;base64,MOCKPOSTER'; }
  };
  const math = ctx.ColorChallenge.Math, scheduler = math.createQuestionScheduler; let question;
  math.createQuestionScheduler = (seed, family) => { const gen = scheduler(seed, family); return { nextQuestion: n => (question = gen.nextQuestion(n)) }; };
  vm.runInContext(readFileSync(process.env.APP_UNDER_TEST || path.join(assets, 'app.js'), 'utf8'), ctx); await flush();
  async function advance(ms) { const end = now + ms; while (now < end) { now = Math.min(end, now + 10); const f = frame; frame = null; if (f) f(now); for (const [key, t] of [...timeouts]) if (t.due <= now) { timeouts.delete(key); t.f(); } await flush(); } }
  async function answer(correct = true) { const q = question; const buttons = ids[q.type === 'A' ? 'lipstick-options' : 'matrix-board'].querySelectorAll(q.type === 'A' ? '.lipstick-opt' : '.matrix-cell'); const n = q.type === 'A' ? q.options.findIndex(o => o.isCorrect === correct) : (correct ? q.oddIndex : (q.oddIndex + 1) % buttons.length); buttons[n].click(); await flush(); }
  async function visibility(hidden) { document.hidden = hidden; for (const f of events.visibilitychange || []) f(); await flush(); }
  return { ids, ctx, calls, advance, answer, visibility, intervals, timeouts, get question() { return question; } };
}
const tests = [];
function test(name, run) { tests.push({ name, run }); }
test('sound buttons toggle together, mute active audio, keep haptics independent, persist preference', async () => {
  const t = await setup(); t.ids['btn-sound-home'].click(); await flush();
  assert.equal(t.ids['btn-sound-home'].textContent, '音效关'); assert.equal(t.ids['btn-sound-play'].textContent, '音效关');
  t.ids['btn-start-endless'].click(); await t.answer(); assert.equal(t.calls.tones.length, 0); assert.ok(t.calls.vibrate.length);
  t.ids['btn-sound-play'].click(); await t.answer(); assert.ok(t.calls.tones.length); t.ids['btn-sound-play'].click();
  assert.equal(t.calls.gains[0].gain.value, 0); await flush(); assert.equal(t.calls.writes.at(-1).soundEnabled, false);
});
test('correct/wrong/fever feedback, collection unlock, HUD stats and score animation', async () => {
  const t = await setup(); t.ids['btn-start-endless'].click();
  for (let i = 0; i < 10; i++) { await t.answer(); await t.advance(200); }
  assert.equal(t.ids['play-correct-cnt'].textContent, '10 题'); assert.equal(t.ids['play-max-combo'].textContent, '10x');
  assert.ok(t.ids['play-card'].classList.contains('is-fever-ring')); assert.ok(t.calls.intervals.includes(536));
  assert.ok(t.calls.writes.at(-1).unlockedShades.length); assert.ok(t.calls.tones.length > 20);
  await t.answer(false); assert.equal(t.calls.vibrate.at(-1), 'heavy'); assert.equal(t.intervals.size, 0);
  assert.ok(!t.ids['play-card'].classList.contains('is-fever-ring')); assert.ok(!t.ids['score-burst'].classList.contains('is-hidden'));
});
test('three heartbeat tiers, countdown pulses, no feedback after exit', async () => {
  const t = await setup(); t.ids['btn-start-endless'].click(); await t.advance(25100);
  assert.ok(t.calls.intervals.includes(441)); assert.ok(t.calls.intervals.includes(366));
  await t.advance(2100); assert.ok(t.calls.vibrate.length); assert.equal(t.ids['countdown-big'].textContent, '3');
  t.ids['btn-quit-play'].click(); const n = t.calls.vibrate.length; await t.advance(200);
  assert.equal(t.intervals.size, 0); assert.equal(t.calls.keep.at(-1), false); assert.equal(t.calls.vibrate.length, n);
});
test('background stops feedback and wake lock, returning restores active game', async () => {
  const t = await setup(); t.ids['btn-start-endless'].click(); await t.advance(21000);
  await t.visibility(true); assert.equal(t.intervals.size, 0); assert.equal(t.calls.keep.at(-1), false);
  await t.visibility(false); assert.ok(t.intervals.size); assert.equal(t.calls.keep.at(-1), true);
});
test('family filters actual questions, practice excluded from leaderboard and incompatible PK code', async () => {
  const t = await setup(); const btn = t.ids['family-pills'].children.find(x => x.getAttribute('data-family') === 'berry'); btn.children[1].click();
  assert.ok(t.ids['family-mode-hint'].textContent.includes('不计入总榜')); t.ids['btn-start-endless'].click();
  for (let i = 0; i < 15; i++) { const q = t.question; assert.ok((q.type === 'A' ? q.target.id : q.shadeId).startsWith('5')); await t.answer(); await t.advance(200); }
  await t.advance(60000); assert.equal(t.calls.score.length, 0); assert.ok(t.ids['result-pk-code'].parentNode.classList.contains('is-hidden'));
  t.ids['btn-retry'].click(); assert.ok(t.ids['hud-mode-tag'].textContent.includes('浆果梅子'));
});
test('daily replay remains daily, seed/order stable, submits board 2 and updates ladder', async () => {
  const t = await setup(); t.ids['btn-start-daily'].click(); const first = JSON.stringify(t.question);
  await t.answer(); await t.advance(60000); assert.equal(t.calls.score[0].board, 2);
  t.ids['btn-retry'].click(); assert.equal(JSON.stringify(t.question), first); assert.ok(t.ids['hud-mode-tag'].textContent.includes('今日同题赛'));
  t.ids['btn-quit-play'].click(); assert.equal(t.ids['ladder-games-text'].textContent, '已试炼 1 局'); assert.equal(t.ids['ladder-dots'].children.length, 9);
});
test('hero preview dots, collection open/close/selection and saved unlocks', async () => {
  const t = await setup({ saved: { bestScore: 900, unlockedShades: ['101', '201', 'bad'], soundEnabled: false } });
  assert.equal(t.ids['btn-sound-home'].textContent, '音效关'); t.ids['hero-dots'].children[1].click(); assert.ok(t.ids['hero-shade-name'].textContent.includes('蓝调正红'));
  assert.equal(t.ids['collection-count-label'].textContent, '已点亮 2 / 60'); t.ids['btn-open-collection'].click();
  assert.equal(t.ids['collection-modal'].classList.contains('is-hidden'), false);
  const buttons = t.ids['collection-grid-scroll'].querySelectorAll('[data-shade-id]'); assert.equal(buttons.length, 60);
  buttons.find(x => x.getAttribute('data-shade-id') === '201').click(); assert.ok(t.ids['collection-preview-name'].textContent.includes('蓝调正红'));
  assert.equal(buttons.filter(x => !x.disabled).length, 2); t.ids['btn-collection-close'].click(); assert.ok(t.ids['collection-modal'].classList.contains('is-hidden'));
});
test('unauthorized rank response hides entry with reason, numeric-string error supported', async () => {
  const t = await setup({ rankError: '1005' }); assert.ok(!t.ids['btn-home-rank'].classList.contains('is-hidden'));
  t.ids['btn-home-rank'].click(); await flush(); assert.ok(t.ids['btn-home-rank'].classList.contains('is-hidden'));
  assert.ok(t.ids['rank-modal'].classList.contains('is-hidden')); assert.ok(t.ids['rank-availability'].textContent.includes('未开通'));
});
test('missing platform rank methods and old version show explicit reasons', async () => {
  const missing = await setup({ noRank: true }); assert.ok(missing.ids['rank-availability'].textContent.includes('暂未开放'));
  const old = await setup({ version: 9500001 }); assert.ok(old.ids['rank-availability'].textContent.includes('9.51'));
});
test('empty leaderboard differs from errors; modal closes and cached calls stay valid', async () => {
  const t = await setup(); t.ids['btn-home-rank'].click(); await flush(); assert.ok(t.ids['rank-state-box'].textContent.includes('虚位以待'));
  t.ids['btn-rank-close'].click(); assert.ok(t.ids['rank-modal'].classList.contains('is-hidden'));
});
test('missing Web Audio leaves the game playable with native haptics', async () => {
  const t = await setup({ noAudio: true }); t.ids['btn-start-endless'].click();
  await t.answer(); assert.ok(t.calls.vibrate.length); assert.equal(t.ids['play-correct-cnt'].textContent, '1 题');
  t.ids['btn-sound-play'].click(); assert.equal(t.ids['btn-sound-home'].textContent, '音效关');
});
test('muting suppresses all new tones; delayed fever vibration is cancelled on exit', async () => {
  const t = await setup(); t.ids['btn-start-endless'].click();
  for (let i = 0; i < 9; i++) { await t.answer(); await t.advance(200); }
  await t.answer(); t.ids['btn-quit-play'].click(); const vibrations = t.calls.vibrate.length;
  await t.advance(200); assert.equal(t.calls.vibrate.length, vibrations); assert.equal(t.calls.gains[0].gain.value, 0);
  t.ids['btn-sound-home'].click(); t.ids['btn-start-endless'].click(); const tones = t.calls.tones.length;
  await t.answer(false); await t.advance(25000); assert.equal(t.calls.tones.length, tones);
});
test('background frames do not decrement remaining game time', async () => {
  const t = await setup(); t.ids['btn-start-endless'].click(); await t.advance(100);
  const before = t.ids['timer-num'].textContent; await t.visibility(true); await t.advance(5000);
  assert.equal(t.ids['timer-num'].textContent, before); await t.visibility(false); await t.advance(100);
  assert.equal(t.ids['timer-num'].textContent, '29.8s');
});
test('result page removes same-seed button and supports save poster, share card, and postNote with filled template', async () => {
  const t = await setup();
  assert.equal(t.ids['btn-same-seed'], undefined);
  t.ids['btn-start-endless'].click();
  await t.answer(); await t.advance(200);
  await t.answer(); await t.advance(60000);

  t.ids['btn-save-poster'].click(); await flush();
  assert.equal(t.calls.posters.length, 1);
  assert.equal(t.calls.tempFiles.length, 1);
  assert.equal(t.calls.savedImages.length, 1);
  assert.equal(t.calls.savedImages[0].filePath, 'xhsfile://tmp/poster.png');
  assert.ok(t.ids['result-action-toast'].textContent.includes('保存到相册'));

  t.ids['btn-share-card'].click(); await flush();
  assert.equal(t.calls.shares.length, 1);
  assert.equal(t.calls.shares[0].type, 'card');

  t.ids['btn-post-note'].click(); await flush();
  assert.equal(t.calls.notes.length, 1);
  const note = t.calls.notes[0];
  assert.equal(note.pageType, 'photo_publish');
  assert.equal(note.mediaInfo.image_resources[0].url, 'xhsfile://tmp/poster.png');
  assert.ok(note.title.length > 0 && note.title.length <= 20);
  assert.ok(!/\{\w+\}/.test(note.title) && !/\{\w+\}/.test(note.content));
  assert.ok(note.content.includes(t.ids['result-tier-name'].textContent));
  assert.ok(note.content.includes('2'));
});
test('share card degrades gracefully on client versions older than 9.53', async () => {
  const t = await setup({ version: 9520001 });
  t.ids['btn-start-endless'].click(); await t.advance(60000);
  t.ids['btn-share-card'].click(); await flush();
  assert.equal(t.calls.shares.length, 0);
  assert.ok(t.ids['result-action-toast'].textContent.includes('9.53'));
});
test('60-shade catalog has unique realistic lipstick colors, unlock badge, and next-tier motivation', async () => {
  const t = await setup();
  const shades = t.ctx.ColorChallenge.Data.LIPSTICK_SHADES;
  assert.equal(shades.length, 60);
  assert.equal(new Set(shades.map(s => s.id)).size, 60);
  assert.equal(new Set(shades.map(s => s.name)).size, 60);
  assert.equal(new Set(shades.map(s => s.hex.toUpperCase())).size, 60);
  for (const s of shades) {
    const rgb = t.ctx.ColorChallenge.Math.hexToRgb(s.hex);
    assert.ok(rgb.r >= rgb.g + 16 && rgb.r >= rgb.b + 12, `Unrealistic lipstick color: ${s.id} ${s.hex}`);
  }
  t.ids['btn-start-endless'].click();
  await t.answer(true);
  assert.ok(!t.ids['unlock-badge'].classList.contains('is-hidden'));
  assert.ok(t.ids['unlock-badge'].textContent.includes('已收录'));
  await t.advance(60000);
  assert.ok(t.ids['result-next-tier'].textContent.includes('仅差'));
});
(async () => { let failed = 0; for (const { name, run } of tests) { try { await run(); console.log('PASS', name); } catch (error) { failed++; console.error('FAIL', name, error.stack); } } if (failed) process.exitCode = 1; console.log(`${tests.length - failed}/${tests.length} passed`); })();