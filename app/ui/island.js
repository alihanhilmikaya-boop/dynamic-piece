'use strict';
const $ = s => document.querySelector(s), root = document.documentElement, CX = 430;
const st = { open: false, hover: false, dragging: false, view: 'home', fg: 'desktop', fileDrag: false, over: '', hold: 0, overlay: false, media: null, shelf: [], clips: [], apps: [], settings: {}, quietAt: 0 };

// ---------- Şekil ----------
const g = { w: new Spring(190), h: new Spring(32), ear: new Spring(7), r: new Spring(12), shade: new Spring(0) };
let raf = 0, last = 0;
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
}
function tick(t) {
  const dt = Math.max(.001, Math.min(.032, (t - last) / 1000)); last = t; let busy = false;
  for (const k in g) if (REDUCED) g[k].v = g[k].to; else busy = g[k].step(dt) || busy;
  draw(); raf = busy ? requestAnimationFrame(tick) : 0;
  if (!busy) sendHit();
}
function sendHit() {
  if (hidden()) return dp.send('hit', { x: CX - 120, y: 0, w: 240, h: 1, pass: true }); // yalnızca ekranın en üst kenarı
  const pad = st.open ? 14 : 0, w = Math.max(g.w.to, st.open ? g.w.v : 0) + pad * 2, h = g.h.to + pad;
  dp.send('hit', { x: CX - w / 2, y: 0, w, h: Math.max(h, 5) });
}
const hidden = () => !st.open && !st.overlay && !!st.settings.autoHide && st.fg === 'app';
function liveKind() {
  const m = st.media;
  if (m && m.title && (m.playing || Date.now() < st.quietAt)) return 'media';
  return st.shelf.length ? 'files' : '';
}
function layout() {
  const kind = liveKind(), hid = hidden(), bump = st.hover && !st.open;
  document.body.className = [st.open && 'open', hid && 'hid', st.dragging && st.over && 'over-' + st.over, kind && 'has-live live-' + kind, st.media && st.media.playing && 'playing', st.dragging && 'dragging',
    st.media && st.media.title ? '' : 'idle', st.media && !(st.media.dur > 0) && 'no-time', st.media && st.media.canSeek && 'can-seek'].filter(Boolean).join(' ');
  const lw = kind === 'media' ? 262 : kind === 'files' ? 236 : 190;
  root.style.setProperty('--live-w', lw + 'px');
  const t = st.open ? [640, 216, 14, 34, 45] : hid ? [lw - 40, 0, 0, 10, 0] : bump ? [lw + 14, 37, 8, 14, 22] : [lw, 32, 7, 12, 0];
  ['w', 'h', 'ear', 'r', 'shade'].forEach((k, i) => { g[k].to = t[i]; g[k].k = st.open ? 300 : 360; g[k].c = st.open ? 25 : 33; });
  g.shade.c = 36; g.ear.c = 36;
  dp.send('keys', st.hover && !hid); sendHit(); if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

// ---------- Aç / kapa ----------
let openT, closeT;
function open(view) { clearTimeout(openT); clearTimeout(closeT); if (view) show(view); if (!st.open) { st.open = true; if (st.view === 'clips') refreshPaste(); } layout(); }
function close() { clearTimeout(openT); clearTimeout(closeT); st.open = false; st.dragging = false; if (document.activeElement) document.activeElement.blur(); layout(); if (st.view === 'settings') setTimeout(() => { if (!st.open) show('home'); }, 250); }
// Fare dışarıdaysa kapat; süren bir animasyon varsa onu bekle
function leave() { clearTimeout(closeT); closeT = setTimeout(() => { if (!st.hover && !st.fileDrag) close(); }, Math.max(st.dragging ? 600 : 320, st.hold - Date.now())); }
dp.on('hover', on => {
  st.hover = on; clearTimeout(openT); clearTimeout(closeT);
  if (on) { if (!st.open) openT = setTimeout(open, hidden() ? 190 : 130); } else if (!st.fileDrag) leave();
  layout();
});
dp.on('peek', () => { open('home'); st.hold = Date.now() + 2200; leave(); });
dp.on('foreground', f => { st.fg = f; layout(); });
dp.on('overlay', on => { st.overlay = on; if (on) { st.hover = false; close(); } });
addEventListener('mousedown', () => { if (!st.open) open(); });
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

const order = ['home', 'files', 'clips', 'settings'];
function show(v) {
  const dir = order.indexOf(v) >= order.indexOf(st.view) ? 1 : -1;
  if (v !== st.view) { $('#' + st.view).style.setProperty('--from', -14 * dir + 'px'); const n = $('#' + v); n.style.transition = 'none'; n.style.setProperty('--from', 14 * dir + 'px'); n.offsetWidth; n.style.transition = ''; }
  st.view = v;
  document.querySelectorAll('.view').forEach(e => e.classList.toggle('on', e.id === v));
  document.querySelectorAll('[data-view]').forEach(e => { e.classList.toggle('on', e.dataset.view === v); e.setAttribute('aria-selected', e.dataset.view === v); });
  if (v === 'clips') refreshPaste();
  if (v === 'settings') dp.send('update-check');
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
  $('#title').textContent = m && m.title || 'Çalan bir şey yok';
  $('#artist').textContent = m && m.title ? m.artist : 'Spotify’dan ya da YouTube’dan bir şey aç, burada görünsün.';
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
  if (!src) { big.classList.remove('on'); small.style.visibility = 'hidden'; root.style.setProperty('--tint', '255,255,255'); return; }
  const img = new Image();
  img.onload = () => { big.src = small.src = src; big.classList.add('on'); small.style.visibility = 'visible'; root.style.setProperty('--tint', tintOf(img)); };
  img.src = src;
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

// ---------- Uygulamalar ----------
dp.on('apps', list => {
  st.apps = list; const box = $('.minis'); box.textContent = '';
  list.slice(0, 6).forEach((a, i) => { const e = a.icon ? el('img') : el('i'); if (a.icon) { e.src = a.icon; e.alt = ''; } e.style.setProperty('--i', i); box.append(e); });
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
    let pic; if (f.icon) { pic = el('img'); pic.src = f.icon; pic.alt = ''; } else { pic = svg('M7 3.500h7l4.500 4.500v12.500H7zM14 3.500V8h4.500'); pic.classList.add('ph'); }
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
  e.preventDefault();
  const over = e.target.closest && e.target.closest('#bin') ? 'bin' : ownDrag ? '' : isFiles(e) ? 'shelf' : '';
  e.dataTransfer.dropEffect = ownDrag && !over ? 'none' : 'copy';
  clearTimeout(dragT); dragT = setTimeout(() => { if (!st.fileDrag) endDrag(); }, 400);
  const view = isFiles(e) || ownDrag ? 'files' : 'clips';
  if (!st.open || st.view !== view) open(view);
  if (!st.dragging || st.over !== over) { st.dragging = true; st.over = over; layout(); }
  document.body.classList.toggle('own', !!ownDrag);
});
addEventListener('dragleave', e => { if (!e.relatedTarget && st.over) { st.over = ''; layout(); } });
function endDrag() { if (!st.dragging) return; st.dragging = false; st.over = ''; layout(); if (!st.hover) leave(); }
addEventListener('drop', async e => {
  e.preventDefault(); clearTimeout(dragT);
  const files = [...e.dataTransfer.files], text = e.dataTransfer.getData('text/plain'), toBin = !!e.target.closest('#bin'), at = { x: e.clientX, y: e.clientY }, own = ownDrag;
  if (toBin && (own || files.length)) {
    const paths = files.map(f => dp.pathOf(f)).filter(Boolean);
    if (own) throwAway(at, [own.icon], () => dp.invoke('trash-shelf', own.id));
    else if (paths.length) throwAway(at, await Promise.all(paths.slice(0, 5).map(p => dp.invoke('file-icon', p))), () => dp.invoke('trash', paths));
    st.fileDrag = false; return endDrag();
  }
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
  toastT = setTimeout(() => t.classList.remove('on'), undo ? 8000 : 2600);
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
dp.on('paste', () => { open('clips'); st.hold = Date.now() + 1200; pin(); });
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

// ---------- Ayarlar ----------
dp.on('settings', s => { st.settings = s; document.querySelectorAll('[data-key]').forEach(i => { i.checked = !!s[i.dataset.key]; }); paintUpdate(); layout(); });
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
  }[u.status] || [me, 'Güncellemeye bak', ''];
  $('#ver').textContent = text; $('#ver').title = text; b.lastChild.textContent = btn; b.hidden = !btn; b.className = cls;
  b.firstChild.style.transform = `translateX(${u.status === 'downloading' ? (u.part || 0) * 100 - 100 : u.status === 'restarting' ? 0 : -100}%)`;
  $('#gear').classList.toggle('dot', u.status === 'available' || u.status === 'reinstall');
  if (u.status === 'downloading' || u.status === 'restarting') st.hold = Date.now() + 3000;
}
$('#updBtn').onclick = () => upd.status === 'available' ? dp.send('update-install') : dp.send('update-check', true);
$('#quit').onclick = () => dp.send('quit');

$('#title').textContent = 'Çalan bir şey yok'; $('#artist').textContent = 'Spotify’dan ya da YouTube’dan bir şey aç, burada görünsün.';
setCover(null); show('home'); draw(); layout(); dp.send('ready');
