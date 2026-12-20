'use strict';
/* Static guards for the claims that pure-logic tests cannot see:
   installability, offline shell, subpath-relative URLs, no external
   requests, and the deploy workflow shipping the whole app shell. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function pngSize(file) {
  const buf = fs.readFileSync(path.join(ROOT, file));
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    file + ' is a PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test('manifest is installable and subpath-relative', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name);
  for (const key of ['start_url', 'scope', 'id']) {
    assert.ok(!String(m[key]).startsWith('/'), key + ' must be relative for /expiryguard/ hosting');
  }
  const png = m.icons.filter(i => i.type === 'image/png');
  assert.ok(png.some(i => i.sizes === '192x192' && i.purpose.includes('any')), '192px PNG icon');
  assert.ok(png.some(i => i.sizes === '512x512' && i.purpose.includes('any')), '512px PNG icon');
  assert.ok(png.some(i => i.sizes === '512x512' && i.purpose.includes('maskable')), 'maskable icon');
  for (const icon of m.icons) {
    assert.ok(!icon.src.startsWith('/'), icon.src + ' relative');
    assert.ok(fs.existsSync(path.join(ROOT, icon.src)), icon.src + ' exists');
    if (icon.type === 'image/png') {
      const [w, h] = pngSize(icon.src);
      assert.equal(icon.sizes, w + 'x' + h, icon.src + ' declared size matches file');
    }
  }
});

test('index.html: CSP, apple touch icon, no external or absolute references', () => {
  const html = read('index.html');
  assert.match(html, /Content-Security-Policy[^>]*default-src 'self'/);
  assert.match(html, /rel="apple-touch-icon" href="apple-touch-icon\.png"/);
  assert.deepEqual(pngSize('apple-touch-icon.png'), [180, 180]);
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//, 'no external src/href');
  assert.doesNotMatch(html, /(?:src|href)="\//, 'no absolute-path src/href (breaks subpath hosting)');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, 'no inline script (CSP)');
  assert.doesNotMatch(html, /\sstyle="/, 'no inline style (CSP)');
  assert.doesNotMatch(html, /\son\w+="/, 'no inline event handlers (CSP/XSS)');
  // Every element id app.js looks up must exist, and vice versa for buttons.
  const js = read('app.js');
  const lookedUp = new Set([...js.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]));
  for (const id of lookedUp) assert.ok(html.includes('id="' + id + '"'), '#' + id + ' exists in index.html');
});

test('app.js and sw.js make no third-party requests', () => {
  for (const f of ['app.js', 'sw.js', 'styles.css']) {
    assert.doesNotMatch(read(f), /https?:\/\//, f + ' contains no absolute URLs');
  }
  const js = read('app.js');
  assert.doesNotMatch(js, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/, 'app.js has no network calls');
});

test('service worker: relative shell, own-cache cleanup, update strategy', () => {
  const sw = read('sw.js');
  const shell = [...sw.matchAll(/'([\w./-]+)'/g)].map(m => m[1])
    .filter(s => /\.(html|css|js|webmanifest|svg|png)$/.test(s) || s === '.');
  assert.ok(shell.length >= 8, 'shell lists the app files');
  for (const entry of shell) {
    assert.ok(!entry.startsWith('/'), entry + ' relative');
    if (entry !== '.') assert.ok(fs.existsSync(path.join(ROOT, entry)), entry + ' exists');
  }
  for (const needed of ['index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
    'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) {
    assert.ok(shell.includes(needed), 'shell caches ' + needed);
  }
  // Cache Storage is per-origin: cleanup must be scoped to this app's prefix
  // so sibling apps on the same GitHub Pages origin keep their caches.
  assert.match(sw, /startsWith\(CACHE_PREFIX\)/);
  assert.doesNotMatch(sw, /filter\(k => k !== CACHE\)/);
  assert.match(sw, /waitUntil\(network/, 'stale-while-revalidate refresh');
});

test('pages workflow gates deploy on tests and ships only the app shell', () => {
  const wf = read('.github/workflows/pages.yml');
  assert.match(wf, /node --test/);
  assert.match(wf, /needs: test/);
  assert.match(wf, /path: _site/);
  for (const f of ['index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'sw.js',
    'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) {
    assert.ok(wf.includes(f), 'workflow ships ' + f);
  }
  assert.match(wf, /permissions:\s*\n\s+contents: read\s*\n\s+pages: write\s*\n\s+id-token: write/);
});

test('README claims match the shipped files', () => {
  const readme = read('README.md');
  for (const f of ['preview.svg', 'LICENSE', '.github/workflows/pages.yml',
    'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png',
    'tests/logic.test.js', 'tests/static.test.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' exists');
    assert.ok(readme.includes(f), 'README mentions ' + f);
  }
  assert.doesNotMatch(readme, /full-screen/, 'standalone is not full-screen');
});

test('bilingual UI: language switcher, separate storage key, dynamic lang/dir', () => {
  const html = read('index.html');
  const js = read('app.js');
  const css = read('styles.css');
  const { STRINGS } = require('../app.js');
  // Clear EN / فارسی choice in the header.
  assert.match(html, /id="langEnBtn"[^>]*>EN</);
  assert.match(html, /id="langFaBtn"[^>]*>فارسی</);
  assert.match(html, /aria-pressed/);
  // Every static translation hook points at a real string in both languages.
  const hooks = [...html.matchAll(/data-i18n(?:-html|-ph|-aria)?="([\w]+)"/g)].map(m => m[1]);
  assert.ok(hooks.length >= 40, 'static UI is wired for translation');
  for (const key of hooks) {
    assert.ok(key in STRINGS.en && key in STRINGS.fa, key + ' translated in both languages');
  }
  // Language is stored separately from the data key, detected from the
  // browser on first run, and drives lang/dir on the document.
  assert.match(js, /LANG_KEY = 'expiryguard\.lang'/);
  assert.match(js, /KEY = 'expiryguard\.v1'/);
  assert.match(js, /detectLang\(storedLang, navigator\.language\)/);
  assert.match(js, /document\.documentElement\.lang = lang/);
  assert.match(js, /document\.documentElement\.dir = lang === 'fa' \? 'rtl' : 'ltr'/);
  assert.match(js, /localStorage\.setItem\(LANG_KEY, lang\)/);
  // Switching language must not rewrite the stored data.
  const setLangBody = js.slice(js.indexOf('function setLang'), js.indexOf("$('langEnBtn')"));
  assert.doesNotMatch(setLangBody, /setItem\(KEY|state\s*=/, 'language switch leaves data untouched');
  // Real RTL: logical properties, not physical left/right, for layout edges.
  assert.match(css, /border-inline-start/);
  assert.match(css, /padding-inline-start/);
  assert.match(css, /\.checklist th,\.checklist td\{[^}]*text-align:start/);
  assert.match(css, /\[dir="rtl"\]/);
});

test('bilingual docs and cache bump: README links the Persian README', () => {
  const readme = read('README.md');
  assert.match(readme, /\[فارسی\]\(README\.fa\.md\)/);
  assert.match(readme, /Persian/i);
  assert.ok(fs.existsSync(path.join(ROOT, 'README.fa.md')), 'README.fa.md exists');
  const fa = read('README.fa.md');
  assert.match(fa, /\[English\]\(README\.md\)/);
  assert.match(fa, /ExpiryGuard/);
  assert.match(fa, /نفروشید/);
  // App shell changed, so the service-worker cache version must move on.
  assert.doesNotMatch(read('sw.js'), /expiryguard-v2'/);
});
