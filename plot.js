/* План сцени: вид зверху, на якому розставляють оркестр, акторів, мікрофони, stage-box і малюють від руки.
   Один план — один запис картки (sec: 'plot'):
     name — назва, bg — контур сцени (portal, box, none)
     o    — {id: предмет}: t — тип, x, y — місце, r — поворот, s — розмір, n — номер, l — підпис, z — черговість
     d    — {id: лінія від руки}: p — точки, c — колір, w — товщина
   Видалене стає null. Сцена має 1000 × 1240 умовних одиниць, зал унизу. */
(() => {
'use strict';
window.zvukPlot = ({html, render, useState, useEffect, useLayoutEffect, useRef, S, W, write, docAt, toast, open, go, back, rnd, itemsOf, chans, num, recount, subItems, Ic, IcBtn}) => {
const WW = 1000, WH = 1240;
const DARK = {bg: '#232629', floor: '#2f3438', board: '#363c40', wall: '#6a7278', hall: '#3b4145', ink: '#f1ece0', dark: '#1b1d1f', dim: '#a9afb3', sel: '#e8b71f'};
const LIGHT = {bg: '#ffffff', floor: '#f5f2eb', board: '#e8e3d8', wall: '#8b9297', hall: '#d3d7d9', ink: '#1b1d1f', dark: '#ffffff', dim: '#5d6468', sel: '#b98900'};
const FAM = {str: ['#e0b020', '#1b1d1f'], wood: ['#2c8053', '#fff'], brass: ['#c5372a', '#fff'], perc: ['#7c56a8', '#fff'], keys: ['#2f6fb3', '#fff'], any: ['#646c72', '#fff']};
const LINE = K => ({white: K.ink, red: '#dc4b3d', blue: '#4c8dd4', green: '#3fa56f', yellow: '#e0b020', violet: '#9c78c9'});
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = Math.round;

/* ================= предмети ================= */
const Tx = ({x = 0, y = 0, s = 30, f, children}) => html`<text x=${x} y=${y + s * .03} font-size=${s} fill=${f} text-anchor="middle" dominant-baseline="central">${children}</text>`;
const seat = (n, c, fam) => ({n, w: 38, h: 38, face: (o, K) => html`<circle r="38" fill=${FAM[fam][0]} stroke=${K.bg} stroke-width="3"/><${Tx} s=${[36, 36, 36, 34, 29, 24][c.length] || 22} f=${FAM[fam][1]}>${c}<//>`});
const tagW = t => Math.max(60, String(t).length * 15 + 28);
const Tag = ({t, K}) => { const w = tagW(t); return html`<rect x=${-w / 2} y="-23" width=${w} height="46" rx="5" fill=${K.ink} stroke=${K.bg} stroke-width="3"/><${Tx} s=${34} f=${K.dark}>${t || '–'}<//>`; };
const beak = (a, K) => html`<path transform=${`rotate(${a})`} d="M0-56L18-20H-18Z" fill=${K.ink} stroke=${K.bg} stroke-width="3" stroke-linejoin="round"/>`;
const body = (K, k = 1) => html`<g transform=${`scale(${k})`}><path d="M-43 0C-43-15-26-19 0-19S43-15 43 0 28 19 0 19-43 15-43 0Z" fill=${K.wall} stroke=${K.bg} stroke-width="3"/><path d="M-10 15L0 34 10 15Z" fill=${K.ink}/><circle r="21" fill=${K.ink} stroke=${K.bg} stroke-width="4"/></g>`;
const keysAt = (x, y, w, h, K) => html`<rect x=${x} y=${y} width=${w} height=${h} fill=${K.ink}/><path d=${Array.from({length: R(w / 11) - 1}, (_, i) => `M${x + 11 * (i + 1)} ${y}v${h}`).join('')} stroke=${K.dark} stroke-width="3"/>`;

const T = {
  mic: {n: 'Мікрофон', no: 'Канал', mic: 1, lay: 2, w: 32, h: 34, shape: (o, K) => beak(0, K), face: (o, K) => html`<${Tag} t=${o.n} K=${K}/>`},
  pair: {n: 'Стереопара', no: 'Канали', mic: 2, lay: 2, w: 36, h: 36, shape: (o, K) => html`${beak(-40, K)}${beak(40, K)}`, face: (o, K) => html`<${Tag} t=${o.n} K=${K}/>`},
  hang: {n: 'Підвіс', no: 'Канал', mic: 1, lay: 2, w: 40, h: 40, face: (o, K) => html`<circle r="44" fill="none" stroke=${K.ink} stroke-width="4" stroke-dasharray="11 8"/><${Tag} t=${o.n} K=${K}/>`},
  di: {n: 'DI-бокс', no: 'Канал', mic: 1, lay: 2, w: 44, h: 26, face: (o, K) => { const t = o.n ? `DI ${o.n}` : 'DI', w = tagW(t); return html`<rect x=${-w / 2} y="-23" width=${w} height="46" rx="5" fill=${K.dark} stroke=${K.ink} stroke-width="4"/><${Tx} s=${31} f=${K.ink}>${t}<//>`; }},
  box: {n: 'Stage-box', l: 'Stage-box', lay: 2, w: 68, h: 38, shape: (o, K) => html`<rect x="-68" y="-38" width="136" height="76" rx="7" fill=${K.dark} stroke=${K.ink} stroke-width="5"/>${[-14, 14].map(y => [-50, -30, -10, 10, 30, 50].map(x => html`<circle cx=${x} cy=${y} r="6.500" fill="none" stroke=${K.ink} stroke-width="3.500"/>`))}`},
  mon: {n: 'Монітор', no: 'Номер', lay: 1, w: 48, h: 28, shape: (o, K) => html`<path d="M-48-26H48L33 27H-33Z" fill=${K.hall} stroke=${K.ink} stroke-width="4" stroke-linejoin="round"/><path d="M-46-25H46" stroke=${K.ink} stroke-width="9" stroke-linecap="round"/>`, face: (o, K) => html`<${Tx} y=${3} s=${32} f=${K.ink}>${o.n || ''}<//>`},
  spk: {n: 'Колонка', lay: 1, w: 34, h: 32, shape: (o, K) => html`<rect x="-34" y="-30" width="68" height="60" rx="5" fill=${K.hall} stroke=${K.ink} stroke-width="4"/><circle r="17" fill="none" stroke=${K.ink} stroke-width="4"/><path d="M-32-29H32" stroke=${K.ink} stroke-width="9" stroke-linecap="round"/>`},
  desk: {n: 'Пульт', l: 'Пульт', lay: 1, w: 82, h: 34, shape: (o, K) => html`<rect x="-82" y="-34" width="164" height="68" rx="7" fill=${K.dark} stroke=${K.ink} stroke-width="5"/>${[-60, -40, -20, 0, 20, 40, 60].map((x, i) => html`<path d=${`M${x}-20V20`} stroke=${K.wall} stroke-width="4"/><path d=${`M${x - 6} ${[8, -4, 2, -9, 10, 0, -6][i]}h12`} stroke=${K.ink} stroke-width="8"/>`)}`},

  vln: seat('Скрипка', 'Скр', 'str'), vla: seat('Альт', 'Альт', 'str'), vc: seat('Віолончель', 'Влч', 'str'), cb: seat('Контрабас', 'К-б', 'str'),
  fl: seat('Флейта', 'Фл', 'wood'), sop: seat('Сопілка', 'Соп', 'wood'), ob: seat('Гобой', 'Гоб', 'wood'), cl: seat('Кларнет', 'Кл', 'wood'), fg: seat('Фагот', 'Фаг', 'wood'), sax: seat('Саксофон', 'Сакс', 'wood'),
  hn: seat('Валторна', 'Влт', 'brass'), tp: seat('Труба', 'Тр', 'brass'), tb: seat('Тромбон', 'Трб', 'brass'), tu: seat('Туба', 'Туба', 'brass'),
  kit: {n: 'Ударні', l: 'Ударні', w: 104, h: 100, shape: (o, K) => html`<rect x="-31" y="-60" width="62" height="62" rx="9" fill=${FAM.perc[0]} stroke=${K.bg} stroke-width="3"/>${[[-52, 14, 26], [56, 18, 31], [-25, -56, 22], [25, -56, 22]].map(([x, y, r]) => html`<circle cx=${x} cy=${y} r=${r} fill=${FAM.perc[0]} stroke=${K.bg} stroke-width="4"/>`)}${[[-86, -16, 22], [-66, -74, 28], [76, -64, 31]].map(([x, y, r]) => html`<circle cx=${x} cy=${y} r=${r} fill=${K.bg} fill-opacity=".55" stroke="#e0b020" stroke-width="5"/><circle cx=${x} cy=${y} r="4" fill="#e0b020"/>`)}<circle cy="68" r="17" fill="none" stroke=${K.wall} stroke-width="5"/>`},
  timp: {n: 'Литаври', l: 'Литаври', w: 96, h: 50, shape: (o, K) => [[-62, 14], [62, 14], [0, -14]].map(([x, y]) => html`<circle cx=${x} cy=${y} r="35" fill=${FAM.perc[0]} stroke=${K.bg} stroke-width="4"/><circle cx=${x} cy=${y} r="25" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/>`)},
  xyl: {n: 'Ксилофон', l: 'Ксилофон', w: 84, h: 38, shape: (o, K) => html`<path d="M-84-38L84-20V20L-84 38Z" fill=${FAM.perc[0]} stroke=${K.bg} stroke-width="3"/><path d=${[-60, -36, -12, 12, 36, 60].map(x => `M${x}-26V26`).join('')} stroke="#fff" stroke-opacity=".6" stroke-width="5"/>`},
  drm: seat('Барабан', 'Брб', 'perc'), bub: seat('Бубон', 'Буб', 'perc'), prc: seat('Перкусія', 'Перк', 'perc'),
  pno: {n: 'Рояль', l: 'Рояль', w: 74, h: 98, shape: (o, K) => html`<path d="M-72 96V-42C-72-82-52-98-22-98 14-98 20-66 34-38 45-15 72-14 72 26V96Z" fill=${K.dark} stroke=${K.ink} stroke-width="5" stroke-linejoin="round"/>${keysAt(-61, 68, 122, 19, K)}`},
  syn: {n: 'Клавіші', l: 'Клавіші', w: 90, h: 30, shape: (o, K) => html`<rect x="-90" y="-30" width="180" height="60" rx="7" fill=${K.dark} stroke=${K.ink} stroke-width="5"/>${keysAt(-77, -2, 154, 22, K)}<path d="M-76-15H-30M10-15H76" stroke=${K.wall} stroke-width="5"/>`},
  acc: seat('Баян', 'Баян', 'keys'), hrp: seat('Арфа', 'Арфа', 'keys'), gtr: seat('Гітара', 'Гіт', 'keys'), bas: seat('Бас-гітара', 'Бас', 'keys'), bnd: seat('Бандура', 'Банд', 'keys'), cym: seat('Цимбали', 'Цимб', 'keys'),
  ins: {n: 'Інший', w: 38, h: 38, face: (o, K) => html`<circle r="38" fill=${FAM.any[0]} stroke=${K.bg} stroke-width="3"/><path d="M-3 13V-19L16-23V8" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><ellipse cx="-10" cy="14" rx="9" ry="7" fill="#fff"/><ellipse cx="9" cy="9" rx="9" ry="7" fill="#fff"/>`},

  act: {n: 'Актор', w: 44, h: 28, shape: (o, K) => body(K)},
  chr: {n: 'Хор', l: 'Хор', w: 84, h: 38, shape: (o, K) => [[-63, -19], [-21, -19], [21, -19], [63, -19], [-42, 17], [0, 17], [42, 17]].map(([x, y]) => html`<path d=${`M${x - 21} ${y + 3}a21 11 0 0142 0 21 11 0 01-42 0`} fill=${K.wall}/><circle cx=${x} cy=${y} r="13" fill=${K.ink} stroke=${K.bg} stroke-width="3"/>`)},
  con: {n: 'Диригент', l: 'Диригент', w: 48, h: 48, shape: (o, K) => html`<rect x="-48" y="-48" width="96" height="96" rx="7" fill="none" stroke=${K.ink} stroke-width="5"/><g transform="rotate(180)">${body(K, .82)}</g>`},

  plat: {n: 'Станок', lay: 0, w: 90, h: 45, shape: (o, K) => html`<rect x="-90" y="-45" width="180" height="90" rx="3" fill=${K.hall} stroke=${K.wall} stroke-width="6"/><path d="M0-45V45" stroke=${K.wall} stroke-width="4"/>`},
  std: {n: 'Пюпітр', w: 32, h: 16, shape: (o, K) => html`<path d="M-30 6Q0-14 30 6" fill="none" stroke=${K.dim} stroke-width="10" stroke-linecap="round"/><circle cy="10" r="5" fill=${K.dim}/>`},
  chr1: {n: 'Стілець', w: 24, h: 26, shape: (o, K) => html`<rect x="-22" y="-20" width="44" height="42" rx="6" fill=${K.hall} stroke=${K.dim} stroke-width="4"/><path d="M-22-22H22" stroke=${K.dim} stroke-width="9" stroke-linecap="round"/>`},
  tbl: {n: 'Стіл', lay: 0, w: 66, h: 40, shape: (o, K) => html`<rect x="-66" y="-40" width="132" height="80" rx="9" fill=${K.hall} stroke=${K.dim} stroke-width="5"/>`},
  scr: {n: 'Ширма', w: 88, h: 26, shape: (o, K) => html`<path d="M-86 14L-43-14 0 14 43-14 86 14" fill="none" stroke=${K.dim} stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`},
  txt: {n: 'Напис', lay: 3, txt: 1, w: 60, h: 24, face: (o, K) => html`<${Tag} t=${o.l || 'Напис'} K=${K}/>`},
};
const CATS = [
  ['snd', 'Звук', ['mic', 'pair', 'hang', 'di', 'box', 'mon', 'spk', 'desk']],
  ['str', 'Струнні', ['vln', 'vla', 'vc', 'cb']],
  ['wnd', 'Духові', ['fl', 'sop', 'ob', 'cl', 'fg', 'sax', 'hn', 'tp', 'tb', 'tu']],
  ['prc', 'Ударні', ['kit', 'timp', 'drm', 'bub', 'prc', 'xyl']],
  ['key', 'Клавішні й щипкові', ['pno', 'syn', 'acc', 'hrp', 'gtr', 'bas', 'bnd', 'cym', 'ins']],
  ['ppl', 'Люди', ['act', 'chr', 'con']],
  ['stg', 'Сцена', ['plat', 'std', 'chr1', 'tbl', 'scr', 'txt']],
];
const kind = o => T[o.t] || T.ins;
const label = o => kind(o).txt ? '' : o.l ?? kind(o).l ?? '';
const half = o => { const k = kind(o), s = o.s || 1; return [(k.txt ? tagW(o.l || 'Напис') / 2 : k.w) * s, k.h * s]; };
/* скільки предмет займає вниз від свого центру, коли його повернуто */
const wide = o => { const [w, h] = half(o), a = (o.r || 0) * Math.PI / 180; return Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)); };
const keep = (o, x, y) => { const a = Math.min(wide(o), 200), b = Math.min(drop(o), 200); return {x: R(clamp(x, a + 4, WW - a - 4)), y: R(clamp(y, b + 4, WH - b - (label(o) ? 44 : 6)))}; };
const drop = o => { const [w, h] = half(o), a = (o.r || 0) * Math.PI / 180; return Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)); };

