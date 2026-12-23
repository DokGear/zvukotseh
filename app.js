/* Журнал звукоцеху.
   Спільні дані:  people/{id}, shows/{id}, shows/{id}/items/{id}, events/{id}
   Особисті дані: data/users/{uid}/profile — хто я і мої ставки (інші їх не бачать)
   Порядок у файлі: дати → сховище → довідники → дії → екрани → аркуші → запуск */
(() => {
'use strict';
const {html, render, useState, useEffect, useLayoutEffect, useRef} = htmPreact;
let PLOT = null;                                                       // конструктор «План сцени», живе в plot.js
const root = document.getElementById('app');
const SOLO = window.ZVUK || null;                                    // окремий застосунок на телефоні (див. standalone.js), а не сторінка в Claude
const phone = (f, ...a) => { try { return SOLO?.native?.[f]?.(...a); } catch { return undefined; } };

/* ================= дати, час, слова ================= */
const DOW = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const DOWF = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', 'Пʼятниця', 'Субота', 'Неділя'];
const MON = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MONG = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const p2 = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const today = () => iso(new Date());
const toD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addD = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return iso(d); };
const dow = s => (toD(s).getDay() + 6) % 7;                       // 0 — понеділок
const addM = (m, n) => { const [y, k] = m.split('-').map(Number); return iso(new Date(y, k - 1 + n, 1, 12)).slice(0, 7); };
const monthDays = m => { const [y, k] = m.split('-').map(Number); return Array.from({length: new Date(y, k, 0).getDate()}, (_, i) => `${m}-${p2(i + 1)}`); };
const monthName = m => `${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const dayMonth = s => `${+s.slice(8)} ${MONG[+s.slice(5, 7) - 1]}`;
const longDate = s => `${DOWF[dow(s)]}, ${dayMonth(s)}`;
const nowT = () => { const d = new Date(); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const span = (a, b) => (mins(b) - mins(a) + 1440) % 1440;           // працює і через північ
const dur = m => { m = Math.round(m); const h = Math.floor(m / 60); return [h && `${h} год`, m % 60 && `${m % 60} хв`].filter(Boolean).join(' ') || '0 хв'; };
const hm = m => `${Math.floor(m / 60)}:${p2(Math.floor(m) % 60)}`;
const pl = (n, a, b, c) => { const x = n % 100, y = n % 10; return `${n} ${x > 10 && x < 20 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c}`; };
const word = (n, a, b, c) => Number.isInteger(n) ? pl(n, a, b, c).slice(String(n).length + 1) : b;
const low = s => s ? s[0].toLowerCase() + s.slice(1) : s;
const nice = s => (s || '').replace(/ - /g, '\u00a0– ');              // тире не переноситься на початок рядка
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const norm = s => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const stamp = t => { const d = new Date(t); return `${dayMonth(iso(d))} о ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

/* ================= сховище ================= */
const S = {
  people: {}, shows: {}, items: {}, events: {}, byDate: {}, priv: null, hist: {}, histAt: {},
  me: null, uid: null, owner: false, ro: false, ok: {}, slow: false, err: '', offline: false, saving: 0,
  assets: undefined, up: null, toast: null,
  ui: {route: {v: 'plan'}, date: today(), month: today().slice(0, 7), seg: '', q: '', stage: '', logf: '', who: '', sheet: null, view: null},
};
const W = () => !S.ro;
let db = null, dirty = true, frame = 0;
const base = new Map();     // шлях → документ, як його підтвердив сервер
const queue = new Map();    // шлях → {busy, next}: записи, які ще не дійшли до сервера

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { const o = {...a}; for (const k in b) o[k] = isObj(b[k]) && isObj(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
const local = {
  get(k) { try { return JSON.parse(localStorage.getItem('zvuk.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('zvuk.' + k, JSON.stringify(v)); } catch { /* без локальної памʼяті теж працюємо */ } },
};
const lay = (d, w) => !w ? d : w.op === 'del' ? undefined : w.op === 'set' ? w.data : d && merge(d, w.data);
const both = (a, b) => !a ? b : !b ? a : b.op !== 'merge' || a.op === 'del' ? b : {op: a.op, data: merge(a.data, b.data)};
const docAt = p => { const q = queue.get(p); return q ? lay(lay(base.get(p), q.busy), q.next) : base.get(p); };

function derive() {
  dirty = false;
  const P = {}, H = {}, I = {}, E = {}, D = {};
  for (const p of new Set([...base.keys(), ...queue.keys()])) {
    const d = docAt(p); if (!d) continue;
    const s = p.split('/');
    if (s[0] === 'people') P[s[1]] = {...d, id: s[1]};
    else if (s[0] === 'events') { const e = E[s[1]] = {...d, id: s[1]}; (D[e.date] ||= []).push(e); }
    else if (s[0] === 'shows' && s.length === 2) H[s[1]] = {...d, id: s[1]};
    else if (s[0] === 'shows') (I[s[1]] ||= {})[s[3]] = {...d, id: s[3]};
    else if (s[0] === 'data') S.priv = d;
  }
  const o = {main: 0, cam: 1, him: 2, '': 3, tour: 4};
  for (const d in D) D[d].sort((a, b) => o[a.stage || ''] - o[b.stage || ''] || (a.n || 0) - (b.n || 0) || (a.time || '').localeCompare(b.time || ''));
  Object.assign(S, {people: P, shows: H, items: I, events: E, byDate: D, saving: queue.size});
  if (S.priv?.pid && S.priv.pid !== S.me) { S.me = S.priv.pid; local.set('me', S.me); }
}
const touch = () => { dirty = true; draw(); };

/* Запис: одразу видно на екрані, до сервера йде чергою. Черга лежить і в памʼяті телефона,
   тож записане без звʼязку не губиться, навіть якщо закрити застосунок. */
let active = 0, retry = 0, fails = 0;
function write(path, op, data) {
  const q = queue.get(path) || {busy: null, next: null};
  q.next = both(q.next, {op, data});
  queue.set(path, q);
  keep(); touch(); pump();
}
const keep = () => { if (!SOLO) local.set('queue', [...queue].map(([p, q]) => [p, both(q.busy, q.next)])); };     // у застосунку запис іде просто в телефон, черга не потрібна
function pump() {
  if (!db || retry) return;
  for (const [p, q] of queue) { if (active >= 4) break; if (q.next && !q.busy) send(p, q); }
}
async function send(path, q) {
  const w = q.busy = q.next; q.next = null; active++;
  try {
    const ref = db.doc(path);
    await (w.op === 'set' ? ref.set(w.data) : w.op === 'del' ? ref.delete() : ref.update(w.data));
    if (w.op === 'del') base.delete(path); else if (w.op === 'set' || base.has(path)) base.set(path, lay(base.get(path), w));
    q.busy = null; fails = 0; S.offline = false;
    if (!q.next) queue.delete(path);
  } catch (err) {
    const code = err?.code;
    q.busy = null;
    if (code === 'invalid_argument' || code === 'transform_error') {
      if (!q.next) queue.delete(path);
      if (w.op === 'set') { S.ro = true; toast('У вас немає права змінювати записи'); } else toast('Не збережено: цей запис уже видалили');
    } else if (code === 'quota_exceeded') {
      if (!q.next) queue.delete(path);
      toast('Не збережено: сховище заповнене');
    } else {
      q.next = both(w, q.next); S.offline = true; fails++;
      retry = setTimeout(() => { retry = 0; pump(); }, Math.min(60000, 1500 * 2 ** fails));
    }
  }
  active--; keep(); touch(); pump();
}
addEventListener('online', () => { clearTimeout(retry); retry = 0; pump(); });

/* Підписки: кожна один раз, дані складаємо в base */
const subs = new Map(); let tries = 0, stashT = 0;
/* Копія останніх даних у телефоні: план видно одразу, ще до відповіді сервера */
const stash = () => { if (SOLO) return; clearTimeout(stashT); stashT = setTimeout(() => local.set('base', [...base].filter(([p]) => !p.startsWith('data/'))), 2500); };
function sub(key, col, q = c => c, inside = () => true) {
  if (!db || subs.has(key)) return;
  const s = {}, pre = col + '/'; subs.set(key, s);
  s.un = q(db.collection(col)).onSnapshot(snap => {
    for (const d of snap.docs) base.set(pre + d.id, d.data());
    if (!snap.metadata?.fromCache) {                                  // повна відповідь: чого в ній немає, те видалили
      const ids = new Set(snap.docs.map(d => d.id));
      for (const [p, d] of base) { const id = p.startsWith(pre) && p.slice(pre.length); if (id && !id.includes('/') && !ids.has(id) && inside(d)) base.delete(p); }
      S.ok[key] = true; S.slow = false; tries = 0; stash();
    }
    touch();
  }, err => {
    subs.delete(key);
    if (['unavailable', 'resource_exhausted'].includes(err?.code)) { S.slow = true; setTimeout(() => sub(key, col, q, inside), Math.min(60000, 4000 * 2 ** tries++)); } else S.err = err?.code || 'none';
    draw();
  });
}
const subMonth = m => sub('m' + m, 'events', c => c.where('month', '==', m), d => d.month === m);
function subItems(sid) {
  sub('i' + sid, `shows/${sid}/items`);
  const old = [...subs.keys()].filter(k => k[0] === 'i');
  for (const k of old.slice(0, -8)) if (k !== 'i' + sid) { subs.get(k).un?.(); subs.delete(k); }     // одночасно слухаємо не більш як 8 карток
}
async function loadHist(sid) {
  if (!db || !sid || Date.now() - (S.histAt[sid] || 0) < 60000) return;
  S.histAt[sid] = Date.now();
  try {
    const r = await db.collection('events').where('sid', '==', sid).get();
    S.hist[sid] = r.docs.map(d => ({...d.data(), id: d.id}));
    draw();
  } catch { S.histAt[sid] = 0; }
}
/* Усі покази вистави, новіші згори: з завантажених місяців беремо живі дані, решту — з останнього запиту */
function histOf(sid) {
  const m = new Map((S.hist[sid] || []).filter(e => !S.ok['m' + e.month]).map(e => [e.id, e]));
  if (sid) for (const id in S.events) if (S.events[id].sid === sid) m.set(id, S.events[id]);
  return [...m.values()].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.n || 0) - (a.n || 0));
}

/* ================= довідники ================= */
const STAGE = {main: 'Основна сцена', cam: 'Камерна сцена', him: 'Сцена під Химерами', tour: 'Гастролі'};
const STAGE_S = {main: 'Основна', cam: 'Камерна', him: 'Під Химерами', tour: 'Гастролі'};
const SHIFT = {red: 'Червона зміна', blue: 'Синя зміна', mon: 'Понеділок, за бажанням', oth: 'Інше'};
const SHIFT_S = {red: 'Червона', blue: 'Синя', mon: 'Понеділок', tour: 'Гастролі', oth: 'Інше'};
const KIND = {
  show: {n: 'Вистава', go: 'Почати виставу', end: 'Завершити'},
  rpt: {n: 'Репетиція', go: 'Почати репетицію', end: 'Завершити'},
  rent: {n: 'Оренда', go: 'Почати оренду', end: 'Завершити'},
  oth: {n: 'Інше', go: 'Почати', end: 'Завершити'},
};
const PART = {eng: 'Інженер', dir: 'Звукорежисер'};
const ROLE = {eng: 'Звукоінженери', dir: 'Звукорежисери', oth: 'Інші'};
const CLR = [['white', 'Біла'], ['red', 'Червона'], ['blue', 'Синя'], ['green', 'Зелена'], ['yellow', 'Жовта'], ['violet', 'Фіолетова']];
const TROUBLE = {
  eng: ['Сіла батарея', 'Відклеївся мікрофон', 'Тріск', 'Пропав сигнал', 'Фідбек', 'Обрив кабелю'],
  dir: ['Не спрацював запуск', 'Пропущений запуск', 'Фідбек', 'Затихо', 'Заголосно', 'Збій пульта'],
};
const j = (...a) => a.filter(Boolean).join(', ');
const arrow = (a, b) => a && b ? `${a} → ${b}` : a || (b ? `→ ${b}` : '');

/* Підвіси. Один запис — один штанкет: bar — номер або назва, hang — скільки на ньому підвісів, n — їхні канали через кому */
const hung = i => i.on === 'bar';
const barName = i => ['Штанкет', i.bar].filter(Boolean).join(' ');
const chans = i => { if (!hung(i)) return [String(i.n ?? '')]; const a = String(i.n ?? '').split(','); return Array.from({length: i.hang || 1}, (_, k) => (a[k] || '').trim()); };
const qty = l => l.reduce((a, i) => a + (hung(i) ? i.hang || 1 : 1), 0);                // рахуємо мікрофони, а не записи
const HTYPE = ['Конденсаторний', 'Гармата'];
/* Місце підвісу: від -100 (лівий край) через 0 (центр) до 100 (правий). Тих, кого не рухали, розставляємо рівномірно */
const seats = (at, n) => Array.from({length: n}, (_, k) => Number.isFinite(at?.[k]) ? at[k] : Math.round((k + 1) / (n + 1) * 200 - 100));
const spots = i => i.pos ? String(i.pos).split(',').map(v => parseFloat(v)) : null;
/* Позначки, які не вміщаються поруч, опускаємо нижче на довшому дроті. w — ширина штанкета, t — ширина позначки */
function levels(p, w, t) {
  const r = [];
  p.forEach((x, k) => { let l = 0; while (r.some((y, m) => y === l && Math.abs(x - p[m]) / 200 * (w - t) < t + 2)) l++; r.push(l); });
  return r;
}
const pin = (p, l) => `--x:${(p + 100) / 200};--l:${l}`;

/* Розділи картки. f — поля: [ключ, підпис, тип, підказки]; row — як рядок виглядає у списку; seq — порядок важливий */
const SEC = {
  mics: {part: 'eng', t: 'Мікрофони', add: 'Додати мікрофон', c: ['мікрофон', 'мікрофони', 'мікрофонів'],
    e: 'Який мікрофон на кому і де він закріплений, що висить на штанкетах.',
    f: [['n', 'Канал', 'num'], ['who', 'Актор або роль'], ['type', 'Тип', 'text', ['Гарнітура', 'Петличка', 'Ручний', 'Гармата', 'Граничний', 'Інструмент']],
      ['place', 'Де кріпимо', 'text', ['Чоло', 'Щока', 'Вухо', 'Груди', 'Комір', 'Перука']], ['tx', 'Передавач'], ['clr', 'Колір мітки', 'color'], ['note', 'Нотатка', 'area']],
    h: [['bar', 'Штанкет, номер або назва'], ['hang'], ['type', 'Тип', 'text', HTYPE], ['clr', 'Колір мітки', 'color'], ['note', 'Нотатка', 'area']],     // те саме для підвісів
    row: i => hung(i) ? {main: barName(i), sub: j(pl(i.hang || 1, 'підвіс', 'підвіси', 'підвісів'), HTYPE.includes(i.type) ? low(i.type) : i.type, i.note)}
      : {main: i.who || i.type || 'Без назви', sub: j(i.who && i.type, i.place && low(i.place), i.tx && `передавач ${i.tx}`, i.note)}},
  plot: {part: 'eng', t: 'План сцени', c: ['план сцени', 'плани сцени', 'планів сцени']},
  mons: {part: 'eng', t: 'Монітори', add: 'Додати монітор', c: ['монітор', 'монітори', 'моніторів'],
    e: 'Де стоять монітори, на яких виходах і що в них звучить.',
    f: [['n', 'Вихід або мікс'], ['who', 'Де стоїть', 'text', ['Ліва куліса', 'Права куліса', 'Авансцена', 'Арʼєрсцена', 'Оркестрова яма']], ['what', 'Що подаємо', 'text', ['Фонограма', 'Вокал', 'Оркестр', 'Репліки']], ['lvl', 'Рівень'], ['note', 'Нотатка', 'area']],
    row: i => ({main: i.who || i.what || 'Без назви', sub: j(i.who && i.what, i.lvl, i.note)})},
  patch: {part: 'eng', t: 'Комутація', add: 'Додати зʼєднання', c: ['зʼєднання', 'зʼєднання', 'зʼєднань'],
    e: 'Що куди ввімкнено: гнізда, канали, лінії.',
    f: [['n', 'Номер', 'num'], ['from', 'Звідки'], ['to', 'Куди'], ['what', 'Лінія', 'text', ['XLR', 'Мультикор', 'Dante', 'Радіо', 'DI', 'Jack']], ['note', 'Нотатка', 'area']],
    row: i => ({main: arrow(i.from, i.to) || 'Без назви', sub: j(i.what, i.note)})},
  run: {part: 'eng', seq: true, t: 'Проведення', add: 'Додати крок', c: ['крок', 'кроки', 'кроків'],
    e: 'Що робити під час вистави: переклеїти мікрофон, зняти, замінити батарейки. Кроки зʼявляться списком на екрані показу, їх можна відмічати.',
    f: [['at', 'Коли: дія, сцена або репліка'], ['do', 'Що зробити', 'text', ['Переклеїти', 'Одягти', 'Зняти', 'Замінити батарейки', 'Перевірити', 'Винести на сцену']], ['mic', 'Мікрофон'],
      ['a', 'З кого'], ['b', 'На кого'], ['where', 'Де', 'text', ['Ліва куліса', 'Права куліса', 'Гримерка', 'За задником']], ['note', 'Нотатка', 'area']],
    row: i => ({at: i.at, main: [i.do || (i.mic ? '' : 'Крок'), i.mic && `мікрофон ${i.mic}`].filter(Boolean).join(/\s/.test((i.do || '').trim()) ? ', ' : ' '), sub: j(arrow(i.a, i.b), i.where && low(i.where), i.note)})},
  cues: {part: 'dir', seq: true, t: 'Партитура', add: 'Додати репліку', c: ['репліка', 'репліки', 'реплік'],
    e: 'Репліки й дії, на яких щось запускається. Готову партитуру можна додати фото або PDF нижче, у файлах.',
    f: [['n', 'Номер'], ['at', 'Репліка або дія на сцені'], ['do', 'Що робимо', 'text', ['Пуск', 'Стоп', 'Фейд', 'Пауза', 'Рівень', 'Мʼют', 'Сцена пульта']], ['file', 'Файл або трек'], ['lvl', 'Рівень, куди'], ['note', 'Нотатка', 'area']],
    row: i => ({at: i.at, main: [i.do, i.file].filter(Boolean).join(': ') || i.at || 'Репліка', sub: j(i.lvl, i.note)})},
  ins: {part: 'dir', t: 'Input-лист', add: 'Додати вхід', c: ['вхід', 'входи', 'входів'],
    e: 'Канали пульта: джерело, гніздо, особливості.',
    f: [['n', 'Канал', 'num'], ['who', 'Джерело'], ['sock', 'Гніздо', 'text', ['MixRack', 'Surface', 'Dante', 'SLink', 'Local', 'USB']], ['what', 'Мікрофон або DI'], ['p48', 'Живлення +48 В', 'bool'], ['clr', 'Колір каналу', 'color'], ['note', 'Особливості', 'area']],
    row: i => ({main: i.who || 'Без назви', sub: j(i.sock, i.what, i.p48 && '+48 В', i.note)})},
  outs: {part: 'dir', t: 'Output-лист', add: 'Додати вихід', c: ['вихід', 'виходи', 'виходів'],
    e: 'Виходи пульта: куди йдуть і що в них особливого.',
    f: [['n', 'Вихід'], ['who', 'Куди', 'text', ['Портал', 'Саб', 'Сайд', 'Монітор', 'Гримерки', 'Запис']], ['sock', 'Гніздо', 'text', ['MixRack', 'Surface', 'Dante', 'SLink', 'Local']], ['note', 'Особливості', 'area']],
    row: i => ({main: i.who || 'Без назви', sub: j(i.sock, i.note)})},
};
const SECS = {eng: ['mics', 'plot', 'mons', 'patch', 'run'], dir: ['cues', 'ins', 'outs']};

const num = v => { const m = String(v ?? '').match(/\d+([.,]\d+)?/); return m ? parseFloat(m[0].replace(',', '.')) : 1e9; };
const itemsOf = (sid, sec, part) => Object.values(S.items[sid] || {}).filter(i => i.sec === sec && (!part || i.part === part))
  .sort((a, b) => (SEC[sec]?.seq || sec === 'files' ? 0 : num(a.n) - num(b.n)) || (a.ord || 0) - (b.ord || 0));

/* ================= логіка показів ================= */
const st = e => e.cancel ? 'cancel' : e.done ? 'done' : e.start ? 'live' : 'plan';
const stale = e => st(e) === 'live' && (!e.t0 || Date.now() - e.t0 > 9 * 36e5);
const where = e => {
  const a = [e.kind && e.kind !== 'show' && KIND[e.kind].n, e.stage === 'tour' ? ['Гастролі', e.city] : STAGE[e.stage] || 'Сцена не вказана', e.n && `${e.n}-й показ`, e.time && `початок о ${e.time}`].filter(Boolean);
  return a.map((x, i) => { const [w, c] = Array.isArray(x) ? x : [x]; return (i ? low(w) : w) + (c ? `, ${c}` : ''); }).join(', ');
};
const tint = e => e.shift || (e.stage === 'tour' ? 'tour' : '');
const incs = (e, part) => Object.entries(e.inc || {}).filter(([, i]) => i && (!part || i.part === part)).map(([id, i]) => ({...i, id})).sort((a, b) => a.at - b.at);
const incText = i => [i.mic && `Мікрофон ${i.mic}`, i.txt].filter(Boolean).join('. ');
const crew = (e, part) => Object.entries(e.crew || {}).filter(([, c]) => c && (!part || c.r === part)).map(([id, c]) => ({...c, id, name: S.people[id]?.name || 'Невідомо хто'}));
const work = e => e.w0 && e.w1 ? span(e.w0, e.w1) / 60 : e.start && e.end ? span(e.start, e.end) / 60 : 0;
const hoursOf = (e, id) => e.crew?.[id]?.h ?? work(e);
const surname = n => (n || '').split(' ')[0];
const initials = n => (n || '').split(' ').map(w => w[0]).slice(0, 2).join('');
const mine = e => !!e.crew?.[S.me] || (!!S.people[S.me]?.shift && S.people[S.me].shift === e.shift);

function monthStats(m) {
  const R = {};
  for (const d of monthDays(m)) for (const e of S.byDate[d] || []) if (st(e) === 'done') for (const {id, ot, td} of crew(e)) {
    const r = R[id] ||= {n: 0, h: 0, ot: 0, rent: 0, mon: new Set(), tour: {}, list: []};
    if (e.kind !== 'rpt') r.n++; r.h += hoursOf(e, id); r.ot += ot || 0; r.list.push(e);
    if (dow(d) === 0) r.mon.add(d);
    if (e.kind === 'rent') r.rent++;
    if (e.stage === 'tour') r.tour[d] = Math.max(r.tour[d] || 0, td ?? 1);
  }
  for (const id in R) { R[id].mon = R[id].mon.size; R[id].days = Object.values(R[id].tour).reduce((a, b) => a + b, 0); }
  return R;
}

/* ================= дії ================= */
const putEv = (id, data) => write(`events/${id}`, 'merge', {...data, ua: Date.now(), ub: S.me || null});
const setMe = id => {
  S.me = id; local.set('me', id);
  if (S.uid) write(`data/users/${S.uid}/profile`, 'set', {...(S.priv || {}), pid: id});
  const r = S.people[id]?.role; S.ui.seg = r === 'dir' ? 'dir' : 'eng';
};
const seg = () => S.ui.seg || (S.people[S.me]?.role === 'dir' ? 'dir' : 'eng');
const meIn = e => { const r = S.people[S.me]?.role; return r && r !== 'oth' && !e.crew?.[S.me] ? {crew: {[S.me]: {r}}} : {}; };

const start = e => putEv(e.id, {start: nowT(), t0: Date.now(), end: null, brk: null, br0: null, done: null, ...meIn(e)});
const pause = e => putEv(e.id, e.br0 ? {br0: null, brk: (e.brk || 0) + Math.max(1, Math.round((Date.now() - e.br0) / 6e4))} : {br0: Date.now()});
function finish(e) {
  const t = nowT(), brk = (e.brk || 0) + (e.br0 ? Math.round((Date.now() - e.br0) / 6e4) : 0);
  putEv(e.id, {end: t, br0: null, brk: brk || null, done: true});
  toast(`Завершено о ${t}`, () => putEv(e.id, {end: null, done: null, br0: e.br0 || null, brk: e.brk || null}));
}
const check = (e, id) => putEv(e.id, {chk: {[id]: e.chk?.[id] ? null : Date.now()}});

let toastT = 0;
function toast(msg, undo) {
  clearTimeout(toastT); S.toast = {msg, undo};
  toastT = setTimeout(() => { S.toast = null; draw(); }, undo ? 7000 : 4000); draw();
}
const recount = (sid, sec) => {
  derive();
  const n = qty(Object.values(S.items[sid] || {}).filter(i => i.sec === sec));
  if ((S.shows[sid]?.cnt?.[sec] || 0) !== n) write(`shows/${sid}`, 'merge', {cnt: {[sec]: n}});
};
const strip = o => { const r = {}; for (const k in o) { const v = typeof o[k] === 'string' ? o[k].trim() : o[k]; if (v !== '' && v != null && v !== false) r[k] = v; } return r; };
function putItem(sid, sec, id, data) {
  write(`shows/${sid}/items/${id}`, 'set', {...strip(data), sec, ua: Date.now(), ub: S.me || null});
  recount(sid, sec);
}
function delItem(sid, it, word = 'Видалено') {
  const {id, ...d} = it;
  write(`shows/${sid}/items/${id}`, 'del'); recount(sid, it.sec);
  toast(word, () => { write(`shows/${sid}/items/${id}`, 'set', d); recount(sid, it.sec); });
}

/* ================= переходи, аркуші, «Назад» на телефоні ================= */
const TABS = ['plan', 'shows', 'log', 'hours', 'team'];
const here = () => location.hash.slice(1) || 'plan';
let nav = 'back', depth = 0; const pos = {};
function route() {
  const h = here();
  S.ui.route = /^e-/.test(h) ? {v: 'event', id: h} : /^s-/.test(h) ? {v: 'show', id: h.slice(2)}
    : /^p-.+-\w+$/.test(h) ? {v: 'plot', sid: h.slice(2, h.lastIndexOf('-')), id: h.slice(h.lastIndexOf('-') + 1)} : {v: TABS.includes(h) ? h : 'plan'};
  if (S.ui.route.v === 'event') { const m = h.match(/^e-(\d{4})(\d\d)\d\d/); if (m) subMonth(`${m[1]}-${m[2]}`); }
}
function go(h) {
  if (h === here()) { scrollTo(0, 0); return; }
  if (/^e-/.test(h) || (/^s-/.test(h) && S.ui.route.v !== 'event')) S.ui.seg = '';      // новий показ чи картка — одразу своя частина
  pos[here()] = scrollY; nav = 'fwd'; location.hash = h;
}
const back = () => depth > 0 ? history.back() : go('plan');
addEventListener('hashchange', () => {
  depth = nav === 'fwd' ? depth + 1 : Math.max(0, depth - 1);
  S.ui.sheet = S.ui.view = null; route(); paint();
  scrollTo(0, nav === 'fwd' ? 0 : pos[here()] || 0); nav = 'back';
});
const overlay = () => { try { return !!history.state?.over; } catch { return false; } };
const push = () => { try { if (!overlay()) history.pushState({over: 1}, ''); } catch { /* без історії аркуш закриється кнопкою */ } };
function open(t, d = {}, x = {}) { S.toast = null; S.ui.sheet = {t, d, x, o: JSON.stringify(d)}; push(); draw(); }
const swap = (t, d = {}, x = {}) => { S.ui.sheet = {t, d, x, o: JSON.stringify(d)}; draw(); };
function close(then) {
  S.ui.sheet = S.ui.view = null; draw();
  if (!overlay()) { then?.(); return; }
  if (then) { let done = 0; const f = () => { if (!done++) then(); }; addEventListener('popstate', f, {once: true}); setTimeout(f, 250); }
  history.back();
}
const FORMS = ['plan', 'event', 'item', 'inc', 'show', 'person', 'rates', 'link', 'time', 'paste'];
const unsaved = s => s && FORMS.includes(s.t) && JSON.stringify(s.d) !== s.o;
const leave = () => { const s = S.ui.sheet; if (unsaved(s)) { s.ask = true; draw(); } else close(); };
addEventListener('popstate', () => {
  if (overlay()) return;
  if (unsaved(S.ui.sheet) && !S.ui.sheet.ask) { S.ui.sheet.ask = true; push(); } else S.ui.sheet = S.ui.view = null;
  draw();
});
if (SOLO) SOLO.back = () => {
  if (S.ui.sheet || S.ui.view || overlay() || depth > 0) history.back();
  else if (here() !== 'plan') location.replace('#plan');
  else return false;
  return true;
};
if (SOLO) SOLO.failed = () => toast('Записи не збереглися: на телефоні закінчилося місце');
if (SOLO) SOLO.say = m => toast(m);
if (SOLO) SOLO.offer = (title, text, label, f) => open('offer', {}, {title, text, label, f});          // iPhone іноді просить торкнутися ще раз, перш ніж віддати файл
addEventListener('keydown', e => { if (e.key === 'Escape') { if (S.ui.view) close(); else if (S.ui.sheet) leave(); } });
const setD = o => { Object.assign(S.ui.sheet.d, o); S.ui.sheet.err = ''; draw(); };
const fail = m => { S.ui.sheet.err = m; draw(); };

/* ================= дрібні частини ================= */
const ICON = {
  turn: 'M19.500 12a7.500 7.500 0 11-2.200-5.300M19.500 3v4.500H15', rub: 'M9 19h11M4.500 14.500L13 6l6 6-7 7H9z', slide: 'M4 12h16M8.500 7.500L4 12l4.500 4.500M15.500 7.500L20 12l-4.500 4.500', back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', dots: 'M5 12h.01M12 12h.01M19 12h.01',
  plan: 'M4 6.5h16V20H4zM4 11h16M8.500 4v4M15.500 4v4', shows: 'M4.500 5c5 1.800 10 1.800 15 0v7c0 5-3.500 8-7.500 8s-7.500-3-7.500-8zM8.500 10.500h1.500M14 10.500h1.500M9 14.500c2 1.700 4 1.700 6 0',
  log: 'M6 4h12v16H6zM9.500 8.500h5M9.500 12h5M9.500 15.500h3', hours: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4.500l3 2',
  search: 'M11 5a6 6 0 100 12 6 6 0 000-12zM15.500 15.500L20 20', edit: 'M5 19l1-4L16 5l3 3L9 18z', trash: 'M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13',
  copy: 'M9 9h10v11H9zM5 15V4h10', list: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01', photo: 'M4 7.500h4L9.500 5h5L16 7.500h4V19H4zM12 10a3 3 0 100 6 3 3 0 000-6z',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4', link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1', undo: 'M8 5L4 9l4 4M4 9h9a5.500 5.500 0 010 11h-2', ban: 'M12 4a8 8 0 100 16 8 8 0 000-16zM6.500 6.500l11 11',
};
const Ic = ({n}) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${n === 'dots' ? 3.4 : 2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICON[n]}/></svg>`;
const IcBtn = ({n, label, on, c = ''}) => html`<button class=${'ic ' + c} aria-label=${label} title=${label} onClick=${on}><${Ic} n=${n}/></button>`;
const Me = () => { const p = S.people[S.me]; return html`<button class="me" aria-label=${p ? `${p.name}, команда` : 'Команда'} onClick=${() => go('team')}>${p ? initials(p.name) : '?'}</button>`; };
const Tape = ({e, size = '', children}) => html`<span class=${`tape ${size} ${tint(e)}`}>${children || nice(e.title)}</span>`;

function useTick(ms) { const [, t] = useState(0); useEffect(() => { const i = setInterval(() => t(x => x + 1), ms); return () => clearInterval(i); }, []); }
function Tick({from}) { useTick(1000); const s = Math.max(0, Math.floor((Date.now() - from) / 1000)); return html`<output class="tick" aria-label="Час від початку">${Math.floor(s / 3600)}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}</output>`; }
function Since({from}) { useTick(15000); return html`<span>${hm(Math.max(0, (Date.now() - from) / 6e4))}</span>`; }

const flushers = new Set(), flushAll = () => flushers.forEach(f => f());
addEventListener('pagehide', flushAll); document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
/* Нотатка: зберігається сама після паузи; поки в ній пишуть, чужі зміни її не чіпають */
function Note({id, label, value = '', ph, onSave}) {
  const [v, setV] = useState(value); const r = useRef({foc: false, last: value, cur: value, tm: 0}).current; const el = useRef();
  const grow = () => { const t = el.current; if (t) { t.style.height = 'auto'; t.style.height = Math.max(92, t.scrollHeight + 4) + 'px'; } };
  const flush = () => { clearTimeout(r.tm); if (r.cur !== r.last) { r.last = r.cur; onSave(r.cur); } };
  useEffect(() => { if (!r.foc && value !== r.last) { r.last = r.cur = value; setV(value); } }, [value]);
  useLayoutEffect(grow, [v]);
  const last = useRef(); last.current = flush;
  useEffect(() => { const f = () => last.current(); flushers.add(f); return () => { flushers.delete(f); f(); }; }, []);
  return html`<div class="fld"><label for=${id}>${label}</label><textarea id=${id} ref=${el} value=${v} placeholder=${ph} readOnly=${!W()}
    onFocus=${() => { r.foc = true; }} onBlur=${() => { r.foc = false; flush(); }}
    onInput=${e => { r.cur = e.target.value; setV(r.cur); clearTimeout(r.tm); r.tm = setTimeout(flush, 900); }}/></div>`;
}
const Step = ({v, show, on, label, unit, d = .5, min = 0}) => html`<div class="num"><span>${label}</span><div class="stp">
  <button type="button" aria-label=${`${label}: менше`} disabled=${!W()} onClick=${() => on(Math.max(min, Math.round((v - d) / d) * d))}><${Ic} n="minus"/></button>
  <output>${show ?? `${String(+v.toFixed(2)).replace('.', ',')} ${unit}`}</output>
  <button type="button" aria-label=${`${label}: більше`} disabled=${!W()} onClick=${() => on(Math.round((v + d) / d) * d)}><${Ic} n="plus"/></button></div></div>`;
const MonthNav = ({right}) => { const m = S.ui.month, cur = today().slice(0, 7); return html`<div class="bar">
  <${IcBtn} n="back" label="Попередній місяць" c="pull" on=${() => setMonth(addM(m, -1))}/>
  <button class="month" onClick=${() => setMonth(cur)} title="До поточного місяця">${monthName(m)}</button>
  <${IcBtn} n="fwd" label="Наступний місяць" on=${() => setMonth(addM(m, 1))}/>
  <span class="sp"></span>${right}<${Me}/></div>`; };
function setMonth(m) { S.ui.month = m; S.ui.date = m === today().slice(0, 7) ? today() : `${m}-01`; subMonth(m); draw(); }
function setDate(d) { S.ui.date = d; S.ui.month = d.slice(0, 7); subMonth(S.ui.month); subMonth(addD(d, 9).slice(0, 7)); draw(); }
const Seg = () => html`<div class="seg" role="tablist">${['eng', 'dir'].map(p => html`<button role="tab" id=${'seg-' + p} aria-selected=${seg() === p} onClick=${() => { S.ui.seg = p; draw(); }}>${PART[p]}</button>`)}</div>`;
const Foot = ({x}) => x?.ua ? html`<p class="who">Остання зміна: ${x.ub && S.people[x.ub] ? `${S.people[x.ub].name}, ` : ''}${stamp(x.ua)}</p>` : null;

/* ================= план ================= */
function Days() {
  const box = useRef(), {month, date} = S.ui, t = today();
  useLayoutEffect(() => { const b = box.current, s = b?.querySelector('.sel'); if (s) b.scrollLeft = s.offsetLeft - (b.clientWidth - s.offsetWidth) / 2; }, [month, date, S.ok['m' + month]]);
  return html`<div class="days" ref=${box} role="group" aria-label="Дні місяця">${monthDays(month).map(d => {
    const marks = [...new Set((S.byDate[d] || []).filter(e => st(e) !== 'cancel').map(e => tint(e) || 'none'))].slice(0, 3);
    return html`<button key=${d} class=${`day${d === date ? ' sel' : ''}${d === t ? ' now' : ''}`} aria-pressed=${d === date} aria-label=${longDate(d)} onClick=${() => setDate(d)}>
      <span>${DOW[dow(d)]}</span><b>${+d.slice(8)}</b><span class="mk">${marks.map(c => html`<i class=${c} style=${c === 'none' ? '--c:var(--none)' : ''}></i>`)}</span></button>`;
  })}</div>`;
}
function Status({e}) {
  const s = st(e), n = incs(e).length;
  if (s === 'cancel') return html`<span class="dim">Скасовано</span>`;
  if (s === 'live') return stale(e) ? html`<span>Не завершено</span>` : html`<span class="now-dot">Йде <${Since} from=${e.t0}/></span>`;
  if (s === 'done') return html`<span>${e.start && e.end ? `${e.start}–${e.end}` : 'Проведено'}${n ? `, ${pl(n, 'збій', 'збої', 'збоїв')}` : ''}</span>`;
  return html`<span class="dim">${e.date < today() ? 'Не внесено' : ''}</span>`;
}
const Ev = ({e, size = 'lg'}) => html`<button class=${'ev' + (e.cancel ? ' off' : '')} onClick=${() => go(e.id)}>
  <${Tape} e=${e} size=${size}/><span class="meta"><span class="dim">${where(e)}${crew(e).length ? html`<br/>${crew(e).map(c => surname(c.name)).join(', ')}` : ''}</span><${Status} e=${e}/></span></button>`;
const twins = d => { const m = new Map(); for (const e of S.byDate[d] || []) if (!e.cancel) { const k = norm(e.title) + e.stage, x = m.get(k); x ? x[1]++ : m.set(k, [e, 1]); } return [...m.values()]; };
function Plan() {
  const {date} = S.ui, t = today(), list = S.byDate[date] || [], me = S.people[S.me];
  const sh = [...new Set(list.filter(e => e.stage !== 'tour' && e.shift).map(e => e.shift))];
  const loaded = S.ok['m' + date.slice(0, 7)];
  const line = sh.length === 1 ? SHIFT[sh[0]] + (me?.shift === sh[0] ? ', ваша' : '') : '';
  const late = date === t ? [2, 1].flatMap(n => S.byDate[addD(t, -n)] || []).filter(e => st(e) !== 'done' && st(e) !== 'cancel' && e.kind !== 'oth' && mine(e)) : [];
  return html`<div class="plan"><${MonthNav} right=${date !== t && html`<button class="link" onClick=${() => setDate(t)}>Сьогодні</button>`}/><${Days}/>
    <div>
      <div class="head"><h1>${longDate(date)}</h1>${line && html`<p>${line}</p>`}</div>
      <div class="evs">${list.map(e => html`<${Ev} key=${e.id} e=${e}/>`)}
        ${!list.length && html`<p class="empty">${loaded ? (dow(date) === 0 ? 'Понеділок без вистав.' : 'Вистав немає.') : S.slow ? 'Дані ще не дійшли. Перевірте інтернет, застосунок сам спробує ще раз.' : 'Завантажую розклад…'}</p>`}
        ${W() && loaded && html`<button class="dash" onClick=${() => newEvent(date)}><${Ic} n="plus"/>Додати виставу</button>`}</div>
      ${late.length > 0 && html`<div class="wait"><h2>Чекають на запис</h2><div class="tps">${late.map(e => html`<button key=${e.id} onClick=${() => go(e.id)}><${Tape} e=${e} size="s"/><span>${e.date === addD(t, -1) ? 'Вчора' : dayMonth(e.date)}, ${low(where(e))}</span></button>`)}</div></div>`}
    </div>
    <div class="sect"><h2>Далі</h2><ul class="next">${Array.from({length: 8}, (_, i) => addD(date, i + 1)).map(d => html`<li key=${d}><button onClick=${() => { setDate(d); scrollTo(0, 0); }}>
      <span class="d"><b>${+d.slice(8)}</b>${DOW[dow(d)]}</span><span class="tps">${twins(d).map(([e, n]) => html`<${Tape} key=${e.id} e=${e} size="s">${j(nice(e.title), e.city)}${n > 1 ? ` ×${n}` : ''}<//>`)}
      ${!(S.byDate[d] || []).length && html`<span class="dim">${S.ok['m' + d.slice(0, 7)] ? 'Без вистав' : '…'}</span>`}</span></button></li>`)}</ul></div></div>`;
}
const newEvent = date => open('event', {title: '', kind: 'show', date, time: '', stage: 'main', city: '', shift: (S.byDate[date] || []).find(e => e.shift && e.shift !== 'tour')?.shift || (dow(date) === 0 ? 'mon' : '')});

/* ================= показ ================= */
function Clock({e}) {
  const s = st(e), K = KIND[e.kind] || KIND.show, t = today();
  if (s === 'cancel') return html`<div class="clock"><p>Показ скасовано.</p>${W() && html`<div class="btns"><button class="btn" onClick=${() => putEv(e.id, {cancel: null})}>Повернути в план</button></div>`}</div>`;
  if (s === 'plan') {
    if (!W() || e.date > t) return null;
    return html`<div class="clock">${e.date === t && html`<button class="go" onClick=${() => start(e)}>${K.go}</button>`}
      <button class=${e.date === t ? 'link' : 'btn pri wide'} style="justify-self:center" onClick=${() => openTime(e)}>${e.date === t ? 'Внести час вручну' : 'Внести, як пройшло'}</button></div>`;
  }
  if (s === 'live') {
    if (stale(e)) return html`<div class="clock"><p>Почали о ${e.start}, кінець не вказано.</p><button class="btn pri wide" onClick=${() => openTime(e)}>Вказати кінець</button></div>`;
    return html`<div class="clock"><${Tick} from=${e.t0}/><p class="cap">Почали о ${e.start}${e.br0 ? html`, антракт триває <${Since} from=${e.br0}/>` : e.brk ? `, антракт ${e.brk} хв` : ''}</p>
      ${W() && html`<div class="pair"><button class="btn" onClick=${() => pause(e)}>${e.br0 ? 'Кінець антракту' : 'Антракт'}</button><button class="btn pri" onClick=${() => finish(e)}>${K.end}</button></div>`}</div>`;
  }
  const len = e.start && e.end ? span(e.start, e.end) : 0;
  return html`<div class="clock"><output class="span">${e.start && e.end ? `${e.start}–${e.end}` : e.start || 'Проведено'}</output>
    <p class="cap l">${[len && dur(len), e.brk && `антракт ${e.brk} хв`, incs(e).length ? pl(incs(e).length, 'збій', 'збої', 'збоїв') : 'без збоїв'].filter(Boolean).join(', ')}
    ${W() && html`<button class="link" onClick=${() => openTime(e)}>Змінити час</button>`}</p></div>`;
}
const openTime = e => open('time', {start: e.start || '', end: e.end || '', brk: e.brk ? String(e.brk) : ''}, {id: e.id});
function LastTime({e}) {
  useEffect(() => { loadHist(e.sid); }, [e.sid]);
  const l = histOf(e.sid).find(x => x.id !== e.id && st(x) === 'done' && (x.date < e.date || (x.date === e.date && (x.n || 0) < (e.n || 0))));
  if (!l || !['plan', 'live'].includes(st(e))) return null;
  const is = incs(l), tx = [l.txt?.eng && ['Інженер', l.txt.eng], l.txt?.dir && ['Звукорежисер', l.txt.dir]].filter(Boolean);
  return html`<div class="last"><button class="link" style="padding:0" onClick=${() => go(l.id)}>Минулого разу, ${dayMonth(l.date)}</button>
    ${is.length || tx.length ? html`<ul>${is.map(i => html`<li>${incText(i)}</li>`)}${tx.map(([w, x]) => html`<li><span class="dim">${w}:</span> ${x}</li>`)}</ul>` : html`<p class="dim">Без збоїв.</p>`}</div>`;
}
const RowTx = ({r}) => html`<span class="tx">${r.at && r.at !== r.main && html`<span class="at">${r.at}</span>`}<strong>${r.main}</strong>${r.sub && html`<span class="sub">${r.sub}</span>`}</span>`;
function Part({e, part}) {
  const sec = part === 'eng' ? 'run' : 'cues', X = SEC[sec], s = st(e), act = s === 'live' || s === 'done';
  useEffect(() => { if (e.sid) subItems(e.sid); }, [e.sid]);
  const items = e.sid ? itemsOf(e.sid, sec) : [], done = items.filter(i => e.chk?.[i.id]).length, nx = s === 'live' && items.find(i => !e.chk?.[i.id])?.id;
  const people = crew(e, part), role = S.people[S.me]?.role, is = incs(e, part), mic = part === 'eng' && e.sid ? itemsOf(e.sid, 'mics') : [];
  const past = s === 'done' || e.date < today();
  const who = html`<section class="sect" key="who"><h2>${past ? 'Хто вів' : 'Хто веде'}</h2><div class="crew">
      ${!people.length && !W() && html`<span class="dim">Не вказано</span>`}
      ${people.map(p => html`<span class="chip" key=${p.id}>${p.name}</span>`)}
      ${W() && role === part && !e.crew?.[S.me] && html`<button class="chip add" onClick=${() => putEv(e.id, {crew: {[S.me]: {r: part}}})}><${Ic} n="plus"/>Додати себе</button>`}
      ${W() && html`<button class="chip add" onClick=${() => open('crew', {}, {id: e.id, part})}>${people.length ? 'Змінити' : 'Вибрати'}</button>`}</div></section>`;
  const steps = html`<section class="sect" key="steps"><div class="hd"><h2>${X.t}</h2>${items.length > 0 && act && html`<span class="cnt">${done} з ${items.length}</span>`}</div>
      ${items.length ? html`<ol class="steps">${items.map(i => { const r = X.row(i), at = e.chk?.[i.id], row = {...r, at: j(i.n && sec === 'cues' && `№ ${i.n}`, r.at)}; return html`<li key=${i.id}>${act
        ? html`<button class=${'step' + (nx === i.id ? ' nx' : '')} aria-pressed=${!!at} disabled=${!W()} onClick=${() => check(e, i.id)}><span class="box"><${Ic} n="check"/></span><${RowTx} r=${row}/><time>${at ? new Date(at).toTimeString().slice(0, 5) : ''}</time></button>`
        : html`<div class="step" style="grid-template-columns:1fr"><${RowTx} r=${row}/></div>`}</li>`; })}</ol>`
        : html`<p class="empty">${e.sid ? (part === 'eng' ? 'У картці вистави ще немає кроків проведення.' : 'У картці вистави ще немає партитури.') : 'Для цього запису картки немає.'}</p>`}
      <div class="btns" style="margin-top:14px">${e.sid ? html`<button class="btn" onClick=${() => { S.ui.seg = part; go('s-' + e.sid); }}>Картка вистави</button>`
        : W() && html`<button class="btn" onClick=${() => { const sid = 'v' + rnd(7); write(`shows/${sid}`, 'set', {title: e.title, stages: STAGE_S[e.stage] && e.stage !== 'tour' ? {[e.stage]: true} : {}}); putEv(e.id, {sid}); go('s-' + sid); }}>Створити картку</button>`}</div></section>`;
  const tip = S.shows[e.sid]?.note?.[part], papers = e.sid ? itemsOf(e.sid, 'files', part) : [];
  const card = (tip || papers.length > 0) && html`<section class="sect" key="card"><div class="hd"><h2>З картки</h2></div>${tip && html`<p class="tip">${tip}</p>`}${papers.length > 0 && html`<${Grid} sid=${e.sid} list=${papers}/>`}</section>`;
  const plot = mic.length > 0 && html`<section class="sect" key="mics"><div class="hd"><h2>Мікрофони</h2></div><${Mics} list=${mic}/></section>`;
  const plans = PLOT && part === 'eng' && e.sid ? itemsOf(e.sid, 'plot') : [], map = plans.length > 0 && html`<section class="sect" key="plot"><div class="hd"><h2>План сцени</h2></div><${PLOT.Tiles} sid=${e.sid} list=${plans}/></section>`;
  const bad = html`<section class="sect" key="bad"><div class="hd"><h2>Збої</h2>${W() && s === 'done' && html`<button class="btn" onClick=${() => openInc(e, part)}>Записати збій</button>`}</div>
      ${is.length ? html`<ul class="incs">${is.map(i => html`<li key=${i.id}><time>${i.m != null ? hm(i.m) : ''}</time><span>${incText(i)}<small>${S.people[i.by]?.name || ''}</small></span>
        ${W() && html`<button class="ic" aria-label="Видалити запис про збій" onClick=${() => { const {id, ...d} = i; putEv(e.id, {inc: {[id]: null}}); toast('Запис видалено', () => putEv(e.id, {inc: {[id]: d}})); }}><${Ic} n="trash"/></button>`}</li>`)}</ul>`
        : html`<p class="empty">${s === 'plan' ? (past ? 'Спершу внесіть, як пройшло.' : 'Записати збій можна буде після старту.') : s === 'done' ? 'Без збоїв.' : 'Поки без збоїв.'}</p>`}</section>`;
  const txt = html`<section class="sect" key="txt"><${Note} key=${e.id + part} id=${`txt-${part}`} label="Нотатка про цей показ" value=${e.txt?.[part] || ''} ph=${part === 'eng' ? 'Що врахувати наступній зміні' : 'Що змінили в рівнях, запусках, проекті'} onSave=${t => putEv(e.id, {txt: {[part]: t}})}/></section>`;
  return html`<div role="tabpanel" aria-labelledby=${'seg-' + part}>${s === 'live' ? [steps, card, plot, map, bad, txt, who] : [who, card, steps, plot, map, bad, txt]}</div>`;
}
const openInc = (e, part) => open('inc', {txt: '', mic: ''}, {id: e.id, part, at: Date.now()});
function Hours({e}) {
  const all = crew(e), [opened] = useState(W() && !(e.w0 && e.w1)), prev = histOf(e.sid).find(x => x.id !== e.id && x.w0 && x.w1);
  const put = (id, o) => putEv(e.id, {crew: {[id]: o}});
  return html`<details class="fold" open=${opened}><summary><h2>Години</h2><span class="dim">${work(e) ? dur(work(e) * 60) : ''}</span><${Ic} n="down"/></summary><div class="in">
    <div class="two">${[['w0', 'На роботі з'], ['w1', 'до']].map(([k, l]) => html`<div class="fld"><label for=${'h-' + k}>${l}</label><input id=${'h-' + k} type="time" value=${e[k] || ''} disabled=${!W()} onChange=${v => putEv(e.id, {[k]: v.target.value || null})}/></div>`)}</div>
    ${!(e.w0 && e.w1) && html`<p class="dim">Поки робочий час не вказано, рахую за тривалістю показу.${prev && W() ? html` <button class="link" onClick=${() => putEv(e.id, {w0: prev.w0, w1: prev.w1})}>Як минулого разу: ${prev.w0}–${prev.w1}</button>` : ''}</p>`}
    ${!all.length && html`<p class="empty">Спершу вкажіть, хто вів.</p>`}
    ${all.map(c => { const h = c.h ?? work(e); return html`<div class="hrow" key=${c.id}><b>${c.name}</b>
      <${Step} label="Години" v=${h} show=${dur(h * 60)} on=${v => put(c.id, {h: v})}/>
      <${Step} label="З них переробка" v=${c.ot || 0} unit="год" on=${v => put(c.id, {ot: v || null})}/>
      ${e.stage === 'tour' && html`<${Step} label="Гастрольних днів із дорогою" v=${c.td ?? 1} unit="дн." d=${1} on=${v => put(c.id, {td: v})}/>`}</div>`; })}</div></details>`;
}
function EventPage({id}) {
  const e = S.events[id];
  const live = e && st(e) === 'live' && !stale(e);
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-live', !!live); return () => document.documentElement.removeAttribute('data-live'); }, [live]);
  const lit = !!(live && SOLO?.native && local.get('lit'));                                                     // «Не гасити екран» вмикають самі, у меню показу
  useEffect(() => { if (!lit) return; phone('awake', true); return () => phone('awake', false); }, [lit]);
  if (!e) return html`<div><div class="bar"><${IcBtn} n="back" label="Назад" c="pull" on=${back}/></div><p class="empty">${Object.keys(S.ok).some(k => k[0] === 'm') ? 'Такого запису вже немає.' : 'Завантажую…'}</p></div>`;
  return html`<div><div class="bar"><${IcBtn} n="back" label="Назад" c="pull" on=${back}/><span class="sp"></span>${W() && html`<${IcBtn} n="dots" label="Дії з показом" on=${() => open('menu', {}, {k: 'event', id})}/>`}</div>
    <h1 class=${e.cancel ? 'off' : ''}><${Tape} e=${e} size="xl"/></h1><p class="where">${longDate(e.date)}. ${where(e)}</p>
    <${Clock} e=${e}/>${!e.cancel && html`<${LastTime} e=${e}/><${Seg}/><${Part} key=${seg()} e=${e} part=${seg()}/>`}
    ${st(e) === 'done' && html`<${Hours} key=${id} e=${e}/>`}<${Foot} x=${e}/></div>`;
}

PLOT = window.zvukPlot?.({html, render, useState, useEffect, useLayoutEffect, useRef, S, W, write, docAt, toast, open, go, back, rnd, itemsOf, chans, num, recount, subItems, Ic, IcBtn}) || null;

/* ================= репертуар і картка ================= */
const cntText = s => { const c = s.cnt || {}, a = []; for (const k of ['mics', 'plot', 'mons', 'patch', 'run', 'cues', 'ins', 'outs']) if (c[k]) a.push(pl(c[k], ...SEC[k].c)); if (c.files) a.push(pl(c.files, 'файл', 'файли', 'файлів')); return a.join(', '); };
const Filter = ({val, on, opts}) => html`<div class="flt" role="group">${opts.map(([k, l, n]) => html`<button key=${k} aria-pressed=${val === k} onClick=${() => on(k)}>${l}${n != null && html`<small>${n}</small>`}</button>`)}</div>`;
function Shows() {
  const {q, stage} = S.ui, all = Object.values(S.shows).filter(s => !s.off).sort((a, b) => a.title.localeCompare(b.title, 'uk'));
  const list = all.filter(s => (!q || norm(s.title).includes(norm(q))) && (!stage || s.stages?.[stage]));
  return html`<div><div class="bar"><h1>Вистави</h1><span class="sp"></span><${Me}/></div>
    <div class="search"><${Ic} n="search"/><input id="q-shows" type="search" placeholder="Назва вистави" aria-label="Пошук вистави" value=${q} onInput=${e => { S.ui.q = e.target.value; draw(); }}/></div>
    <${Filter} val=${stage} on=${k => { S.ui.stage = k; draw(); }} opts=${[['', 'Усі', all.length], ...['main', 'cam', 'him'].map(k => [k, STAGE_S[k], all.filter(s => s.stages?.[k]).length])]}/>
    <ul class="list">${list.map(s => html`<li key=${s.id}><button class="sh" onClick=${() => go('s-' + s.id)}><strong>${nice(s.title)}</strong><${Ic} n="fwd"/><span class="dim">${cntText(s) || 'Картка порожня'}</span></button></li>`)}</ul>
    ${!list.length && html`<p class="empty" style="padding-top:16px">${S.ok.shows ? 'Нічого не знайшлося.' : 'Завантажую репертуар…'}</p>`}
    ${W() && S.ok.shows && html`<button class="dash" style="margin-top:18px" onClick=${() => open('show', {title: q, main: stage === 'main', cam: stage === 'cam', him: stage === 'him'})}><${Ic} n="plus"/>Додати до репертуару</button>`}</div>`;
}
const Box = ({i, c, on, children}) => html`<${on ? 'button' : 'div'} class=${c} onClick=${on && (() => on(i))}>${children}<//>`;
const Mics = ({list, on}) => {
  const bars = list.filter(hung).sort((a, b) => num(a.bar) - num(b.bar) || num(a.n) - num(b.n)), rest = list.filter(i => !hung(i));
  return html`${rest.length > 0 && html`<div class="mics">${rest.map(i => { const r = SEC.mics.row(i); return html`<${Box} key=${i.id} i=${i} on=${on} c="mic"><b class=${'n ' + (i.clr || '')}>${i.n || '–'}</b><span><strong>${r.main}</strong>${r.sub && html`<small>${r.sub}</small>`}</span><//>`; })}</div>`}
    ${bars.length > 0 && html`<div class="bars">${bars.map(i => { const r = SEC.mics.row(i); return html`<${Box} key=${i.id} i=${i} on=${on} c="hang"><span class="lb"><strong>${r.main}</strong><small>${r.sub}</small></span><span class="ln">${chans(i).map((n, k, all) => { const p = seats(spots(i), all.length), l = levels(p, innerWidth < 640 ? innerWidth - 52 : 280, 44); return html`<span class="pk" style=${pin(p[k], l[k])}><b class=${'n ' + (i.clr || '')}>${n || '–'}</b></span>`; })}</span><//>`; })}</div>`}`;
};
const editItem = (sid, sec, it) => {
  const X = SEC[sec], l = itemsOf(sid, sec);
  if (it) { const {id, sec: _, ua, ub, ...d} = it; if (sec === 'mics') d.on ||= ''; if (hung(d)) { d.n = (d.ch = chans(d))[0]; if (d.pos) d.at = seats(spots(d), d.hang || 1); } return open('item', d, {sid, sec, id}); }
  open('item', nextItem(sid, sec, l), {sid, sec});
};
function nextItem(sid, sec, l = itemsOf(sid, sec), prev = {}) {
  const X = SEC[sec], ord = l.reduce((m, i) => Math.max(m, i.ord || 0), 0) + 10, last = l[l.length - 1], keepK = {mics: ['type'], ins: ['sock'], patch: ['what'], outs: ['sock']}[sec] || [];
  const d = {ord}; for (const [k] of X.f) d[k] = '';
  if (X.f[0][0] === 'n') { const n = l.length ? num(last.n) : 0; if (n < 1e9 && (l.length === 0 ? sec !== 'outs' && sec !== 'mons' : /^\d+([.,]\d+)?$/.test(String(last.n).trim()))) d.n = String(Math.floor(n) + 1); }
  if (sec === 'mics') {                                                // у підвісів каналів кілька: наступний рахуємо від найбільшого
    const top = Math.max(...l.flatMap(chans).map(num).filter(n => n < 1e9)); if (top > 0) d.n = String(Math.floor(top) + 1);
    d.on = ''; if (hung(prev)) Object.assign(d, {on: 'bar', hang: prev.hang || 1});
  }
  for (const k of keepK) if (prev[k]) d[k] = prev[k];
  return d;
}
/* Канали підвісів у формі: що вписали, те й лишаємо, іншим пропонуємо наступні вільні */
function hungCh(d, x) {
  const busy = new Set(itemsOf(x.sid, 'mics').filter(i => i.id !== x.id).flatMap(chans)), r = [];
  for (let k = 0; k < (d.hang || 1); k++) {
    let v = d.ch?.[k] ?? (k ? parseInt(r[k - 1]) + 1 : d.n ?? '');
    if (d.ch?.[k] == null && k) { while (busy.has(String(v))) v++; v = v > 0 ? String(v) : ''; }
    r.push(v);
  }
  return r;
}
let mouse = false;
/* Тягнемо позначку вздовж штанкета. Торкнулися й відпустили на місці — отже, хочуть вписати канал */
function grab(e, k, n) {
  mouse = e.pointerType === 'mouse'; if (e.button) return;
  const el = e.currentTarget, tap = e.target.closest('input,button'), way = el.parentElement.clientWidth - el.offsetWidth, x0 = e.clientX, p0 = seats(S.ui.sheet.d.at, n)[k]; let on = false;
  const move = v => {
    if (!on && Math.abs(v.clientX - x0) < 5) return;
    if (!on) { on = true; el.setPointerCapture?.(v.pointerId); }
    slide(k, p0 + (v.clientX - x0) / way * 200);
  };
  const end = v => {
    for (const t of ['pointerup', 'pointercancel']) removeEventListener(t, end);
    removeEventListener('pointermove', move);
    if (mouse && !on && v.type === 'pointerup') { tap?.focus(); tap?.select?.(); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
function slide(k, v) {
  if (!S.ui.sheet) return;
  const at = [...(S.ui.sheet.d.at || [])]; v = Math.round(Math.max(-100, Math.min(100, v))); at[k] = Math.abs(v) < 4 ? 0 : v;       // біля центру прилипає до центру
  setD({at});
}
function Bar() {                                                       // скільки підвісів, який у кого канал і де він висить
  const {d, x} = S.ui.sheet, ch = hungCh(d, x), n = ch.length, p = seats(d.at, n), l = levels(p, Math.min(innerWidth, 620) - 32, 52);
  return html`<div class="fld"><${Step} label="Підвісів на ньому" v=${n} show=${String(n)} d=${1} min=${1} on=${v => setD({hang: Math.min(12, v)})}/></div>
    <fieldset class="fld"><legend>${n > 1 ? 'Канали підвісів і їхнє місце' : 'Канал підвісу і його місце'}</legend>
      <div class="ln edit">${ch.map((v, k) => html`<span class="pk" key=${k} style=${pin(p[k], l[k])} onPointerDown=${e => grab(e, k, n)} onMouseDown=${e => mouse && e.preventDefault()}>
        <button type="button" class="kb" role="slider" aria-label=${n > 1 ? `Місце ${k + 1}-го підвісу` : 'Місце підвісу'} aria-valuemin="-100" aria-valuemax="100" aria-valuenow=${p[k]} aria-valuetext=${p[k] ? `${p[k] < 0 ? 'лівіше' : 'правіше'} центру на ${Math.abs(p[k])} %` : 'центр'}
          onKeyDown=${e => { const s = {ArrowLeft: -5, ArrowRight: 5}[e.key]; if (s) { e.preventDefault(); slide(k, seats(S.ui.sheet.d.at, n)[k] + s); } }}><${Ic} n="slide"/></button>
        <input id=${'f-ch' + k} inputmode="numeric" autocomplete="off" aria-label=${n > 1 ? `Канал ${k + 1}-го підвісу` : 'Канал підвісу'} value=${v} onInput=${e => { const a = [...(d.ch || [])]; a[k] = e.target.value.replace(/,/g, ''); setD({ch: a}); }}/></span>`)}</div>
      <p class="dim">Тягніть позначку ліворуч або праворуч. Риска над штанкетом – центр.</p>
      ${d.at?.some(Number.isFinite) && html`<div><button type="button" class="link" style="padding:0" onClick=${() => setD({at: null})}>${n > 1 ? 'Розставити рівномірно' : 'Повернути в центр'}</button></div>`}</fieldset>`;
}
function Section({sid, sec}) {
  const X = SEC[sec], list = itemsOf(sid, sec), ok = S.ok['i' + sid];
  return html`<section id=${'sec-' + sec}><div class="hd"><h2>${X.t}${list.length ? html` <span class="cnt">${qty(list)}</span>` : ''}</h2>
      ${W() && list.length > 0 && html`<button class="btn" onClick=${() => editItem(sid, sec)}>Додати</button><${IcBtn} n="dots" label=${`${X.t}: більше дій`} on=${() => open('menu', {}, {k: 'sec', sid, sec})}/>`}</div>
    ${!list.length ? html`<p class="empty">${ok ? X.e : 'Завантажую…'}</p>${W() && ok && html`<div class="btns"><button class="btn" onClick=${() => editItem(sid, sec)}><${Ic} n="plus"/>${X.add}</button><button class="btn" onClick=${() => open('menu', {}, {k: 'sec', sid, sec})}>Списком</button></div>`}`
    : sec === 'mics' ? html`<${Mics} list=${list} on=${W() ? i => editItem(sid, sec, i) : null}/>`
    : html`<ul class="rows">${list.map((i, k) => html`<li key=${i.id}><button class="row" disabled=${!W()} onClick=${() => editItem(sid, sec, i)}><span class=${'n' + (i.clr && i.clr !== 'white' ? ' ' + i.clr : '')}>${sec === 'run' ? k + 1 : i.n || '–'}</span><${RowTx} r=${X.row(i)}/></button></li>`)}</ul>`}</section>`;
}
const Grid = ({sid, list}) => html`<div class="files">${list.map(f => f.url
  ? html`<a key=${f.id} class="file" href=${/^https:\/\//.test(f.url) ? f.url : undefined} target="_blank" rel="noopener"><${Ic} n="link"/><span>${f.name}</span></a>`
  : html`<button key=${f.id} class="file" onClick=${() => { S.toast = null; S.ui.view = {sid, id: f.id}; push(); draw(); }}>${/^image/.test(f.mime) ? html`<img src=${'/_blob/' + f.aid} alt="" loading="lazy"/>` : html`<${Ic} n="file"/>`}<span>${f.name}</span></button>`)}</div>`;
function Files({sid, part}) {
  const list = itemsOf(sid, 'files', part), can = W() && S.assets;
  return html`<section id="sec-files"><div class="hd"><h2>Файли й фото${list.length ? html` <span class="cnt">${list.length}</span>` : ''}</h2></div>
    ${list.length > 0 && html`<${Grid} sid=${sid} list=${list}/>`}
    ${!list.length && html`<p class="empty">${part === 'eng' ? 'Фото комутації, схеми сцени, розкладки стійки.' : 'Скан або PDF партитури, посилання на папку проекту.'}</p>`}
    ${S.up && html`<p class="dim" role="status">Завантажую ${S.up.i} з ${S.up.n}…</p>`}
    ${W() && html`<div class="btns" style="margin-top:12px">${can && html`<label class="btn up"><${Ic} n="photo"/>Фото${S.owner ? ' або PDF' : ''}<input type="file" multiple accept=${S.owner ? 'image/*,application/pdf' : 'image/*'} disabled=${!!S.up} onChange=${ev => { const fs = [...ev.target.files]; ev.target.value = ''; upload(sid, part, fs); }}/></label>`}
      <button class="btn" onClick=${() => open('link', {name: '', url: ''}, {sid, part})}><${Ic} n="link"/>Посилання</button>
      ${list.some(f => f.url) && html`<button class="btn" onClick=${() => open('menu', {}, {k: 'links', sid, part})}>Прибрати посилання</button>`}</div>`}</section>`;
}
async function shrink(f) {            // фото з телефона по 5–10 МБ: зменшуємо до 2400 px
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || !self.createImageBitmap) return f;
  const b = await createImageBitmap(f), k = Math.min(1, 2400 / Math.max(b.width, b.height));
  if (k === 1 && f.size < 1.5e6) return f;
  const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, 'image/jpeg', .86)) || f;
}
async function upload(sid, part, files) {
  for (const [k, f] of files.entries()) {
    S.up = {i: k + 1, n: files.length}; draw();
    try {
      const b = await shrink(f).catch(() => f), r = await S.assets.upload(b, {type: b.type || f.type});
      putItem(sid, 'files', 'f' + rnd(8), {part, name: f.name.replace(/\.[^.]+$/, '') || 'Фото', aid: r.id, mime: r.contentType, ord: Date.now() + k});
    } catch (err) { toast(err?.code === 'unsupported_type' ? 'Такий файл додати не можна: підійдуть фото' + (S.owner ? ' або PDF' : '') : err?.code === 'too_large' ? 'Файл завеликий, межа 32 МБ' : err?.code === 'quota_or_state' ? 'Місце для файлів закінчилося' : 'Файл не завантажився, спробуйте ще раз'); }
  }
  S.up = null; draw();
}
function History({sid}) {
  useEffect(() => { loadHist(sid); }, [sid]);
  const l = histOf(sid).filter(e => st(e) === 'done').slice(0, 12);
  if (!l.length) return null;
  return html`<section><div class="hd"><h2>Як проходила</h2></div><ul class="list">${l.map(e => html`<li key=${e.id}><${LogRow} e=${e} plain/></li>`)}</ul></section>`;
}
function ShowPage({id}) {
  const s = S.shows[id], part = seg();
  useEffect(() => { subItems(id); }, [id, S.ok.shows]);
  if (!s) return html`<div><div class="bar"><${IcBtn} n="back" label="Назад" c="pull" on=${back}/></div><p class="empty">${S.ok.shows ? 'Цієї вистави вже немає в репертуарі.' : 'Завантажую…'}</p></div>`;
  const jump = k => document.getElementById('sec-' + k)?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'});
  return html`<div class="card"><div class="bar"><${IcBtn} n="back" label="Назад" c="pull" on=${back}/><span class="sp"></span>${W() && html`<${IcBtn} n="dots" label="Дії з карткою" on=${() => open('menu', {}, {k: 'show', id})}/>`}</div>
    <h1><span class="tape xl white">${nice(s.title)}</span></h1><p class="where">${Object.keys(STAGE_S).filter(k => s.stages?.[k]).map(k => STAGE[k]).join(', ') || 'Сцена не вказана'}</p>
    <${Seg}/>
    <div class="jump">${SECS[part].map(k => html`<button key=${k} onClick=${() => jump(k)}>${SEC[k].t}<small>${qty(itemsOf(id, k)) || ''}</small></button>`)}<button onClick=${() => jump('files')}>Файли<small>${itemsOf(id, 'files', part).length || ''}</small></button></div>
    <section id="sec-note"><${Note} key=${id + part} id=${`card-${part}`} label=${part === 'eng' ? 'Особливості для інженера' : 'Особливості проекту та In/Out-листа'} value=${s.note?.[part] || ''} ph=${part === 'eng' ? 'Усе, що не лягло в списки нижче' : 'Версія проекту, нестандартні виходи, що перевірити перед стартом'} onSave=${t => write(`shows/${id}`, 'merge', {note: {[part]: t}, ua: Date.now(), ub: S.me || null})}/></section>
    ${SECS[part].map(k => k === 'plot' ? PLOT && html`<${PLOT.Plans} key=${k} sid=${id}/>` : html`<${Section} key=${k} sid=${id} sec=${k}/>`)}
    <${Files} key=${'f' + part} sid=${id} part=${part}/>
    <${History} sid=${id}/><${Foot} x=${[s, ...Object.values(S.items[id] || {})].reduce((a, b) => (b.ua || 0) > (a.ua || 0) ? b : a, {})}/></div>`;
}

/* ================= журнал ================= */
const LogRow = ({e, plain}) => { const is = incs(e), c = crew(e); return html`<button class="jr" onClick=${() => go(e.id)}><span class="d"><b>${+e.date.slice(8)}</b>${plain ? MONG[+e.date.slice(5, 7) - 1].slice(0, 4) : DOW[dow(e.date)]}</span><span class="bd">
  ${!plain && html`<${Tape} e=${e} size="s"/>`}<p>${j(e.start && e.end && `${e.start}–${e.end}`, plain ? where(e) : low(where(e)))}</p>${c.length > 0 && html`<p>${c.map(x => surname(x.name)).join(', ')}</p>`}
  ${is.map(i => html`<p class="bad" key=${i.id}>${i.m != null ? `${hm(i.m)} ` : ''}${incText(i)}</p>`)}</span></button>`; };
function Log() {
  const m = S.ui.month, f = S.ui.logf, all = monthDays(m).reverse().flatMap(d => [...(S.byDate[d] || [])].reverse()).filter(e => st(e) === 'done' || st(e) === 'live');
  const F = {'': () => true, bad: e => incs(e).length > 0, me: e => !!e.crew?.[S.me]}, list = all.filter(F[f]);
  return html`<div><${MonthNav}/><div class="head"><h1>Журнал</h1></div>
    <${Filter} val=${f} on=${k => { S.ui.logf = k; draw(); }} opts=${[['', 'Усі', all.length], ['bad', 'Зі збоями', all.filter(F.bad).length], ['me', 'Мої', all.filter(F.me).length]]}/>
    ${list.length ? html`<ul class="list" id="log">${list.map(e => html`<li key=${e.id}><${LogRow} e=${e}/></li>`)}</ul>`
      : html`<p class="empty" style="padding:8px 0 16px">${!S.ok['m' + m] ? 'Завантажую…' : all.length ? 'За цим фільтром записів немає.' : 'За цей місяць ще нічого не внесено. Відкрийте показ у плані й натисніть «Почати виставу» або «Внести, як пройшло».'}</p>`}
    ${W() && html`<button class="dash" style="margin-top:16px" onClick=${() => newEvent(m === today().slice(0, 7) ? today() : `${m}-01`)}><${Ic} n="plus"/>Внести виставу, якої немає в плані</button>`}</div>`;
}

/* ================= години ================= */
const RATE = [['mon', 'За понеділок', r => r.mon], ['tour', 'За гастрольний день', r => r.days], ['ot', 'За годину переробки', r => r.ot], ['rent', 'За оренду', r => r.rent]];
const rates = () => S.priv?.rates || local.get('rates') || {};
const money = n => `${Math.round(n).toLocaleString('uk-UA')} грн`;
const f1 = n => String(+n.toFixed(1)).replace('.', ',');
const Z = {n: 0, h: 0, ot: 0, rent: 0, mon: 0, days: 0, list: []};
function HoursPage() {
  const m = S.ui.month, R = monthStats(m), id = S.ui.who || S.me, r = R[id] || Z, p = S.people[id], isMe = id === S.me, rt = rates();
  const total = RATE.reduce((a, [k, , f]) => a + (rt[k] || 0) * f(r), 0), has = RATE.some(([k]) => rt[k]);
  const rows = Object.values(S.people).filter(x => !x.off && (R[x.id] || x.role !== 'oth')).sort((a, b) => (R[b.id]?.h || 0) - (R[a.id]?.h || 0) || (a.ord || 0) - (b.ord || 0));
  const text = () => [`${p.name}, ${low(monthName(m))}`, `Показів: ${r.n}`, `Годин: ${dur(r.h * 60)}`, `Понеділків: ${r.mon}`, `Гастрольних днів: ${r.days}`, `Оренд: ${r.rent}`, `Переробка: ${f1(r.ot)} год`, isMe && has && `Доплати: ${money(total)}`, '', ...r.list.map(e => `${e.date.slice(8)}.${e.date.slice(5, 7)} ${e.title}, ${low(where(e))}: ${dur(hoursOf(e, id) * 60)}`)].filter(x => x !== false).join('\n');
  return html`<div><${MonthNav}/>
    ${!p ? html`<div class="head"><h1>Години</h1></div><p class="empty">Виберіть себе в списку команди, і тут буде ваш підсумок за місяць.</p><div class="btns" style="margin-top:12px"><button class="btn pri" onClick=${() => open('who')}>Хто я</button></div>` : html`
    <div class="head"><h1>${isMe ? 'Мої години' : p.name}</h1>${!isMe && html`<p><button class="link" style="padding:0" onClick=${() => { S.ui.who = ''; draw(); }}>До моїх годин</button></p>`}</div>
    <div class="sum"><output class="big">${Math.floor(r.h)}<small> год </small>${Math.round(r.h * 60) % 60 ? html`${Math.round(r.h * 60) % 60}<small> хв</small>` : ''}</output>
      <dl class="figs">${[[word(r.n, 'Показ', 'Покази', 'Показів'), r.n], [word(r.mon, 'Понеділок', 'Понеділки', 'Понеділків'), r.mon], [word(r.days, 'День гастролей', 'Дні гастролей', 'Днів гастролей'), r.days], [word(r.ot, 'Година переробки', 'Години переробки', 'Годин переробки'), f1(r.ot)]].map(([t, v]) => html`<div><dt>${t}</dt><dd>${v}</dd></div>`)}</dl>
      ${isMe && html`<div class="pay">${has ? html`<span>Доплати за ${low(monthName(m))}</span><b>${money(total)}</b><span class="dim">${RATE.filter(([k, , f]) => rt[k] && f(r)).map(([k, l, f]) => `${low(l)}: ${f1(f(r))} × ${rt[k]}`).join('; ') || 'Поки нічого рахувати.'}</span>` : html`<span>Вкажіть свої ставки, і застосунок порахує доплати. Ставки бачите тільки ви.</span>`}
        <div class="btns"><button class="btn" onClick=${() => open('rates', {...Object.fromEntries(RATE.map(([k]) => [k, rt[k] ? String(rt[k]) : '']))})}>${has ? 'Змінити ставки' : 'Вказати ставки'}</button></div></div>`}
      ${r.list.length > 0 && html`<div class="btns" style="margin-top:12px">${SOLO?.native?.share ? html`<button class="btn" onClick=${() => phone('share', text())}><${Ic} n="link"/>Поділитися підсумком</button>`
        : html`<button class="btn" onClick=${async () => { const t = text(); try { await navigator.clipboard.writeText(t); toast('Підсумок скопійовано'); } catch { open('text', {}, {t}); } }}><${Ic} n="copy"/>Скопіювати підсумок</button>`}</div>`}</div>
    ${r.list.length > 0 && html`<div class="sect"><h2>${isMe ? 'Мої покази' : 'Покази'}</h2><ul class="list">${[...r.list].reverse().map(e => html`<li key=${e.id}><button class="jr" onClick=${() => go(e.id)}><span class="d"><b>${+e.date.slice(8)}</b>${DOW[dow(e.date)]}</span><span class="bd"><${Tape} e=${e} size="s"/><p>${dur(hoursOf(e, id) * 60)}${e.crew[id].ot ? `, переробка ${f1(e.crew[id].ot)} год` : ''}</p></span></button></li>`)}</ul></div>`}`}
    <div class="sect"><h2>Увесь цех</h2><table><thead><tr><th>Хто</th><th>Показів</th><th>Годин</th><th>Пн</th><th>Гастр.</th><th>Перер.</th></tr></thead><tbody>${rows.map(x => { const y = R[x.id] || Z; return html`<tr key=${x.id} class=${x.id === S.me ? 'mine' : ''}><td><button onClick=${() => { S.ui.who = x.id === S.me ? '' : x.id; draw(); scrollTo(0, 0); }}>${surname(x.name)}</button></td>${[y.n, f1(y.h), y.mon, y.days, f1(y.ot)].map(v => html`<td class=${v == 0 ? 'dim' : ''}>${v}</td>`)}</tr>`; })}</tbody></table></div></div>`;
}

/* ================= команда ================= */
function Team() {
  const all = Object.values(S.people).filter(p => !p.off).sort((a, b) => (a.ord ?? 99) - (b.ord ?? 99) || a.name.localeCompare(b.name, 'uk')), me = S.people[S.me], marks = all.some(p => p.shift);
  return html`<div><div class="bar"><${IcBtn} n="back" label="Назад" c="pull" on=${back}/><span class="sp"></span></div><div class="head" style="padding-top:0"><h1>Команда</h1><p>${me ? html`Ви: ${me.name}. ` : ''}<button class="link" style="padding:0" onClick=${() => open('who')}>${me ? 'Це не я' : 'Вибрати себе'}</button></p></div>
    ${Object.keys(ROLE).map(r => { const l = all.filter(p => p.role === r); return l.length > 0 && html`<div class="sect" style="margin-top:20px"><h2>${ROLE[r]}</h2><ul class="ppl">${l.map(p => html`<li key=${p.id}><button class=${marks ? 'pp' : 'pp nm'} disabled=${!W()} onClick=${() => open('person', {name: p.name, role: p.role, shift: p.shift || '', pos: p.pos || ''}, {id: p.id})}>${marks && html`<i class=${p.shift || ''}></i>`}<span>${p.name}${(p.pos || p.shift) && html`<small>${cap(j(p.pos, p.shift && low(SHIFT[p.shift])))}</small>`}</span>${W() && html`<span class="dim"><${Ic} n="edit"/></span>`}</button></li>`)}</ul></div>`; })}
    ${W() && html`<button class="dash" style="margin-top:20px" onClick=${() => open('person', {name: '', role: 'eng', shift: '', pos: ''})}><${Ic} n="plus"/>Додати людину</button>`}
    ${SOLO && html`<section class="sect"><h2>Записи на цьому телефоні</h2><p class="empty">Усе, що ви вносите, зберігається в цьому телефоні й працює без інтернету. Час від часу робіть копію, наприклад на Google Диск: з неї можна відновити записи й фото на новому телефоні. У копії є й ваші ставки.</p>
      <div class="btns"><button class="btn" onClick=${() => phone('backup', `zvukotseh-${today()}.zip`)}><${Ic} n="file"/>Зберегти копію</button><button class="btn" onClick=${() => open('restore')}><${Ic} n="undo"/>Відновити з копії</button></div><p class="who">Звукоцех ${SOLO.version}</p></section>`}
    ${S.owner && !SOLO && html`<div class="last" style="margin-top:24px"><p>Щоб колеги могли вносити записи, запросіть їх за електронною поштою з роллю Editor. Кнопка Share є вгорі, коли застосунок відкрито на компʼютері.</p></div>`}</div>`;
}

/* ================= аркуші ================= */
function Fld({f: [k, label, type = 'text', opts]}) {
  const d = S.ui.sheet.d, v = d[k] ?? '', id = 'f-' + k, on = e => setD({[k]: e.target.value});
  if (type === 'bool') return html`<label class="chk"><input type="checkbox" id=${id} checked=${!!v} onChange=${e => setD({[k]: e.target.checked})}/>${label}</label>`;
  if (type === 'color') return html`<fieldset class="fld"><legend>${label}</legend><div class="clrs">${CLR.map(([c, n]) => html`<button type="button" class=${c} aria-label=${n} aria-pressed=${v === c} onClick=${() => setD({[k]: v === c ? '' : c})}><${Ic} n="check"/></button>`)}</div></fieldset>`;
  if (type === 'chips') return html`<fieldset class="fld"><legend>${label}</legend><div class="opts">${opts.map(([c, n, sw]) => html`<button type="button" class=${'opt' + (v === c ? ' on' : '')} aria-pressed=${v === c} onClick=${() => setD({[k]: c})}>${sw && html`<span class=${'sw ' + sw}></span>`}${n}</button>`)}</div></fieldset>`;
  return html`<div class="fld"><label for=${id}>${label}</label>
    ${type === 'area' ? html`<textarea id=${id} value=${v} onInput=${on}></textarea>` : html`<input id=${id} type=${['date', 'time'].includes(type) ? type : 'text'} inputmode=${type === 'num' ? 'numeric' : type === 'dec' ? 'decimal' : type === 'url' ? 'url' : 'text'} autocomplete="off" value=${v} onInput=${on}/>`}
    ${opts && html`<div class="opts">${opts.map(o => html`<button type="button" class=${'opt' + (v === o ? ' on' : '')} aria-pressed=${v === o} onClick=${() => setD({[k]: v === o ? '' : o})}>${o}</button>`)}</div>`}</div>`;
}
const pieces = s => s.split(',').map(x => x.trim()).filter(Boolean);
const hasPhrase = (s, t) => pieces(s).some(x => x.toLowerCase() === t.toLowerCase());
const phrase = (s, t) => { const a = pieces(s), r = hasPhrase(s, t) ? a.filter(x => x.toLowerCase() !== t.toLowerCase()) : [...a, low(t)]; return r.map((x, i) => i ? x : cap(x)).join(', '); };
const PeoplePick = ({sel, on, first}) => Object.keys(ROLE).sort((a, b) => (b === first) - (a === first)).map(r => { const l = Object.values(S.people).filter(p => !p.off && p.role === r).sort((a, b) => (a.ord ?? 99) - (b.ord ?? 99)); return l.length > 0 && html`<h3>${ROLE[r]}</h3>${l.map(p => html`<button key=${p.id} aria-pressed=${sel(p.id)} onClick=${() => on(p)}><span class="box"><${Ic} n="check"/></span><span>${p.name}${p.shift ? html`<small>${SHIFT[p.shift]}</small>` : ''}</span></button>`)}`; });
const Acts = ({list}) => html`<div class="acts">${list.filter(Boolean).map(([ic, t, f]) => html`<button key=${t} onClick=${f}><${Ic} n=${ic}/>${t}</button>`)}</div>`;

const SHEET = {
  event: ({d, x}) => { const q = norm(d.title), sug = q && S.ui.sheet.sug ? Object.values(S.shows).filter(s => !s.off && norm(s.title).includes(q)).slice(0, 5) : []; return {
    title: x.id ? 'Змінити показ' : 'Нова вистава у плані', save: saveEvent,
    body: html`<div class="fld"><label for="f-title">Назва</label><input id="f-title" autocomplete="off" value=${d.title} onInput=${e => { S.ui.sheet.sug = true; setD({title: e.target.value, sid: null}); }}/></div>
      ${sug.length > 0 && html`<div class="sug">${sug.map(s => html`<button type="button" key=${s.id} onClick=${() => { S.ui.sheet.sug = false; const k = ['main', 'cam', 'him'].filter(z => s.stages?.[z]); setD({title: s.title, sid: s.id, ...(d.stage !== 'tour' && k.length && !k.includes(d.stage) ? {stage: k[0]} : {})}); }}>${s.title}<small>${Object.keys(s.stages || {}).filter(z => s.stages[z]).map(z => low(STAGE_S[z])).join(', ')}</small></button>`)}</div>`}
      <${Fld} f=${['kind', 'Що це', 'chips', Object.entries(KIND).map(([k, v]) => [k, v.n])]}/>
      <div class="two"><${Fld} f=${['date', 'Дата', 'date']}/><${Fld} f=${['time', 'Початок', 'time']}/></div>
      <${Fld} f=${['stage', 'Сцена', 'chips', [...Object.entries(STAGE_S), ['', 'Не вказувати']]]}/>
      ${d.stage === 'tour' && html`<${Fld} f=${['city', 'Місто']}/>`}
      ${d.stage !== 'tour' && html`<${Fld} f=${['shift', 'Зміна', 'chips', [...['red', 'blue', 'mon'].map(k => [k, SHIFT_S[k], k]), ['', 'Без зміни']]]}/>`}`}; },
  time: ({d, x}) => ({title: 'Час показу', save: saveTime, body: html`<div class="two"><${Fld} f=${['start', 'Початок', 'time']}/><${Fld} f=${['end', 'Кінець', 'time']}/></div><${Fld} f=${['brk', 'Антракт, хвилин', 'num', ['15', '20', '25']]}/><p class="dim">Не памʼятаєте часу? Залиште порожнім: показ усе одно запишеться як проведений.</p>`}),
  inc: ({d, x}) => { const e = S.events[x.id], mics = e?.sid ? itemsOf(e.sid, 'mics').flatMap(i => chans(i).filter(Boolean).map(n => [n, hung(i) ? low(barName(i)) : i.who])) : []; return {
    title: 'Записати збій', save: saveInc,
    body: html`<div class="fld"><label for="f-txt">Що сталося</label><textarea id="f-txt" value=${d.txt} onInput=${v => setD({txt: v.target.value})}></textarea>
      <div class="opts">${TROUBLE[x.part].map(t => html`<button type="button" key=${t} class=${'opt' + (hasPhrase(d.txt, t) ? ' on' : '')} aria-pressed=${hasPhrase(d.txt, t)} onClick=${() => setD({txt: phrase(d.txt, t)})}>${t}</button>`)}</div></div>
      ${mics.length > 0 && html`<fieldset class="fld"><legend>Мікрофон</legend><div class="opts">${mics.map(([n, who]) => html`<button type="button" class=${'opt' + (d.mic === n ? ' on' : '')} aria-pressed=${d.mic === n} onClick=${() => setD({mic: d.mic === n ? '' : n})}>${n}${who ? ` ${who}` : ''}</button>`)}</div></fieldset>`}
      <fieldset class="fld"><legend>Чия частина</legend><div class="opts">${['eng', 'dir'].map(p => html`<button type="button" class=${'opt' + (x.part === p ? ' on' : '')} onClick=${() => { x.part = p; draw(); }}>${PART[p]}</button>`)}</div></fieldset>`}; },
  crew: ({x}) => { const e = S.events[x.id]; return {title: x.part === 'eng' ? 'Інженери на показі' : 'Звукорежисери на показі', done: true, body: html`<div class="pick"><${PeoplePick} first=${x.part} sel=${id => e?.crew?.[id]?.r === x.part} on=${p => putEv(x.id, {crew: {[p.id]: e.crew?.[p.id]?.r === x.part ? null : {r: x.part}}})}/></div>`}; },
  item: ({d, x}) => { const X = SEC[x.sec], l = X.seq && x.id ? itemsOf(x.sid, x.sec) : [], k = l.findIndex(i => i.id === x.id);
    const mv = o => { const a = l[k], b = l[k + o]; if (!b) return; write(`shows/${x.sid}/items/${a.id}`, 'merge', {ord: b.ord}); write(`shows/${x.sid}/items/${b.id}`, 'merge', {ord: a.ord}); S.ui.sheet.d.ord = b.ord; S.ui.sheet.o = JSON.stringify({...JSON.parse(S.ui.sheet.o), ord: b.ord}); draw(); };
    return {title: x.id ? X.t : X.add, save: () => saveItem(), more: !x.id && (() => saveItem(true)), body: html`
      ${X.h && html`<${Fld} f=${['on', 'Мікрофон', 'chips', [['', 'Звичайний'], ['bar', 'Підвіс на штанкеті']]]}/>`}
      ${(X.h && hung(d) ? X.h : X.f).map(f => f[0] === 'hang' ? html`<${Bar} key="hang"/>` : html`<${Fld} key=${f[0]} f=${f}/>`)}
      ${x.id && html`<div class="btns">${X.seq && html`<button type="button" class="btn" disabled=${k <= 0} onClick=${() => mv(-1)}><${Ic} n="up"/>Вище</button><button type="button" class="btn" disabled=${k < 0 || k >= l.length - 1} onClick=${() => mv(1)}><${Ic} n="down"/>Нижче</button>`}
        <button type="button" class="btn" onClick=${() => { const it = S.items[x.sid]?.[x.id]; close(); if (it) delItem(x.sid, it); }}><${Ic} n="trash"/>Видалити</button></div>`}`}; },
  paste: ({d, x}) => { const X = SEC[x.sec], rows = parse(x.sec, d.txt || ''), cols = pasteCols(x.sec); return {title: `${X.t}: списком`, save: () => savePaste(rows), saveT: rows.length ? `Додати ${rows.length}` : 'Додати', body: html`
      <p class="dim">Один рядок — один запис. Можна вставити скопійовані клітинки з таблиці або розділяти поля крапкою з комою в такому порядку: ${cols.map(c => low(c[1].split(':')[0])).join('; ')}.${X.h ? ' Підвіси пишіть так: 17, 18; Штанкет 5.' : ''}</p>
      <div class="fld"><label for="f-txt">Список</label><textarea id="f-txt" style="min-height:170px" value=${d.txt || ''} onInput=${e => setD({txt: e.target.value})}></textarea></div>
      ${rows.length > 0 && html`<div><p class="dim">Так це запишеться:</p><ul class="prev">${rows.slice(0, 6).map(r => { const y = X.row(r); return html`<li>${r.n ? html`<b>${r.n}</b> ` : ''}${j(y.at, y.main, y.sub)}</li>`; })}</ul>${rows.length > 6 && html`<p class="dim">і ще ${rows.length - 6}</p>`}</div>`}`}; },
  copy: ({x}) => { const l = Object.values(S.shows).filter(s => s.id !== x.sid && s.cnt?.[x.sec]).sort((a, b) => a.title.localeCompare(b.title, 'uk')); return {title: 'З якої вистави', body: l.length ? html`<div class="acts">${l.map(s => html`<button key=${s.id} onClick=${() => copyFrom(s.id)}><${Ic} n="copy"/><span>${s.title}<br/><small class="dim">${pl(s.cnt[x.sec], ...SEC[x.sec].c)}</small></span></button>`)}</div>` : html`<p class="empty">Поки немає жодної вистави із заповненим розділом «${SEC[x.sec].t}».</p>`}; },
  show: ({d, x}) => ({title: x.id ? 'Змінити виставу' : 'Нова вистава', save: saveShow, body: html`<${Fld} f=${['title', 'Назва']}/><fieldset class="fld"><legend>Де йде</legend>${['main', 'cam', 'him'].map(k => html`<${Fld} key=${k} f=${[k, STAGE[k], 'bool']}/>`)}</fieldset>`}),
  person: ({d, x}) => ({title: x.id ? 'Змінити дані' : 'Нова людина', save: savePerson, body: html`<${Fld} f=${['name', 'Прізвище та імʼя']}/><${Fld} f=${['role', 'Роль', 'chips', [['eng', 'Звукоінженер'], ['dir', 'Звукорежисер'], ['oth', 'Інше']]]}/><${Fld} f=${['shift', 'Зміна', 'chips', [['red', 'Червона', 'red'], ['blue', 'Синя', 'blue'], ['', 'Без зміни']]]}/><${Fld} f=${['pos', 'Посада, якщо окрема']}/>
      ${x.id && html`<div class="btns"><button type="button" class="btn" onClick=${() => { const id = x.id; close(); write(`people/${id}`, 'merge', {off: true}); toast('Прибрано з команди', () => write(`people/${id}`, 'merge', {off: null})); }}><${Ic} n="trash"/>Прибрати з команди</button></div>`}`}),
  who: () => ({title: 'Хто ви?', body: html`<p class="dim">Застосунок запамʼятає вас і підписуватиме ваші записи.</p><div class="pick"><${PeoplePick} sel=${id => id === S.me} on=${p => { setMe(p.id); close(); }}/></div>${W() && html`<button class="btn" onClick=${() => swap('person', {name: '', role: 'eng', shift: '', pos: ''}, {me: true})}>Мене немає в списку</button>`}`}),
  plan: () => ({title: 'План сцени', save: savePlan, body: html`<${Fld} f=${['name', 'Назва']}/><${Fld} f=${['bg', 'Контур сцени', 'chips', [['portal', 'З порталом'], ['box', 'Без порталу'], ['none', 'Порожньо']]]}/>`}),
  rates: () => ({title: 'Мої ставки', save: saveRates, body: html`<p class="dim">Скільки гривень доплачують саме вам. Колеги цих сум не бачать. Порожнє поле не рахується.</p>${RATE.map(([k, l]) => html`<${Fld} key=${k} f=${[k, `${l}, грн`, 'dec']}/>`)}`}),
  link: () => ({title: 'Додати посилання', save: saveLink, body: html`<${Fld} f=${['url', 'Адреса', 'url']}/><${Fld} f=${['name', 'Назва']}/>`}),
  offer: ({x}) => ({title: x.title, body: html`<p>${x.text}</p><div class="btns"><button type="button" class="btn pri" onClick=${() => { x.f(); close(); }}>${x.label}</button></div>`}),
  restore: () => ({title: 'Відновити з копії', body: html`<p>Записи й фото з копії замінять усе, що зараз є в застосунку на цьому телефоні.</p><div class="btns"><button class="btn pri" onClick=${() => { close(); phone('restore'); }}>Вибрати файл копії</button><button class="btn" onClick=${() => close()}>Не зараз</button></div>`}),
  text: ({x}) => ({title: 'Підсумок', body: html`<textarea readOnly style="min-height:260px" aria-label="Підсумок">${x.t}</textarea>`}),
  menu: ({x}) => {
    if (x.k === 'event') { const e = S.events[x.id]; if (!e) return {title: ''}; return {title: e.title, body: html`<${Acts} list=${[
      ['edit', 'Змінити дату, сцену або назву', () => swap('event', {title: e.title, sid: e.sid || null, kind: e.kind || 'show', date: e.date, time: e.time || '', stage: e.stage || '', city: e.city || '', shift: e.shift || ''}, {id: e.id})],
      st(e) === 'done' && e.t0 && e.date === today() && ['hours', 'Показ ще триває', () => { close(); putEv(e.id, {end: null, done: null}); }],
      st(e) === 'live' && SOLO?.native && ['hours', local.get('lit') ? 'Екран хай гасне, як звичайно' : 'Не гасити екран, поки йде показ', () => { local.set('lit', !local.get('lit')); close(); }],
      ['live', 'done'].includes(st(e)) && ['undo', 'Скинути час: ще не починали', () => { const o = {start: e.start ?? null, t0: e.t0 ?? null, end: e.end ?? null, brk: e.brk ?? null, br0: e.br0 ?? null, done: e.done ?? null}; close(); putEv(e.id, {start: null, t0: null, end: null, brk: null, br0: null, done: null}); toast('Час скинуто', () => putEv(e.id, o)); }],
      ['ban', e.cancel ? 'Повернути в план' : 'Скасувати показ', () => { close(); putEv(e.id, {cancel: e.cancel ? null : true}); }],
      ['trash', 'Видалити запис', () => { const {id, ...o} = e; close(() => { back(); write(`events/${id}`, 'del'); toast('Запис видалено', () => write(`events/${id}`, 'set', o)); }); }]]}/>`}; }
    if (x.k === 'show') { const s = S.shows[x.id]; if (!s) return {title: ''}; return {title: s.title, body: html`<${Acts} list=${[
      ['edit', 'Змінити назву або сцену', () => swap('show', {title: s.title, main: !!s.stages?.main, cam: !!s.stages?.cam, him: !!s.stages?.him}, {id: s.id})],
      ['plus', 'Поставити в план', () => { const k = ['main', 'cam', 'him'].find(z => s.stages?.[z]) || ''; swap('event', {title: s.title, sid: s.id, kind: 'show', date: today(), time: '', stage: k, city: '', shift: ''}); }],
      ['trash', 'Прибрати з репертуару', () => { close(() => { back(); write(`shows/${s.id}`, 'merge', {off: true}); toast('Прибрано з репертуару', () => write(`shows/${s.id}`, 'merge', {off: null})); }); }]]}/>`}; }
    if (x.k === 'plan') { const p = S.items[x.sid]?.[x.id]; if (!p) return {title: ''}; const pic = SOLO?.native?.picture || S.dl, how = SOLO ? 'Надіслати' : 'Зберегти'; return {title: p.name || 'План сцени', body: html`<${Acts} list=${[
      W() && ['edit', 'Назва й контур сцени', () => swap('plan', {name: p.name || '', bg: p.bg || 'portal'}, {sid: x.sid, id: x.id})],
      pic && ['photo', `${how} картинкою`, () => sendPlan(x.sid, p)], pic && ['file', `${how} світлу картинку, щоб надрукувати`, () => sendPlan(x.sid, p, true)],
      W() && ['copy', 'Зробити копію плану', () => { const {id, ord, ua, ub, sec, ...o} = p; close(() => PLOT.create(x.sid, {...o, name: `${p.name || 'План сцени'}, копія`})); }],
      W() && ['ban', 'Прибрати все з плану', () => { const none = o => Object.fromEntries(Object.keys(o || {}).map(k => [k, null])), w = `shows/${x.sid}/items/${x.id}`; close(); write(w, 'merge', {o: none(p.o), d: none(p.d)}); toast('План порожній', () => write(w, 'merge', {o: p.o || {}, d: p.d || {}})); }],
      W() && ['trash', 'Видалити план', () => close(() => { back(); delItem(x.sid, p, 'План видалено'); })]]}/>`}; }
    if (x.k === 'links') return {title: 'Прибрати посилання', body: html`<${Acts} list=${itemsOf(x.sid, 'files', x.part).filter(f => f.url).map(f => ['trash', f.name, () => { close(); delItem(x.sid, f, 'Посилання прибрано'); }])}/>`};
    const X = SEC[x.sec], l = itemsOf(x.sid, x.sec); return {title: X.t, body: html`<${Acts} list=${[
      ['list', 'Вставити списком', () => swap('paste', {txt: ''}, {sid: x.sid, sec: x.sec})],
      ['copy', 'Скопіювати з іншої вистави', () => swap('copy', {}, {sid: x.sid, sec: x.sec})],
      l.length > 0 && ['trash', `Очистити розділ (${qty(l)})`, () => { close(); for (const i of l) write(`shows/${x.sid}/items/${i.id}`, 'del'); recount(x.sid, x.sec); toast('Розділ очищено', () => { for (const {id, ...o} of l) write(`shows/${x.sid}/items/${id}`, 'set', o); recount(x.sid, x.sec); }); }]]}/>`};
  },
};

/* збереження з аркушів */
function saveEvent() {
  const {d, x} = S.ui.sheet, title = d.title.trim();
  if (!title) return fail('Вкажіть назву.');
  if (!/^\d{4}-\d\d-\d\d$/.test(d.date)) return fail('Вкажіть дату.');
  let sid = d.sid && norm(S.shows[d.sid]?.title) === norm(title) ? d.sid : Object.values(S.shows).find(s => norm(s.title) === norm(title))?.id || null;
  const tour = d.stage === 'tour';
  if (!sid && ['show', 'rpt'].includes(d.kind)) { sid = 'v' + rnd(7); write(`shows/${sid}`, 'set', {title, stages: d.stage && !tour ? {[d.stage]: true} : {}}); }
  const o = {title, sid, kind: d.kind, date: d.date, month: d.date.slice(0, 7), time: d.time || null, stage: d.stage, city: tour ? d.city.trim() || null : null, shift: tour ? 'tour' : d.shift || null};
  subMonth(o.month);
  if (x.id) { putEv(x.id, o); close(); return; }
  const id = `e-${d.date.replace(/-/g, '')}-${rnd(5)}`, same = (S.byDate[d.date] || []).filter(e => sid && e.sid === sid && e.stage === d.stage && !e.cancel);
  if (same.length) { o.n = same.length + 1; if (!same[0].n) putEv(same[0].id, {n: 1}); }
  write(`events/${id}`, 'set', {...strip(o), stage: o.stage, ua: Date.now(), ub: S.me || null});
  S.ui.date = d.date; S.ui.month = o.month;
  close(() => { if (d.date <= today()) go(id); else { if (S.ui.route.v !== 'plan') go('plan'); toast(`Додано в план на ${dayMonth(d.date)}`); } });
}
function saveTime() {
  const {d, x} = S.ui.sheet, e = S.events[x.id], brk = parseInt(d.brk) || null;
  if (d.start && !d.end && e.date === today()) {               // забули натиснути «Почати»: рахуємо від указаного часу
    const t = toD(e.date); t.setHours(...d.start.split(':').map(Number), 0, 0);
    if (t.getTime() > Date.now()) return fail('Цей час ще не настав.');
    putEv(e.id, {start: d.start, end: null, brk, br0: null, t0: t.getTime(), done: null, ...meIn(e)});
  } else if (d.end && !d.start) return fail('Вкажіть і початок.');
  else putEv(e.id, {start: d.start || null, end: d.end || null, brk, br0: null, done: true});
  close();
}
function saveInc() {
  const {d, x} = S.ui.sheet, e = S.events[x.id], txt = d.txt.trim();
  if (!txt && !d.mic) return fail('Опишіть, що сталося.');
  const live = e.t0 && st(e) === 'live' && !stale(e);
  putEv(e.id, {inc: {['i' + rnd(6)]: strip({txt, mic: d.mic, part: x.part, by: S.me, at: x.at, ...(live ? {m: Math.max(0, Math.floor((x.at - e.t0) / 6e4))} : {})})}});
  close(); toast('Збій записано');
}
function saveItem(more) {
  const {d, x} = S.ui.sheet, keys = SEC[x.sec].f.map(f => f[0]).filter(k => !['n', 'clr', 'p48'].includes(k));
  const {on, bar, hang, ch, at, pos, ...one} = d; let data = one;
  if (hung(d)) {
    const c = hungCh(d, x).map(v => String(v).trim());
    data = {on, hang: c.length, bar: (bar || '').trim().replace(/^штанкет\S*\s*/i, ''), n: c.some(Boolean) ? c.join(', ') : '', pos: at?.some(Number.isFinite) ? seats(at, c.length).join(', ') : '', type: d.type, clr: d.clr, note: d.note, ord: d.ord};
  } else if (!keys.some(k => String(d[k] || '').trim())) return fail('Заповніть хоча б одне поле, крім номера.');
  putItem(x.sid, x.sec, x.id || 'i' + rnd(8), data);
  if (!more) return close();
  derive(); swap('item', nextItem(x.sid, x.sec, undefined, d), {sid: x.sid, sec: x.sec}); toast('Додано');
  requestAnimationFrame(() => { document.querySelector('.sheet .body')?.scrollTo(0, 0); document.getElementById('f-' + (hung(d) ? 'bar' : SEC[x.sec].f[SEC[x.sec].f[0][0] === 'n' ? 1 : 0][0]))?.focus(); });
}
const pasteCols = sec => SEC[sec].f.filter(f => !['bool', 'color'].includes(f[2]));
/* Рядок про підвіси: «17, 18; Штанкет 5», «17–19 штанкет софітний», «Штанкет 3; 2 підвіси; Гармата; над хором» */
function parseHung(l) {
  const m = l.replace(/\t/g, ';').match(/^(.*?)штанкет[а-яіїєґ]*(.*)$/i), head = m && m[1].replace(/підвіс[а-яіїєґ]*/i, '');
  if (!m || /[^\d\s;,.+)–—-]/.test(head)) return null;                 // перед словом «штанкет» може бути лише канал
  const ch = (head.match(/\d+\s*[–—-]\s*\d+|\d+/g) || []).flatMap(t => { const [a, b] = t.split(/[–—-]/).map(Number); return b > a && b - a < 12 ? Array.from({length: b - a + 1}, (_, k) => String(a + k)) : t.match(/\d+/g); });
  const many = m[2].match(/(\d+)\s*підвіс[а-яіїєґ]*/i), rest = (many ? m[2].replace(many[0], '') : m[2]).split(';').map(t => t.replace(/^[\s,:№.]+|[\s,:]+$/g, ''));
  const [bar, ...add] = rest[0].split(',').map(t => t.trim()), more = [...add, ...rest.slice(1)].filter(Boolean);
  const type = more.length > 1 || HTYPE.some(t => norm(t) === norm(more[0])) ? more.shift() : '';
  return strip({on: 'bar', hang: Math.min(12, Math.max(1, ch.length, many ? +many[1] : 0)), bar, n: ch.join(', '), type, note: more.join('; ')});
}
function parse(sec, txt) {
  const cols = pasteCols(sec).map(c => c[0]), main = SEC[sec].seq ? (sec === 'run' ? 'do' : 'at') : sec === 'patch' ? 'from' : 'who';
  return txt.split(/\r?\n/).map(l => l.trimEnd()).filter(l => l.trim()).map(l => {
    const h = sec === 'mics' && parseHung(l); if (h) return h;
    const p = /\t/.test(l) ? l.split('\t') : l.split(';');
    if (p.length > 1) return Object.fromEntries(p.slice(0, cols.length).map((v, i) => [cols[i], i === cols.length - 1 ? p.slice(i).join('; ').trim() : v.trim()]).filter(([, v]) => v));
    const m = cols[0] === 'n' && l.trim().match(/^(\d+(?:[.,]\d+)?)[.)\s]+(.+)$/);   // «5 Гермес» або «5. Гермес»
    return m ? {n: m[1], [main]: m[2]} : {[main]: l.trim()};
  }).filter(o => Object.keys(o).length);
}
function savePaste(rows) {
  const {x} = S.ui.sheet; if (!rows.length) return fail('Вставте хоча б один рядок.');
  addMany(x.sid, x.sec, rows); close(); toast(`Додано: ${pl(qty(rows), ...SEC[x.sec].c)}`);
}
function addMany(sid, sec, rows) {
  let ord = itemsOf(sid, sec).reduce((m, i) => Math.max(m, i.ord || 0), 0);
  for (const r of rows) write(`shows/${sid}/items/i${rnd(8)}`, 'set', {...strip(r), sec, ord: ord += 10, ua: Date.now(), ub: S.me || null});
  recount(sid, sec);
}
async function copyFrom(src) {
  const {x} = S.ui.sheet; close();
  try {
    const r = await db.collection(`shows/${src}/items`).where('sec', '==', x.sec).get();
    const rows = r.docs.map(d => d.data()).sort((a, b) => (a.ord || 0) - (b.ord || 0)).map(({ua, ub, ord, sec, ...o}) => o);
    addMany(x.sid, x.sec, rows); toast(`Скопійовано: ${pl(qty(rows), ...SEC[x.sec].c)}`);
  } catch { toast('Не вдалося прочитати картку, перевірте інтернет'); }
}
function savePlan() {
  const {d, x} = S.ui.sheet; write(`shows/${x.sid}/items/${x.id}`, 'merge', {name: d.name.trim() || 'План сцени', bg: d.bg, ua: Date.now(), ub: S.me || null}); close();
}
async function sendPlan(sid, p, light) {
  close(); toast('Готую картинку…');
  try {
    const b = await PLOT.picture(sid, p, light), name = `${S.shows[sid]?.title || ''} ${p.name || 'План сцени'}`.replace(/[^\p{L}\p{N}._ -]+/gu, ' ').replace(/\s+/g, ' ').trim();
    if (SOLO) { const u = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); }); phone('picture', u.slice(u.indexOf(',') + 1), name); S.toast = null; draw(); }
    else { await S.dl.save({filename: `${name}.jpg`, data: b}); toast('Картинку збережено'); }
  } catch (err) { if (['user_declined', 'declined', 'cancelled'].includes(err?.code)) { S.toast = null; draw(); } else toast(err?.code === 'host_unavailable' ? 'Тут файл не зберегти. Відкрийте журнал у браузері.' : 'Картинку зробити не вдалося'); }
}
function saveShow() {
  const {d, x} = S.ui.sheet, title = d.title.trim(), stages = {main: d.main || null, cam: d.cam || null, him: d.him || null};
  if (!title) return fail('Вкажіть назву.');
  if (x.id) { write(`shows/${x.id}`, 'merge', {title, stages}); return close(); }
  const old = Object.values(S.shows).find(s => norm(s.title) === norm(title));
  if (old && !old.off) return fail('Така вистава вже є в репертуарі.');
  const id = old?.id || 'v' + rnd(7);
  write(`shows/${id}`, old ? 'merge' : 'set', {title, stages: old ? stages : strip(stages), ...(old ? {off: null} : {})});
  close(() => go('s-' + id));
}
function savePerson() {
  const {d, x} = S.ui.sheet, name = d.name.trim(); if (!name) return fail('Вкажіть прізвище та імʼя.');
  const o = {name, role: d.role, shift: d.shift || null, pos: d.pos.trim() || null}, id = x.id || 'p' + rnd(6);
  write(`people/${id}`, x.id ? 'merge' : 'set', x.id ? o : {...strip(o), ord: Object.keys(S.people).length});
  if (x.me) { derive(); setMe(id); }
  close();
}
function saveRates() {
  const {d} = S.ui.sheet, r = {}; for (const [k] of RATE) { const n = parseFloat(String(d[k]).replace(',', '.')); r[k] = n > 0 ? n : null; }
  if (S.uid) write(`data/users/${S.uid}/profile`, 'set', {...(S.priv || {}), pid: S.me, rates: r}); else local.set('rates', r);
  close();
}
function saveLink() {
  const {d, x} = S.ui.sheet; let url = d.url.trim(); if (url && !/^[a-z]+:/i.test(url)) url = 'https://' + url;
  if (!/^https:\/\/\S+\.\S+/.test(url)) return fail('Адреса має починатися з https://');
  putItem(x.sid, 'files', 'f' + rnd(8), {part: x.part, url, name: d.name.trim() || new URL(url).hostname, ord: Date.now()}); close();
}

function Sheet() {
  const s = S.ui.sheet, el = useRef(), body = useRef();
  useEffect(() => { el.current?.focus({preventScroll: true}); }, [s.t, s.x.id]);
  const v = SHEET[s.t]?.(s); if (!v) return null;
  return html`<div class="shade" onClick=${e => { if (e.target === e.currentTarget) leave(); }}><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t" tabindex="-1" ref=${el} onSubmit=${e => { e.preventDefault(); v.save?.(); }}>
    <header><h2 id="sheet-t">${v.title}</h2><button type="button" class="ic" aria-label="Закрити" onClick=${leave}><${Ic} n="x"/></button></header>
    ${s.ask && html`<div class="ask" role="alert"><span>Є незбережені зміни.</span><div class="pair"><button type="button" class="btn" onClick=${() => close()}>Не зберігати</button><button type="button" class="btn" onClick=${() => { s.ask = false; v.save(); }}>${v.saveT || 'Зберегти'}</button></div></div>`}
    <div class="body" ref=${body} onFocusIn=${e => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) setTimeout(() => e.target.scrollIntoView?.({block: 'nearest'}), 280); }}>${v.body}</div>
    ${(v.save || v.done) && html`<footer>${s.err && html`<p role="alert" style="flex:1 1 100%;font-weight:600">${s.err}</p>`}${v.more && html`<button type="button" class="btn" onClick=${v.more}>Ще один</button>`}${v.save ? html`<button type="submit" class="btn pri">${v.saveT || 'Зберегти'}</button>` : html`<button type="button" class="btn pri" onClick=${() => close()}>Готово</button>`}</footer>`}</form></div>`;
}

/* ================= перегляд файлу ================= */
const PDFJS = SOLO ? 'lib/' : 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';      // бібліотека вантажиться, лише коли відкривають PDF
let pdfjs; const loadPdf = () => pdfjs ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js'; s.onerror = () => { pdfjs = null; no(new Error('pdf.js')); };
  s.onload = () => { const l = window.pdfjsLib; l.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(l); }; document.head.append(s);
});
/* Партитури бувають на сотні сторінок: у памʼяті тримаємо лише ті, що поруч з екраном, зате малюємо їх чітко */
function Pdf({url}) {
  const box = useRef(), [msg, setMsg] = useState('Відкриваю…');
  useEffect(() => { let off = false, io, doc; (async () => {
    try {
      const l = await loadPdf(), data = await (await fetch(url)).arrayBuffer(); if (off) return;
      doc = await l.getDocument({data, isEvalSupported: false}).promise;
      const wide = Math.min(1600, box.current.clientWidth * 4), v1 = (await doc.getPage(1)).getViewport({scale: 1}); if (off) return;
      const drop = c => { c.near = false; c.task?.cancel(); c.task = null; c.page?.cleanup(); c.width = c.height = 1; };
      const paint = async c => {
        c.near = true;
        const p = c.page = await doc.getPage(+c.dataset.p); if (!c.near || off) return;
        const v0 = p.getViewport({scale: 1}), v = p.getViewport({scale: wide / v0.width});
        c.style.aspectRatio = `${v0.width}/${v0.height}`; c.width = v.width; c.height = v.height;
        c.task = p.render({canvasContext: c.getContext('2d'), viewport: v}); await c.task.promise;
      };
      setMsg('');
      io = new IntersectionObserver(es => es.forEach(x => { if (!x.isIntersecting) drop(x.target); else if (!x.target.near) paint(x.target).catch(() => {}); }), {root: box.current.closest('.pg'), rootMargin: '900px'});
      for (let i = 1; i <= doc.numPages; i++) { const c = document.createElement('canvas'); c.width = c.height = 1; c.dataset.p = i; c.style.aspectRatio = `${v1.width}/${v1.height}`; box.current.append(c); io.observe(c); }
    } catch { if (!off) setMsg('Не вдалося відкрити PDF. ' + (SOLO ? 'Можливо, файл пошкоджений.' : 'Перевірте інтернет і спробуйте ще раз.')); }
  })(); return () => { off = true; io?.disconnect(); doc?.destroy(); }; }, [url]);
  return html`<div>${msg && html`<p>${msg}</p>`}<div ref=${box}></div></div>`;
}
function View() {
  const {sid, id} = S.ui.view, f = S.items[sid]?.[id], [z, setZ] = useState(false);
  useLayoutEffect(() => { const m = SOLO && document.querySelector('meta[name=viewport]'), c = m?.content; if (!m) return; m.content = c.replace(/maximum-scale=1\b/, 'maximum-scale=6'); return () => { m.content = c; }; }, []);
  if (!f) return null;
  const img = /^image/.test(f.mime);
  return html`<div class="view" role="dialog" aria-modal="true" aria-label=${f.name}><header><b>${f.name}</b>${W() && html`<${IcBtn} n="trash" label="Видалити файл" on=${() => { close(); delItem(sid, f, 'Файл прибрано'); }}/>`}<${IcBtn} n="x" label="Закрити" on=${() => close()}/></header>
    <div class=${'pg' + (z ? ' z' : '')} onClick=${() => setZ(!z)}>${img ? html`<img src=${'/_blob/' + f.aid} alt=${f.name}/>` : html`<${Pdf} url=${'/_blob/' + f.aid}/>`}</div></div>`;
}

/* ================= застосунок ================= */
const Mini = () => { const r = S.ui.route, e = [addD(today(), -1), today()].flatMap(d => S.byDate[d] || []).find(x => st(x) === 'live' && !stale(x) && x.crew?.[S.me] && x.id !== r.id);
  return e ? html`<button class="mini" onClick=${() => go(e.id)}><span class="now-dot">${e.title}</span><b><${Since} from=${e.t0}/></b></button>` : null; };
const Tabs = () => { const v = S.ui.route.v; return html`<nav class="tabs" aria-label="Розділи">${[['plan', 'План'], ['shows', 'Вистави'], ['log', 'Журнал'], ['hours', 'Години']].map(([k, t]) => html`<button key=${k} aria-current=${v === k || (k === 'plan' && v === 'event') || (k === 'shows' && v === 'show') ? 'page' : undefined} onClick=${() => { if (k === 'plan' && v === 'plan') setDate(today()); if (k === 'hours') S.ui.who = ''; go(k); }}><${Ic} n=${k}/>${t}</button>`)}</nav>`; };
function App() {
  const r = S.ui.route, Page = {plan: Plan, shows: Shows, log: Log, hours: HoursPage, team: Team, event: EventPage, show: ShowPage}[r.v];
  const live = r.v === 'event' && S.events[r.id] && st(S.events[r.id]) === 'live' && !stale(S.events[r.id]);
  const note = S.err ? 'Сховище записів зараз недоступне. Закрийте застосунок і відкрийте знову.' : S.offline && S.saving ? `Немає звʼязку. ${pl(S.saving, 'запис збережеться', 'записи збережуться', 'записів збережуться')}, щойно він зʼявиться.` : S.ro ? 'Ви можете лише переглядати. Попросіть власника дати вам роль Editor.' : '';
  const over = html`${S.ui.sheet && html`<${Sheet} key=${S.ui.sheet.t}/>`}${S.ui.view && html`<${View}/>`}
    ${S.toast && html`<div class=${'toast' + (S.ui.sheet || r.v === 'plot' ? ' top' : '')} role="status"><span>${S.toast.msg}</span>${S.toast.undo && html`<button class="link" onClick=${() => { const u = S.toast.undo; S.toast = null; u(); draw(); }}>Повернути</button>`}</div>`}`;
  if (r.v === 'plot' && PLOT) return html`<${PLOT.PlotPage} key=${r.id} sid=${r.sid} id=${r.id}/>${over}`;
  return html`${note && html`<p class="note" role="status">${note}</p>`}
    <${Tabs}/><${Mini}/><main><${Page} key=${r.id || r.v} id=${r.id}/></main>
    ${live && W() && html`<div class="livebar"><button class="btn wide" onClick=${() => openInc(S.events[r.id], seg())}>Записати збій</button></div>`}
    ${over}`;
}
function paint() { cancelAnimationFrame(frame); frame = 0; if (dirty) derive(); render(html`<${App}/>`, root); }
function draw() { if (!frame) frame = requestAnimationFrame(paint); }

/* ================= запуск ================= */
/* Вузький екран або збільшений у телефоні шрифт: розкладка спрощується однаково */
const probe = document.createElement('i'); probe.textContent = 'Ж'; probe.style.cssText = 'position:absolute;visibility:hidden;font:100px/1 serif';
const fit = () => { document.body.append(probe); const k = probe.offsetHeight / 100 || 1; probe.remove(); document.documentElement.classList.toggle('narrow', innerWidth / k < 351); };
fit(); addEventListener('resize', () => { fit(); draw(); });
async function boot(saved) {
  if (saved?.ui) Object.assign(S.ui, saved.ui);
  S.me = local.get('me');
  if (!SOLO) {
    for (const [p, d] of local.get('base') || []) base.set(p, d);
    for (const [p, w] of local.get('queue') || []) if (w) queue.set(p, {busy: null, next: w});
  }
  root.textContent = ''; route(); paint();
  let day = today();
  const tick = () => { const t = today(); if (t !== day) { if (S.ui.date === day) setDate(t); day = t; } if (!S.ui.sheet) draw(); };
  setInterval(tick, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); pump(); } });
  const c = window.claude;
  if (!c?.use) { S.err = 'none'; draw(); return; }
  const use = n => Promise.resolve(c.use(n)).catch(() => null);
  const slow = setTimeout(() => { S.slow = true; draw(); }, 10000);
  use('assets').then(a => { S.assets = a; draw(); }); use('downloads').then(d => { S.dl = d; draw(); });
  const user = use('user').then(async u => {
    if (!u) return;
    const [id, owner, can] = await Promise.all([u.id(), u.isOwner(), u.can?.('data.write')]);
    S.uid = id; S.owner = !!owner; if (can === false) S.ro = true; draw();
  }).catch(() => {});
  db = await use('db'); clearTimeout(slow);
  if (!db) { S.err = 'none'; draw(); return; }
  setTimeout(() => { if (!S.ok.people) { S.slow = true; draw(); } }, 10000);
  sub('people', 'people'); sub('shows', 'shows');
  subMonth(S.ui.month); subMonth(addD(S.ui.date, 9).slice(0, 7)); subMonth(addD(today(), -2).slice(0, 7));
  route(); if (S.ui.route.v === 'show') subItems(S.ui.route.id);
  pump();
  await user;
  const ask = () => { if (!S.me && S.ok.people && Object.keys(S.people).length && !S.ui.sheet) open('who'); };
  if (S.uid) db.doc(`data/users/${S.uid}/profile`).onSnapshot(d => {
    const p = `data/users/${S.uid}/profile`; if (d.exists) base.set(p, d.data()); else base.delete(p);
    dirty = true; paint(); if (!d.metadata?.fromCache) wait(ask);
  }, () => wait(ask)); else wait(ask);
}
const wait = (f, n = 0) => S.ok.people ? (dirty && derive(), f()) : n < 40 && setTimeout(() => wait(f, n + 1), 250);
const hot = window.claude?.hot;
hot?.snapshot?.(() => { flushAll(); return {ui: S.ui}; });
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
if (window.__zvukTest) window.__zvukTest.S = S;                       // лише для перевірок
})();
