'use strict';
// ---------- Tahtadaki pencereler ----------
const wins = [], deck = $('#deck'); let zTop = 1;
const kb = n => n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : (n / 1073741824).toFixed(1).replace('.', ',') + ' GB';
const when = t => new Date(t).toLocaleDateString('tr', { day: 'numeric', month: 'long', year: 'numeric' });
const base = p => p.split(/[\\/]/).pop();
const W = { close: 'M7 7l10 10M17 7 7 17', full: 'M9 5H5v4M15 5h4v4M9 19H5v-4M15 19h4v-4', ext: 'M10 6H6.500A1.500 1.500 0 0 0 5 7.500v10A1.500 1.500 0 0 0 6.500 19h10a1.500 1.500 0 0 0 1.500-1.500V14M13.500 5H19v5.500M19 5l-8 8', up: 'M14.500 6 8.500 12l6 6' };
const act = (g, label, fn) => { const b = el('button', 'wb', glyph(W[g])); b.setAttribute('aria-label', label); b.title = label; b.onclick = fn; b.onpointerdown = e => e.stopPropagation(); return b; };

// Aç: gösterilebilen her şey tahtada, uygulamalar ve desteklenmeyenler kendi programında
async function openItem(p, from) {
  hidePeek(); const a = byPath(p); if (!a) return;
  if (a.exe || /\.(url|lnk|exe)$/i.test(p)) return dp.send('apps-launch', p);
  const had = wins.find(w => w.path === p); if (had) { front(had); had.el.animate({ scale: [1, 1.018, 1] }, { duration: 300, easing: 'ease-out' }); return; }
  const o = await dp.invoke('file-open', p); if (!o) return note('Dosya açılamadı');
  if (o.kind === 'app' || o.kind === 'other') return dp.send('apps-launch', p);
  makeWin(p, a.name, o, from || nodeOf(p));
}
const SIZE = { text: [520, 420], word: [540, 520], image: [560, 420], video: [640, 400], audio: [420, 150], pdf: [600, 620], zip: [420, 400], folder: [500, 380] };
function makeWin(p, name, o, from) {
  const D = deck.getBoundingClientRect(), [w0, h0] = SIZE[o.kind], w = Math.min(w0, D.width - 24), h = Math.min(h0, D.height - 20), n = wins.length % 6;
  const win = { path: p, kind: o.kind, x: Math.max(12, Math.min(D.width - w - 12, (D.width - w) / 2 - 50 + n * 28)), y: Math.max(6, Math.min(D.height - h - 12, (D.height - h) / 2 - 40 + n * 28)), w, h };
  const title = el('div', 'wt', name), state = el('div', 'ws'), body = el('div', 'wbody ' + o.kind);
  const bar = el('header', 'wbar', act('close', 'Kapat', () => closeWin(win)), title, state, act('ext', 'Kendi programında aç', async () => { await flush(win); dp.send('apps-launch', win.path); }), act('full', 'Tahtayı kapla', () => toggleFull(win)));
  Object.assign(win, { el: el('section', 'win', bar, body, el('i', 'grip')), title, state, body }); win.el.dataset.win = p; win.el.setAttribute('aria-label', name);
  fill(win, o); place2(win); wins.push(win); deck.append(win.el); front(win); board.classList.add('busy');
  win.el.addEventListener('pointerdown', () => front(win), true);
  bar.onpointerdown = e => dragWin(e, win, false); bar.ondblclick = e => { if (!e.target.closest('button')) toggleFull(win); }; win.el.lastElementChild.onpointerdown = e => dragWin(e, win, true);
  grow(win, from, false);
}
function place2(w) { Object.assign(w.el.style, w.full ? { left: '8px', top: '4px', width: deck.clientWidth - 16 + 'px', height: deck.clientHeight - 14 + 'px' } : { left: w.x + 'px', top: w.y + 'px', width: w.w + 'px', height: w.h + 'px' }); }
function front(w) { w.el.style.zIndex = ++zTop; for (const x of wins) x.el.classList.toggle('top', x === w); }
const topWin = () => [...wins].sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
function grow(w, from, out) { // pencere, dosyanın kartından büyüyerek çıkar ve oraya döner
  const r = w.el.getBoundingClientRect(), f = from && from.isConnected && from.getBoundingClientRect(); if (REDUCED) return Promise.resolve();
  const small = f && f.width ? `translate(${f.left - r.left}px,${f.top - r.top}px) scale(${f.width / r.width},${f.height / r.height})` : 'translate(0,16px) scale(.94)'; w.el.style.transformOrigin = f && f.width ? '0 0' : '50% 50%';
  const a = w.el.animate(out ? { transform: ['none', small], opacity: [1, 0] } : { transform: [small, 'none'], opacity: [0, 1] }, { duration: out ? 260 : 460, easing: out ? 'cubic-bezier(.4,0,.7,.2)' : springEasing(330, 31, .46), fill: out ? 'forwards' : 'none' }); return a.finished.catch(() => {});
}
async function closeWin(w) {
  if (w.closing) return; w.closing = true; if (!await flush(w)) { w.closing = false; return; }
  if (w.kind === 'folder') dp.send('dir-close', w.path); w.el.querySelectorAll('video,audio').forEach(m => m.pause());
  wins.splice(wins.indexOf(w), 1); board.classList.toggle('busy', !!wins.length); await grow(w, nodeOf(w.origin || w.path), true); w.el.remove(); if (wins.length) front(topWin());
}
function toggleFull(w) { const a = w.el.getBoundingClientRect(); w.full = !w.full; w.el.classList.toggle('full', w.full); place2(w); const b = w.el.getBoundingClientRect(); w.el.style.transformOrigin = '0 0'; if (!REDUCED) w.el.animate({ transform: [`translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})`, 'none'] }, { duration: 380, easing: OUT }); }
function dragWin(e, w, size) {
  if (e.button || w.full || e.target.closest('button')) return; e.preventDefault(); const t = e.currentTarget, s = { x: e.clientX, y: e.clientY, wx: w.x, wy: w.y, ww: w.w, wh: w.h }; t.setPointerCapture(e.pointerId); document.body.classList.add('moving');
  t.onpointermove = m => { const dx = m.clientX - s.x, dy = m.clientY - s.y, D = deck; if (size) { w.w = Math.max(280, Math.min(D.clientWidth - w.x - 6, s.ww + dx)); w.h = Math.max(140, Math.min(D.clientHeight - w.y - 6, s.wh + dy)); } else { w.x = Math.max(60 - w.w, Math.min(D.clientWidth - 60, s.wx + dx)); w.y = Math.max(0, Math.min(D.clientHeight - 44, s.wy + dy)); } place2(w); };
  t.onpointerup = t.onpointercancel = t.onlostpointercapture = () => { t.onpointermove = t.onpointerup = t.onpointercancel = t.onlostpointercapture = null; document.body.classList.remove('moving'); };
}
addEventListener('resize', () => wins.forEach(w => { w.x = Math.min(w.x, Math.max(0, deck.clientWidth - 80)); w.y = Math.min(w.y, Math.max(0, deck.clientHeight - 50)); place2(w); }));

