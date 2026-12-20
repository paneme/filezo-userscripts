// ==UserScript==
// @name         Send image to Filezo
// @namespace    https://www.filezo.org/
// @version      0.1.0
// @description  Right-click any image and send it to Filezo's homepage to process locally in your browser.
// @author       Filezo
// @homepageURL  https://www.filezo.org/
// @supportURL   https://github.com/paneme/filezo-userscripts/issues
// @downloadURL  https://raw.githubusercontent.com/paneme/filezo-userscripts/main/send-image-to-filezo.user.js
// @updateURL    https://raw.githubusercontent.com/paneme/filezo-userscripts/main/send-image-to-filezo.user.js
// @match        *://*/*
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_openInTab
// @connect      *
// @run-at       document-start
// @noframes
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  const FILEZO_HOME = 'https://www.filezo.org/';
  const FILEZO_HOSTS = new Set(['www.filezo.org', 'filezo.org']);
  const PENDING_KEY = 'filezo.pendingImage.v1';
  const PENDING_TTL_MS = 2 * 60 * 1000;
  const HOME_INPUT_SELECTOR = '[data-home-upload-input]';

  const isFilezoHost = FILEZO_HOSTS.has(location.hostname);
  const isFilezoHome =
    isFilezoHost && (location.pathname === '/' || location.pathname === '/index.html');

  function toast(message, isError) {
    if (!document.body && !document.documentElement) return;
    const existing = document.getElementById('filezo-userscript-toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'filezo-userscript-toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    el.style.cssText = [
      'position:fixed',
      'left:50%',
      'bottom:24px',
      'transform:translateX(-50%)',
      'z-index:2147483647',
      'max-width:min(92vw,420px)',
      'padding:10px 14px',
      'border-radius:10px',
      'background:#161a17',
      'color:#ffffff',
      'font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif',
      'box-shadow:0 8px 30px rgba(0,0,0,.25)',
      'text-align:center',
      'pointer-events:none',
    ].join(';');
    (document.body || document.documentElement).appendChild(el);
    setTimeout(() => el.remove(), isError ? 5000 : 2600);
  }

  function asImage(node) {
    if (!node) return null;
    if (node.tagName === 'IMG') return node;
    if (typeof node.closest === 'function') {
      const img = node.closest('img');
      if (img) return img;
    }
    return null;
  }

  function resolveImage(event) {
    const direct = asImage(event.target);
    if (direct) return direct;
    if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      const stack = document.elementsFromPoint
        ? document.elementsFromPoint(event.clientX, event.clientY)
        : [];
      for (const node of stack) {
        if (node && node.tagName === 'IMG') return node;
      }
    }
    return null;
  }

  function absoluteUrl(raw) {
    if (!raw) return '';
    try {
      return new URL(raw, location.href).href;
    } catch {
      return raw;
    }
  }

  function guessName(url, mime) {
    let name = '';
    try {
      const u = new URL(url, location.href);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        const seg = u.pathname.split('/').filter(Boolean).pop() || '';
        name = decodeURIComponent(seg);
      }
    } catch {
      /* ignore */
    }
    name = (name || '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .trim()
      .slice(0, 120);
    if (!name) name = 'image';
    if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
      const ext =
        {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'image/gif': 'gif',
          'image/bmp': 'bmp',
          'image/avif': 'avif',
          'image/svg+xml': 'svg',
        }[mime] || 'jpg';
      name += `.${ext}`;
    }
    return name;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Could not read image'));
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(dataUrl) {
    return fetch(dataUrl).then((res) => res.blob());
  }

  function gmFetchImage(url) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        timeout: 30000,
        onload(res) {
          if (
            res.status >= 200 &&
            res.status < 300 &&
            res.response &&
            res.response.size > 0
          ) {
            resolve({ blob: res.response, headers: res.responseHeaders || '' });
          } else {
            reject(new Error(`HTTP ${res.status}`));
          }
        },
        onerror() {
          reject(new Error('Network error'));
        },
        ontimeout() {
          reject(new Error('Request timed out'));
        },
        onabort() {
          reject(new Error('Request aborted'));
        },
      });
    });
  }

  function headerMime(headers) {
    const match = /^content-type:\s*([^\r\n;]+)/im.exec(headers || '');
    return match ? match[1].trim().toLowerCase() : '';
  }

  /* ---------------------------------------------------------------------- */
  /* Source page: right-click an image, then use "Send image to Filezo"     */
  /* ---------------------------------------------------------------------- */

  let lastImage = null;

  function rememberImage(event) {
    const img = resolveImage(event);
    if (!img) {
      lastImage = null;
      return;
    }
    const raw = img.currentSrc || img.src || img.getAttribute('data-src') || '';
    const url = absoluteUrl(raw);
    if (!url) {
      lastImage = null;
      return;
    }
    lastImage = {
      url,
      alt: img.alt || '',
      pageUrl: location.href,
      pageTitle: document.title || '',
    };
  }

  async function sendImageToFilezo() {
    const image = lastImage;
    if (!image || !image.url) {
      toast('Right-click an image first, then choose "Send image to Filezo".', true);
      return;
    }
    const pending = {
      v: 1,
      url: image.url,
      name: guessName(image.url, ''),
      pageUrl: image.pageUrl,
      ts: Date.now(),
    };
    try {
      if (image.url.startsWith('data:')) {
        const mimeMatch = /^data:([^;,]+)/i.exec(image.url);
        pending.mime = mimeMatch ? mimeMatch[1].toLowerCase() : '';
        pending.name = guessName('', pending.mime);
        pending.dataUrl = image.url;
      } else if (image.url.startsWith('blob:')) {
        const blob = await fetch(image.url).then((res) => res.blob());
        if (!blob.size) throw new Error('Empty image');
        pending.mime = blob.type || '';
        pending.name = guessName('', pending.mime);
        pending.dataUrl = await blobToDataUrl(blob);
      }
      await Promise.resolve(GM_setValue(PENDING_KEY, pending));
      toast('Opening Filezo…');
      GM_openInTab(`${FILEZO_HOME}?from=filezo-userscript`, {
        active: true,
        insert: true,
      });
    } catch {
      toast('Could not read this image. Try saving it and uploading it on Filezo.', true);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Filezo homepage: receive the image and fill the homepage upload box    */
  /* ---------------------------------------------------------------------- */

  function readPending() {
    return Promise.resolve(GM_getValue(PENDING_KEY)).then((value) => {
      if (!value || value.v !== 1 || !value.ts) return null;
      if (Date.now() - value.ts > PENDING_TTL_MS) return null;
      if (!value.dataUrl && !value.url) return null;
      return value;
    });
  }

  async function buildFile(pending) {
    if (pending.dataUrl) {
      const blob = await dataUrlToBlob(pending.dataUrl);
      const mime = pending.mime || blob.type || 'image/png';
      return new File([blob], pending.name || guessName('', mime), { type: mime });
    }
    const { blob, headers } = await gmFetchImage(pending.url);
    const mime =
      (blob.type && blob.type !== 'application/octet-stream' ? blob.type : headerMime(headers)) ||
      'image/png';
    return new File([blob], pending.name || guessName(pending.url, mime), { type: mime });
  }

  function waitForHomeInput(timeoutMs) {
    return new Promise((resolve) => {
      const find = () => document.querySelector(HOME_INPUT_SELECTOR);
      const existing = find();
      if (existing) {
        resolve(existing);
        return;
      }
      let done = false;
      const finish = (el) => {
        if (done) return;
        done = true;
        observer.disconnect();
        resolve(el);
      };
      const observer = new MutationObserver(() => {
        const el = find();
        if (el) finish(el);
      });
      observer.observe(document.documentElement || document, {
        childList: true,
        subtree: true,
      });
      setTimeout(() => finish(find()), timeoutMs);
    });
  }

  function whenLoaded() {
    return new Promise((resolve) => {
      if (document.readyState === 'complete') {
        resolve();
        return;
      }
      window.addEventListener('load', () => resolve(), { once: true });
    });
  }

  async function injectIntoHome(file) {
    const input = await waitForHomeInput(15000);
    if (!input) throw new Error('Home upload input not found');
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const root = input.closest('[data-home-upload]');
    if (root && typeof root.scrollIntoView === 'function') {
      try {
        root.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        /* ignore */
      }
    }
    toast('Image sent to Filezo — choose a tool to continue.');
  }

  async function receiveOnHome() {
    const pending = await readPending();
    if (!pending) return;
    try {
      await Promise.resolve(GM_deleteValue(PENDING_KEY));
    } catch {
      /* ignore */
    }
    await whenLoaded();
    // Let the homepage upload script attach its change listener.
    await new Promise((resolve) => setTimeout(resolve, 120));
    try {
      const file = await buildFile(pending);
      await injectIntoHome(file);
    } catch {
      toast('Could not load that image into Filezo. Try saving it and uploading it manually.', true);
    }
  }

  if (isFilezoHome) {
    receiveOnHome();
  } else if (!isFilezoHost) {
    window.addEventListener(
      'mousedown',
      (event) => {
        if (event.button === 2) rememberImage(event);
      },
      true
    );
    window.addEventListener('contextmenu', rememberImage, true);
    GM_registerMenuCommand('Send image to Filezo', sendImageToFilezo);
  }
})();
