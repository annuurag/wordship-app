'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = __dirname;
const HTML_PATH = path.join(ROOT, 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

function loadModelOnly() {
  const start = html.indexOf('const Model = (() => {');
  const end = html.indexOf('const Storage = (() => {');
  assert.ok(start > 0 && end > start, 'Model block boundaries not found');
  const mod = { exports: {} };
  const sandbox = {
    console,
    module: mod,
    exports: mod.exports,
    globalThis: { crypto: { randomUUID: () => 'test-uuid-0001' } }
  };
  vm.runInNewContext(html.slice(start, end), sandbox);
  return mod.exports;
}

function loadCoreEngines() {
  const sModel = html.indexOf('const Model = (() => {');
  const eModel = html.indexOf('const Storage = (() => {');
  const sWords = html.indexOf('const LegacyWords =');
  const eCraft = html.indexOf('// Workbook settings and collections');
  assert.ok(sModel > 0 && eModel > sModel && sWords > eModel && eCraft > sWords, 'Core engine boundaries not found');
  const code = html.slice(sModel, eModel) + '\n' + html.slice(sWords, eCraft) + '\n;this.__core = { Model, LegacyWords, Prosody, Craft };';
  const mod = { exports: {} };
  const sandbox = {
    console,
    module: mod,
    exports: mod.exports,
    globalThis: { crypto: { randomUUID: () => 'test-uuid-0002' } }
  };
  vm.runInNewContext(code, sandbox);
  return sandbox.__core;
}

const Model = loadModelOnly();
const { Prosody, Craft } = loadCoreEngines();

test('Baseline: Model is Node-loadable and handles save, conflict, checkpoint, restore, and original backup import', () => {
  const s1 = Model.make({ title: 'Test Geet', draft: 'Line one', revision: 0 });
  const r1 = Model.applySave(null, s1, 0, 'tok-1');
  assert.equal(r1.conflict, false);
  assert.equal(r1.song.revision, 1);

  const staleEdit = { ...r1.song, draft: 'Tab B edit' };
  const tabAEdit = { ...r1.song, draft: 'Tab A edit' };
  const rA = Model.applySave(r1.song, tabAEdit, 1, 'tok-a');
  assert.equal(rA.conflict, false);
  assert.equal(rA.song.revision, 2);

  const rConflict = Model.applySave(rA.song, staleEdit, 1, 'tok-b');
  assert.equal(rConflict.conflict, true);
  assert.equal(rConflict.song.conflictOf, r1.song.id);

  Model.checkpoint(rA.song, 'V1');
  assert.equal(rA.song.versions.length, 1);
  rA.song.draft = 'Changed draft';
  Model.restore(rA.song, rA.song.versions[0]);
  assert.equal(rA.song.draft, 'Tab A edit');

  const origFixture = {
    app: 'WORDSHIP',
    format: 'wordship-2',
    kind: 'library',
    exported: '2026-12-01T10:06:00.000Z',
    songs: [{
      title: 'Raat Baaki Hai',
      thought: 'Station par aakhiri chai thandi ho rahi hai',
      answer: 'Khamoshi ke baad bhi intezaar hai',
      scene: '', voice: '', relation: '',
      mukhda: 'Thandi chai mein raat baaki hai',
      draft: 'Thandi chai mein raat baaki hai\nKhidki ke bahar barsaat baaki hai',
      phrase: '', language: '', reflection: '', pause: '',
      moods: ['Yaad', 'Sukoon'],
      antaras: ['Purani slip jeb mein padi rahi'],
      ideas: [],
      id: 'orig-song-1',
      created: '2026-12-01T10:00:00.000Z',
      updated: '2026-12-01T10:05:00.000Z',
      revision: 2,
      versions: [{
        title: 'Raat Baaki Hai',
        thought: 'Station par aakhiri chai thandi ho rahi hai',
        answer: 'Khamoshi ke baad bhi intezaar hai',
        scene: '', voice: '', relation: '',
        mukhda: 'Thandi chai mein raat baaki hai',
        draft: 'Thandi chai mein raat baaki hai\nKhidki ke bahar barsaat baaki hai',
        phrase: '', language: '', reflection: '', pause: '',
        moods: ['Yaad', 'Sukoon'],
        antaras: ['Purani slip jeb mein padi rahi'],
        ideas: [],
        id: '00000000-0000-4000-8000-000000000001',
        label: 'Pehla mukhda',
        created: '2026-12-13T18:46:00.596Z'
      }],
      reviews: [], reviewRequests: [], workshop: null, legacy: null,
      conflictOf: '', originId: '', lastToken: '', flow: 'write', themeAtCreation: ''
    }],
    words: [{ id: 'word-dzb1ff', word: 'chaandni', deva: 'चाँदनी', meaning: 'Moonlight', example: '', register: 'Bolchaal', legacy: null }],
    archives: []
  };
  const parsed = Model.parseBackup(origFixture);
  assert.equal(parsed.songs.length, 1);
  assert.equal(parsed.songs[0].title, 'Raat Baaki Hai');
  assert.equal(parsed.words.length, 1);
  assert.equal(Model.importChoice(null, parsed.songs[0]).status, 'added');
});

test('Baseline: Prosody Section 9 golden pairs and syllable/matra counts match', () => {
  const expectedPairs = [
    ['saath', 'haath', 4], ['pyaar', 'yaar', 4], ['raat', 'baat', 4], ['तुम', 'गुम', 4],
    ['judaa', 'khudaa', 4], ['kahaani', 'jawaani', 4], ['dard', 'sard', 4], ['pyaar', 'intezaar', 4],
    ['intezaar', 'bekaraar', 4], ['mera', 'tera', 4], ['kaise', 'jaise', 4], ['sapne', 'apne', 4],
    ['dil', 'dill', 4], ['dil', 'mushkil', 3], ['ishq', 'mushk', 3], ['साथ', 'बात', 3],
    ['aankhein', 'raatein', 3], ['mohabbat', 'sohbat', 3], ['chaand', 'yaad', 3], ['hai', 'nahi', 0]
  ];
  for (const [a, b, score] of expectedPairs) {
    assert.equal(Prosody.rhymeScore(Prosody.rhymeParts(a), Prosody.rhymeParts(b)), score, `${a}/${b}`);
  }
  const sylCases = [
    ['tum bin jaaun kahaan', 6, 11, 11],
    ['ek chhata do log', 5, 9, 9],
    ['dil hai ki maanta nahi', 7, 10, 13],
    ['मैं तुझसे दूर जाता हूँ', 7, 13, 14]
  ];
  for (const [line, len, min, max] of sylCases) {
    const syl = Prosody.syllables(line);
    const tot = Prosody.matraTotals(syl);
    assert.equal(syl.length, len, line);
    assert.equal(tot.min, min, line);
    assert.equal(tot.max, max, line);
  }
});

test('Baseline: Zero network calls in core app code', () => {
  assert.equal((html.match(/\bfetch\s*\(/g) || []).length, 0);
  assert.equal((html.match(/XMLHttpRequest/g) || []).length, 0);
  assert.equal((html.match(/WebSocket/g) || []).length, 0);
});

test('P1: Model.backupDue detects 7-day age, 25+ edits, snooze, and empty library', () => {
  const DAY = 864e5;
  const nowMs = Date.parse('2026-12-14T00:00:00.000Z');

  assert.equal(Model.backupDue({ lastBackupAt: '2026-11-01T00:00:00.000Z', editsSinceBackup: 50 }, nowMs, false).due, false);
  assert.equal(Model.backupDue({ lastBackupAt: new Date(nowMs - 2 * DAY).toISOString(), editsSinceBackup: 5 }, nowMs, true).due, false);

  const dueAge = Model.backupDue({ lastBackupAt: new Date(nowMs - 7 * DAY).toISOString(), editsSinceBackup: 1 }, nowMs, true);
  assert.equal(dueAge.due, true);
  assert.equal(dueAge.reason, 'age');
  assert.equal(dueAge.daysSince, 7);

  const dueUntrackedAge = Model.backupDue({ trackingSince: new Date(nowMs - 8 * DAY).toISOString(), editsSinceBackup: 0 }, nowMs, true);
  assert.equal(dueUntrackedAge.due, true);
  assert.equal(dueUntrackedAge.reason, 'age');

  const dueEdits = Model.backupDue({ lastBackupAt: new Date(nowMs - DAY).toISOString(), editsSinceBackup: 25 }, nowMs, true);
  assert.equal(dueEdits.due, true);
  assert.equal(dueEdits.reason, 'edits');

  const snoozed = Model.backupDue({
    lastBackupAt: new Date(nowMs - 10 * DAY).toISOString(),
    editsSinceBackup: 30,
    dismissedAt: new Date(nowMs - 2 * 3600e3).toISOString()
  }, nowMs, true);
  assert.equal(snoozed.due, false);
  assert.equal(snoozed.reason, 'snoozed');

  const expiredSnooze = Model.backupDue({
    lastBackupAt: new Date(nowMs - 10 * DAY).toISOString(),
    editsSinceBackup: 2,
    dismissedAt: new Date(nowMs - 25 * 3600e3).toISOString()
  }, nowMs, true);
  assert.equal(expiredSnooze.due, true);
});

test('P3: index.html main script parses cleanly with zero SyntaxError', () => {
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m && m[1], 'Main <script> tag not found');
  assert.doesNotThrow(() => new vm.Script(m[1], { filename: 'index.html' }));
});

test('P3: Model.escapeHtml & Model.html block XSS payloads across backup, QR, kosh, and session flows', () => {
  const xss1 = '<img src=x onerror=alert(1)>';
  const xss2 = `"' onmouseover="alert('xss')"`;
  assert.equal(Model.escapeHtml(xss1), '&lt;img src=x onerror=alert(1)&gt;');
  assert.ok(Model.escapeHtml(xss2).includes('&#39;'));
  assert.ok(!Model.escapeHtml(xss2).includes('"'));
  assert.ok(!Model.escapeHtml(xss2).includes("'"));

  // Forged plain object from JSON.parse must NOT bypass Model.html escaping
  const forged = JSON.parse(JSON.stringify({ value: xss1 }));
  const renderedForged = Model.html`<div>${forged}</div>`;
  assert.ok(!renderedForged.includes('<img'), 'Forged object must be escaped');

  const trusted = Model.html`<div title="${xss2}">${Model.rawHtml('<span>ok</span>')}${xss1}</div>`;
  assert.ok(trusted.includes('<span>ok</span>'));
  assert.ok(!trusted.includes('<img'));
  assert.ok(trusted.includes('&lt;img src=x onerror=alert(1)&gt;'));

  // Trace XSS through wordship-2 backup import, legacy kaagaz backup, QR-like line shape, and wordFrom
  const maliciousBackup = {
    app: 'WORDSHIP',
    format: 'wordship-2',
    kind: 'library',
    songs: [{
      id: xss1,
      title: xss1,
      draft: xss2,
      thought: xss1,
      mukhda: xss1
    }],
    words: [{ word: xss1, deva: xss2, meaning: xss1, register: xss2 }],
    archives: []
  };
  const imported = Model.parseBackup(maliciousBackup);
  const s = imported.songs[0];
  const w = imported.words[0];
  const renderedSong = Model.html`<article data-id="${s.id}"><h2>${s.title}</h2><p>${s.draft}</p></article>`;
  const renderedWord = Model.html`<button data-insert-text="${w.word}" title="${w.meaning}">${w.word}</button>`;
  assert.ok(!renderedSong.includes('<img') && !renderedSong.includes('onmouseover="'));
  assert.ok(!renderedWord.includes('<img') && !renderedWord.includes('onmouseover="'));

  // Trace QR #ws= unpacked line shape through parseBackup({kind:'kaagaz'})
  const qrPayload = {
    app: 'WORDSHIP',
    kind: 'kaagaz',
    lines: [{ id: xss1, text: xss1, haalat: xss2, sitNote: xss1, created: '2026-12-01T00:00:00Z', updated: '2026-12-01T00:00:00Z' }],
    kosh: { [xss1]: { word: xss1, arth: xss2 } }
  };
  const qrImported = Model.parseBackup(qrPayload);
  const qrSongHtml = Model.html`<span>${qrImported.songs[0].id}</span><p>${qrImported.songs[0].draft}</p>`;
  const qrWordHtml = Model.html`<span>${qrImported.words[0].word} · ${qrImported.words[0].meaning}</span>`;
  assert.ok(!qrSongHtml.includes('<img'));
  assert.ok(!qrWordHtml.includes('<img'));
});

test('P2: PWA manifest, valid PNG icons, and sw.js cache-first same-origin lifecycle', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.name, 'WORDSHIP');
  assert.equal(manifest.lang, 'hi-Latn');
  assert.equal(manifest.theme_color, '#192f28');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.icons.length, 2);

  for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512]]) {
    const buf = fs.readFileSync(path.join(ROOT, file));
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${file} PNG signature`);
    assert.equal(buf.toString('ascii', 12, 16), 'IHDR', `${file} IHDR chunk`);
    assert.equal(buf.readUInt32BE(16), size, `${file} width`);
    assert.equal(buf.readUInt32BE(20), size, `${file} height`);
  }

  // Node simulation of sw.js lifecycle
  const swSource = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const listeners = {};
  const stores = new Map();
  let skipWaitingCalled = false;
  let claimed = false;
  let networkCalls = 0;

  const mockCache = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return {
      async addAll(list) { list.forEach(item => map.set(item, { url: item, cached: true })); },
      async put(req, res) { map.set(typeof req === 'string' ? req : req.url, res); },
      async match(req) {
        const key = typeof req === 'string' ? req : req.url;
        if (map.has(key)) return map.get(key);
        const rel = key.replace('https://wordship.local', '.');
        return map.get(rel);
      }
    };
  };

  stores.set('wordship-old-cache', new Map([['old', 'data']]));

  const swSandbox = {
    URL,
    Response: { error: () => ({ ok: false, error: true }) },
    caches: {
      open: async name => mockCache(name),
      keys: async () => [...stores.keys()],
      delete: async key => stores.delete(key),
      match: async req => {
        for (const [, map] of stores) {
          const key = typeof req === 'string' ? req : req.url;
          const rel = key.replace('https://wordship.local', '.');
          if (map.has(key)) return map.get(key);
          if (map.has(rel)) return map.get(rel);
        }
        return undefined;
      }
    },
    fetch: async () => { networkCalls++; return { ok: true, type: 'basic', clone() { return { ...this }; } }; },
    self: {
      location: { origin: 'https://wordship.local' },
      addEventListener(type, fn) { listeners[type] = fn; },
      skipWaiting() { skipWaitingCalled = true; },
      clients: { async claim() { claimed = true; } }
    }
  };
  swSandbox.self.caches = swSandbox.caches;
  vm.runInNewContext(swSource, swSandbox);

  let installPromise;
  listeners.install({ waitUntil(p) { installPromise = p; } });
  await installPromise;
  assert.ok(stores.get('wordship:https://wordship.local/:' + swSource.match(/const REVISION = '([a-f0-9]+)'/)[1]).has('./index.html'));

  let activatePromise;
  listeners.activate({ waitUntil(p) { activatePromise = p; } });
  await activatePromise;
  assert.equal(stores.has('wordship-old-cache'), false);
  assert.equal(claimed, true);

  // Cache hit returns offline without calling fetch
  let fetchResponse;
  listeners.fetch({
    request: { method: 'GET', url: 'https://wordship.local/index.html', mode: 'navigate' },
    respondWith(p) { fetchResponse = p; }
  });
  const hit = await fetchResponse;
  assert.equal(hit.cached, true);
  assert.equal(networkCalls, 0);

  // Cross-origin request is ignored by SW
  let crossResponded = false;
  listeners.fetch({
    request: { method: 'GET', url: 'https://evil.example/track.js', mode: 'cors' },
    respondWith() { crossResponded = true; }
  });
  assert.equal(crossResponded, false);

  // SKIP_WAITING message triggers skipWaiting()
  listeners.message({ data: { type: 'SKIP_WAITING' } });
  assert.equal(skipWaitingCalled, true);
});

test('Cleanup: Flat practice DOM, unified Paper theme CSS, and remountable mountPractice', () => {
  assert.equal(/<template\b/i.test(html), false, 'Legacy <template> must be deleted');
  assert.equal(/attachShadow/.test(html), false, 'Shadow DOM attachShadow must be deleted');
  assert.equal(/practice-mount/.test(html), false, 'Obsolete #practice-mount must be removed');
  assert.equal(/#222325|#0f1115|data-theme\s*=\s*["']light["']|-\.practice-surface/i.test(html), false, 'Legacy dark/light theme overrides and selector typos must be deleted');

  for (const removedId of ['sideMenu', 'sideBackdrop', 'menuBtn', 'backBtn', 'homeBtn', 'randomBtn', 'deskToggleBtn', 'themeBtn', 'lineDesk', 'draftInput', 'mobTabs']) {
    assert.equal(new RegExp(`id\\s*=\\s*["']${removedId}["']`).test(html), false, `Duplicate element #${removedId} must be removed`);
  }

  const practiceSection = html.match(/<section id="practice"[\s\S]*?<\/section>/);
  assert.ok(practiceSection, '<section id="practice"> not found');
  for (const requiredId of ['practice-surface', 'globalSearch', 'searchKbd', 'searchClear', 'workspace', 'mainContent', 'modalBackdrop', 'modalBody', 'toast', 'kaagazImportInput']) {
    assert.ok(new RegExp(`id="${requiredId}"`).test(practiceSection[0]), `#${requiredId} must live directly inside <section id="practice">`);
  }

  const styleBlock = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.ok(/\.practice-surface\s*\{[\s\S]*--bg:\s*var\(--shell\)/.test(styleBlock), 'Practice surface must map to Paper --shell');
  assert.ok(/\.practice-surface\s*\{[\s\S]*--surface:\s*var\(--paper\)/.test(styleBlock), 'Practice surface must map to Paper --paper');

  // Execute real mountPractice against a flat mock #practice DOM tree (no Shadow DOM)
  const sModel = html.indexOf('const Model = (() => {');
  const eModel = html.indexOf('const Storage = (() => {');
  const sWords = html.indexOf('const LegacyWords =');
  const eMount = html.indexOf('\n(() => {\n  const $ = id =>');
  assert.ok(sWords > 0 && eMount > sWords, 'mountPractice boundaries not found');

  const makeClassList = () => {
    const set = new Set();
    return {
      add(...cs) { cs.forEach(c => set.add(c)); },
      remove(...cs) { cs.forEach(c => set.delete(c)); },
      toggle(c, force) {
        const next = force === undefined ? !set.has(c) : Boolean(force);
        if (next) set.add(c); else set.delete(c);
        return next;
      },
      contains: c => set.has(c),
    };
  };

  const makeEl = (id, tag = 'div', children = []) => {
    const listeners = new Map();
    const classList = makeClassList();
    if (id === 'practice-surface') classList.add('practice-surface');
    const el = {
      id,
      tagName: tag.toUpperCase(),
      value: '',
      hidden: false,
      innerHTML: '',
      textContent: '',
      dataset: {},
      style: {},
      classList,
      children,
      appendChild(child) { children.push(child); child.parentNode = el; return child; },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
      },
      remove() { if (el.parentNode) el.parentNode.removeChild(el); },
      replaceChildren(...nodes) { children.length = 0; if (!nodes.length) el.innerHTML = ''; nodes.forEach(n => el.appendChild(n)); },
      focus() { doc.activeElement = el; },
      blur() { if (doc.activeElement === el) doc.activeElement = null; },
      setSelectionRange() {},
      addEventListener(type, fn, opts) {
        const sig = opts && typeof opts === 'object' ? opts.signal : null;
        if (sig && sig.aborted) return;
        if (!listeners.has(type)) listeners.set(type, []);
        const entry = { fn };
        listeners.get(type).push(entry);
        if (sig) {
          sig.addEventListener('abort', () => {
            const arr = listeners.get(type);
            if (arr) listeners.set(type, arr.filter(x => x !== entry));
          }, { once: true });
        }
      },
      dispatch(type, ev = {}) {
        const arr = listeners.get(type) || [];
        arr.forEach(entry => entry.fn({ target: el, key: '', preventDefault() {}, ...ev }));
      },
      listenerCount(type) { return (listeners.get(type) || []).length; },
      querySelector(sel) {
        if (sel.startsWith('#')) return walk(el).find(n => n.id === sel.slice(1)) || null;
        if (sel.startsWith('.')) return walk(el).find(n => n.classList.contains(sel.slice(1))) || null;
        return null;
      },
      querySelectorAll(sel) {
        if (sel.startsWith('.')) return walk(el).filter(n => n.classList.contains(sel.slice(1)));
        if (sel.startsWith('[')) {
          const attr = sel.slice(1, -1);
          return walk(el).filter(n => attr in n.dataset);
        }
        return [];
      },
    };
    children.forEach(c => { c.parentNode = el; });
    return el;
  };
  const walk = root => {
    const out = [root];
    for (const c of root.children || []) out.push(...walk(c));
    return out;
  };

  const searchInputEl = makeEl('globalSearch', 'input');
  const searchKbdEl = makeEl('searchKbd', 'span');
  const searchClearEl = makeEl('searchClear', 'button');
  const mainContentEl = makeEl('mainContent', 'div');
  const workspaceEl = makeEl('workspace', 'div', [mainContentEl]);
  const modalHeaderLeftEl = makeEl('modalHeaderLeft', 'div');
  const modalBackBtnEl = makeEl('modalBackBtn', 'button');
  const modalCloseBtnEl = makeEl('modalCloseBtn', 'button');
  const modalBodyEl = makeEl('modalBody', 'div');
  const modalPanelEl = makeEl('modalPanel', 'div', [modalHeaderLeftEl, modalBackBtnEl, modalCloseBtnEl, modalBodyEl]);
  const modalBackdropEl = makeEl('modalBackdrop', 'div', [modalPanelEl]);
  const toastEl = makeEl('toast', 'div');
  const kaagazImportInputEl = makeEl('kaagazImportInput', 'input');
  const surfaceEl = makeEl('practice-surface', 'div', [
    searchInputEl, searchKbdEl, searchClearEl, workspaceEl, modalBackdropEl, toastEl, kaagazImportInputEl
  ]);
  const practiceRootEl = makeEl('practice', 'section', [surfaceEl]);

  const doc = {
    activeElement: null,
    documentElement: makeEl('html', 'html'),
    _listeners: new Map(),
    getElementById: id => walk(practiceRootEl).find(n => n.id === id) || null,
    createElement: tag => makeEl('', tag),
    execCommand: () => false,
    addEventListener(type, fn, opts) {
      const sig = opts && typeof opts === 'object' ? opts.signal : null;
      if (sig && sig.aborted) return;
      if (!doc._listeners.has(type)) doc._listeners.set(type, []);
      const arr = doc._listeners.get(type);
      arr.push(fn);
      if (sig) sig.addEventListener('abort', () => {
        doc._listeners.set(type, (doc._listeners.get(type) || []).filter(x => x !== fn));
      }, { once: true });
    }
  };
  const winListeners = new Map();
  const win = {
    innerWidth: 1200,
    scrollY: 0,
    scrollTo() {},
    setTimeout,
    clearTimeout,
    addEventListener(type, fn, opts) {
      const sig = opts && typeof opts === 'object' ? opts.signal : null;
      if (sig && sig.aborted) return;
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
      if (sig) sig.addEventListener('abort', () => {
        winListeners.set(type, (winListeners.get(type) || []).filter(x => x !== fn));
      }, { once: true });
    }
  };

  const code = html.slice(sModel, eModel) + '\n' + html.slice(sWords, eMount) + '\n;this.mountPractice = mountPractice;';
  const mod = { exports: {} };
  const sandbox = {
    console, Intl, CSS: { escape: s => s },
    module: mod, exports: mod.exports,
    window: win, document: doc,
    history: { state: null, pushState() {}, replaceState() {}, back() {} },
    location: { hash: '' }, navigator: {},
    requestAnimationFrame() {},
    setTimeout, clearTimeout,
    globalThis: null,
  };
  sandbox.document.documentElement.dataset = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);

  const memStore = new Map([['wordship_kaagaz', '[]'], ['wordship_kosh', '{}']]);
  const makeHost = (route, onReady) => ({
    route,
    draft: 'Raat baaki hai kamre mein',
    navigated() {},
    go() {},
    keepVersion() {},
    addWord() {},
    async importLines() { return []; },
    storage: {
      getItem: k => memStore.has(k) ? memStore.get(k) : null,
      setItem: (k, v) => { memStore.set(k, String(v)); },
    },
    ready: onReady,
  });

  // First mount: navigate across routes including search and live events, then abort
  const ac1 = new AbortController();
  let api1 = null;
  sandbox.mountPractice(makeHost('tests', a => { api1 = a; }), practiceRootEl, ac1);
  assert.ok(api1, 'host.ready must deliver API on first flat mount');
  const mount1Clicks = surfaceEl.listenerCount('click');
  assert.ok(mount1Clicks >= 4, 'expected practice click listeners to attach');
  assert.ok(mainContentEl.innerHTML.includes('Paanch kasautiyaan'), 'tests view should render');

  api1.navigate('likho');
  assert.equal(surfaceEl.classList.contains('desk-view'), true);
  assert.ok(mainContentEl.innerHTML.includes('centerDraftInput'), 'likho view should render centerDraftInput');

  searchInputEl.value = 'yaad';
  searchInputEl.dispatch('input');
  assert.equal(surfaceEl.classList.contains('show-research'), true, 'search input should activate show-research');
  doc._listeners.get('keydown').forEach(fn => fn({ key: 'Escape', target: searchInputEl, preventDefault() {} }));
  assert.equal(surfaceEl.classList.contains('show-research'), false, 'Escape should close search and remove show-research');

  api1.navigate('search');
  assert.equal(surfaceEl.classList.contains('show-research'), true, 'search route should reveal search bar');
  assert.equal(doc.activeElement, searchInputEl);

  api1.navigate('kaafiya');
  assert.equal(surfaceEl.classList.contains('show-research'), false);

  ac1.abort();
  assert.equal(mainContentEl.innerHTML, '', 'abort must clear mainContent');
  assert.equal(searchInputEl.value, '', 'abort must reset globalSearch');
  assert.equal(surfaceEl.classList.contains('show-research'), false);
  assert.equal(surfaceEl.classList.contains('desk-view'), false);
  assert.equal((doc._listeners.get('keydown') || []).length, 0, 'keydown listener must detach on abort');
  assert.equal(searchInputEl.listenerCount('input'), 0, 'search input listener must detach on abort');
  assert.equal(surfaceEl.listenerCount('click'), 0, 'surface click listener must detach on abort');

  // Second mount: verify zero listener stacking and clean Paper state
  const ac2 = new AbortController();
  let api2 = null;
  sandbox.mountPractice(makeHost('haalats', a => { api2 = a; }), practiceRootEl, ac2);
  assert.ok(api2, 'host.ready must work cleanly on second flat mount');
  assert.equal(surfaceEl.listenerCount('click'), mount1Clicks, 'surface click listeners must not stack across mounts');
  assert.equal(searchInputEl.listenerCount('input'), 1, 'search input listener must not stack across mounts');
  assert.equal(doc.documentElement.dataset.theme, undefined, 'mountPractice must not override outer Paper theme attribute');
  ac2.abort();
});