function Item({o, K, sel}) {
  const k = kind(o), s = o.s || 1, [w, h] = half(o);
  return html`<g transform=${`translate(${o.x} ${o.y})`}>
    ${sel && html`<rect transform=${`rotate(${o.r || 0})`} x=${-w - 12} y=${-h - 12} width=${2 * w + 24} height=${2 * h + 24} rx="16" fill=${K.sel} fill-opacity=".14" stroke=${K.sel} stroke-width="5"/>`}
    ${k.shape && html`<g transform=${`rotate(${o.r || 0}) scale(${s})`}>${k.shape(o, K)}</g>`}${k.face && html`<g transform=${`scale(${s})`}>${k.face(o, K)}</g>`}</g>`;
}
const Name = ({o, K}) => label(o) ? html`<text x=${o.x} y=${o.y + drop(o) + 24} font-size="30" text-anchor="middle" dominant-baseline="central" fill=${K.ink} stroke=${K.bg} stroke-width="8" stroke-linejoin="round" paint-order="stroke">${label(o)}</text>` : null;

/* ================= сцена ================= */
const edge = x => { const t = (890 - x) / 780; return 806 + 2 * t * (1 - t) * 179; };       // край авансцени
function Stage({bg, K}) {
  const cols = (a, b, y) => Array.from({length: Math.floor((b - a) / 60)}, (_, i) => a + 60 * (i + 1)).filter(x => x < b - 5).map(x => `M${x} 70V${R(y(x))}`).join('');
  if (bg === 'none') return html`<path d=${Array.from({length: 16}, (_, i) => `M${50 + 60 * i} 0V${WH}`).join('')} stroke=${K.floor} stroke-width="3"/>`;
  const box = bg === 'box';
  return html`<path d=${box ? 'M90 70H910V930H90Z' : 'M110 70H890V806Q500 985 110 806Z'} fill=${K.floor}/>
    <path d=${box ? cols(90, 910, () => 930) : cols(110, 890, edge)} stroke=${K.board} stroke-width="3"/>
    ${box ? html`<path d="M90 930V68H910V930" fill="none" stroke=${K.wall} stroke-width="9" stroke-linejoin="round"/>`
      : html`<path d="M110 66H890" stroke=${K.wall} stroke-width="10" stroke-linecap="round"/><path d=${[190, 340, 490, 640].map(y => `M36 ${y}H150M850 ${y}H964`).join('')} stroke=${K.wall} stroke-width="11" stroke-linecap="round"/><path d="M0 780H108V812H0ZM892 780H1000V812H892Z" fill=${K.wall}/>`}
    <${Tx} x=${500} y=${36} s=${27} f=${K.dim}>Арʼєрсцена<//><${Tx} x=${500} y=${box ? 978 : 998} s=${27} f=${K.dim}>Зал<//>
    <path d=${box ? 'M130 1040H870M130 1092H870M130 1144H870' : 'M190 1050Q500 1150 810 1050M160 1104Q500 1214 840 1104M130 1158Q500 1278 870 1158'} fill="none" stroke=${K.hall} stroke-width="17" stroke-dasharray="25 11"/>`;
}
const pts = p => p.split(' ').map(q => q.split(',').map(Number));
const smooth = a => a.length === 1 ? `M${a[0]}l.1 0` : a.length === 2 ? `M${a[0]}L${a[1]}` : `M${a[0]}` + a.slice(1, -1).map((q, i) => `Q${q} ${(q[0] + a[i + 2][0]) / 2},${(q[1] + a[i + 2][1]) / 2}`).join('') + `L${a[a.length - 1]}`;
const Line = ({a, c, w, K}) => html`<path d=${smooth(a)} fill="none" stroke=${LINE(K)[c] || K.ink} stroke-width=${w} stroke-linecap="round" stroke-linejoin="round"/>`;
const objs = p => Object.entries(p.o || {}).filter(([, o]) => o).map(([id, o]) => ({...o, id})).sort((a, b) => (kind(a).lay ?? 1) - (kind(b).lay ?? 1) || (a.z || 0) - (b.z || 0));
const lines = p => Object.entries(p.d || {}).filter(([, l]) => l && l.p).map(([id, l]) => ({...l, id}));
/* підлога й станки, далі лінії від руки, тоді все інше, підписи зверху */
const Scene = ({p, K, sel, list = objs(p), extra}) => html`<${Stage} bg=${p.bg} K=${K}/>
  ${list.filter(o => kind(o).lay === 0).map(o => html`<${Item} key=${o.id} o=${o} K=${K} sel=${sel === o.id}/>`)}
  ${lines(p).map(l => html`<${Line} key=${l.id} a=${pts(l.p)} c=${l.c} w=${l.w} K=${K}/>`)}${extra}
  ${list.filter(o => kind(o).lay !== 0).map(o => html`<${Item} key=${o.id} o=${o} K=${K} sel=${sel === o.id}/>`)}${list.map(o => html`<${Name} key=${'n' + o.id} o=${o} K=${K}/>`)}`;
