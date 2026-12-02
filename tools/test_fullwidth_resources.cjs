const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const handlers = {};
let available = new Set();
const requests = [];
class Image {
  constructor() { this.listeners = {}; this._src = ''; }
  addEventListener(type, cb) { (this.listeners[type] ||= new Set()).add(cb); }
  removeEventListener(type, cb) { this.listeners[type]?.delete(cb); }
  get src() { return this._src; }
  set src(value) {
    this._src = new URL(value, document.baseURI).href;
    const url = this._src;
    requests.push(url);
    queueMicrotask(() => {
      const type = available.has(url) ? 'load' : 'error';
      const event = { target: this, stopped: false, stopImmediatePropagation() { this.stopped = true; } };
      for (const cb of handlers[type] || []) { cb(event); if (event.stopped) return; }
      for (const cb of this.listeners[type] || []) cb(event);
    });
  }
}
const document = { baseURI: 'https://erasmdif.github.io/historical_GIS_unione/',
  addEventListener(type, cb) { (handlers[type] ||= []).push(cb); } };
const context = { window: {}, document, HTMLImageElement: Image, URL, URLSearchParams,
  setTimeout, clearTimeout, AbortController, console };
vm.createContext(context);
const root = path.resolve(__dirname, '..');
vm.runInContext(fs.readFileSync(path.join(root, 'static/js/common/fullwidth-resources.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'static/js/common/maps-data.js'), 'utf8'), context);
const R = context.window.FullWidthResources;
(async () => {
  const pair = R.paths('images/maps/full_width/TAVOLA N. 1.jpg');
  assert.equal(pair.remote, R.baseURL + 'TAVOLA%20N.%201.jpg');
  assert.equal(R.primary('images/maps/preview/GM_9.webp'), 'images/maps/preview/GM_9.webp');
  assert.equal(R.primary('https://example.org/map.jpg'), 'https://example.org/map.jpg');
  available = new Set([pair.remote]);
  await R.load(new Image(), pair.local);
  assert.equal(requests.at(-1), pair.remote);
  const backup = R.paths('images/maps/full_width/GM_9.jpg');
  available = new Set([backup.local]);
  const start = requests.length;
  await R.load(new Image(), backup.local);
  assert.deepEqual(requests.slice(start), [backup.remote, backup.local]);
  assert.equal(R.primary(backup.local), backup.local);
  available = new Set();
  await assert.rejects(R.load(new Image(), 'images/maps/full_width/missing.jpg'));
  const U = context.window.MapsDataUtils;
  assert.equal(U.resolveFullImagePath({sigla: 'VG_54'}), R.baseURL + 'VG_54.jpg');
  assert.equal(U.resolveFullImagePath({allegato: 'maps/full_width/GM_10.jpg'}), R.baseURL + 'GM_10.jpg');
  assert.equal(U.resolveFullImagePath({allegato: 'https://example.org/map.jpg'}), 'https://example.org/map.jpg');
  assert.ok(U.detailUrl({fid:'1',sigla:'GM_10'}).includes('path=images'));
  console.log('PASS: external source, spaces, local fallback, final error, CSV paths, unrelated resources.');
})().catch(error => { console.error(error); process.exitCode = 1; });
