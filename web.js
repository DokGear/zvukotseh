/* Звукоцех для iPhone. Відкривається зі Safari, живе на початковому екрані, працює без інтернету.
   Тут те, що на Android робить MainActivity.java: памʼять телефона, фото, копія, «Поширити», екран, що не гасне.
   Далі йдуть ті самі standalone.js і app.js, що й в Android. */
(() => {
'use strict';
const VERSION = '1.3', KEY = 'zvuk.db', FILE = /^[0-9a-f]{32}$/;
const app = document.getElementById('app'), root = document.documentElement;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia('(display-mode:standalone)').matches;
const say = m => window.ZVUK?.say ? window.ZVUK.say(m) : status(m);
const status = m => { const p = app.querySelector('.st'); if (p) p.textContent = m; };

/* ---------------- памʼять телефона ----------------
   Записи лежать у базі телефона (kv → db) і, поки влазять, ще й у localStorage: він встигає записати навіть тоді, коли застосунок уже закривають.
   Файли (files) лежать під своїм номером; на екран їх віддає sw.js за адресою /_blob/номер. */
let link = null;
const base = () => link ||= new Promise((ok, no) => {
  const r = indexedDB.open('zvukotseh', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files'); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); link = null; }; r.result.onclose = () => { link = null; }; ok(r.result); };
  r.onerror = () => no(r.error);
  setTimeout(() => no(new Error('сховище не відповідає')), 6000);
}).catch(e => { link = null; throw e; });
async function ask(store, mode, f, again = true) {
  try {
    const d = await base();
    return await new Promise((ok, no) => {
      const t = d.transaction(store, mode), r = f(t.objectStore(store));
      t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error || new Error('запис не вдався'));
    });
  } catch (e) {                                    // після довгого сну iPhone інколи губить звʼязок зі сховищем: відкриваємо його заново
    link = null;
    if (again && e?.name !== 'QuotaExceededError') return ask(store, mode, f, false);
    throw e;
  }
}
const get = k => ask('kv', 'readonly', s => s.get(k)), put = (k, v) => ask('kv', 'readwrite', s => s.put(v, k));
const getFile = id => ask('files', 'readonly', s => s.get(id)), putFile = (id, b) => ask('files', 'readwrite', s => s.put(b, id));

const parse = s => { try { const o = JSON.parse(s); return o && o.docs && typeof o.docs === 'object' ? o : null; } catch { return null; } };
const quick = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(s) { try { localStorage.setItem(KEY, s); return true; } catch { try { localStorage.removeItem(KEY); } catch { /* нічого */ } return false; } },
};
async function read() {                            // з двох копій беремо свіжішу
  const a = await get('db').catch(() => null), b = quick.get(), x = parse(a), y = parse(b);
  return x && y ? (x.at >= y.at ? a : b) : x ? a : y ? b : null;
}
let frozen = false, asked = false;
function save(s) {
  if (frozen) return true;                         // щойно відновили копію: стара сторінка ще жива, але писати їй уже не можна
  const safe = quick.set(s);
  put('db', s).catch(() => { if (!safe) window.ZVUK?.failed?.(); });
  if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}); }
  return true;
}

/* ---------------- фото ---------------- */
async function putBlob(id, blob) {
  try { const b = await blob.arrayBuffer(); await putFile(id, b); return true; } catch { return false; }
}
/* Знімки, яких браузер не покаже сам (HEIC із «Файлів»), переводимо в JPEG */
async function toJpeg(id) {
  try {
    const b = await getFile(id), src = new Blob([b], {type: /avi[fs]/.test(String.fromCharCode(...new Uint8Array(b, 8, 4))) ? 'image/avif' : 'image/heic'});
    const pic = await createImageBitmap(src).catch(async () => { const i = new Image(); i.src = URL.createObjectURL(src); await i.decode(); return i; });
    const w = pic.naturalWidth || pic.width, h = pic.naturalHeight || pic.height, k = Math.min(1, 2400 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height);
    const out = await new Promise(r => c.toBlob(r, 'image/jpeg', .86));
    if (out && await putBlob(id, out)) return true;
  } catch { /* це не знімок */ }
  ask('files', 'readwrite', s => s.delete(id)).catch(() => {});
  return false;
}