test('Part B: Voice Memo model validation/persistence, Focus Mode chrome, and Export Image spec', () => {
  // 1. Voice Memo Base64 validation, save diffing, and backup round-trip
  const validAudio = 'data:audio/webm;codecs=opus;base64,T2dnUwACAAAAAAAAAAA=';
  const badAudio = 'javascript:alert(1)';
  assert.ok(Model.voiceMemoFrom({ id: 'm1', audio: validAudio, durationSec: 12.6 }));
  assert.equal(Model.voiceMemoFrom({ id: 'm2', audio: badAudio }), null, 'Non-audio data URI must be rejected');
  assert.equal(Model.voiceMemoFrom({ id: 'm3', audio: 'data:text/html;base64,PGI+' }), null, 'text/html data URI must be rejected');

  const emptySong = Model.make({ title: '', draft: '' });
  assert.equal(Boolean(Model.useful(emptySong)), false);
  const withVoice = Model.make({
    ...emptySong,
    voiceMemos: [
      { id: 'vm-1', label: 'Voice 1', mime: 'audio/webm', durationSec: 9, audio: validAudio, created: '2026-12-14T00:10:00Z' },
      { id: 'vm-bad', audio: badAudio }
    ]
  });
  assert.equal(withVoice.voiceMemos.length, 1);
  assert.equal(Boolean(Model.useful(withVoice)), true, 'Song with only a voice memo must count as useful');

  const firstSave = Model.applySave(null, withVoice, 0, 'tok-v1');
  assert.equal(Boolean(firstSave.unchanged), false);
  const noopSave = Model.applySave(firstSave.song, withVoice, 1, 'tok-v2');
  assert.equal(noopSave.unchanged, true);
  const secondMemoAdded = Model.make({
    ...firstSave.song,
    voiceMemos: [...firstSave.song.voiceMemos, { id: 'vm-2', audio: validAudio, durationSec: 4 }]
  });
  const updatedSave = Model.applySave(firstSave.song, secondMemoAdded, 1, 'tok-v3');
  assert.equal(Boolean(updatedSave.unchanged), false, 'Adding a voice memo must trigger a storage save');

  const roundTrip = Model.parseBackup(Model.bundle([updatedSave.song], [], [], 'library'));
  assert.equal(roundTrip.songs[0].voiceMemos.length, 2);

  assert.ok(/id="keep-version"[^>]*>Yeh version rakhein<\/button>\s*<button id="record-voice"/.test(html), '🎤 Record button must sit next to Yeh version rakhein');
  assert.ok(/MediaRecorder/.test(html) && /readAsDataURL/.test(html), 'MediaRecorder + Base64 FileReader conversion must be wired');

  // 2. Focus Mode DOM & CSS rules
  const topHeader = html.match(/<header class="top">[\s\S]*?<\/header>/);
  assert.ok(topHeader && /id="focus-mode"[^>]*>🌙 Focus Mode<\/button>/.test(topHeader[0]), 'Top bar must include 🌙 Focus Mode button');
  assert.ok(/id="exit-focus"/.test(html), 'Exit button for Focus Mode must exist');
  assert.ok(/body\.focus-mode\s+\.sidebar[\s\S]*body\.focus-mode\s+\.rail[\s\S]*display:\s*none\s*!important/.test(html), 'Focus Mode CSS must hide sidebar and rail');
  assert.ok(/body\.focus-mode\s+\.draft\s*\{/.test(html), 'Focus Mode CSS must expand #draft textarea');

  // 3. Export Image (Share Image + Paper Canvas layout spec)
  assert.ok(/button\('Share Image',\s*\(\)\s*=>\s*exportSongImage\(record\)/.test(html), 'Kaagaz cards must render Share Image button');
  assert.ok(/createElement\(['"]canvas['"]\)/.test(html) && /#fffdf6/.test(html), 'exportSongImage must draw on HTML5 Canvas with paper background');

  const poster = Model.songImageSpec({
    title: 'Raat 2 Baje!',
    draft: 'Khidki ke bahar baarish thami nahi abhi\nYeh ek bahut lambi pankti hai jo paper poster par clean tareeqe se wrap hokar doosri line mein aayegi',
    moods: ['Intezaar', 'Sukoon'],
    updated: '2026-12-14T00:20:00Z'
  }, 44);
  assert.equal(poster.title, 'Raat 2 Baje!');
  assert.equal(poster.filename, 'WORDSHIP-raat-2-baje.png');
  assert.deepEqual(poster.moods, ['Intezaar', 'Sukoon']);
  assert.ok(poster.lines.length >= 3 && poster.lines.every(l => l.length <= 44), 'Poster lines must wrap within maxChars');
});

test('P4: Craft.parseAIReply handles 16 cascading JSON, labeled, mismatch, Devanagari, and fallback cases', () => {
  const reqIdeas = { id: 'req-123', kind: 'ideas', payload: { draft: 'Raat baaki hai' } };
  const reqReview = { id: 'req-456', kind: 'critique-selection', payload: { passage: 'Thandi chai mein raat baaki hai' } };
  const cases = [
    { name: '1. raw JSON ideas', input: '{"request":"req-123","ideas":[{"direction":"Khidki","question":"Kya dikha?","fragment":"Khidki par..."}]}', req: reqIdeas, ok: true, stage: 'raw-json', count: 1 },
    { name: '2. raw JSON review', input: '{"quote":"Thandi chai","observation":"Sensory detail sharp hai","question":"Chai thandi kyun hui?"}', req: reqReview, ok: true, stage: 'raw-json', obs: 'Sensory detail sharp hai' },
    { name: '3. fenced json with preamble & postscript', input: 'Zaroor! Neeche options hain:\n```json\n{"ideas":[{"direction":"D1","question":"Q1?","fragment":""},{"direction":"D2","question":"Q2?","fragment":"F2"}]}\n```\nUmeed hai madad milegi.', req: reqIdeas, ok: true, stage: 'fenced-json', count: 2 },
    { name: '4. fenced without json tag', input: '```\n{"ideas":[{"direction":"Plain fence","question":"Kaise likhein?"}]}\n```', req: reqIdeas, ok: true, stage: 'fenced-json', count: 1 },
    { name: '5. balanced JSON embedded in chatty prose', input: 'Yeh raha aapka jawab — {"ideas":[{"direction":"Nazar","question":"Kisko dekha?"}]} — dhanyavaad!', req: reqIdeas, ok: true, stage: 'balanced-json', count: 1 },
    { name: '6. JSON array with strings inside prose', input: 'Options: ["Khaali station", "Bheegi sadak"]', req: reqIdeas, ok: true, stage: 'balanced-json', count: 2 },
    { name: '7. broken first brace followed by valid JSON', input: 'Note {not json} then {"ideas":[{"direction":"Second","question":"Valid?"}]}', req: reqIdeas, ok: true, stage: 'balanced-json', count: 1 },
    { name: '8. request id mismatch becomes non-blocking warning', input: '{"request":"other-id","ideas":[{"direction":"Same","question":"Works?"}]}', req: reqIdeas, ok: true, stage: 'raw-json', count: 1, warn: true },
    { name: '9. labeled IDEA + SAWAAL + LINE', input: 'IDEA 1: Station\nSAWAAL: Train kab chhooti?\nLINE: Platform par akela baitha\nIDEA 2: Ghar\nSAWAAL: Wapas kaun bulaaya?', req: reqIdeas, ok: true, stage: 'labeled-text', count: 2 },
    { name: '10. labeled Devanagari review QUOTE/OBSERVATION/SAWAAL', input: 'QUOTE: ठंडी चाय\nOBSERVATION: इस बिंब में अकेलापन साफ़ है।\nSAWAAL: किसका इंतज़ार था?', req: reqReview, ok: true, stage: 'labeled-text', obs: 'इस बिंब में अकेलापन साफ़ है।' },
    { name: '11. labeled OPTION + MEANING + TUKDA', input: 'OPTION 1: Sannaata\nMEANING: Gehri chuppi\nTUKDA: Sannaata bol utha', req: 'kaafiya-extra', ok: true, stage: 'labeled-text', count: 1 },
    { name: '12. balanced JSON with escaped quotes inside strings', input: 'Dekhein {"ideas":[{"direction":"Dialogue","question":"Usne kaha \\"chup\\"?","fragment":""}]}', req: reqIdeas, ok: true, stage: 'balanced-json', count: 1 },
    { name: '13. broken JSON degrades to editable fallback without throwing', input: '{"ideas": [{"direction": "cut off"', req: reqIdeas, ok: false, stage: 'fallback' },
    { name: '14. plain unstructured prose degrades cleanly to editable fallback', input: 'Aap is pankti mein shaam ki jagah subah rakh kar dekh sakte hain.', req: reqIdeas, ok: false, stage: 'fallback' },
    { name: '15. empty string fallback', input: '   \n  ', req: reqIdeas, ok: false, stage: 'fallback' },
    { name: '16. rewrites JSON schema accepted', input: '{"rewrites":["Subah ki pehli dhoop mein","Chhat par thandi hawa"]}', req: 'matra-fit', ok: true, stage: 'raw-json', count: 2 }
  ];
  for (const tc of cases) {
    const res = Craft.parseAIReply(tc.input, tc.req);
    assert.equal(res.ok, tc.ok, tc.name);
    assert.equal(res.stage, tc.stage, tc.name);
    if (tc.count !== undefined) assert.equal(res.ideas.length, tc.count, tc.name);
    if (tc.obs !== undefined) assert.equal(res.observation, tc.obs, tc.name);
    if (tc.warn) assert.ok(res.warning.length > 0, `${tc.name} warning expected`);
    if (!tc.ok) assert.equal(res.fallback, true, tc.name);
  }
});

test('P5 & R1-R4: Task Picker, Packet preview, Redaction, Style memory, Templates, Authorship, and Removals', () => {
  // All R1-R4 targets removed cleanly
  for (const forbidden of [/id="ai-ideas"/, /id="start-review"/, /function renderIdeaDesk/, /function openInAI/, /claude\.ai/, /chatgpt\.com/]) {
    assert.equal(forbidden.test(html), false, `${forbidden} must be removed per R1-R4`);
  }
  assert.ok(/id="ai-picker"/.test(html), 'Contextual #ai-picker must exist');

  // Empty selection & satisfied conditions -> 0 tasks shown
  assert.equal(Craft.aiTasksFor({ draft: 'Simple line', selection: '', mukhda: '', targetMatra: 0, localRhymesCount: 8 }).length, 0);

  // Check all 6 allowed tasks fire under exact Section 5.2 predicates
  const mixedCtx = {
    draft: 'Raat baje do hai Ravi aur मैं अकेला बैठा हूँ',
    selection: 'Ravi aur मैं',
    currentLine: 'Raat baje do hai Ravi aur मैं',
    mukhda: 'Raat baje do hai',
    antaras: [],
    moods: ['Yaad'],
    voice: 'Apne aap se',
    targetMatra: 16,
    localRhymesCount: 2,
    personalWords: [],
    songs: [
      { draft: 'Khidki par baarish aayi\nKhidki par baarish laayi' },
      { draft: 'Thandi baarish aayi hai\nPurani baarish laayi' }
    ]
  };
  const ids = [...Craft.aiTasksFor(mixedCtx).map(t => t.id)].sort();
  assert.deepEqual(ids, ['antara-questions', 'critique-selection', 'kaafiya-extra', 'matra-fit', 'register-swap', 'script-convert'].sort());

  // Packet preview + compact + LEVEL + [NAAM1] redaction/restore + style memory
  const pkt = Craft.buildAIPacket('critique-selection', mixedCtx, {
    id: 'pkt-1',
    level: 2,
    script: 'roman',
    redactions: 'Ravi',
    includeStyle: true,
    avoidWords: 'khidki',
    songs: mixedCtx.songs
  });
  assert.ok(pkt.packet.includes('[WORDSHIP-REQUEST id=pkt-1 task=critique-selection]'));
  assert.ok(pkt.packet.includes('LEVEL: 2'));
  assert.ok(!pkt.packet.includes('Ravi'), 'Redacted name must not appear in outgoing packet');
  assert.ok(pkt.packet.includes('[NAAM1]'));
  assert.ok(pkt.packet.includes('Writer style:'));
  assert.ok(pkt.packet.includes('avoid [khidki]'));

  const restored = Craft.restoreNames('Observation about [NAAM1] line', pkt.redactionMap);
  assert.equal(restored, 'Observation about Ravi line');

  const compactPkt = Craft.buildAIPacket('antara-questions', mixedCtx, { compact: true, level: 0 });
  assert.equal(compactPkt.packet.includes('ROLE:'), false, 'Compact mode omits ROLE instructions');

  // Template validation warns on unknown placeholder
  const goodTpl = Craft.validateTemplate('Use {selection} at {level} with {facts}');
  assert.equal(goodTpl.valid, true);
  const badTpl = Craft.validateTemplate('Use {selection} and {secret_api_key}');
  assert.equal(badTpl.valid, false);
  assert.deepEqual([...badTpl.unknown], ['secret_api_key']);

  // Authorship tracking transitions cleanly without polluting snapshot basics
  const s = Model.make({ draft: 'First line' });
  Model.markLineSource(s, 'AI suggested line here', 'ai-suggested');
  s.draft = 'First line\nAI suggested line here';
  Model.syncLineSources(s, s.draft);
  assert.equal(s.lineSources[0].source, 'ai-suggested');
  s.draft = 'First line\nAI suggested line rewritten by writer';
  Model.syncLineSources(s, s.draft);
  assert.equal(s.lineSources[0].source, 'user-edited');
});

test('P6: Mera kosh import dedupe, own-songs rhymes, and radif vs kaafiya separation (Section 9 scores intact)', () => {
  // 1. Parse CSV (word,deva,meaning,register), plain lines, and JSON with deduplication by Model.key
  const csvInput = 'word,deva,meaning,register\nsafarnama,सफ़रनामा,lambi yatra,Adabi\nSafarNama,,duplicate casing ignored,Bolchaal\nkasak,mann ki meethi chot,Bolchaal\nbahaar';
  const importedCsv = Craft.parseKoshImport(csvInput);
  assert.equal(importedCsv.length, 3, 'Duplicate key SafarNama must dedupe cleanly');
  assert.equal(importedCsv[0].deva, 'सफ़रनामा');
  assert.equal(importedCsv[1].meaning, 'mann ki meethi chot');

  const jsonInput = JSON.stringify([{ word: 'noor', deva: 'नूर', meaning: 'roshni' }, { word: 'Noor', meaning: 'dup' }, 'subah']);
  const importedJson = Craft.parseKoshImport(jsonInput);
  assert.equal(importedJson.length, 2);

  // 2. Own saved songs contribute line-ending rhymes flagged fromSongs: true
  const customSongs = [
    { draft: 'Khidki par koi fariyaad thi\nDil mein teri hi barsaat thi' },
    { draft: 'Kamre mein azaadi ka jashn tha\nSab kuchh khula par udaas man tha' }
  ];
  const rhymeList = Craft.rhymes('yaad', [], customSongs);
  const fromSongHit = rhymeList.find(r => r.fromSongs && Model.key(r.word) === 'fariyaad');
  assert.ok(fromSongHit, 'Saved song ending word should appear with fromSongs flag');

  // 3. Radif detection strips shared trailing radif without mutating Prosody scores
  const radifCmp = Craft.compareRhyme('Teri adhoori yaad hai', 'Dil abhi aabaad hai');
  assert.equal(radifCmp.radif, 'hai');
  assert.equal(radifCmp.left, 'yaad');
  assert.equal(radifCmp.right, 'aabaad');
  assert.equal(radifCmp.score, 4);
  assert.equal(radifCmp.label, 'radif: hai · kaafiya: yaad/aabaad');

  const multiRadif = Craft.compareRhyme('Ghar ka raasta chhoot gaya hai', 'Har ek sapna toot gaya hai');
  assert.equal(multiRadif.radif, 'gaya hai');
  assert.equal(multiRadif.left, 'chhoot');
  assert.equal(multiRadif.right, 'toot');

  // Pronominal / suffix pairs keep Prosody baseline score 4 AND carry radifLike annotation
  const sapneCmp = Craft.compareRhyme('sapne', 'apne');
  assert.equal(sapneCmp.score, 4);
  assert.equal(sapneCmp.radifLike, true);
  const meraCmp = Craft.compareRhyme('mera', 'tera');
  assert.equal(meraCmp.score, 4);
  assert.equal(meraCmp.radifLike, true);
});

test('P8: Model.formatSongText snapshot formats [Mukhda]/[Antara] cleanly without internal markers, and @media print exists', () => {
  const fixtureSong = Model.make({
    title: 'Khidki Ki Baarish',
    mukhda: 'Khidki par baarish rukti nahi hai',
    draft: 'Khidki par baarish rukti nahi hai\nTeri yaad mein raat kat-ti nahi hai\n\nPurana khat aaj bhi mez par hai\nChai thandi hai par aas zinda hai',
    antaras: ['Thaka hua man phir bhi muskuraaya'],
    lineSources: [{ text: 'Purana khat aaj bhi mez par hai', source: 'ai-suggested' }],
    thought: 'Internal writer note that must not leak into txt export',
    reviews: [{ observation: 'Private critique note' }]
  });
  const exported = Model.formatSongText(fixtureSong);
  const expected = [
    'Khidki Ki Baarish',
    '=================',
    '',
    '[Mukhda]',
    'Khidki par baarish rukti nahi hai',
    'Teri yaad mein raat kat-ti nahi hai',
    '',
    '[Antara 1]',
    'Purana khat aaj bhi mez par hai',
    'Chai thandi hai par aas zinda hai',
    '',
    '[Antara 2]',
    'Thaka hua man phir bhi muskuraaya',
    ''
  ].join('\n');
  assert.equal(exported, expected);
  assert.equal(/ai-suggested|Private critique|Internal writer note/.test(exported), false, 'Internal markers and notes must never appear in clean .txt export');
  assert.ok(/@media print\s*\{/.test(html) && /id="print-sheet"/.test(html), '@media print stylesheet and #print-sheet must exist');
});

test('P7: Model.isFirstRun, Aur tools disclosure, plain glosses, and start flow gating', () => {
  assert.equal(Model.isFirstRun([]), true);
  assert.equal(Model.isFirstRun(null), true);
  assert.equal(Model.isFirstRun([Model.make({ draft: 'ek pankti' })]), false);
  assert.match(html, /Model\.isFirstRun\(saved\)\s*\?\s*'choose'\s*:\s*'write'/);
  assert.match(html, /id="nav-aur-tools"[^>]*>.*Aur tools/);
  assert.match(html, /id="rail-aur-btn"[^>]*>.*Aur tools/);
  assert.match(html, /Kaagaz — aapke saare rakhe hue geet/);
  assert.match(html, /Haalat — jis pal ya ehsaas se yeh geet nikal raha hai/);
  assert.match(html, /Ginni — chuni hui pankti par behtar sawaal dene waali rai/);
  assert.match(html, /Naav — geet ki buniyaadi bhav ya central feeling/);
});

test('P10: lint-data finds 0 hard errors, 0 Bol-chaal typos, 0 broken DATA cross-references', () => {
  const { analyzeData } = require('./lint-data.js');
  const report = analyzeData();
  assert.equal(report.totals.legacyWords, 712);
  assert.equal(report.totals.dataWords, 69);
  assert.equal(report.totals.dataHaalats, 31);
  assert.equal(report.legacyWords.registerTypos.length, 0);
  assert.equal(report.legacyWords.duplicateWordKeysCount, 0);
  assert.equal(report.legacyWords.duplicateDevaCount, 0);
  assert.equal(report.legacyWords.registerCounts.Bolchaal, 181);
  assert.equal(report.data.brokenRefs.length, 0);
  assert.equal(report.data.emptyArrays.length, 0);
  assert.equal(report.hardErrors.length, 0);
});

test('P9 & R5-R6: Shared Craft.matchRhymeWord unifies outer/inner rhyme lookup and removes dead storage writers', () => {
  assert.equal(typeof Craft.matchRhymeWord, 'function');
  const pool = ['raat', 'baat', 'saath', 'barsaat', 'khayaal'];
  const matches = Craft.matchRhymeWord('baat', pool, { rawWord: true, selfSource: 'raw', useRadif: false });
  assert.ok(matches.some(m => m.word === 'raat' && m.score === 4));
  assert.ok(matches.some(m => m.word === 'barsaat' && m.score === 4));
  assert.equal(matches.some(m => m.word === 'baat'), false, 'Self word must be skipped');

  const craftRhymes = Craft.rhymes('baat', [], []);
  assert.ok(craftRhymes.some(r => r.word === 'raat'));
  assert.match(html, /function findRhymes\(word\)\s*\{\s*const hits = Craft\.matchRhymeWord\(/);
  assert.match(html, /function tfSuggestHTML\(/, 'Feeling search tfSuggestHTML must remain intact');

  assert.equal(/\bfunction mergeSessions\b/.test(html), false, 'R5 dead mergeSessions must be removed');
  assert.equal(/\bconst saveKosh\b/.test(html), false, 'R6 dead saveKosh must be removed');
  assert.equal(/\bsaveKaagazStore\b/.test(html), false, 'R6 dead saveKaagazStore must be removed');
  assert.equal(/localStorage\.setItem\(\s*['"]wordship_(?:kaagaz|kosh)['"]/.test(html), false, 'Direct unprefixed localStorage shadow writes must not exist');
});

test('2.2: data URL aliases, repeat import and independent memo conflicts',()=>{
  const a='data:audio/webm;base64,QQ==', b='data:audio/webm;base64,Qg==';
  for(const data of [{kind:'likho',songs:[{text:'A'}]},{kind:'kaagaz',lines:[{text:'A'}]},
                      {kind:'library',format:'wordship-2',songs:[{draft:'A'}]}]){
    data.app='WORDSHIP';
    const row=(data.songs||data.lines)[0];
    row.voiceMemos=[{id:'x',audio:a},{id:'x',audio:a}];
    row.audioMemo={id:'x',dataUrl:b};
    const read=()=>Model.parseBackup(data).songs[0];
    const song=read();
    assert.deepEqual([...song.voiceMemos.map(m=>m.audio)],[a,b]);
    assert.notEqual(song.voiceMemos[0].id,song.voiceMemos[1].id);
    assert.equal(Model.importChoice(song,read()).status,'same');
    row.audioMemo=a;
    assert.equal(read().voiceMemos.length,1);
  }
});

test('2.2: all task packets enforce consent, including computed facts and custom templates',()=>{
 const ctx={songId:'here',draft:'HiddenDraft HiddenHook',mukhda:'HiddenHook',selection:'HiddenSelection HiddenSelection',
   currentLine:'HiddenLine',thought:'HiddenThought',moods:['HiddenMood'],voice:'HiddenVoice',targetMatra:3,
   songs:[{id:'here',draft:'HiddenOlder HiddenOlder'},{draft:'Ravi Ravi'}]};
 for(const task of Object.keys(Craft.SECTION5_TASKS)){
  for(const opt of [{},{compact:true},{template:'Ravi {draft} {selection} {thought} {facts} {voice} {mood}'}]){
   const opts={...opt,includeSelection:false,includeStyle:true,redactions:'Ravi',avoidWords:'Ravi',draft:ctx.draft,thought:ctx.thought};
   const packet=Craft.buildAIPacket(task,ctx,opts).packet;
   assert.doesNotMatch(packet,/hidden|ravi/i);
   const allowed=Craft.buildAIPacket(task,{...ctx,selection:'Ravi Ravi अनुमति'}, {...opts,includeSelection:true}).packet;
   assert.match(allowed,/अनुमति/);assert.doesNotMatch(allowed,/hidden|ravi/i);
   const thought=Craft.buildAIPacket(task,ctx,{...opts,includeThought:true}).packet;
   assert.match(thought,/HiddenThought/);assert.doesNotMatch(thought,/HiddenDraft|HiddenHook|HiddenSelection|HiddenLine|Ravi/i);
  }
 }
});
test('2.2: repaired replies retain raw text and reviews require matching source and identifiers',()=>{
 const req={kind:'critique-selection',id:'abc',payload:{passage:'रात बाकी है'}};
 for(const raw of ['{“quote”:“रात”,“observation”:“ठीक”,}', '१. उद्धरण: रात\n२. टिप्पणी: ठीक','{"quote":"रात","observation":"a,}"}']){
   const r=Craft.parseAIReply(raw,req);assert.equal(r.raw,raw);assert.equal(r.verified,true,raw);
 }
 for(const raw of ['{"request":"wrong","quote":"रात","observation":"ok"}','{"quote":"रात","kind":"ideas","question":"?"}',
   '{"quote":"fake","question":"?"}','{"quote":"रात","question":"?"} {"quote":"रात"}','{"quote":"रात",,}']){
   assert.equal(Craft.parseAIReply(raw,req).verified,false);
 }
});
test('2.2: offline cache revision matches shipped assets',()=>require('./revision.js'));

test('2.3: QR is local, Drive is opt-in and backup files are append-only', () => {
  const drive = fs.readFileSync(path.join(ROOT, 'drive.js'), 'utf8');
  const qr = html.slice(html.indexOf('function qrCanvas()'),html.indexOf('function deviceButton('));
  assert.match(qr,/code.addData\(publicApp/);
  assert.doesNotMatch(qr,/location|song|payload|profile|token/);
  assert.ok(html.includes("const publicApp = 'https://annuurag.github.io/wordship-app/'"));
  assert.equal(html.includes('accounts.google.com/gsi/client'),false);
  assert.match(drive,/https:\/\/www.googleapis.com\/auth\/drive\.file'/);
  assert.doesNotMatch(drive,/localStorage|sessionStorage|client_secret|method:\s*['"](DELETE|PATCH)/);
  assert.match(drive,/sha256Checksum!==sha/);
  assert.ok(html.includes('autoMode=false'));
  assert.match(drive,/controller.abort\(\)/);
});

test('2.4: empty, one-line, two-line and AI-off rules apply across task entry points',()=>{
  const ids=(draft,off=false)=>Array.from(Craft.availableTasks({draft,selection:draft,mukhda:draft,localRhymesCount:5},off),t=>t.id);
  assert.deepEqual(ids(''),['seed-song']);
  assert.deepEqual(ids('Raat\n  '),['seed-song','register-swap']);
  assert.deepEqual(ids('Raat\nDin'),['critique-selection','seed-song','register-swap','antara-questions']);
  assert.deepEqual(ids('Raat\nDin',true),[]);
  assert(!Craft.availableTasks({draft:'Raat\nDin',mukhda:'Raat',antaras:['Din']}).some(t=>t.id==='antara-questions'));
});

test('2.4: seed packets have stable IDs, privacy and full schema at four levels in three modes',()=>{
  const seeds='aas-paas, kaanse ka rang, toota hua patta, kaala badal, roshni ki baat';
  const ctx={draft:'PrivateDraft',thought:'PrivateThought',selection:'Secret',songId:'here'};
  const make=opts=>Craft.buildAIPacket('seed-song',ctx,{id:'my-id',seeds,...opts});
  for(let level=0;level<4;level++)for(const mode of [{},{compact:true},{template:'{requestId} {kind} {seeds}\n{draft}\n{thought}\n{style}'}]){
    const {packet,seeds:parts}=make({level,...mode});
    assert.deepEqual(Array.from(parts,s=>s.text),seeds.split(', '));
    assert.match(packet,/id=my-id task=seed-song/);
    assert(packet.includes('LEVEL: '+level)&&packet.includes(Craft.seedLevels[level]));
    assert.doesNotMatch(packet,/Private|Secret|\{draft\}|\{thought\}|\{style\}|<id>/);
    const schema=JSON.parse(packet.split('Fill this structure: ')[1].split('\n')[0]);
    assert.equal(schema.request,'my-id');assert.equal(schema.kind,'seed-song');
    assert.equal(schema.ideas.length,level===3?2:3);
  }
  for(const template of ['','{draft}','{seeds} {kind}','{requestId} {kind} {seeds} {oops}']) assert(make({template}).error);
  assert(make({seeds:' , \n '}).error);
  const one=make({seeds:'बारिश, बारिश, रीत',includeDraft:true,includeThought:true});
  assert.equal(one.script,'deva');assert.equal(one.seeds.length,3);
  assert.match(one.packet,/PrivateDraft/);assert.match(one.packet,/PrivateThought/);
  const masked=make({seeds:'[NAAM1], Ravi',redactions:'Ravi',direction:'Ravi',hook:'Ravi',includeStyle:true,avoidWords:'Ravi'});
  assert.doesNotMatch(masked.packet,/Ravi/);
  assert.match(masked.packet,/\[NAAM2\]/);
  assert.equal(Craft.restoreNames('[NAAM1] [NAAM2]',masked.redactionMap),'[NAAM1] Ravi');
  const match=Craft.seedMatches([{text:'raat'},{text:'raat'},{text:'aas-paas'},{text:'कांसे का रंग'}],['baraat Raat! Aas-paas','कांसे   का रंग।']);
  assert.deepEqual(Array.from(match,x=>x.matched),[true,false,true,true]);
});

test('2.4: replies require identity, level-specific fields and complete lines',()=>{
  const text='क'.repeat(320);
  for(let level=0;level<=3;level++){
    const req={id:'r',kind:'seed-song',payload:{level}};
    const ideas=level===3?['Mukhda','Antara'].map(direction=>({direction,fragment:text+'\nb\nc\nd'})):
      [0,1,2].map(i=>({[['question','direction','fragment'][level]]:text+i}));
    const raw={request:req.id,kind:req.kind,ideas};
    const read=data=>Craft.parseAIReply(JSON.stringify(data),req);
    assert(read(raw).verified);
    assert(JSON.stringify(read(raw).ideas).includes(text));
    for(const bad of [{request:'other'},{kind:'review'},{request:undefined},{kind:undefined},{ideas:ideas.slice(1)},{ideas:[{},...ideas.slice(1)]}])
      assert.equal(read({...raw,...bad}).verified,false);
    if(level===3)assert(!read({...raw,ideas:[ideas[0],{direction:'Antara',fragment:'a\nb\nc\n '}]}).verified);
  }
  const old=Craft.readSeed({payload:{seeds:['raat'],language:'Devanagari',packet:'P',versionId:'v'},level:0});
  assert.equal(old.language,'deva');assert.equal(old.payload.level,0);assert.equal(old.packet,'P');
  assert.equal(old.payload.seeds[0].text,'raat');assert.equal(old.versionId,'v');
  const s=Model.make({draft:text+'\n'+text});
  Model.markLineSource(s,text,'ai-suggested',1);
  assert.equal(Model.make(s).lineSources[0].text,text);
  Model.syncLineSources(s,text,s.draft);assert.equal(s.lineSources.length,0);
});

test('2.4: private maps never leave the device or cause spurious recovery copies',()=>{
  const original=Model.make({draft:'my draft',reviewRequests:[{id:'r',kind:'seed-song',redactionMap:[{name:'Secret'}],
    payload:{seeds:[{text:'rain'}],level:0,redactMap:{token:'Secret'}}}]});
  const backup=Model.bundle([original]);
  assert(!JSON.stringify(backup).includes('Secret'));
  assert(JSON.stringify(original).includes('Secret'));
  const incoming=Model.parseBackup(backup).songs[0];
  assert.equal(Model.importChoice(original,incoming).status,'same');
  incoming.reviewRequests[0].rawReply='different';
  const decision=Model.importChoice(original,incoming);
  assert.equal(decision.status,'conflict');
  incoming.reviewRequests[0].redactionMap=[{name:'Secret'}];
  assert.equal(Model.importChoice(original,incoming).song.id,decision.song.id);
});
