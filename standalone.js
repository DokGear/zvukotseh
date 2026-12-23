/* Окремий застосунок «Звукоцех» для телефона.
   Дає app.js те саме, що на сторінці дає Claude (сховище, користувач, файли),
   тільки все лежить у памʼяті цього телефона й працює без інтернету.
   window.ZvukNative — міст до телефона: на Android це MainActivity.java, на iPhone — web.js. */
(() => {
'use strict';
const N = window.ZvukNative || null;
const parse = s => { try { const o = JSON.parse(s); return o && o.docs ? o : null; } catch { return null; } };
const saved = N ? parse(N.load()) || parse(N.loadPrevious()) : parse(localStorage.getItem('zvuk.db'));
const store = new Map(Object.entries(saved ? saved.docs : window.ZVUK_SEED || {}));

/* --- запис у памʼять телефона: за мить після зміни і обовʼязково, коли застосунок згортають --- */
let timer = 0;
const later = (ms = 200) => { clearTimeout(timer); timer = setTimeout(flush, ms); };
function flush() {
  if (!timer) return;
  clearTimeout(timer); timer = 0;
  const s = JSON.stringify({v: 1, at: Date.now(), docs: Object.fromEntries(store)});
  if (!N) return localStorage.setItem('zvuk.db', s);
  if (!N.save(s)) { later(5000); window.ZVUK.failed?.(); }
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) setTimeout(flush, 0); });   // спершу app.js дописує нотатки

/* --- сховище з підписками --- */
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { const o = {...a}; for (const k in b) o[k] = isObj(b[k]) && isObj(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
const clone = o => JSON.parse(JSON.stringify(o));
const oops = code => Object.assign(new Error(code), {code});
const meta = {fromCache: false, hasPendingWrites: false};
const last = p => p.slice(p.lastIndexOf('/') + 1);
const snap = (id, d) => ({id, exists: d !== undefined, data: () => d, metadata: meta});
const subs = new Set();
const changed = () => { later(); subs.forEach(f => f()); };
const doc = path => ({
  id: last(path), path,
  get: async () => snap(last(path), store.get(path)),
  set: async d => { if (!isObj(d)) throw oops('invalid_argument'); store.set(path, clone(d)); changed(); },
  update: async d => { if (!store.has(path)) throw oops('invalid_argument'); store.set(path, merge(store.get(path), clone(d))); changed(); },
  delete: async () => { store.delete(path); changed(); },
  onSnapshot(next) {
    let was = NaN;
    const f = () => { const d = store.get(path); if (d !== was) { was = d; next(snap(last(path), d)); } };
    subs.add(f); setTimeout(f, 0); return () => subs.delete(f);
  },
});
const collection = (path, filters = []) => {
  const pre = path + '/';
  const run = () => {
    const r = [];
    for (const [k, d] of store) if (k.startsWith(pre) && !k.includes('/', pre.length) && filters.every(([f, v]) => d[f] === v)) r.push([k.slice(pre.length), d]);
    return r.sort((a, b) => a[0] < b[0] ? -1 : 1);
  };
  const pack = r => ({docs: r.map(([id, d]) => snap(id, d)), size: r.length, empty: !r.length, metadata: meta});
  return {
    path, doc: id => doc(pre + id), get: async () => pack(run()),
    where: (f, op, v) => { if (op !== '==') throw oops('invalid_argument'); return collection(path, [...filters, [f, v]]); },
    onSnapshot(next) {
      let was = null;
      const f = () => { const r = run(); if (!was || r.length !== was.length || r.some(([id, d], i) => id !== was[i][0] || d !== was[i][1])) { was = r; next(pack(r)); } };
      subs.add(f); setTimeout(f, 0); return () => subs.delete(f);
    },
  };
};

/* --- фото й PDF: окремими файлами поруч із записами. Передаємо частинами, щоб не забити памʼять --- */
const PART = 3 * 256 * 1024;                                          // кратне трьом: частини base64 складаються без шва
const base64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(b); });
const kind = async b => {                                             // за вмістом: назва й тип з галереї бувають порожні
  const s = String.fromCharCode(...new Uint8Array(await b.slice(0, 12).arrayBuffer()));
  return s.startsWith('\xff\xd8') ? 'image/jpeg' : s.startsWith('\x89PNG') ? 'image/png' : s.startsWith('GIF8') ? 'image/gif'
    : s.startsWith('RIFF') && s.endsWith('WEBP') ? 'image/webp' : s.startsWith('%PDF') ? 'application/pdf' : '';
};
const assets = {
  async upload(blob) {
    if (blob.size > 32 * 1024 * 1024) throw oops('too_large');
    if (!N) throw oops('upstream_error');
    blob = new Blob([await blob.arrayBuffer()]);                      // читаємо один раз: файл із хмари вдруге може не відкритися
    let type = await kind(blob);
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    if (N.putBlob) { if (!await N.putBlob(id, blob)) throw oops('quota_or_state'); }                    // web.js бере файл цілим
    else for (let i = 0; i === 0 || i < blob.size; i += PART) {
      if (!N.putFile(id, await base64(blob.slice(i, i + PART)), i === 0, i + PART >= blob.size)) throw oops('quota_or_state');
    }
    if (!type) { if (!await N.toJpeg(id)) throw oops('unsupported_type'); type = 'image/jpeg'; }               // HEIC з айфона та інші знімки, яких екран не покаже
    return {id, url: '/_blob/' + id, contentType: type, sizeBytes: blob.size};
  },
};

const user = {id: async () => 'me', isOwner: async () => true, canEdit: async () => true, can: async () => true};
window.claude = {use: async n => ({db: {doc, collection: p => collection(p)}, user, assets})[n] || null};
window.ZVUK = {
  version: N ? N.version() : 'у браузері',
  native: N && {
    awake: on => N.awake(!!on),
    share: text => N.share(String(text)),
    picture: (b64, name) => N.putBlob ? N.picture(String(b64), String(name)) : N.picture(String(b64)),
    backup: name => { later(); flush(); N.backup(String(name)); },
    restore: () => { flush(); N.restore(); },
  },
};
})();