/* ---------------- «Поширити» ---------------- */
function download(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/* iPhone відкриває «Поширити» лише одразу після дотику. Якщо файл готувався довго, просимо торкнутися ще раз */
async function give(file, title, label) {
  let can = false; try { can = navigator.canShare?.({files: [file]}); } catch { /* ні */ }
  if (!can) return download(file);
  try { await navigator.share({files: [file]}); } catch (e) {
    if (e?.name === 'NotAllowedError') window.ZVUK.offer(title, `Файл готовий, ${size(file.size)}.`, label, () => give(file, title, label));
    else if (e?.name !== 'AbortError') download(file);
  }
}
const size = n => n < 1e6 ? Math.max(1, Math.round(n / 1000)) + ' КБ' : (n / 1e6).toFixed(1).replace('.', ',') + ' МБ';
function share(text) {
  if (navigator.share) navigator.share({text}).catch(() => {});
  else navigator.clipboard?.writeText(text).then(() => say('Підсумок скопійовано'), () => {});
}
const picture = (b64, name) => { give(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name + '.jpg', {type: 'image/jpeg'}), 'План сцени', 'Поширити картинку'); };

/* ---------------- екран не гасне під час показу ---------------- */
let want = false, lock = null, busy = false;
const ver = /OS (\d+)_(\d+)/.exec(navigator.userAgent), old = apple && installed && ver && (ver[1] < 18 || (+ver[1] === 18 && ver[2] < 4));   // раніші iOS дозволу не дотримують
async function hold(tap) {
  if (!want || lock || busy || document.hidden) return;
  busy = true;
  try { if (old || !navigator.wakeLock) throw new Error('не вміє'); lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); if (!want) lock.release(); }
  catch (e) { if (tap || e?.name !== 'NotAllowedError') { want = false; say('Цей iPhone не дає застосункам тримати екран увімкненим. Щоб він не гас, вимкніть автоблокування в Параметрах телефона.'); } }
  busy = false;
}
const awake = on => { want = on; if (on) hold(); else lock?.release(); };
document.addEventListener('visibilitychange', () => hold());
document.addEventListener('click', () => hold(true));

/* ---------------- копія: zip, той самий, що й в Android ---------------- */
const CRC = Uint32Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const cells = (...a) => { const v = new DataView(new ArrayBuffer(a.reduce((s, [n]) => s + n, 0))); let p = 0; for (const [n, x] of a) { if (n === 2) v.setUint16(p, x, true); else v.setUint32(p, x, true); p += n; } return v.buffer; };
async function backup(name) {
  try {
    const text = await read(); if (!text) throw new Error('ще немає записів');
    const ids = (await ask('files', 'readonly', s => s.getAllKeys())).filter(k => text.includes(k));
    const parts = [], dir = [], enc = new TextEncoder(), d = new Date();
    const when = [[2, d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1], [2, d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate()]];
    let at = 0;
    const add = (n, b) => {                        // без стискання: фото й PDF уже стиснуті
      const t = enc.encode(n), same = [[2, 20], [2, 0], [2, 0], ...when, [4, crc(b)], [4, b.length], [4, b.length], [2, t.length], [2, 0]];
      parts.push(cells([4, 0x04034b50], ...same), t, b);
      dir.push(cells([4, 0x02014b50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), t);
      at += 30 + t.length + b.length;
    };
    add('db.json', enc.encode(text));
    for (const id of ids) add('blob/' + id, new Uint8Array(await getFile(id)));
    const len = dir.reduce((s, x) => s + x.byteLength, 0), end = cells([4, 0x06054b50], [2, 0], [2, 0], [2, ids.length + 1], [2, ids.length + 1], [4, len], [4, at], [2, 0]);
    await give(new File([...parts, ...dir, end], name, {type: 'application/zip'}), 'Копія записів', 'Зберегти копію');
  } catch { say('Копію не збережено. Спробуйте ще раз'); }
}
/* Читаємо частинами: копія з фотографіями буває на сотні мегабайтів */
async function entries(file) {
  const cut = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
  const from = Math.max(0, file.size - 65557), t = await cut(from, file.size); let e = t.byteLength - 22;
  while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('це не zip');
  const at = t.getUint32(e + 16, true), c = await cut(at, at + t.getUint32(e + 12, true)), out = new Map();
  for (let i = t.getUint16(e + 10, true), p = 0; i > 0; i--) {
    if (c.getUint32(p, true) !== 0x02014b50) throw new Error('пошкоджений zip');
    const how = c.getUint16(p + 10, true), sum = c.getUint32(p + 16, true), packed = c.getUint32(p + 20, true), n = c.getUint16(p + 28, true), off = c.getUint32(p + 42, true);
    out.set(new TextDecoder().decode(new Uint8Array(c.buffer, p + 46, n)), async () => {
      const h = await cut(off, off + 30), s = off + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = file.slice(s, s + packed);
      if (how && how !== 8) throw new Error('невідоме стискання');
      if (how && !self.DecompressionStream) throw new Error('old');
      const r = new Uint8Array(await (how ? new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : b).arrayBuffer());
      if (crc(r) !== sum) throw new Error('пошкоджений файл'); return r;
    });
    p += 46 + n + c.getUint16(p + 30, true) + c.getUint16(p + 32, true);
  }
  return out;
}
async function unpack(file) {                      // спершу читаємо копію цілком і перевіряємо, і лише тоді чіпаємо те, що є
  say('Відновлюю записи…');
  try {
    const z = await entries(file), main = z.get('db.json'); if (!main) throw new Error('не копія');
    const o = parse(new TextDecoder().decode(await main())); if (!o || !Object.keys(o.docs).length) throw new Error('не копія');
    for (const [n, f] of z) if (n.startsWith('blob/') && FILE.test(n.slice(5))) await putFile(n.slice(5), (await f()).buffer);
    frozen = true;
    const now = await read(); if (now) await put('before', now);
    const s = JSON.stringify({...o, at: Date.now()}); await put('db', s); quick.set(s);
    try { sessionStorage.setItem('zvuk.say', 'Записи відновлено'); } catch { /* без повідомлення */ }
    location.reload();
  } catch (e) {
    frozen = false;
    say(e?.message === 'old' ? 'Щоб відкрити цю копію, оновіть iOS до 16.4 або новішої' : e?.name === 'QuotaExceededError' ? 'Записи не змінено: на телефоні бракує місця' : 'Записи не змінено: у цьому файлі немає копії Звукоцеху');
  }
}
function restore() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.zip,application/zip'; i.className = 'unseen'; i.setAttribute('aria-hidden', 'true');
  i.onchange = () => { const f = i.files[0]; i.remove(); if (f) unpack(f); };
  document.querySelectorAll('input.unseen').forEach(x => x.remove()); document.body.append(i); i.click();
}