// ---------- İçerik ----------
function fill(w, o) {
  const b = w.body; b.textContent = '';
  if (o.kind === 'text') {
    const t = el('textarea'); t.value = o.text; t.spellcheck = false; t.readOnly = o.cut; t.setAttribute('aria-label', 'Dosya içeriği'); b.append(t); Object.assign(w, { t, enc: o.enc, crlf: o.crlf, mtime: o.mtime, dirty: false }); w.state.textContent = o.cut ? 'Çok büyük, yalnızca okunur' : '';
    t.oninput = () => { w.dirty = true; w.state.textContent = 'Düzenleniyor'; clearTimeout(w.st); w.st = setTimeout(() => flush(w), 700); };
    t.onkeydown = e => { if (e.key === 'Tab' && !e.ctrlKey) { e.preventDefault(); t.setRangeText('\t', t.selectionStart, t.selectionEnd, 'end'); t.oninput(); } }; setTimeout(() => t.focus(), 60);
  } else if (o.kind === 'word') { const d = el('article'); for (const x of o.word) d.append(el(x.h ? 'h' + (x.h + 1) : 'p', x.b ? 'li' : '', x.t || '\u00a0')); b.append(d); w.state.textContent = 'Yalnızca okunur'; }
  else if (o.kind === 'image') {
    const i = el('img'); i.src = o.url; i.alt = base(w.path); i.draggable = false; b.append(i); let z = 1, x = 0, y = 0, d = null; const put = () => { i.style.transform = `translate(${x}px,${y}px) scale(${z})`; b.classList.toggle('zoomed', z > 1); };
    i.onload = () => { w.state.textContent = i.naturalWidth + ' × ' + i.naturalHeight; }; i.onerror = () => { w.state.textContent = 'Görüntülenemedi'; };
    b.onwheel = e => { e.preventDefault(); const r = b.getBoundingClientRect(), k = Math.max(1, Math.min(12, z * (e.deltaY < 0 ? 1.18 : 1 / 1.18))) / z, cx = e.clientX - r.left - r.width / 2, cy = e.clientY - r.top - r.height / 2; x = cx - (cx - x) * k; y = cy - (cy - y) * k; z *= k; if (z < 1.01) { z = 1; x = y = 0; } put(); };
    b.onpointerdown = e => { if (z > 1 && !e.button) { d = { x: e.clientX - x, y: e.clientY - y }; b.setPointerCapture(e.pointerId); } }; b.onpointermove = e => { if (d) { x = e.clientX - d.x; y = e.clientY - d.y; put(); } }; b.onpointerup = b.onpointercancel = () => { d = null; }; b.ondblclick = () => { z = z > 1 ? 1 : 2.5; x = y = 0; put(); };
  } else if (o.kind === 'video' || o.kind === 'audio') { const m = el(o.kind); m.src = o.url; m.controls = true; m.autoplay = true; m.onerror = () => { w.state.textContent = 'Bu biçim burada oynatılamıyor'; }; b.append(m); }
  else if (o.kind === 'pdf') { const f = el('iframe'); f.src = o.url + '#navpanes=0&view=FitH'; f.title = base(w.path); b.append(f); }
  else if (o.kind === 'zip') { for (const x of o.list) b.append(el('div', 'zi', el('span', '', x.name), el('i', '', kb(x.size)))); w.state.textContent = o.list.length + ' dosya'; if (!o.list.length) b.append(el('div', 'void', 'Paketin içi boş.')); }
  else if (o.kind === 'folder') { w.root = w.root || w.path; loadDir(w); }
}
async function flush(w, force) { // kendiliğinden kaydeder; dosya dışarıda değiştiyse üzerine yazmaz, sorar
  clearTimeout(w.st); if (!w.dirty) return true; const text = w.t.value, r = await dp.invoke('file-save', w.path, { text, enc: w.enc, crlf: w.crlf, mtime: w.mtime, force: !!force });
  if (r.ok) { w.mtime = r.mtime; w.dirty = w.t.value !== text; w.state.textContent = w.dirty ? 'Düzenleniyor' : 'Kaydedildi'; return true; }
  if (r.conflict) { if (!w.el.querySelector('.ask')) { const q = el('div', 'ask', el('span', '', 'Dosya başka bir yerde değişmiş.')), a = el('button', '', 'Diskteki hâlini al'), b = el('button', '', 'Benimkini kaydet'); a.onclick = async () => { q.remove(); w.dirty = false; const o = await dp.invoke('file-open', w.path); if (o && o.kind === 'text') fill(w, o); }; b.onclick = () => { q.remove(); flush(w, true); }; q.append(a, b); w.body.before(q); } w.state.textContent = 'Kaydedilmedi'; return false; }
  w.state.textContent = 'Kaydedilemedi'; note(r.error || 'Dosya kaydedilemedi'); return false;
}
addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); const w = topWin(); if (w) flush(w); } }, true);

