'use strict';
const $ = s => document.querySelector(s), root = document.documentElement, CX = 430;
const st = { open: false, hover: false, dragging: false, view: 'home', fg: 'desktop', fileDrag: false, over: '', hold: 0, pulse: null, shot: null, timer: null, mix: [], vol: null, overlay: false, media: null, shelf: [], clips: [], apps: [], settings: {}, quietAt: 0 };

// ---------- Şekil ----------
const g = { w: new Spring(190), h: new Spring(32), ear: new Spring(7), r: new Spring(12), shade: new Spring(0) };
let raf = 0, last = 0;
// Cam hali: ayardan açılır; oyun panelinde ve ekran kartı uygun değilse çentik siyah kalır
const lens = Liquid.add(document.querySelector('#lens'), { off: true, frost: .22, cap: .36, busy: .86, sun: [-.62, .78], rect: () => ({ x: CX - g.w.v / 2, y: 0, w: g.w.v, h: g.h.v, px: 40, py: 44, ear: Math.max(0, Math.min(g.ear.v, g.h.v - g.r.v)), shade: Math.max(0, g.shade.v / 100) }) });
function setLens() { const on = !!st.settings.glass && !st.panel; if (lens.off === !on) return; lens.off = !on; root.classList.toggle('lens', on); draw(); }
addEventListener('mousemove', e => { if (!lens.off) lens.light(e.clientX, e.clientY, true); }); dp.on('hover', on => { if (!on && !lens.off) lens.light(0, 0, false); });
function outline(w, h, e, r) {
  // Üstte ekran kenarına akan ters köşeler, altta Apple tarzı sürekli eğrilik
  const a = CX - w / 2, b = CX + w / 2; r = Math.min(r, h / 1.3, w / 2.6); e = Math.min(e, h - r * 1.25 < 0 ? h * .25 : e);
  const q = Math.min(r * 1.28, h - e), k = r * .36;
  return `M${a - e} 0C${a - e * .4} 0 ${a} ${e * .4} ${a} ${e}V${h - q}C${a} ${h - k} ${a + k} ${h} ${a + q} ${h}H${b - q}C${b - k} ${h} ${b} ${h - k} ${b} ${h - q}V${e}C${b} ${e * .4} ${b + e * .4} 0 ${b + e} 0Z`;
}
function draw() {
  const p = g.h.v < .6 ? 'M0 0Z' : outline(g.w.v, g.h.v, Math.max(0, g.ear.v), Math.max(1, g.r.v));
  $('#body').setAttribute('d', p); $('#clip').style.clipPath = `path("${p}")`;
  $('#shape').style.setProperty('--shade', Math.max(0, g.shade.v / 100).toFixed(3));
  if (!lens.off) { const c = lens.canvas.style; c.left = CX - g.w.v / 2 - 40 + 'px'; c.visibility = g.h.v < 4 ? 'hidden' : 'visible'; lens.edge = Math.max(6, Math.min(24, g.h.v * .36)); lens.bend = lens.edge * 1.6; lens.rad = Math.max(1, g.r.v); lens.draw(); }
}
function tick(t) {
  const dt = Math.max(.001, Math.min(.032, (t - last) / 1000)); last = t; let busy = false;
  for (const k in g) if (REDUCED) g[k].v = g[k].to; else busy = g[k].step(dt) || busy;
  draw(); raf = busy ? requestAnimationFrame(tick) : 0;
  if (!busy) sendHit();
}
function sendHit() {
  if (st.panel) { const w = gameW(); return dp.send('hit', { x: CX - w / 2, y: 0, w, h: 32 }); }
  if (st.pulse && !st.open) { const [w, h] = card(); return dp.send('hit', { x: CX - w / 2, y: 0, w, h }); }
  if (tiny()) return dp.send('hit', { x: CX - 66, y: 0, w: 132, h: 28, pass: true });
  if (hidden()) return dp.send('hit', { x: CX - 120, y: 0, w: 240, h: 1, pass: true }); // yalnızca ekranın en üst kenarı
  const pad = st.open ? 14 : 0, w = Math.max(g.w.to, st.open ? g.w.v : 0) + pad * 2, h = g.h.to + pad;
  dp.send('hit', { x: CX - w / 2, y: 0, w, h: Math.max(h, 5) });
}
const timing = () => !!(st.timer && (st.timer.paused || st.timer.end > Date.now()));
const tiny = () => !st.panel && away() && timing() && st.settings.timerInApps !== false;
const hidden = () => !st.panel && away() && !tiny();
const away = () => !st.open && !st.pulse && !st.overlay && !!st.settings.autoHide && st.fg === 'app';
function liveKind() {
  const m = st.media, music = m && m.title && (m.playing || Date.now() < st.quietAt);
  if (timing()) return music ? 'timer live-media' : 'timer';
  if (music) return 'media';
  return st.shelf.length ? 'files' : '';
}
function layout() {
  const kind = liveKind(), hid = hidden(), tin = tiny(), pul = !!st.pulse && !st.open, bump = st.hover && !st.open;
  document.body.className = [st.open && 'open', hid && 'hid', tin && 'tiny', pul && 'pulse pk-' + st.pulse.kind, 'v-' + st.view, st.lit && 'lit', st.toasting && 'toasting', !st.vol && 'no-audio', timing() && 't-on', st.timer && st.timer.paused && 't-paused', st.dragging && st.over && 'over-' + st.over, kind && 'has-live live-' + kind, st.media && st.media.playing && 'playing', st.dragging && 'dragging',
    st.media && st.media.title ? '' : 'idle', st.media && !(st.media.dur > 0) && 'no-time', st.media && st.media.canSeek && 'can-seek'].filter(Boolean).join(' ');
  setLens(); const lw = kind.includes('media') ? 262 : kind === 'timer' ? 226 : kind === 'files' ? 236 : 190;
  root.style.setProperty('--live-w', lw + 'px');
  if (st.panel) document.body.classList.add('gm'); if (st.noFps) document.body.classList.add('no-fps');
  const t = st.panel ? [gameW(), 32, 7, 12, 0] : st.open ? [640, openH(), 14, 34, 45] : pul ? [...card(), 12, 28, 34] : tin ? (st.hover ? [142, 32, 8, 13, 14] : [132, 28, 7, 12, 0]) : hid ? [lw - 40, 0, 0, 10, 0] : bump ? [lw + 14, 37, 8, 14, 22] : [lw, 32, 7, 12, 0];
  ['w', 'h', 'ear', 'r', 'shade'].forEach((k, i) => { g[k].to = t[i]; g[k].k = st.open ? 300 : 360; g[k].c = st.open ? 25 : 33; });
  g.shade.c = 36; g.ear.c = 36;
  dp.send('keys', !st.panel && st.hover && !hid && !tin && !talk()); sendHit(); if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

const gameW = () => Math.max(120, $('#game').offsetWidth + 4);
const talk = () => !!st.pulse && ['msg', 'call'].includes(st.pulse.kind), card = () => talk() ? [420, 96] : [350, 88];
const openH = () => st.view === 'volume' ? 74 + volH() : st.view === 'settings' ? 324 : 216;
const volH = () => Math.min(258, Math.max(142, 51 + Math.max(1, st.mix.length) * 42));

// ---------- Aç / kapa ----------
let openT, closeT;
function open(view) { if (st.panel) return; clearTimeout(openT); clearTimeout(closeT); if (!view && !st.open) view = st.pulse && st.pulse.kind === 'timer' ? 'timer' : st.shot ? 'shot' : ''; endPulse(); if (view) show(view); if (!st.open) { st.open = true; calShift = 0; paintClock(); if (st.view === 'clips') refreshPaste(); } layout(); }
function close() { if (st.editDay) st.editDay(true); clearTimeout(openT); clearTimeout(closeT); st.open = false; st.dragging = false; if (document.activeElement) document.activeElement.blur(); layout(); if (['settings', 'volume', 'shot'].includes(st.view)) setTimeout(() => { if (!st.open) show('home'); }, 250);
  if (st.shotUsed) { st.shotUsed = false; dp.invoke('shot-act', 'shelf'); } // işi biten görüntü rafa geçer
}
// Fare dışarıdaysa kapat; süren bir animasyon varsa onu bekle
function leave() { clearTimeout(closeT); closeT = setTimeout(() => { if (!st.hover && !st.fileDrag && !st.editDay) close(); }, Math.max(st.dragging ? 600 : 320, st.hold - Date.now())); }
dp.on('hover', on => {
  if (on) st.passed = false;
  st.hover = on; clearTimeout(openT); clearTimeout(closeT); if (st.panel) return;
  if (talk() && !st.open) { if (on) clearTimeout(pulseT); else if (st.pulse.kind === 'msg') pulseT = setTimeout(msgOut, 2200); return; } // kartın üstündeyken bekler
  if (on) { if (!st.open) openT = setTimeout(() => open(), away() ? 190 : 130); } else if (!st.fileDrag) leave();
  layout();
});
dp.on('peek', () => { open('home'); st.hold = Date.now() + 2200; leave(); });
dp.on('foreground', f => { st.fg = f; layout(); });
dp.on('overlay', on => { st.overlay = on; if (on) { st.hover = false; close(); } });
// Bir şeyi tutarken fare çentiğin dışına taşsa da tutma sürer
for (const [t, on] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) addEventListener(t, () => dp.send('grab', on), true);
addEventListener('mousedown', () => { if (!st.open && !talk() && !st.panel) open(); });
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

const order = ['home', 'files', 'clips', 'timer', 'shot', 'volume', 'settings'];
function show(v) {
  const dir = order.indexOf(v) >= order.indexOf(st.view) ? 1 : -1;
  if (v !== st.view) { $('#' + st.view).style.setProperty('--from', -14 * dir + 'px'); const n = $('#' + v); n.style.transition = 'none'; n.style.setProperty('--from', 14 * dir + 'px'); n.offsetWidth; n.style.transition = ''; }
  st.view = v;
  document.querySelectorAll('.view').forEach(e => e.classList.toggle('on', e.id === v));
  document.querySelectorAll('[data-view]').forEach(e => { e.classList.toggle('on', e.dataset.view === v); e.setAttribute('aria-selected', e.dataset.view === v); });
  if (v === 'clips') refreshPaste();
  if ((v === 'volume') !== !!st.mixing) { st.mixing = v === 'volume'; dp.send('mixer', st.mixing); if (st.mixing) paintMixer(true); }
  layout();
}
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => show(b.id === 'gear' && st.view === 'settings' ? 'home' : b.dataset.view));