/* ---------------- запуск ---------------- */
let text = null, started = false;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src)); document.body.append(s); });
async function start() {
  if (started) return; started = true;
  app.innerHTML = '<p class="boot">Відкриваю журнал…</p>';
  window.ZvukNative = {version: () => VERSION + (apple ? ' для iPhone' : ' у браузері'), load: () => text, loadPrevious: () => null, save, putBlob, toJpeg, awake, share, picture, backup, restore};
  try {
    await script('standalone.js'); await script('app.js');
    const m = sessionStorage.getItem('zvuk.say'); if (m) { sessionStorage.removeItem('zvuk.say'); setTimeout(() => say(m), 500); }
  } catch { app.innerHTML = '<p class="boot">Застосунок не завантажився. Перевірте інтернет і відкрийте його ще раз.</p>'; }
}
const begin = docs => { text = JSON.stringify({v: 1, at: Date.now(), docs}); save(text); return start(); };

const I = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const DOTS = I('M5 12h.01M12 12h.01M19 12h.01').replace('stroke-width="2"', 'stroke-width="4"'), UP = I('M8 9H6v11h12V9h-2M12 15V3.500M8.500 6.500L12 3l3.500 3.500'), ADD = I('M5 4h14v16H5zM12 8.500v7M8.500 12h7');
const HEAD = '<img class="logo" src="icons/icon-180.png" alt="" width="84" height="84"><h1>Звукоцех</h1>';

/* Відкрили посилання у Safari: показуємо, як поставити застосунок на початковий екран */
function guide() {
  const uk = /^uk/i.test(navigator.language || ''), n = (a, b) => uk ? `«${a}»` : `«${a}» (${b})`;
  app.innerHTML = `<main class="hello">${HEAD}<p>Поставте застосунок на початковий екран. Так він відкриється без інтернету, а записи не загубляться.</p>
    <ol class="how"><li><span>Торкніться трьох крапок ${DOTS} біля адреси, а потім ${n('Поширити', 'Share')} ${UP}. Якщо ця кнопка вже на екрані, торкніться одразу її.</span></li>
    <li><span>Прогорніть униз і виберіть ${n('На Початковий екран', 'Add to Home Screen')} ${ADD}.</span></li>
    <li><span>Торкніться ${n('Додати', 'Add')}. Якщо бачите перемикач ${n('Відкрити як вебпрограму', 'Open as Web App')}, залиште його ввімкненим.</span></li></ol>
    <p>Далі відкривайте «Звукоцех» уже з початкового екрана.</p>
    <p class="dim">Посилання відкрилося всередині Telegram чи Viber? Спершу відкрийте його в Safari.</p>
    <button class="link" type="button">Подивитися тут, без встановлення</button></main>`;
  app.querySelector('button').onclick = first;
}