const FONT = {'font-family': '"Fira XC","Roboto Condensed","Arial Narrow",sans-serif', 'font-weight': 800};

/* Мініатюра: наближена до того, що на плані є */
function crop(p) {
  let a = 1e9, b = 1e9, c = -1e9, e = -1e9; const add = (x, y, r, d = r) => { a = Math.min(a, x - r); b = Math.min(b, y - r); c = Math.max(c, x + r); e = Math.max(e, y + d); };
  for (const o of objs(p)) { const [w, h] = half(o), r = Math.max(w, h); add(o.x, o.y, r, drop(o) + (label(o) ? 44 : 4)); }
  for (const l of lines(p)) for (const [x, y] of pts(l.p)) add(x, y, l.w);
  if (a > c) return [0, 0, 1000, 1010];
  let w = Math.max(c - a + 80, 520), h = Math.max(e - b + 70, 340); if (w / h < 1) w = h; else if (w / h > 1.7) h = w / 1.7;
  return [R((a + c - w) / 2), R((b + e - h) / 2), R(w), R(h)];
}
const Thumb = ({p}) => { const b = crop(p); return html`<svg viewBox=${b.join(' ')} style=${`aspect-ratio:${b[2]}/${b[3]}`} ...${FONT} aria-hidden="true"><${Scene} p=${p} K=${DARK}/></svg>`; };
const Tiles = ({sid, list}) => html`<div class="sps">${list.map(p => html`<button class="spt" key=${p.id} aria-label=${`${p.name || 'План сцени'}: відкрити`} onClick=${() => go(`p-${sid}-${p.id}`)}><${Thumb} p=${p}/>${(list.length > 1 || (p.name && p.name !== 'План сцени')) && html`<span>${p.name}</span>`}</button>`)}</div>`;