// ---------- Klasör penceresi ----------
async function loadDir(w) {
  const l = await dp.invoke('dir-list', w.path); if (!wins.includes(w) && !w.el.isConnected) return; if (!l) { w.state.textContent = 'Açılamadı'; return; }
  w.items = l; w.state.textContent = l.length ? l.length + ' öğe' : ''; w.title.textContent = base(w.path); if (editing || drag) { w.stale = true; return; } w.stale = false;
  const b = w.body, at = b.scrollTop; b.textContent = ''; if (w.path !== w.root) { const u = act('up', 'Geri', () => goDir(w, w.path.replace(/[\\/][^\\/]+$/, ''))); u.classList.add('back'); b.append(u); }
  for (const a of l) { const n = item(a, 'fitem'); n.ondblclick = () => { if (editing) return; a.dir ? goDir(w, a.path) : openItem(a.path, n); }; b.append(n); }
  if (!l.length) b.append(el('div', 'void', 'Klasör boş. Dosyaları buraya sürükle.')); b.scrollTop = at;
}
function goDir(w, p) { dp.send('dir-close', w.path); w.origin = w.origin || w.root; w.path = p; w.el.dataset.win = p; loadDir(w); if (!REDUCED) w.body.animate({ opacity: [0, 1], transform: ['translateY(8px)', 'none'] }, { duration: 300, easing: OUT }); }
dp.on('dir-changed', p => { for (const w of wins) if (w.kind === 'folder' && w.path === p) loadDir(w); });
dp.on('icon', (p, src) => { for (const w of wins) if (w.items) { const a = w.items.find(i => i.path === p); if (a) { a.icon = src; const n = [...w.body.children].find(c => c.dataset.path === p), pic = n && n.querySelector('.pic'); if (pic) pic.replaceWith(icon(a)); } } });
// Dosyanın yeri ya da adı değişti: açık pencereler onu izlemeye devam eder
function follows(from, to) { for (const w of wins) for (const k of ['path', 'root', 'origin']) if (w[k] && (w[k] === from || w[k].startsWith(from + '\\') || w[k].startsWith(from + '/'))) { w[k] = to + w[k].slice(from.length); if (k === 'path') { w.title.textContent = base(w.path); w.el.dataset.win = w.path; if (w.kind === 'folder') loadDir(w); } } }