/* Перший запуск. Команда, репертуар і план лежать у start.bin зашифровані, бо сам сайт відкритий для всіх */
async function first() {
  app.innerHTML = `<main class="hello">${HEAD}
    <form><p>Введіть код звукоцеху: відкриються команда, репертуар і план. Код надсилають разом із посиланням.</p>
      <div class="fld"><label for="code">Код</label><input id="code" inputmode="numeric" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="14"></div>
      <button class="btn pri wide">Відкрити</button></form>
    <p class="st" role="status"></p>
    <div class="alt"><p class="dim">Код не потрібен, якщо у вас є копія записів або ви починаєте з порожнього журналу.</p>
      <div class="btns"><button type="button" class="btn" id="re">Відновити з копії</button><button type="button" class="btn" id="no">Почати з порожнього</button></div></div></main>`;
  const f = app.querySelector('form'), i = f.querySelector('input'), b = f.querySelector('button');
  app.querySelector('#re').onclick = restore; app.querySelector('#no').onclick = () => begin({});
  i.oninput = () => { i.value = i.value.replace(/\D/g, '').slice(0, 12).replace(/(\d{4})(?=\d)/g, '$1 '); status(''); };
  f.onsubmit = async e => {
    e.preventDefault(); const code = i.value.replace(/\D/g, ''); if (code.length !== 12) return status('У коді 12 цифр.');
    b.disabled = true; status('Перевіряю код…');
    try { const docs = await unlock(code); i.blur(); await begin(docs); }
    catch (x) { status(x?.message === 'net' ? 'Немає інтернету. Він потрібен лише для першого відкриття.' : 'Код не підійшов. Перевірте цифри.'); b.disabled = false; }
  };
  try { const r = await fetch('start.bin', {method: 'HEAD', cache: 'no-store'}); if (r.status === 404) { f.remove(); app.querySelector('.alt p')?.remove(); } } catch { /* немає мережі: скажемо, коли введуть код */ }
}
async function unlock(code) {
  const r = await fetch('start.bin', {cache: 'no-store'}).catch(() => null); if (!r?.ok) throw new Error('net');
  const b = await r.arrayBuffer(), S = crypto.subtle, k = await S.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  const key = await S.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: 1000000}, k, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await S.decrypt({name: 'AES-GCM', iv: b.slice(16, 28)}, key, b.slice(28))));
}

/* ---------------- звички iPhone ---------------- */
/* Клавіатура лягає поверх сторінки: піднімаємо над нею аркуші й план сцени */
const vv = window.visualViewport;
if (apple && vv) {
  const f = () => { const h = Math.max(innerHeight, root.clientHeight) - vv.height - vv.offsetTop, kb = vv.scale < 1.02 && h > 120 ? Math.round(h) : 0; root.style.setProperty('--kb', kb + 'px'); root.classList.toggle('typing', kb > 0); };
  vv.addEventListener('resize', f); vv.addEventListener('scroll', f);
}
/* Змах від краю на плані сцени тягне предмет, а не гортає назад */
let mid = null;
document.addEventListener('touchstart', e => { const [a, b] = e.touches, x = a?.clientX; mid = b ? [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2] : null; if ((x < 30 || x > innerWidth - 30) && e.target.closest?.('.cv')) e.preventDefault(); }, {passive: false});
/* Двома пальцями збільшуємо лише фото й партитури, не саму сторінку. Середину між пальцями памʼятаємо з дотику: у самій події її може не бути */
let z0 = 1;
const zoom = p => p.classList.contains('free') ? +p.style.getPropertyValue('--z') : p.classList.contains('z') ? 2.4 : 1;
document.addEventListener('gesturestart', e => { e.preventDefault(); const p = e.target.closest?.('.view .pg'); if (p) z0 = zoom(p); }, {passive: false});
document.addEventListener('gesturechange', e => {
  e.preventDefault(); const p = e.target.closest?.('.view .pg'); if (!p) return;
  const was = zoom(p), z = Math.max(1, Math.min(6, z0 * e.scale)), r = p.getBoundingClientRect(), [X, Y] = mid || [e.clientX || r.left, e.clientY || r.top], x = X - r.left, y = Y - r.top, a = p.scrollLeft + x, b = p.scrollTop + y;
  p.classList.add('free'); p.style.setProperty('--z', z); p.scrollLeft = a * z / was - x; p.scrollTop = b * z / was - y;
}, {passive: false});

/* ---------------- робота без інтернету й оновлення ---------------- */
if ('serviceWorker' in navigator) {
  const was = !!navigator.serviceWorker.controller; let seen = Date.now(), reg = null;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (was) say('Звукоцех оновився. Нове буде видно, коли відкриєте його знову.'); });
  navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(r => { reg = r; }, () => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden && reg && Date.now() - seen > 6 * 3600e3) { seen = Date.now(); reg.update().catch(() => {}); } });
}

(async () => {
  text = await read();
  if (text) start(); else if (apple && !installed) guide(); else first();
})();
})();