/* ================= розділ у картці ================= */
function create(sid, from) {
  const id = 'k' + rnd(7), l = itemsOf(sid, 'plot'), s = S.shows[sid];
  const doc = from || {name: l.length ? `План ${l.length + 1}` : 'План сцени', bg: s?.stages?.main || !(s?.stages?.cam || s?.stages?.him) ? 'portal' : 'box', o: {}, d: {}};
  write(`shows/${sid}/items/${id}`, 'set', {...doc, sec: 'plot', ord: l.reduce((m, i) => Math.max(m, i.ord || 0), 0) + 10, ua: Date.now(), ub: S.me || null});
  recount(sid, 'plot'); S.ui.edit = id; go(`p-${sid}-${id}`);
}
function Plans({sid}) {
  const list = itemsOf(sid, 'plot'), ok = S.ok['i' + sid];
  return html`<section id="sec-plot"><div class="hd"><h2>План сцени${list.length > 1 ? html` <span class="cnt">${list.length}</span>` : ''}</h2>${W() && list.length > 0 && html`<button class="btn" onClick=${() => create(sid)}>Додати</button>`}</div>
    ${list.length ? html`<${Tiles} sid=${sid} list=${list}/>` : html`<p class="empty">${ok ? 'Вид зверху: де сидить оркестр, де стоять мікрофони, актори й stage-box.' : 'Завантажую…'}</p>
      ${W() && ok && html`<div class="btns"><button class="btn" onClick=${() => create(sid)}><${Ic} n="plus"/>Створити план</button><button class="btn" onClick=${() => open('copy', {}, {sid, sec: 'plot'})}>З іншої вистави</button></div>`}`}</section>`;
}