// ---------- Üst üste bırakma ----------
// Klasöre: içine girer. Uygulamaya: onunla açılır. Dosyaya: ikisi yeni bir klasörde birleşir.
function dropSpot(x, y, a) {
  const e = document.elementFromPoint(x, y); if (!e) return null; const n = e.closest('.card,.row,.fitem'), w = e.closest('.win');
  if (n && n.dataset.path !== a.path) {
    const b = byPath(n.dataset.path); if (b && b.dir) return { n, do: 'into', path: b.path, say: b.name + ' içine koy' };
    if (b && b.exe && a.path && !a.exe && !a.dir) return { n, do: 'with', path: b.path, say: b.name + ' ile aç' };
    if (b && a.path && n.classList.contains('card')) return { n, do: 'group', path: b.path, say: 'Klasörde birleştir' };
  }
  if (w) { const win = wins.find(q => q.el === w); return win && win.kind === 'folder' && !(win.items || []).some(i => i.path === a.path) && win.path !== a.path ? { n: w, now: true, do: 'into', path: win.path, say: base(win.path) + ' içine koy' } : { n: null, block: true }; }
  return null;
}
let spotNow = null, spotAt = 0; const chip = $('#chip');
function trackSpot(x, y, a) { // kartın üstünde kısa bir an bekleyince hedef olur; hızlıca geçince olmaz
  const s = dropSpot(x, y, a), key = s && s.n; if (key !== (spotNow && spotNow.n)) { if (spotNow && spotNow.n) spotNow.n.classList.remove('hot'); spotNow = s; spotAt = performance.now(); }
  const ready = spotNow && spotNow.n && (spotNow.now || performance.now() - spotAt > 200); if (spotNow && spotNow.n) spotNow.n.classList.toggle('hot', !!ready);
  chip.classList.toggle('on', !!ready); if (ready) { chip.textContent = spotNow.say; chip.style.left = x + 'px'; chip.style.top = y + 74 + 'px'; } return ready;
}
function takeSpot() { const s = spotNow, ok = s && s.n && s.n.classList.contains('hot'), block = s && s.block; if (s && s.n) s.n.classList.remove('hot'); chip.classList.remove('on'); spotNow = null; return ok ? s : block ? { do: 'none' } : null; }
async function applySpot(s, a, ghost) {
  for (const w of wins) if (w.path === a.path || w.path === s.path) await flush(w);
  const r = s.n.getBoundingClientRect(), g = ghost.getBoundingClientRect(), swallow = REDUCED ? Promise.resolve() : ghost.animate({ transform: ['none', `translate(${r.left + r.width / 2 - g.left - g.width / 2}px,${r.top + Math.min(r.height / 2, 60) - g.top - g.height / 2}px) scale(.18)`], opacity: [1, 1, 0] }, { duration: 300, easing: 'cubic-bezier(.45,0,.7,.35)', fill: 'forwards' }).finished;
  const res = await dp.invoke('drop-on', s.do, a.path, s.path); await swallow; ghost.remove();
  if (!REDUCED && s.n.isConnected) s.n.animate({ scale: [1, 1.07, 1] }, { duration: 320, easing: 'ease-out' });
  if (!res.ok) return note(res.error); if (s.do === 'with') return; for (const m of res.moves) follows(m.from, m.to);
  if (s.do === 'group') { await new Promise(f => setTimeout(f, 90)); select(res.folder); rename(res.folder); }
  note(s.do === 'group' ? 'İki dosya bir klasörde' : a.name + ', ' + base(s.path) + ' içinde', undoMove);
}
async function undoMove() { const r = await dp.invoke('move-undo'); if (r.ok) for (const m of r.moves) follows(m.from, m.to); note(r.ok ? 'Geri alındı' : r.error || 'Geri alınamadı'); }
async function takeOut(a, at) { const r = await dp.invoke('take-out', a.path, at); if (!r.ok) return note(r.error); for (const m of r.moves) follows(m.from, m.to); note(a.name + ' klasörden çıktı', undoMove); }