// ---------- Müzik ----------
let base = 0, baseAt = 0;
const mmss = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const nowPos = () => { const m = st.media; return !m ? 0 : Math.min(m.dur, base + (m.playing ? (performance.now() - baseAt) / 1000 : 0)); };
dp.on('media', m => {
  const was = st.media;
  if (was && was.playing && !(m && m.playing)) { st.quietAt = Date.now() + 15000; setTimeout(layout, 15100); }
  // küçük sapmalarda çubuğu zıplatma
  if (m && (!was || was.key !== m.key || was.playing !== m.playing || Math.abs(nowPos() - m.pos) > 1.5)) { base = m.pos; baseAt = performance.now(); }
  st.media = m; if (!m) setCover(null);
  $('#title').textContent = m && m.title || '';
  $('#artist').textContent = m && m.title ? m.artist : '';
  $('#next').disabled = !m || !m.canNext; $('#prev').disabled = !m || !m.canPrev;
  paintTime(); layout();
});
function paintTime() {
  const m = st.media; if (!m || !(m.dur > 0) || seeking !== null) return; setTime(nowPos());
}
function setTime(p) { const m = st.media; $('.track i').style.transform = `translateX(${(p / m.dur - 1) * 100}%)`; const [a, b] = $('.times').children; a.textContent = mmss(p); b.textContent = '-' + mmss(m.dur - p); }
setInterval(() => { if (st.open) paintTime(); }, 250);
dp.on('cover', c => { if (st.media && c.key === st.media.key) setCover(c.img && 'data:image/' + (c.img.startsWith('iVBOR') ? 'png' : 'jpeg') + ';base64,' + c.img); });
function setCover(src) {
  const big = $('#cover img'), small = $('#liveCover');
  if (!src) { $('.g-m img').removeAttribute('src'); st.lit = false; layout(); big.classList.remove('on'); small.style.visibility = 'hidden'; root.style.setProperty('--tint', '255,255,255'); return; }
  const img = new Image();
  img.onload = () => { big.src = small.src = $('.g-m img').src = src; big.classList.add('on'); small.style.visibility = 'visible'; root.style.setProperty('--tint', tintOf(img)); light(img); };
  img.src = src;
}
function light(img) { // kapağı birkaç renge indirip arkaya yay; iki katman yumuşakça yer değiştirir
  const [a, b] = document.querySelectorAll('#glow canvas'), next = a.classList.contains('on') ? b : a, x = next.getContext('2d');
  x.clearRect(0, 0, 16, 10); x.drawImage(img, 0, 0, 16, 10); a.classList.toggle('on', next === a); b.classList.toggle('on', next === b); st.lit = true; layout();
}
function tintOf(img) { // kapağın en canlı rengi
  const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
  const d = x.getImageData(0, 0, 24, 24).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]), w = ((hi - lo) / 255) ** 2 * hi; r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; n += w; }
  if (n < 400) return '255,255,255';
  r /= n; gg /= n; b /= n; const k = 235 / Math.max(r, gg, b); return [r, gg, b].map(v => Math.round(Math.min(255, v * k))).join(',');
}
$('#play').onclick = () => { if (st.media) { base = nowPos(); baseAt = performance.now(); st.media = { ...st.media, playing: !st.media.playing }; layout(); } dp.send('media', 'toggle'); };
$('#next').onclick = () => dp.send('media', 'next'); $('#prev').onclick = () => dp.send('media', 'prev');
let seeking = null;
const seekAt = e => { const r = $('.track').getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * st.media.dur; };
$('#seek').onpointerdown = e => { if (!st.media || !st.media.canSeek) return; e.currentTarget.setPointerCapture(e.pointerId); seeking = seekAt(e); setTime(seeking); };
$('#seek').onpointermove = e => { if (seeking !== null) { seeking = seekAt(e); setTime(seeking); } };
$('#seek').onpointerup = () => { if (seeking === null) return; base = seeking; baseAt = performance.now(); dp.send('media', 'seek', seeking); seeking = null; };
$('#seek').onpointercancel = () => { seeking = null; };