/* ================= конструктор ================= */
function PlotPage({sid, id}) {
  const p = S.items[sid]?.[id], path = `shows/${sid}/items/${id}`, host = useRef(), ref = useRef(null), [, tick] = useState(0), up = () => tick(n => n + 1);
  const g = ref.current ||= {w: 0, h: 0, k: 1, x: 0, y: 0, ptr: new Map(), act: null, sel: null, edit: S.ui.edit === id && W(), pen: false, rub: false, col: 'white', fat: false, cat: 'snd', undo: [], pos: null, line: null, cut: null, ghost: null, lab: null};
  useEffect(() => { S.ui.edit = null; }, []); useEffect(() => { subItems(sid); }, [sid, S.ok.shows]);

  /* --- масштаб: k = 1 — уся сцена, далі збільшуємо двома пальцями або коліщам --- */
  const scale = () => Math.min(g.w / WW, g.h / WH) * g.k;
  const fix = () => { const s = scale(), a = WW * s, b = WH * s; g.x = a <= g.w ? (g.w - a) / 2 : clamp(g.x, g.w - a, 0); g.y = b <= g.h ? (g.h - b) / 2 : clamp(g.y, g.h - b, 0); };
  const at = (cx, cy) => { const r = host.current.getBoundingClientRect(), s = scale(); return [(cx - r.left - g.x) / s, (cy - r.top - g.y) / s]; };
  const zoom = (cx, cy, k) => { const [x, y] = at(cx, cy), r = host.current.getBoundingClientRect(); g.k = clamp(k, 1, 6); const s = scale(); g.x = cx - r.left - x * s; g.y = cy - r.top - y * s; fix(); };
  useLayoutEffect(() => {
    const el = host.current; if (!el) return;
    const size = () => { const w = el.clientWidth, h = el.clientHeight; if (w && h && (w !== g.w || h !== g.h)) { g.w = w; g.h = h; fix(); up(); } };
    const wheel = e => { e.preventDefault(); zoom(e.clientX, e.clientY, g.k * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0018))); up(); };
    const ro = new ResizeObserver(size); ro.observe(el); el.addEventListener('wheel', wheel, {passive: false}); size();
    return () => { ro.disconnect(); el.removeEventListener('wheel', wheel); };
  }, [!!p]);

  /* --- зміни: кожна одразу зберігається і її можна скасувати --- */
  const now = () => docAt(path) || {};
  const save = x => write(path, 'merge', {...x, ua: Date.now(), ub: S.me || null});
  const patch = (o, d) => {
    const c = now(), u = {};
    if (o) { u.o = {}; for (const i in o) { const was = c.o?.[i]; u.o[i] = !was || o[i] === null ? was || null : Object.fromEntries(Object.keys(o[i]).map(k => [k, was[k] ?? null])); } }
    if (d) { u.d = {}; for (const i in d) u.d[i] = c.d?.[i] || null; }
    if (JSON.stringify(c).length > 220000 && !Object.values({...o, ...d}).includes(null)) return toast('На цьому плані забагато всього. Створіть ще один.');
    g.undo.push(u); if (g.undo.length > 100) g.undo.shift();
    save({...(o && {o}), ...(d && {d})});
  };
  const undo = () => { const u = g.undo.pop(); g.pos = g.lab = null; if (u) save(u); up(); };
  const list = p ? objs(p).map(o => ({...o, ...(g.pos?.id === o.id ? {x: g.pos.x, y: g.pos.y} : 0), ...(g.lab?.id === o.id ? {[g.lab.k]: g.lab.v} : 0)})) : [];
  const nextNo = t => {
    const same = T[t].mic ? o => kind(o).mic : o => o.t === t, used = objs(now()).filter(same).flatMap(o => String(o.n || '').match(/\d+/g) || []).map(Number);
    if (T[t].mic) used.push(...itemsOf(sid, 'mics').flatMap(chans).map(num).filter(n => n < 1e9));
    const n = Math.max(0, ...used) + 1; return T[t].mic === 2 ? `${n}-${n + 1}` : String(n);
  };
  const put = (t, x, y, like) => {
    const i = 'o' + rnd(6), all = objs(now());
    const o = {...(like || {}), t, ...keep({...(like || {}), t}, x, y), z: all.reduce((m, q) => Math.max(m, q.z || 0), 0) + 1}; delete o.id;
    if (T[t].no) o.n = nextNo(t);
    patch({[i]: o}); g.sel = i; g.pen = false; up();
  };
  /* торкнулися предмета внизу, а не потягли: ставимо посередині екрана, де вільно */
  const drop0 = t => {
    const r = host.current.getBoundingClientRect(), [cx, cy] = at(r.left + r.width / 2, r.top + r.height * .42), all = objs(now()); let x = cx, y = cy;
    for (let i = 1; i < 60 && all.some(o => Math.hypot(o.x - x, o.y - y) < 84); i++) { const a = i * 2.4, q = 30 * Math.sqrt(i) * 1.5; x = cx + q * Math.cos(a); y = cy + q * Math.sin(a); }
    put(t, x, y);
  };
  const change = o => patch({[g.sel]: o});
  const label0 = () => { const l = g.lab; g.lab = null; if (!l) return; const o = now().o?.[l.id]; if (o && String(o[l.k] ?? kind(o)[l.k] ?? '') !== l.v) patch({[l.id]: {[l.k]: l.v.trim()}}); up(); };
  const type = (k, v) => { if (g.lab && (g.lab.id !== g.sel || g.lab.k !== k)) label0(); g.lab = {id: g.sel, k, v}; up(); };

  /* --- пальці й миша --- */
  const pick = (x, y) => {
    const pad = 15 / scale(); let best = null, cost = pad;
    for (const o of list) {
      const [w, h] = half(o), a = -(o.r || 0) * Math.PI / 180, dx = o.x - x, dy = o.y - y, u = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)), v = Math.abs(dx * Math.sin(a) + dy * Math.cos(a)), c = Math.max(0, u - w, v - h);
      if (c <= cost) { best = o; cost = c; }
    }
    return best;
  };
  const near = (x, y) => { const r = 14 / scale(); for (const l of lines(p)) if (!g.cut[l.id]) { const a = pts(l.p); if (a.some(([u, v], i) => { const [m, n] = a[i + 1] || [u, v], q = (m - u) ** 2 + (n - v) ** 2, t = q ? clamp(((x - u) * (m - u) + (y - v) * (n - v)) / q, 0, 1) : 0; return Math.hypot(x - u - t * (m - u), y - v - t * (n - v)) < r + l.w / 2; })) g.cut[l.id] = null; } };
  const down = e => {
    if (e.button > 0) return;
    if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) document.activeElement.blur();
    e.currentTarget.setPointerCapture?.(e.pointerId); g.ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (g.ptr.size === 2) { const [a, b] = [...g.ptr.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; g.pos = g.line = g.cut = null; g.act = {k: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: g.k, w: at(...m)}; return up(); }
    if (g.ptr.size > 2) return;
    const [x, y] = at(e.clientX, e.clientY), o = {x0: e.clientX, y0: e.clientY, gx: g.x, gy: g.y, on: false};
    if (g.edit && g.pen && g.rub) { g.act = {k: 'rub'}; g.cut = {}; near(x, y); }
    else if (g.edit && g.pen) { g.act = {k: 'pen'}; g.line = [[R(x), R(y)]]; }
    else { const q = g.edit && pick(x, y); g.act = q ? {k: 'drag', id: q.id, dx: q.x - x, dy: q.y - y, ...o} : {k: 'pan', ...o}; }
    up();
  };
  const move = e => {
    if (!g.ptr.has(e.pointerId) || !g.act) return; g.ptr.set(e.pointerId, [e.clientX, e.clientY]);
    const a = g.act;
    if (a.k === 'pinch') {
      const [u, v] = [...g.ptr.values()], mx = (u[0] + v[0]) / 2, my = (u[1] + v[1]) / 2, r = host.current.getBoundingClientRect();
      g.k = clamp(a.z * Math.hypot(u[0] - v[0], u[1] - v[1]) / a.d, 1, 6); const s = scale(); g.x = mx - r.left - a.w[0] * s; g.y = my - r.top - a.w[1] * s; fix(); return up();
    }
    if (a.k === 'none') return;
    const [x, y] = at(e.clientX, e.clientY);
    if (a.k === 'pen') { const q = g.line[g.line.length - 1]; if (Math.hypot(x - q[0], y - q[1]) * scale() > 2.5) { g.line.push([R(clamp(x, 0, WW)), R(clamp(y, 0, WH))]); up(); } return; }
    if (a.k === 'rub') { near(x, y); return up(); }
    if (!a.on && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 5) return; a.on = true;
    if (a.k === 'drag') { g.sel = a.id; g.pos = {id: a.id, ...keep(list.find(q => q.id === a.id) || {}, x + a.dx, y + a.dy)}; } else { g.x = a.gx + e.clientX - a.x0; g.y = a.gy + e.clientY - a.y0; fix(); }
    up();
  };
  const end = e => {
    if (!g.ptr.delete(e.pointerId)) return; const a = g.act, ok = e.type === 'pointerup'; g.act = g.ptr.size ? {k: 'none'} : null; if (!a) return;
    if (a.k === 'drag') { if (a.on && g.pos && ok) patch({[a.id]: {x: g.pos.x, y: g.pos.y}}); else if (!a.on && ok) g.sel = g.sel === a.id ? null : a.id; g.pos = null; }
    else if (a.k === 'pan') { if (!a.on && ok) g.sel = null; }
    else if (a.k === 'pen') { if (g.line && ok) patch(null, {['d' + rnd(6)]: {p: thin(g.line, 1.6 / g.k).map(q => q.join(',')).join(' '), c: g.col, w: g.fat ? 13 : 6}}); g.line = null; }
    else if (a.k === 'rub') { if (g.cut && ok && Object.keys(g.cut).length) patch(null, g.cut); g.cut = null; }
    up();
  };
  /* тягнемо предмет знизу просто на сцену */
  const grab = (t, e) => {
    if (e.button) return; const x0 = e.clientX, y0 = e.clientY, soft = e.pointerType !== 'mouse', side = host.current.getBoundingClientRect().right < innerWidth - 40; let on = false;
    const mv = v => {
      const dx = v.clientX - x0, dy = v.clientY - y0;
      const go = side ? -dx : -dy, off = Math.abs(side ? dy : dx);
      if (!on && (soft ? go < 8 || go < off * .7 : Math.hypot(dx, dy) < 6)) return; on = true;
      const r = host.current.getBoundingClientRect(), lift = soft ? 36 : 0, [x, y] = at(v.clientX, v.clientY - lift);
      g.ghost = {t, x, y, n: T[t].no ? nextNo(t) : null, in: v.clientY - lift < r.bottom && v.clientY > r.top && v.clientX < r.right}; up();
    };
    const off = v => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', off); removeEventListener('pointercancel', off);
      const q = g.ghost; g.ghost = null; if (v.type !== 'pointerup') return up();
      if (!on) { if (Math.hypot(v.clientX - x0, v.clientY - y0) < 10) drop0(t); } else if (q?.in) put(t, q.x, q.y); else up();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', off); addEventListener('pointercancel', off);
  };
  useEffect(() => {
    const f = e => {
      if (S.ui.sheet || !g.edit || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      const o = g.sel && now().o?.[g.sel], s = e.shiftKey ? 2 : 12, m = {ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s]}[e.key];
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') undo(); else if (!o) return;
      else if (m) patch({[g.sel]: keep(o, o.x + m[0], o.y + m[1])}); else if (e.key === 'Delete' || e.key === 'Backspace') { patch({[g.sel]: null}); g.sel = null; } else if (e.key === 'Escape') { g.sel = null; } else return;
      e.preventDefault(); up();
    };
    addEventListener('keydown', f); return () => { removeEventListener('keydown', f); label0(); };
  }, []);

  if (!p) return html`<div class="plot"><div class="bar"><${IcBtn} n="back" label="Назад" on=${back}/></div><p class="empty" style="padding:0 16px">${S.ok['i' + sid] ? 'Цього плану вже немає.' : 'Завантажую…'}</p></div>`;
  const o = g.edit && list.find(q => q.id === g.sel), k = o && kind(o), s = scale(), low = o && (g.y + o.y * s) > g.h * .52, K = DARK, tools = CATS.find(c => c[0] === g.cat);
  const extra = html`${g.line && html`<${Line} a=${g.line} c=${g.col} w=${g.fat ? 13 : 6} K=${K}/>`}`;
  const shown = g.cut ? {...p, d: {...p.d, ...g.cut}} : p;
  const Do = ({n, t, on, off}) => html`<button type="button" disabled=${off} onClick=${on}><${Ic} n=${n}/><span>${t}</span></button>`;
  return html`<div class="plot">
    <div class="bar"><${IcBtn} n="back" label="Назад" on=${back}/><b>${p.name || 'План сцени'}</b>
      ${g.edit && html`<button class="ic" aria-label="Скасувати останню зміну" title="Скасувати" disabled=${!g.undo.length} onClick=${undo}><${Ic} n="undo"/></button>`}
      <${IcBtn} n="dots" label="Дії з планом" on=${() => { label0(); open('menu', {}, {k: 'plan', sid, id}); }}/></div>
    <div class="cv" ref=${host}>
      <svg class=${g.edit ? (g.pen ? 'pen' : 'ed') : ''} ...${FONT} role="img" aria-label=${`${p.name || 'План сцени'}, вид зверху. ${list.map(q => [kind(q).n, q.n, label(q)].filter(Boolean).join(' ')).join(', ') || 'Порожньо'}`} onPointerDown=${down} onPointerMove=${move} onPointerUp=${end} onPointerCancel=${end}>
        <g transform=${`translate(${g.x} ${g.y}) scale(${s})`}><${Scene} p=${shown} K=${K} sel=${o?.id} list=${list} extra=${extra}/>
          ${g.edit && !list.length && !lines(p).length && !g.line && !g.ghost && html`<${Tx} x=${500} y=${390} s=${40} f=${K.dim}>Перетягніть сюди<//><${Tx} x=${500} y=${440} s=${40} f=${K.dim}>щось із панелі<//>`}
          ${g.ghost && html`<g opacity=${g.ghost.in ? 1 : .35}><${Item} o=${g.ghost} K=${K} sel=${g.ghost.in}/><${Name} o=${g.ghost} K=${K}/></g>`}</g></svg>
      ${g.k > 1.02 && html`<button class="btn fit" onClick=${() => { g.k = 1; fix(); up(); }}>Уся сцена</button>`}
      ${o && !g.pos && !g.act?.on && html`<div class=${'props' + (low ? ' hi' : '')}><div class="pf">
          ${k.no && html`<label class="no"><span>${k.no}</span><input inputmode="numeric" autocomplete="off" value=${o.n ?? ''} onInput=${e => type('n', e.target.value)} onBlur=${label0} onKeyDown=${e => e.key === 'Enter' && e.target.blur()}/></label>`}
          <label><span>${k.txt ? 'Текст' : `${k.n}: підпис`}</span><input autocomplete="off" value=${k.txt ? o.l || '' : label(o)} onInput=${e => type('l', e.target.value)} onBlur=${label0} onKeyDown=${e => e.key === 'Enter' && e.target.blur()}/></label>
          <${IcBtn} n="x" label="Закрити" on=${() => { label0(); g.sel = null; up(); }}/></div>
        <div class="pa"><${Do} n="turn" t="Повернути" on=${() => change({r: ((o.r || 0) + 45) % 360})}/><${Do} n="minus" t="Менше" off=${(o.s || 1) <= .5} on=${() => change({s: +Math.max(.5, (o.s || 1) / 1.2).toFixed(2)})}/><${Do} n="plus" t="Більше" off=${(o.s || 1) >= 4} on=${() => change({s: +Math.min(4, (o.s || 1) * 1.2).toFixed(2)})}/>
          <${Do} n="copy" t="Ще такий" on=${() => { label0(); const c = now().o[g.sel], w = half(c)[0] * 2 + 14, r = c.x + w < WW - 30; put(c.t, r ? c.x + w : c.x, r ? c.y : c.y + half(c)[1] * 2 + 14, c); }}/><${Do} n="trash" t="Прибрати" on=${() => { g.lab = null; patch({[g.sel]: null}); g.sel = null; up(); }}/></div></div>`}
    </div>
    ${!g.edit ? html`<div class="pv">${W() ? html`<button class="btn wide" onClick=${() => { g.edit = true; up(); }}><${Ic} n="edit"/>Змінити план</button>` : html`<p class="dim">Збільшуйте двома пальцями.</p>`}</div>`
    : g.pen ? html`<div class="pt"><div class="clrs">${['white', 'yellow', 'red', 'green', 'blue', 'violet'].map(c => html`<button class=${c} aria-label=${{white: 'Білий', yellow: 'Жовтий', red: 'Червоний', green: 'Зелений', blue: 'Синій', violet: 'Фіолетовий'}[c]} aria-pressed=${!g.rub && g.col === c} onClick=${() => { g.col = c; g.rub = false; up(); }}><${Ic} n="check"/></button>`)}</div>
        <div class="cats"><button aria-pressed=${!g.rub && !g.fat} onClick=${() => { g.fat = g.rub = false; up(); }}>Тонко</button><button aria-pressed=${!g.rub && g.fat} onClick=${() => { g.fat = true; g.rub = false; up(); }}>Товсто</button><button aria-pressed=${g.rub} onClick=${() => { g.rub = !g.rub; up(); }}><${Ic} n="rub"/>Гумка</button><span class="sp"></span><button class="ok" onClick=${() => { g.pen = g.rub = false; up(); }}>Готово</button></div></div>`
    : html`<div class="pt"><div class="cats"><button onClick=${() => { label0(); g.pen = true; g.sel = null; up(); }}><${Ic} n="edit"/>Малювати</button>${CATS.map(([c, n]) => html`<button key=${c} aria-pressed=${g.cat === c} onClick=${() => { g.cat = c; up(); }}>${n}</button>`)}</div>
        <div class="pal" key=${g.cat}>${tools[2].map(t => { const m = Math.max(56, T[t].w + 8, T[t].h + 8); return html`<button key=${t} onPointerDown=${e => grab(t, e)} onClick=${e => e.detail === 0 && drop0(t)}><svg viewBox=${`${-m} ${-m} ${2 * m} ${2 * m}`} ...${FONT} aria-hidden="true"><${Item} o=${{t, x: 0, y: 0, l: T[t].txt ? 'Текст' : '', n: T[t].no ? (T[t].mic === 2 ? '1-2' : T[t].n === 'DI-бокс' ? '' : '1') : null}} K=${K}/></svg>${T[t].n}</button>`; })}</div></div>`}
  </div>`;
}
/* Лінію від руки спрощуємо: лишаємо точки, без яких вона змінила б форму */
function thin(a, tol) {
  if (a.length < 3) return a;
  const [x1, y1] = a[0], [x2, y2] = a[a.length - 1], l = Math.hypot(x2 - x1, y2 - y1); let m = 0, at = 0;
  for (let i = 1; i < a.length - 1; i++) { const d = l ? Math.abs((x2 - x1) * (y1 - a[i][1]) - (x1 - a[i][0]) * (y2 - y1)) / l : Math.hypot(a[i][0] - x1, a[i][1] - y1); if (d > m) { m = d; at = i; } }
  return m <= tol ? [a[0], a[a.length - 1]] : [...thin(a.slice(0, at + 1), tol).slice(0, -1), ...thin(a.slice(at), tol)];
}

/* ================= картинка: надіслати або надрукувати ================= */
let face; const b64 = async u => { const a = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
const fonts = () => face ||= Promise.all([['cyrillic', 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'], ['latin', 'U+0000-00FF,U+02BB-02BC,U+2000-206F,U+2212']].map(async ([n, r]) => `@font-face{font-family:"Fira XC";font-weight:800;src:url(data:font/woff2;base64,${await b64(`fonts/fira-xc-800-${n}.woff2`)}) format("woff2");unicode-range:${r}}`)).then(a => a.join('')).catch(() => { face = null; return ''; });
async function picture(sid, p, light) {
  const K = light ? LIGHT : DARK, w = 1700, h = R(w * 1340 / 1040), css = await fonts(), el = document.createElement('div');
  render(html`<svg xmlns="http://www.w3.org/2000/svg" width=${w} height=${h} viewBox="-20 -110 1040 1340" ...${FONT}><style>${css}</style><rect x="-20" y="-110" width="1040" height="1340" fill=${K.bg}/>
    <text x="16" y="-52" font-size="58" fill=${K.ink}>${S.shows[sid]?.title || ''}</text><text x="984" y="-52" font-size="34" text-anchor="end" fill=${K.dim}>${p.name || 'План сцени'}</text><${Scene} p=${p} K=${K}/></svg>`, el);
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el.firstChild)), im = new Image();
  await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = src; });
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  if (css) { x.drawImage(im, 0, 0, w, h); await new Promise(r => setTimeout(r, 200)); }                    // перший раз — щоб завантажились шрифти (Safari інакше малює без них)
  x.drawImage(im, 0, 0, w, h);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('canvas')), 'image/jpeg', .92));
}
return {PlotPage, Plans, Tiles, picture, create};
};
})();
