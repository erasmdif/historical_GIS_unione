/* Full-width originals: external public repository first, local files second. */
(function () {
  'use strict';
  const BASE = 'https://raw.githubusercontent.com/erasmdif/terre_unione_fullw/main/';
  const LOCAL = 'images/maps/full_width/';
  const selected = new Map();

  function paths(value) {
    if (!value) return null;
    let url;
    try { url = new URL(String(value), document.baseURI); } catch (_) { return null; }
    let file;
    if (url.href.startsWith(BASE)) file = url.pathname.slice(new URL(BASE).pathname.length);
    else {
      const localRoot = new URL(LOCAL, document.baseURI);
      if (url.origin !== localRoot.origin || !url.pathname.startsWith(localRoot.pathname)) return null;
      file = url.pathname.slice(localRoot.pathname.length);
    }
    if (!file || file.includes('..')) return null;
    // URL.pathname is already escaped: do not encode '%' a second time.
    return { remote: BASE + file, local: new URL(LOCAL + file, document.baseURI).href };
  }
  function primary(value) {
    const pair = paths(value);
    return pair ? (selected.get(pair.remote) || pair.remote) : value;
  }
  function load(image, value) {
    const pair = paths(value);
    const candidates = pair ? [...new Set([primary(value), pair.local])] : [value];
    return new Promise((resolve, reject) => {
      let index = 0;
      function cleanup() { image.removeEventListener('load', done); image.removeEventListener('error', failed); }
      function done() {
        cleanup();
        if (pair) selected.set(pair.remote, image.src);
        resolve(image);
      }
      function failed() {
        if (pair && image.src === pair.local) index = candidates.length;
        if (++index < candidates.length) image.src = candidates[index];
        else { cleanup(); reject(new Error('Immagine non disponibile: ' + value)); }
      }
      image.addEventListener('load', done);
      image.addEventListener('error', failed);
      image.src = candidates[index];
    });
  }

  // Capture before existing placeholder/error handlers. The intermediate failure
  // must not mark the viewer as failed while the local backup is loading.
  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;
    const pair = paths(image.src);
    if (!pair || image.src !== pair.remote) return;
    event.stopImmediatePropagation();
    image.src = pair.local;
  }, true);
  document.addEventListener('load', event => {
    if (!(event.target instanceof HTMLImageElement)) return;
    const pair = paths(event.target.src);
    if (pair) selected.set(pair.remote, event.target.src);
  }, true);

  // Direct links cannot receive an <img> error. Probe headers (not the whole
  // 40 MB image) before opening the original, preserving the user's click.
  document.addEventListener('click', async event => {
    const link = event.target.closest?.('a[href]');
    const pair = link && paths(link.href);
    if (!pair || event.defaultPrevented || link.hasAttribute('download')) return;
    event.preventDefault();
    const newTab = link.target === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey;
    const tab = newTab ? window.open('about:blank', '_blank') : null;
    if (tab) tab.opener = null;
    let url = selected.get(pair.remote);
    if (!url) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(pair.remote, { method: 'HEAD', signal: controller.signal });
        url = response.ok ? pair.remote : pair.local;
      } catch (_) { url = pair.local; }
      finally { clearTimeout(timer); }
      // Do not cache a failed network probe: the next click can retry remotely.
    }
    if (tab) tab.location.href = url;
    else window.location.assign(url);
  });
  window.FullWidthResources = { baseURL: BASE, paths, primary, load };
})();