// ---------- Üzerine gelince önizleme ----------
const pk = $('#peek'); let pkT, pkFor = null, pkSeq = 0, pkLast = 0;
function hidePeek() { clearTimeout(pkT); pkSeq++; pkFor = null; if (pk.classList.contains('on')) { pkLast = performance.now(); pk.classList.remove('on'); setTimeout(() => { if (!pkFor) pk.firstElementChild.textContent = ''; }, 180); } }
addEventListener('pointerover', e => {
  const n = e.target.closest && e.target.closest('.card,.row,.fitem'); if (n === pkFor) return; hidePeek();
  if (!n || drag || editing || !isOpen || flying || e.buttons || menu.style.visibility === 'visible' || n.classList.contains('ghost')) return; const a = byPath(n.dataset.path); if (!a || a.exe || /\.(url|lnk)$/i.test(a.path)) return;
  pkFor = n; pkT = setTimeout(() => showPeek(n, a), performance.now() - pkLast < 400 ? 130 : 480);
});
addEventListener('pointerdown', hidePeek, true); addEventListener('wheel', hidePeek, { capture: true, passive: true }); addEventListener('keydown', hidePeek, true); document.documentElement.addEventListener('pointerleave', hidePeek);
async function showPeek(n, a) {
  const me = ++pkSeq, o = await dp.invoke('file-peek', a.path); if (me !== pkSeq || !o || !n.isConnected || drag) return; const c = pk.firstElementChild; c.textContent = ''; c.className = 'pc ' + o.kind; let extra = '';
  if (o.kind === 'text' || o.kind === 'word') c.append(o.broken ? el('p', 'dimmed', 'Önizlenemedi') : o.text && o.text.trim() ? el('p', '', o.text) : el('p', 'dimmed', 'Dosya boş'));
  else if (o.kind === 'image') { const i = el('img'); i.alt = ''; i.src = o.url; await Promise.race([i.decode().catch(() => {}), new Promise(f => setTimeout(f, 700))]); if (me !== pkSeq) return; c.append(i); if (i.naturalWidth) extra = i.naturalWidth + ' × ' + i.naturalHeight; }
  else if (o.kind === 'video') { const v = el('video'); v.muted = true; v.autoplay = true; v.loop = true; v.src = o.url; c.append(v); }
  else if (o.kind === 'pdf') { const f = el('iframe'); f.src = o.url + '#toolbar=0&navpanes=0&scrollbar=0&view=FitH'; c.append(f); }
  else if (o.list) { for (const x of o.list) c.append(el('div', 'pl', x)); if (o.count > o.list.length) c.append(el('div', 'pl dimmed', 've ' + (o.count - o.list.length) + ' öğe daha')); if (!o.count) c.append(el('p', 'dimmed', 'İçi boş')); }
  else c.append(icon(a));
  pk.children[1].textContent = a.name; pk.children[2].textContent = [extra, o.kind === 'folder' ? o.count + ' öğe' : kb(o.size), when(o.time)].filter(Boolean).join('  ·  ');
  const r = n.getBoundingClientRect(), w = pk.offsetWidth, h = pk.offsetHeight, right = r.right + 14 + w < innerWidth - 10; pk.style.left = (right ? r.right + 14 : Math.max(10, r.left - w - 14)) + 'px'; pk.style.top = Math.max(12, Math.min(innerHeight - h - 12, r.top + r.height / 2 - h / 2)) + 'px'; pk.style.transformOrigin = right ? '0 50%' : '100% 50%'; pk.classList.add('on');
}