// ---------- Saat ve takvim ----------
let calHover = false, calShift = 0, calKey = '', calT;
function paintClock() {
  const d = new Date(), z = n => String(n).padStart(2, '0'); roll($('#cTime'), z(d.getHours()) + ':' + z(d.getMinutes()));
  $('#cDate b').textContent = d.toLocaleDateString('tr', { weekday: 'long' }); $('#cDate span').textContent = d.toLocaleDateString('tr', { day: 'numeric', month: 'long' });
  if (!calHover) setDay(dayLine(d));
  if (st.editDay) return;
  const key = d.toDateString() + calShift; if (key !== calKey) { calKey = key; paintCal(d); }
}
dp.on('days', m => { MINE = m; calKey = ''; paintClock(); });
// Takvimde bir güne tıkla, adını yaz: kişisel özel gün olur. Boş bırakılırsa silinir.
function editDay(u) {
  const k = u.dataset.k, e = $('#cDay'), input = el('input'); if (st.editDay) st.editDay(false); setDay(null); e.className = 'on today'; e.append(el('span', '', u.dataset.say + ':'), input); u.classList.add('pick');
  input.value = MINE[k] || ''; input.maxLength = 60; input.placeholder = 'Günün adı'; input.spellcheck = false; input.setAttribute('aria-label', u.dataset.say + ' için özel gün adı'); let done = false;
  st.editDay = ok => { if (done) return; done = true; st.editDay = null; u.classList.remove('pick'); if (ok && input.value.trim() !== (MINE[k] || '')) dp.send('day-set', k, input.value); e.dataset.k = '-'; calHover = false; calKey = ''; paintClock(); if (!st.hover) leave(); };
  input.onkeydown = v => { v.stopPropagation(); if (v.key === 'Enter') st.editDay(true); else if (v.key === 'Escape') st.editDay(false); }; input.onblur = () => st.editDay && st.editDay(true); input.focus(); input.select();
}
$('#cal').addEventListener('click', e => { const u = e.target.closest('u[data-k]'); if (u) editDay(u); });
function setDay(s) { // özel günün adı; uzun adlar iki satıra iner, saat biraz küçülür
  if (st.editDay) return; const e = $('#cDay'), key = s ? s.text + s.today : ''; if (e.dataset.k === key) return; e.dataset.k = key; e.textContent = s ? s.text : ''; e.className = s ? s.today ? 'on today' : 'on' : ''; $('.now').classList.remove('two');
  if (s && e.scrollHeight > 26) $('.now').classList.add('two'); if (s && !REDUCED && st.open) e.animate({ opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' });
}
$('#cal').addEventListener('mouseover', e => { const u = e.target.closest('u[data-k]'), t = u && u.dataset.day; calHover = !!u; if (u) setDay(t ? { today: true, text: t } : { today: false, text: u.dataset.say + ', eklemek için tıkla' }); else setDay(dayLine(new Date())); });
$('#cal').addEventListener('mouseleave', () => { calHover = false; setDay(dayLine(new Date())); });
function paintCal(d) {
  const first = new Date(d.getFullYear(), d.getMonth() + calShift, 1), days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), lead = (first.getDay() + 6) % 7, g = $('.cg');
  $('.cm').textContent = first.toLocaleDateString('tr', first.getFullYear() === d.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' }); g.textContent = '';
  for (const w of ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz']) g.append(el('i', '', w)); for (let i = 0; i < lead; i++) g.append(el('u'));
  for (let n = 1; n <= days; n++) {
    const s = specials(new Date(first.getFullYear(), first.getMonth(), n)), u = el('u', [(lead + n - 1) % 7 > 4 && 'we', !calShift && n === d.getDate() && 'td', s.some(x => x.off) ? 'off' : s.length && 'sp'].filter(Boolean).join(' '), String(n));
    u.dataset.k = first.getMonth() + 1 + '-' + n; u.dataset.say = n + ' ' + first.toLocaleDateString('tr', { month: 'long' }); if (s.length) u.dataset.day = u.dataset.say + ': ' + s.map(x => x.name).join(' · '); g.append(u);
  }
}
// Takvimin üstünde tekerlek ayı değiştirir, bir süre sonra bugüne döner
$('#cal').onwheel = e => {
  const s = Math.sign(e.deltaY); if (st.editDay || !s || performance.now() - (calT?.at || 0) < 140) return; calShift += s; paintClock(); clearTimeout(calT?.id); calT = { at: performance.now(), id: setTimeout(function back() { if (st.editDay || calHover) { calT.id = setTimeout(back, 4000); return; } calShift = 0; paintClock(); }, 12000) };
  if (!REDUCED) $('.cg').animate({ opacity: [0, 1], transform: [`translateY(${s * 9}px)`, 'none'] }, { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
};
setInterval(() => { if (st.open) paintClock(); }, 1000);

// ---------- Uygulamalar ----------
dp.on('apps', list => {
  st.apps = list; const box = $('.minis'); box.textContent = '';
  list.slice(0, 6).forEach((a, i) => { const e = a.icon ? el('img') : el('i'); if (a.icon) sharp(e, a.icon); e.style.setProperty('--i', i); box.append(e); });
});
$('#appsBtn').onclick = () => dp.send('apps-toggle');

// ---------- Raf ----------
const svg = d => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`; return t.content.firstChild; };
const xBtn = fn => { const b = el('button', 'x', svg('M5 5l14 14M19 5L5 19')); b.setAttribute('aria-label', 'Kaldır'); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
function markNew(e, id, seen) { if (seen && !seen.has(id)) e.classList.add('new'); return e; }
let seenF, seenC;
dp.on('shelf', list => {
  const rail = $('#files .rail'), at = rail.scrollLeft; st.shelf = list; rail.textContent = '';
  for (const f of list) {
    let pic; if (f.icon) { pic = sharp(el('img'), f.icon); } else { pic = svg('M7 3.500h7l4.500 4.500v12.500H7zM14 3.500V8h4.500'); pic.classList.add('ph'); }
    const t = markNew(el('div', 'tile file' + (f.missing ? ' missing' : ''), pic, el('div', 'n', f.missing ? 'Dosya taşınmış ya da silinmiş' : f.name), xBtn(() => dp.send('files-remove', f.id))), f.id, seenF);
    t.title = f.name; t.draggable = true; t.style.webkitUserDrag = 'element';
    t.ondragstart = e => { e.preventDefault(); if (!f.missing) { ownDrag = f; dp.send('files-drag', f.id); } };
    t.ondblclick = () => dp.send('files-open', f.id);
    rail.append(t);
  }
  if (list.length > 1) { const c = el('button', 'clear', 'Rafı temizle'); c.onclick = () => dp.send('files-remove', 'all'); rail.append(c); }
  if (seenF && !st.open) for (const t of rail.children) t.classList.remove('new');
  seenF = new Set(list.map(f => f.id)); $('#files').classList.toggle('is-empty', !list.length); $('#liveCount').textContent = list.length; rail.scrollLeft = at; layout();
});

// ---------- Sürükle bırak ----------
let ownDrag = null, dragT;
dp.on('drag-done', () => { setTimeout(() => { ownDrag = null; endDrag(); }, 250); });
const isFiles = e => [...e.dataTransfer.types].includes('Files');
// Gezgin'de bir dosya sürüklenmeye başladığı an bırakma ekranı kendiliğinden açılır
dp.on('file-drag', on => {
  if (on === st.fileDrag || (on && ownDrag)) return;
  st.fileDrag = on;
  if (on) { st.dragging = true; st.over = ''; open('files'); } else setTimeout(endDrag, 120);
});
addEventListener('dragover', e => {
  e.preventDefault(); if (ownDrag && ownDrag.shot) { e.dataTransfer.dropEffect = 'none'; return; }
  const over = e.target.closest && e.target.closest('#bin') ? 'bin' : ownDrag ? '' : isFiles(e) ? 'shelf' : '';
  e.dataTransfer.dropEffect = ownDrag && !over ? 'none' : 'copy';
  clearTimeout(dragT); dragT = setTimeout(() => { if (!st.fileDrag) endDrag(); }, 400);
  const view = isFiles(e) || ownDrag ? 'files' : 'clips';
  if (st.overlay && st.passed) return; // uygulamalar ekranı yeni açıldı, sürükleme oraya geçiyor
  if (!st.open) open(st.nav ? undefined : view); else if (!st.nav && st.view !== view) open(view);
  if (!st.dragging || st.over !== over) { st.dragging = true; st.over = over; layout(); }
  document.body.classList.toggle('own', !!ownDrag);
});
addEventListener('dragleave', e => { if (!e.relatedTarget && st.over) { st.over = ''; layout(); } });
// Sol tuşla dosya tutarken sağ tuş, Dynamic Piece üzerinde normal tıklama yerine geçer
dp.on('drag-click', p => {
  const e = document.elementFromPoint(p.x, p.y), b = e && e.closest('button'); tapRing(p.x, p.y);
  if (!st.open) return open('files'); if (!b || b.disabled) return;
  st.nav = true; if (b.id === 'appsBtn') st.passed = true; b.click();
});
function endDrag() { st.nav = false; if (!st.dragging) return; st.dragging = false; st.over = ''; layout(); if (!st.hover) leave(); }
addEventListener('drop', async e => {
  e.preventDefault(); clearTimeout(dragT); if (ownDrag && ownDrag.shot) return;
  const files = [...e.dataTransfer.files], text = e.dataTransfer.getData('text/plain'), toBin = !!e.target.closest('#bin'), at = { x: e.clientX, y: e.clientY }, own = ownDrag;
  if (toBin && (own || files.length)) {
    const paths = files.map(f => dp.pathOf(f)).filter(Boolean);
    if (own) throwAway(at, [own.icon], () => dp.invoke('trash-shelf', own.id));
    else if (paths.length) throwAway(at, await Promise.all(paths.slice(0, 5).map(p => dp.invoke('file-icon', p))), () => dp.invoke('trash', paths));
    st.fileDrag = false; return endDrag();
  }
  if (!own && files.length && st.view !== 'files') show('files');
  st.fileDrag = false; st.hold = Date.now() + 1100; endDrag();
  if (own) return;
  const paths = [];
  for (const f of files) { const p = dp.pathOf(f); if (p) paths.push(p); else dp.send('files-data', f.name, new Uint8Array(await f.arrayBuffer())); }
  if (paths.length) dp.send('files-add', paths);
  if (!files.length && text) dp.invoke('clip-text', text);
});

// ---------- Çöp kovası ----------
const bin = $('#bin'), art = $('.art'), wait = ms => new Promise(r => setTimeout(r, ms));
dp.on('bin', n => { bin.classList.toggle('has-trash', n > 0); $('.bs').textContent = n === null || n < 0 ? '' : n ? n.toLocaleString('tr') + ' öğe' : 'Boş'; });
$('#binOpen').onclick = () => { dp.send('bin-open'); st.hover = false; close(); };
$('#binEmpty').onclick = () => dp.send('bin-empty');
async function throwAway(at, icons, remove) {
  st.hold = Date.now() + 2600; clearTimeout(closeT);
  const r = art.getBoundingClientRect(), dx = at.x - r.left - r.width / 2, dy = at.y - r.top - r.height / 2, work = remove();
  bin.classList.add('gulp');
  const flights = icons.map((src, i) => {
    let n; if (src) { n = el('img', 'ghost'); n.src = src; n.alt = ''; } else { n = svg('M7 3.500h7l4.500 4.500v12.500H7zM14 3.500V8h4.500'); n.classList.add('ghost'); }
    // Yükselirken kovanın önünde, düşerken arkasında
    n.style.zIndex = 4; setTimeout(() => { n.style.zIndex = 2; }, 285 + i * 85); $('.ghosts').append(n);
    const spin = (dx > 0 ? 1 : -1) * (14 + i * 5);
    // Önce kovanın ağzının üstüne yükselir, sonra ön yüzün arkasına düşer
    const a = n.animate(REDUCED ? { opacity: [1, 0] } : [
      { transform: `translate(${dx}px,${dy}px) scale(1)`, easing: 'cubic-bezier(.2,.7,.4,1)' },
      { transform: `translate(${dx * .25}px,-50px) scale(.74) rotate(${-spin * .5}deg)`, offset: .46, easing: 'cubic-bezier(.55,0,.85,.5)' },
      { transform: `translate(0,13px) scale(.4) rotate(${spin}deg)` }], { duration: 620, delay: i * 85, fill: 'both' });
    return a.finished.then(() => n.remove());
  });
  await Promise.all(flights);
  if (!REDUCED) $('.can').animate([{ transform: 'none' }, { transform: 'scale(1.03,.965)', offset: .3 }, { transform: 'scale(.992,1.01)', offset: .65 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  bin.classList.remove('gulp');
  const res = await Promise.race([work, wait(10000).then(() => ({ done: [], failed: 1 }))]);
  const name = res.done.length === 1 ? res.done[0].split(/[\\/]/).pop() : res.done.length + ' öğe';
  if (res.failed) toast(res.done.length ? `${res.failed} öğe silinemedi` : 'Silinemedi, dosya kullanımda olabilir');
  else toast(name + ' çöpte', async () => {
    toast('Geri alınıyor'); const ok = await dp.invoke('restore', res.done); toast(ok ? 'Eski yerine döndü' : 'Geri alınamadı, çöp kovasına bak');
  });
  st.hold = Math.max(st.hold, Date.now() + 1900); if (!st.hover) leave();
}
let toastT;
function toast(text, undo) {
  const t = $('#toast'), b = t.lastElementChild; clearTimeout(toastT);
  t.firstElementChild.textContent = text; b.hidden = !undo; b.onclick = undo || null; t.classList.add('on');
  st.toasting = true; layout();
  toastT = setTimeout(() => { t.classList.remove('on'); st.toasting = false; layout(); }, undo ? 8000 : 2600);
}

// ---------- Pano ----------
const paste = el('button', 'tile paste', el('div', 'prev'), el('b', '', 'Buraya yapıştır'));
async function refreshPaste() {
  const c = await dp.invoke('clip-peek'), p = paste.firstChild; p.textContent = ''; paste.disabled = !c;
  paste.lastChild.textContent = !c ? '' : c.kind === 'file' ? 'Rafa koy' : 'Buraya yapıştır';
  if (!c) p.textContent = 'Bir metin ya da görsel kopyala, sonra buradan yapıştır.'; else if (c.kind === 'image') { const i = el('img'); i.src = c.src; i.alt = 'Kopyalanan görsel'; p.append(i); } else p.textContent = c.text.trim();
}
async function pin() { const r = await dp.invoke('clip-pin'); if (r === 'file') show('files'); else if (r) $('#clips .rail').scrollTo({ left: 0, behavior: 'smooth' }); }
paste.onclick = pin;
addEventListener('paste', e => { e.preventDefault(); if (st.open) { if (st.view !== 'clips') show('clips'); pin(); } });
// Fare üstteyken Ctrl+V
dp.on('paste', async () => {
  const a = document.activeElement; if (a && a.matches('input:not([type=checkbox])')) { const c = await dp.invoke('clip-peek'); if (c && c.kind === 'text') a.setRangeText(c.text.replace(/\s+/g, ' '), a.selectionStart, a.selectionEnd, 'end'); return; }
  open('clips'); st.hold = Date.now() + 1200; pin(); });
setInterval(() => { if (st.open && st.view === 'clips') refreshPaste(); }, 1000);
dp.on('clips', list => {
  const rail = $('#clips .rail'), at = rail.scrollLeft; st.clips = list; rail.textContent = ''; rail.append(paste);
  for (const c of list) {
    let body; if (c.kind === 'image') { body = el('img'); body.src = c.src || ''; body.alt = 'Görsel'; } else body = el('p', '', c.text.trim());
    const t = markNew(el('div', 'tile clip', body, el('div', 'done', 'Kopyalandı'), xBtn(() => dp.send('clip-remove', c.id))), c.id, seenC);
    t.onclick = async () => { if (await dp.invoke('clip-copy', c.id)) { t.classList.add('copied'); setTimeout(() => t.classList.remove('copied'), 900); } };
    rail.append(t);
  }
  if (list.length > 1) { const b = el('button', 'clear', 'Panoyu temizle'); b.onclick = () => dp.send('clip-remove', 'all'); rail.append(b); }
  seenC = new Set(list.map(c => c.id)); rail.scrollLeft = at;
});
document.querySelectorAll('.rail').forEach(r => r.addEventListener('wheel', e => { if (!e.deltaX) { r.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false }));

// ---------- Kısa bildirim ----------
let pulseT;
function pulse(kind, title, sub, ms) { if (!st.open) Liquid.clear();
  if (st.open) return false; if (talk() && st.pulse.kind === 'call' && kind !== 'timer') return false; clearTimeout(pulseT); msgNow = null; st.pulse = { kind }; $('.p-text b').textContent = title; $('.p-text span').textContent = sub; layout();
  if (!REDUCED) $('.p-text').animate({ opacity: [0, 1], transform: ['translateX(-12px)', 'none'] }, { duration: 480, delay: 210, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
  pulseT = setTimeout(() => { endPulse(); layout(); }, ms); return true;
}
function endPulse() { clearTimeout(pulseT); if (talk()) msgNow = null; else if (msgQ.length) setTimeout(() => { if (!st.pulse && !st.open && msgQ.length) msgShow(msgQ.shift()); }, 600); if (st.pulse && st.pulse.kind === 'timer') hush(); st.pulse = null; }

// ---------- Oyun paneli ----------
dp.on('game', on => { st.panel = on; if (on) { clearTimeout(pulseT); st.pulse = null; msgNow = null; if (st.open) close(); $('#gFps b').textContent = $('#gPing b').textContent = '–'; gpAsk = 0; } layout(); });
let gpAsk = 0; const gNum = (s, v) => { const b = $(s + ' b'), w = b.textContent.length; b.textContent = v; if (w !== b.textContent.length) layout(); };
dp.on('fps', n => gNum('#gFps', n > 0 ? n : '–')); dp.on('ping', n => gNum('#gPing', n >= 0 ? n : '–'));
dp.on('fps-state', r => { st.noFps = r !== 0; if (st.panel) layout(); });
$('#gPlay').onclick = () => $('#play').click();
$('#fpsGrant').onclick = e => { e.preventDefault(); dp.send('fps-grant'); };

// ---------- Mesajlar ve aramalar ----------
const msgQ = []; let msgNow = null, tapT;
function msgShow(m) {
  const same = msgNow && talk() && msgNow.app === m.app && msgNow.title === m.title && !m.call, more = same ? (msgNow.more || 0) + 1 : 0; msgNow = { ...m, more };
  const pic = $('.m-pic img'); if (m.logo) pic.src = 'data:image/png;base64,' + m.logo; else { const a = st.apps.find(x => x.name.toLowerCase().includes(m.app) && x.icon); if (a) pic.src = a.icon; else pic.removeAttribute('src'); }
  $('.m-top b').textContent = m.title || (m.app === 'whatsapp' ? 'WhatsApp' : 'Discord'); $('.m-top span').textContent = (m.app === 'whatsapp' ? 'WhatsApp' : 'Discord') + (more ? ', ' + (more + 1) + ' mesaj' : ''); $('#msg p').textContent = m.body || (m.call ? 'Arıyor' : 'Yeni mesaj');
  $('#mYes').hidden = !m.call; $('#mNo').hidden = true; $('#mYes').dataset.act = 'open'; $('#mYes').setAttribute('aria-label', 'Uygulamayı aç');
  const kind = m.call ? 'call' : 'msg', fresh = !st.pulse || st.pulse.kind !== kind; clearTimeout(pulseT); st.pulse = { kind }; layout();
  if (!fresh && !REDUCED) $('.m-text').animate({ opacity: [0, 1], transform: ['translateY(-9px)', 'none'] }, { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' });
  if (!st.hover) pulseT = setTimeout(msgOut, m.call ? 45000 : Math.min(11000, 5200 + m.body.length * 35));
}
function msgOut() { clearTimeout(pulseT); clearTimeout(tapT); if (talk()) st.pulse = null; msgNow = null; layout(); if (msgQ.length) setTimeout(() => { if (!st.pulse && !st.open && msgQ.length) msgShow(msgQ.shift()); }, 420); }
dp.on('msg', m => {
  if (st.open) return toast((m.title ? m.title + ': ' : '') + (m.body || 'Yeni mesaj').replace(/\n/g, ' '));
  if (st.pulse && (st.pulse.kind === 'timer' || (st.pulse.kind === 'call' && !m.call))) { msgQ.push(m); if (msgQ.length > 5) msgQ.shift(); return; }
  msgShow(m);
});
dp.on('notif-gone', id => { if (msgNow && msgNow.call && msgNow.id === id) msgOut(); });
dp.on('notif-call', c => { if (!msgNow || msgNow.id !== c.id) return; if (c.accept) { $('#mYes').dataset.act = 'accept'; $('#mYes').setAttribute('aria-label', 'Yanıtla'); } $('#mNo').hidden = !c.decline; });
dp.on('notif-did', r => { if (r.ok) return msgNow && msgNow.id === r.id && msgOut(); if (msgNow && msgNow.id === r.id) { dp.send('msg-act', 'open', r.id, msgNow.app); msgOut(); } }); // tuşa basılamadıysa uygulamayı aç
for (const b of ['#mYes', '#mNo']) $(b).onclick = e => { e.stopPropagation(); if (!msgNow) return; const a = b === '#mNo' ? 'decline' : $(b).dataset.act; dp.send('msg-act', a, msgNow.id, msgNow.app); if (a === 'open') msgOut(); };
// Tek tık uygulamayı açar, çift tık kartı geri gönderir ve Windows'un listesinden siler
$('#msg').onclick = e => { if (e.target.closest('button') || !msgNow) return; clearTimeout(tapT); if (e.detail > 1) { dp.send('msg-act', 'dismiss', msgNow.id, msgNow.app); return msgOut(); } const m = msgNow; tapT = setTimeout(() => { dp.send('msg-act', 'open', m.id, m.app); msgOut(); }, 260); };
dp.on('notif-state', s => { const p = $('#perm'); p.hidden = !['denied', 'error'].includes(s); p.textContent = s === 'error' ? 'Desteklenmiyor' : 'İzin ver'; p.disabled = s === 'error'; });
$('#perm').onclick = e => { e.preventDefault(); dp.send('msg-permission'); };

// ---------- Ekran görüntüsü ----------
dp.on('shot', s => {
  st.shot = s; st.shotUsed = false; if (!s) { if (st.view === 'shot' && st.open) show('home'); return; }
  $('#shotPic img').src = s.src; $('#shotInfo').textContent = s.w + ' × ' + s.h;
  if (s.quiet) return;
  if (st.open) { show('shot'); return; }
  const p = $('.p-pic img'); p.src = s.src;
  pulse('shot', 'Ekran görüntüsü alındı', 'Almak için üstüne gel', 3000);
  // Görüntü önce çentiği kaplar, parlar, sonra küçülüp yerine oturur
  if (!REDUCED) { p.animate([{ transform: 'translate(108px,2px) scale(3.500)', filter: 'brightness(2.600)', opacity: 0 }, { transform: 'translate(108px,2px) scale(3.300)', filter: 'brightness(1.700)', opacity: 1, offset: .2 }, { transform: 'none', filter: 'none', opacity: 1 }], { duration: 760, easing: 'cubic-bezier(.3,.9,.3,1)' }); }
});
$('#shotPic').ondragstart = e => { e.preventDefault(); ownDrag = { shot: true }; st.shotUsed = true; dp.send('shot-drag'); };
document.querySelectorAll('[data-act]').forEach(b => { b.onclick = async () => {
  const a = b.dataset.act, ok = await dp.invoke('shot-act', a); if (!ok) return toast('Yapılamadı, dosya bulunamadı');
  if (a === 'copy') { st.shotUsed = true; toast('Kopyalandı'); } else if (a === 'shelf') { show('files'); toast('Rafa kondu'); } else if (a === 'delete') toast('Silindi'); else close();
}; });

// ---------- Zamanlayıcı ----------
let beepT = [], audio;
const clock = ms => mmss(Math.ceil(ms / 1000)), left = () => !st.timer ? 0 : st.timer.paused ? st.timer.left : Math.max(0, st.timer.end - Date.now());
const human = ms => { const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, c = s % 60; return [h && h + ' saat', m && m + ' dakika', c && c + ' saniye'].filter(Boolean).join(' '); };
// Rakamlar tek tek kayarak değişir; değişmeyenler yerinde durur
function roll(node, text) {
  if (node.dataset.t === text) return; const old = node.dataset.t || ''; node.dataset.t = text; node.setAttribute('aria-label', text);
  if (old.length !== text.length) { node.textContent = ''; for (const c of text) node.append(el('i', '', el('u', '', c))); return; }
  const live = !REDUCED && node.offsetParent && !document.hidden;
  [...text].forEach((c, i) => {
    if (c === old[i]) return; const slot = node.children[i], prev = slot.lastElementChild, next = el('u', '', c);
    while (slot.firstElementChild !== prev) slot.firstElementChild.remove();
    if (!live) { slot.textContent = ''; slot.append(next); return; }
    slot.append(next); const o = { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' };
    prev.animate({ transform: ['none', 'translateY(.55em) scale(.8)'], opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, o).finished.then(() => prev.remove(), () => {});
    next.animate({ transform: ['translateY(-.55em) scale(.8)', 'none'], opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, o);
  });
}
// Dönen teker: gerçek bir silindir gibi, yay fiziğiyle döner ve en yakın sayıya oturur
class Wheel {
  constructor(max, unit, start) {
    this.max = max; this.p = new Spring(start); this.p.k = 210; this.p.c = 26; this.p.e = .003; this.raf = 0;
    const w = this.el = el('div', 'wheel'); this.items = Array.from({ length: 7 }, () => { const b = el('b'); w.append(b); return b; }); w.append(el('span', 'unit', unit));
    w.tabIndex = 0; w.setAttribute('role', 'spinbutton'); w.setAttribute('aria-label', unit); w.setAttribute('aria-valuemin', 0); w.setAttribute('aria-valuemax', max - 1);
    let acc = 0; w.addEventListener('wheel', e => { e.preventDefault(); acc += e.deltaY; const n = Math.trunc(acc / 60) || (Math.abs(e.deltaY) >= 50 ? Math.sign(e.deltaY) : 0); if (n) { acc = 0; this.go(this.p.to + Math.sign(n)); } }, { passive: false });
    let d = null; w.onpointerdown = e => { if (e.button) return; w.setPointerCapture(e.pointerId); d = { y: e.clientY, from: this.p.v, v: 0, ly: e.clientY, lt: e.timeStamp, moved: false }; };
    w.onpointermove = e => { if (!d) return; const dt = Math.max(1, e.timeStamp - d.lt); d.v = d.v * .5 + (e.clientY - d.ly) / dt * .5; d.ly = e.clientY; d.lt = e.timeStamp; if (Math.abs(e.clientY - d.y) > 3) d.moved = true; if (d.moved) { this.p.v = this.p.to = d.from - (e.clientY - d.y) / 34; this.p.s = 0; this.draw(); } };
    w.onpointerup = e => { if (!d) return; const q = d; d = null; if (!q.moved) { const r = w.getBoundingClientRect(); return this.go(Math.round(this.p.to) + Math.round((e.clientY - r.top - 71) / 32)); } if (e.timeStamp - q.lt > 60) q.v = 0; this.p.s = -q.v * 1000 / 34; this.go(Math.round(this.p.v - q.v * 190 / 34)); };
    // Bırakma anı kaçsa bile teker iki sayının arasında kalmaz
    const drop = () => { if (!d) return; d = null; this.go(Math.round(this.p.v)); };
    w.onpointercancel = w.onlostpointercapture = drop; addEventListener('pointerup', drop); addEventListener('pointermove', e => { if (!e.buttons) drop(); });
    w.onkeydown = e => { const n = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key]; if (n) { e.preventDefault(); this.go(Math.round(this.p.to) + n); } else if (e.key === 'Enter') $('#tGo').click(); };
    this.draw();
  }
  get value() { return ((Math.round(this.p.to) % this.max) + this.max) % this.max; }
  go(n) { this.p.to = n; if (REDUCED) this.p.v = n; this.el.setAttribute('aria-valuenow', this.value); setChanged(); let t = performance.now(); const f = now => { const dt = Math.max(.001, Math.min(.032, (now - t) / 1000)); t = now; const go = this.p.step(dt); this.draw(); this.raf = go ? requestAnimationFrame(f) : 0; }; cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(f); }
  draw() {
    const mid = Math.round(this.p.v);
    this.items.forEach((b, i) => { const n = mid + i - 3, d = n - this.p.v, a = d * 23, v = ((n % this.max) + this.max) % this.max; b.textContent = v; b.style.transform = `translateY(${Math.sin(a * Math.PI / 180) * 80}px) rotateX(${-a}deg)`; b.style.opacity = Math.abs(a) > 84 ? 0 : Math.max(0, 1 - Math.abs(d) * .36); });
  }
}
let wheels = []; const picked = () => (wheels[0].value * 3600 + wheels[1].value * 60 + wheels[2].value) * 1000, setChanged = () => { if (wheels.length) $('#tGo').disabled = !picked(); };
wheels = [new Wheel(24, 'sa', 0), new Wheel(60, 'dk', 25), new Wheel(60, 'sn', 0)]; $('#wheels').append(...wheels.map(w => w.el));
for (const m of [5, 10, 15, 25, 45, 60]) { const b = el('button', '', el('b', '', m === 60 ? '1' : String(m)), el('span', '', m === 60 ? 'sa' : 'dk')); b.setAttribute('aria-label', human(m * 60000) + ' başlat'); b.onclick = () => startTimer(m * 60000); $('.presets').append(b); }
function startTimer(ms) {
  if (!ms) return; st.timer = { dur: ms, end: Date.now() + ms, left: 0, paused: false }; saveTimer();
  if (!REDUCED) $('.dial .arc').animate({ strokeDashoffset: [100, 0] }, { duration: 750, easing: 'cubic-bezier(.4,0,.1,1)' }); // halka dolarak başlar
}
function saveTimer() { dp.send('timer', st.timer); paintTimer(); layout(); }
function paintTimer() {
  if (!timing()) return; const t = st.timer, text = clock(left()), part = Math.min(1, left() / t.dur);
  $('#tTime').classList.toggle('long', text.length > 5); for (const n of ['#tTime', '#liveTime', '#tiny .roll']) roll($(n), text);
  document.querySelectorAll('.dial .arc,.mini .arc').forEach(a => { a.style.strokeDashoffset = 100 - part * 100; });
  const name = human(t.dur); $('#tName').textContent = name.length > 16 ? name.replace(' saat', ' sa').replace(' dakika', ' dk').replace(' saniye', ' sn') : name; $('#tEndAt i').textContent = t.paused ? 'Duraklatıldı' : new Date(t.end).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });
}
$('#tGo').onclick = () => startTimer(picked());
$('#tPause').onclick = () => { const t = st.timer; if (!t) return; if (t.paused) { t.end = Date.now() + t.left; t.paused = false; } else { t.left = t.end - Date.now(); t.paused = true; } saveTimer(); };
$('#tAdd').onclick = () => { const t = st.timer; if (!t) return; if (t.paused) t.left += 60000; else t.end += 60000; t.dur += 60000; saveTimer(); };
$('#tEnd').onclick = () => { st.timer = null; saveTimer(); };
dp.on('timer', t => { if (st.timer || !t) return; if (t.paused || t.end > Date.now()) { st.timer = t; paintTimer(); layout(); } else if (Date.now() - t.end < 3600e3) { st.timer = null; dp.send('timer', null); setTimeout(finished, 1500, t); } });
function finished(t) {
  st.timer = null; dp.send('timer', null); paintTimer(); layout(); chime();
  if (!pulse('timer', 'Süre doldu', human(t.dur) + ' tamamlandı', 30000)) toast('Süre doldu');
}
setInterval(() => { if (!st.timer || st.timer.paused) return; if (st.timer.end <= Date.now()) return finished(st.timer); paintTimer(); }, 250);
function chime() { // yumuşak iki notalı çan, dört kez
  hush(); if (!audio) audio = new AudioContext(); for (let i = 0; i < 4; i++) beepT.push(setTimeout(() => [[880, 0], [1174.700, .17]].forEach(([f, d]) => {
    const t = audio.currentTime + d, g1 = audio.createGain(); g1.connect(audio.destination); g1.gain.setValueAtTime(0, t); g1.gain.linearRampToValueAtTime(.16, t + .012); g1.gain.exponentialRampToValueAtTime(.0004, t + 1.300);
    for (const [k, v] of [[1, 1], [2.760, .16]]) { const o = audio.createOscillator(), a = audio.createGain(); o.frequency.value = f * k; a.gain.value = v; o.connect(a).connect(g1); o.start(t); o.stop(t + 1.400); }
  }), i * 2200));
}
function hush() { beepT.forEach(clearTimeout); beepT = []; }

// ---------- Ses ----------
function level(node, v, muted) { node.classList.toggle('muted', !!muted); node.classList.toggle('lv0', v < .01); node.classList.toggle('lv1', v >= .01 && v < .5); const s = node.querySelector('.slider'); s.style.setProperty('--v', v * 100 + '%'); s.setAttribute('aria-valuenow', Math.round(v * 100)); const p = node.querySelector('.pc'); if (p) p.textContent = Math.round(v * 100); }
let grabbed = null;
function slide(node, id, get, set) {
  const s = node.querySelector('.slider'), put = v => { v = Math.max(0, Math.min(1, v)); set(v); dp.send('volume', id, v, v > 0 ? false : undefined); }, at = e => { const r = s.getBoundingClientRect(); put((e.clientX - r.left) / r.width); };
  s.onpointerdown = e => { s.setPointerCapture(e.pointerId); grabbed = id; s.classList.add('grab'); at(e); }; s.onpointermove = e => { if (grabbed === id) at(e); };
  s.onpointerup = s.onpointercancel = () => { s.classList.remove('grab'); setTimeout(() => { if (grabbed === id) grabbed = null; }, 900); };
  s.onkeydown = e => { const d = { ArrowRight: .02, ArrowUp: .02, ArrowLeft: -.02, ArrowDown: -.02 }[e.key]; if (d) { e.preventDefault(); put(get() + d); } };
  node.onwheel = e => { if (node.classList.contains('vr') && !node.classList.contains('master') && !e.target.closest('.slider')) return; e.preventDefault(); e.stopPropagation(); put(get() + (e.deltaY < 0 ? .02 : -.02)); };
}
function setMaster(v, muted) { st.vol = { level: v, muted }; level($('#volPill'), v, muted); const m = $('.vr.master'); if (m) level(m, v, muted); }
dp.on('volume', v => { const had = !!st.vol; if (!v) { st.vol = null; return layout(); } if (grabbed !== 'master') setMaster(v.level, v.muted); if (!had) layout(); });
slide($('#volPill'), 'master', () => st.vol.level, v => setMaster(v, false));
$('#volBtn').onclick = () => show('volume');
const SPK = $('#volBtn').innerHTML, mutes = () => { const b = el('button'); b.innerHTML = SPK; b.setAttribute('aria-label', 'Sessize al'); return b; };
function paintMixer(fresh) {
  const box = $('#volRows'); root.style.setProperty('--vh', volH() + 'px');
  if (fresh || !$('.vr.master')) {
    const from = $('#volPill').getBoundingClientRect(); box.textContent = '';
    const b = mutes(), m = el('div', 'vr master', b, el('div', 'vn', 'Ana ses'), el('div', 'slider', el('i')), el('div', 'pc')); box.append(m); slide(m, 'master', () => st.vol.level, v => setMaster(v, false)); if (st.vol) setMaster(st.vol.level, st.vol.muted);
    b.onclick = () => { setMaster(st.vol.level, !st.vol.muted); dp.send('volume', 'master', undefined, st.vol.muted); };
    if (fresh && !REDUCED && from.width) requestAnimationFrame(() => { // üstteki küçük çubuk büyüyüp ana ses satırına dönüşür
      const s = m.querySelector('.slider'), r = s.getBoundingClientRect(); s.animate({ transformOrigin: ['0 50%', '0 50%'], transform: [`translate(${from.left + 32 - r.left}px,${from.top - r.top}px) scale(${78 / r.width},.5)`, 'none'] }, { duration: 560, easing: springEasing(260, 25, .56) });
      const i = m.querySelector('button'), q = i.getBoundingClientRect(); i.animate({ transform: [`translate(${from.left - q.left}px,${from.top - q.top}px)`, 'none'] }, { duration: 560, easing: springEasing(260, 25, .56) });
      for (const e of m.querySelectorAll('.vn,.pc')) e.animate({ opacity: [0, 1] }, { duration: 300, delay: 170, fill: 'backwards' });
    });
  }
  const old = new Map([...box.querySelectorAll('.vr:not(.master)')].map(n => [n.dataset.id, n])); box.querySelector('.vquiet')?.remove();
  st.mix.forEach((s, i) => {
    let n = old.get(s.id); old.delete(s.id);
    if (!n) {
      const b = mutes(), row = n = el('div', 'vr', b, s.icon ? sharp(el('img'), s.icon) : el('div', 'ph'), el('div', 'vn', s.name), el('div', 'slider', el('i')), el('div', 'pc')); n.dataset.id = s.id; n.title = s.name;
      const cur = () => st.mix.find(x => x.id === s.id) || s; slide(n, s.id, () => cur().level, v => { cur().level = v; cur().muted = false; level(row, v, false); });
      b.onclick = () => { const c = cur(); c.muted = !c.muted; level(row, c.level, c.muted); dp.send('volume', s.id, undefined, c.muted); grabbed = s.id; setTimeout(() => { if (grabbed === s.id) grabbed = null; }, 900); };
      if (!REDUCED) n.animate({ opacity: [0, 1], transform: ['translateY(-14px)', 'none'] }, { duration: 460, delay: 60 + i * 45, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
    } else if (s.icon && n.querySelector('.ph')) n.querySelector('.ph').replaceWith(sharp(el('img'), s.icon));
    n.classList.toggle('live', s.active); level(n, s.level, s.muted); if (box.children[i + 1] !== n) box.insertBefore(n, box.children[i + 1] || null);
  });
  old.forEach(n => n.remove()); if (!st.mix.length) box.append(el('div', 'vquiet', 'Ses çıkaran bir uygulama açılınca burada görünür.'));
}
dp.on('mixer', l => {
  const was = st.mix; l = l.map(s => grabbed === s.id ? { ...s, ...(({ level, muted }) => ({ level, muted }))(was.find(x => x.id === s.id) || s) } : s);
  // çalanlar üstte; açıkken sıra zıplamasın diye eski sırayı koru
  const pos = new Map(was.map((s, i) => [s.id, i])); l.sort((a, b) => (pos.has(a.id) && pos.has(b.id)) ? pos.get(a.id) - pos.get(b.id) : pos.has(a.id) ? -1 : pos.has(b.id) ? 1 : (a.id === 'system') - (b.id === 'system') || b.active - a.active || a.name.localeCompare(b.name, 'tr'));
  const n = was.length; st.mix = l; if (st.view === 'volume') { paintMixer(); if (n !== l.length) layout(); }
});

// ---------- Ayarlar ----------
dp.on('settings', s => { st.settings = s; setLens(); document.querySelectorAll('[data-key]').forEach(i => { i.checked = !!s[i.dataset.key]; }); paintUpdate(); st.noFps = !s.fps || s.fpsNeed; const fg = $('#fpsGrant'); fg.hidden = !s.fpsNeed; fg.disabled = !!s.fpsAsked; fg.textContent = s.fpsAsked ? 'Oturumu aç kapat' : 'İzin ver'; layout(); });
document.querySelectorAll('[data-key]').forEach(i => { i.onchange = () => dp.send('setting', i.dataset.key, i.checked); });
let upd = { status: 'idle' };
dp.on('update', u => { upd = u; paintUpdate(); });
dp.on('note', t => { open(); st.hold = Date.now() + 2600; toast(t); if (!st.hover) leave(); });
dp.on('updated', v => { st.hold = Date.now() + 4200; toast(v + ' sürümü kuruldu'); if (!st.hover) leave(); });
function paintUpdate() {
  const b = $('#updBtn'), u = upd, me = 'Dynamic Piece ' + (st.settings.version || '');
  const [text, btn, cls] = {
    checking: [me, 'Bakılıyor', ''], current: [me + ', güncel', 'Yeniden bak', ''], offline: [me + ', güncellemeye bakılamadı', 'Yeniden dene', ''],
    available: [u.version + ' hazır' + (u.notes ? ': ' + u.notes : ''), 'Güncelle', 'go'], downloading: [u.version + ' iniyor', '%' + Math.round((u.part || 0) * 100), 'busy'],
    restarting: [u.version + ' kuruldu', 'Yeniden açılıyor', 'busy'], failed: ['Güncelleme tamamlanamadı, eski sürüm duruyor', '', ''], reinstall: [u.version + ' için yeni kurulum dosyası gerekiyor', '', '']
  }[u.status] || [me, 'Güncellemeleri denetle', ''];
  $('#ver').textContent = text; $('#ver').title = text; b.lastChild.textContent = btn; b.hidden = !btn; b.className = cls;
  b.firstChild.style.transform = `translateX(${u.status === 'downloading' ? (u.part || 0) * 100 - 100 : u.status === 'restarting' ? 0 : -100}%)`;
  $('#gear').classList.toggle('dot', u.status === 'available' || u.status === 'reinstall');
  if (u.status === 'downloading' || u.status === 'restarting') st.hold = Date.now() + 3000;
}
$('#updBtn').onclick = () => upd.status === 'available' ? dp.send('update-install') : dp.send('update-check', true);
$('#quit').onclick = () => dp.send('quit');

paintTimer(); setCover(null); show('home'); draw(); layout(); dp.send('ready');
