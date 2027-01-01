'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const list = $('#list'), rows = $('#rows'), board = $('#board'), cards = $('#cards'), menu = $('#menu'), dim = $('#dim');
let apps = [], pins = [], isOpen = false, origin = { x: innerWidth / 2, y: 16 }, run = 0, editing = null, drag = null, flying = false, pending = false;
const OUT = 'cubic-bezier(.22,1,.36,1)', IN = 'cubic-bezier(.5,0,.75,0)', DROP = springEasing(170, 17, 1), POP = springEasing(420, 30, .5), CARD = 124;
const byPath = p => apps.find(a => a.path === p) || pins.find(a => a.path === p) || wins.flatMap(w => w.items || []).find(a => a.path === p);
const nodeOf = p => $$('.row,.card,.fitem').find(n => n.dataset.path === p && !n.classList.contains('ghost'));

// ---------- Çizim ----------
function icon(a) { const e = el(a.icon ? 'img' : 'div', 'pic'); if (a.icon) { e.src = a.icon; e.alt = ''; } return e; }
function item(a, cls) {
  const n = el('div', cls, el('span', '', icon(a), el('div', 'name', a.name)));
  n.dataset.path = a.path; n.tabIndex = 0;
  if (cls === 'card') n.prepend(el('i', 'pin'));
  n.addEventListener('pointerdown', e => startDrag(e, a, n));
  n.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); if (!editing) itemMenu(a.path, n, e); });
  return n;
}
function spot(c) { return { left: c.x * Math.max(0, cards.clientWidth - CARD - 32) + 16, top: c.y * Math.max(0, cards.clientHeight - CARD - 24) + 4 }; }
function place(n, c) { const s = spot(c); n.style.left = s.left + 'px'; n.style.top = s.top + 'px'; }
function render() {
  if (editing || drag || flying) { pending = true; return; }
  pending = false;
  const before = new Map($$('.row,.card').map(n => [n.dataset.path, n.getBoundingClientRect()])), at = rows.scrollTop, on = $('.card.on') && $('.card.on').dataset.path;
  rows.textContent = ''; cards.textContent = '';
  if (!apps.length) rows.append(el('div', 'void', pins.length ? 'Hepsi tahtada.' : 'Masaüstün boş.'));
  for (const a of apps) rows.append(item(a, 'row'));
  for (const c of pins) { const n = item(c, 'card'); place(n, c); cards.append(n); }
  rows.scrollTop = at; board.classList.toggle('none', !pins.length);
  if (on) select(on);
  if (!isOpen || REDUCED) return;
  for (const n of $$('.row,.card')) { // yer değişenler kayar, yeniler belirir
    const b = before.get(n.dataset.path), r = n.getBoundingClientRect();
    if (!b) { n.animate({ opacity: [0, 1], transform: ['scale(.86)', 'none'] }, { duration: 420, easing: OUT }); continue; }
    const dx = b.left - r.left, dy = b.top - r.top;
    if (Math.abs(dx) + Math.abs(dy) > 1 && Math.abs(b.width - r.width) < 2) n.animate({ transform: [`translate(${dx}px,${dy}px)`, 'none'] }, { duration: 420, easing: OUT });
  }
}
dp.on('apps', (a, p) => {
  const bare = l => JSON.stringify(l.map(({ icon, ...r }) => r)), same = !pending && bare(a) === bare(apps) && bare(p) === bare(pins), old = new Map([...apps, ...pins].map(i => [i.path, i.icon]));
  apps = a; pins = p; if (!same) return render();
  // yalnızca simge resmi geldiyse yerinde değiştir, süren animasyonu bozma
  for (const i of [...a, ...p]) if (i.icon && i.icon !== old.get(i.path)) { const n = nodeOf(i.path), pic = n && n.querySelector('.pic'); if (pic) pic.replaceWith(icon(i)); }
});
addEventListener('resize', () => { for (const c of pins) { const n = nodeOf(c.path); if (n) place(n, c); } });

// ---------- Açılış / kapanış ----------
const flights = () => $$('.row,.card').map(n => { const r = n.getBoundingClientRect(); return { n, s: n.lastElementChild, x: origin.x - (r.left + Math.min(r.width / 2, 40)), y: origin.y - (r.top + 28), seen: r.top < innerHeight }; });
function fly(on) {
  flying = on; if (!on && pending && isOpen) return document.body.classList.remove('fly'), render();
  const at = rows.scrollTop, first = rows.firstElementChild; document.body.classList.toggle('fly', on);
  if (first) first.style.marginTop = on && at ? -at + 'px' : '';
}
dp.on('open', o => {
  run++; isOpen = false; flying = false; pending = false; origin = o; rows.scrollTop = 0; $$('.on').forEach(n => n.classList.remove('on')); render(); isOpen = true;
  document.body.classList.add('open'); list.style.setProperty('--sep', 1);
  dim.animate({ opacity: [0, 1] }, { duration: 320, easing: 'ease-out', fill: 'both' });
  for (const p of [list, board]) p.animate(REDUCED ? { opacity: [0, 1] } : { opacity: [0, 1], transform: [`translate(${(origin.x - p.offsetLeft - p.offsetWidth / 2) * .1}px,-34px) scale(.965)`, 'none'] }, { duration: 560, easing: OUT, fill: 'both' });
  if (REDUCED) return;
  fly(true); const me = run; setTimeout(() => { if (me === run) fly(false); }, 1100 + $$('.row,.card').length * 26);
  flights().filter(f => f.seen).forEach(({ n, s, x, y }, i) => {
    const delay = 60 + i * 26; // yukarıdan aşağı sırayla yerleşirler
    n.animate({ transform: [`translateX(${x}px)`, 'none'] }, { duration: 620, delay, easing: OUT, fill: 'backwards' });
    s.animate({ transform: [`translateY(${y}px) scale(.3)`, 'none'] }, { duration: 900, delay, easing: DROP, fill: 'backwards' });
    s.animate({ opacity: [0, 1] }, { duration: 180, delay, fill: 'backwards' });
    const pin = n.querySelector('.pin'); if (pin) pin.animate({ transform: ['translateY(-16px) scale(1.7)', 'none'], opacity: [0, 1] }, { duration: 380, delay: delay + 420, easing: POP, fill: 'backwards' });
  });
});
dp.on('close', launched => {
  const me = ++run; isOpen = false; closeMenu(); hidePeek(); wins.forEach(w => { flush(w); w.el.querySelectorAll('video,audio').forEach(m => m.pause()); }); if (editing) editing.cancel(); if (drag) endDrag(null);
  note(null); document.body.classList.remove('open');
  let end = 320; if (!REDUCED) fly(true);
  flights().filter(f => f.seen).forEach(({ n, s, x, y }, i) => {
    if (n.dataset.path === launched) { s.querySelector('.pic').animate({ transform: 'scale(1.7)', opacity: 0 }, { duration: 340, easing: OUT, fill: 'forwards' }); s.animate({ opacity: 0 }, { duration: 180, delay: 160, fill: 'forwards' }); return; }
    const o = { duration: 250, delay: REDUCED ? 0 : i * 8, easing: IN, fill: 'forwards' };
    if (!REDUCED) { n.animate({ transform: `translateX(${x}px)` }, o); s.animate({ transform: `translateY(${y}px) scale(.3)` }, o); }
    s.animate({ opacity: 0 }, { duration: 110, delay: o.delay + 130, fill: 'forwards' }); end = Math.max(end, o.delay + 260);
  });
  for (const p of [list, board]) p.animate({ opacity: 0 }, { duration: 240, delay: 110, easing: 'ease-in', fill: 'forwards' });
  dim.animate({ opacity: 0 }, { duration: 300, delay: 100, easing: 'ease-in', fill: 'forwards' });
  setTimeout(() => { if (me !== run) return; document.getAnimations().forEach(a => a.cancel()); fly(false); dp.send('apps-hidden'); if (pending) render(); }, Math.max(end, 410) + 30);
});

// ---------- Sürükleme: liste <-> tahta ----------
function select(p) { $$('.card.on,.row.on').forEach(n => n.classList.remove('on')); const n = p && nodeOf(p); if (n && n.classList.contains('card')) n.classList.add('on'); }
function startDrag(e, a, n) {
  if (e.button || editing || !isOpen || e.target.closest('input')) return;
  closeMenu(); const card = n.classList.contains('card'); if (card) select(a.path);
  const r = n.getBoundingClientRect();
  drag = { a, n, card, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, dx: card ? e.clientX - r.left : CARD / 2, dy: card ? e.clientY - r.top : 48, live: false, tilt: new Spring(0) };
  drag.tilt.k = 190; drag.tilt.c = 15; n.setPointerCapture(e.pointerId);
}
addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.live) {
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
    drag.live = true; hidePeek(); document.body.classList.add('lifting'); drag.n.classList.add('lifted');
    const g = drag.g = item(drag.a, 'card'); g.classList.add('ghost'); document.body.append(g);
    if (drag.card) drag.n.style.visibility = 'hidden';
    g.lastElementChild.animate({ scale: [drag.card ? 1 : .55, 1.06] }, { duration: 420, easing: POP, fill: 'forwards' });
    drag.t = performance.now(); requestAnimationFrame(swing);
  }
  drag.v = (drag.v || 0) * .6 + (e.clientX - drag.x) * .4; drag.x = e.clientX; drag.y = e.clientY;
  drag.g.style.left = drag.x - drag.dx + 'px'; drag.g.style.top = drag.y - drag.dy + 'px';
  const hot = trackSpot(drag.x, drag.y, drag.a), z = hot || (spotNow && spotNow.block) ? '' : zone(drag.x, drag.y); board.classList.toggle('target', z === 'board'); list.classList.toggle('target', z === 'list' && drag.card);
});
setInterval(() => { if (drag && drag.live && trackSpot(drag.x, drag.y, drag.a)) { board.classList.remove('target'); list.classList.remove('target'); } }, 80);
function swing(t) { // raptiyesi çıkmış kâğıt gibi, hıza göre hafifçe salınır
  if (!drag || !drag.live) return;
  const dt = Math.max(.001, Math.min(.032, (t - drag.t) / 1000)); drag.t = t; drag.tilt.to = Math.max(-11, Math.min(11, -(drag.v || 0) * .9)); drag.v = (drag.v || 0) * .86; drag.tilt.step(dt);
  if (!REDUCED) drag.g.lastElementChild.style.rotate = drag.tilt.v.toFixed(2) + 'deg'; requestAnimationFrame(swing);
}
function zone(x, y) { const hit = p => { const r = p.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }; return hit(board) ? 'board' : hit(list) ? 'list' : ''; }
addEventListener('pointerup', e => { if (drag) endDrag(e); });
// Bir şey tutarken sağ tuş tıklama yerine geçer: düğmelere basar, klasörleri açar
function dragClick(x, y) {
  const e = document.elementFromPoint(x, y); if (!e) return; tapRing(x, y); const b = e.closest('button'), n = e.closest('.card,.row,.fitem');
  if (b && !b.disabled) return b.click(); const a = n && byPath(n.dataset.path); if (!a || !a.dir || (drag && drag.a.path === a.path)) return;
  if (n.classList.contains('fitem')) { const w = wins.find(q => q.el.contains(n)); if (w) goDir(w, a.path); } else openItem(a.path, n);
}
let tapped = 0;
addEventListener('mousedown', e => { if (e.button === 2 && drag && drag.live) { e.preventDefault(); e.stopPropagation(); tapped = Date.now(); dragClick(e.clientX, e.clientY); } }, true);
addEventListener('contextmenu', e => { if (drag || Date.now() - tapped < 600) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
dp.on('drag-click', p => dragClick(p.x, p.y));
addEventListener('pointercancel', () => { if (drag) endDrag(null); });
function endDrag(e) {
  const d = drag, spot = d.live && e ? takeSpot() : (takeSpot(), null); drag = null; document.body.classList.remove('lifting'); wins.forEach(w => { if (w.stale) loadDir(w); }); board.classList.remove('target'); list.classList.remove('target'); d.n.classList.remove('lifted'); d.n.style.visibility = '';
  if (!d.live) { if (e && !d.card && d.n.contains(document.elementFromPoint(e.clientX, e.clientY)) && d.n.classList.contains('row')) openItem(d.a.path, d.n); if (pending) render(); return; }
  const from = d.g.getBoundingClientRect(), left = d.x - d.dx, top = d.y - d.dy, z = spot ? '' : e ? zone(d.x, d.y) : '';
  if (spot && spot.do !== 'none') return applySpot(spot, d.a, d.g).finally(() => { if (pending) render(); });
  d.g.remove();
  if (z === 'board') {
    const inside = d.n.classList.contains('fitem'), b = cards.getBoundingClientRect(), W = Math.max(1, b.width - CARD - 32), H = Math.max(1, b.height - CARD - 24), c = { ...d.a, x: Math.max(0, Math.min(1, (left - b.left - 16) / W)), y: Math.max(0, Math.min(1, (top - b.top - 4) / H)) };
    if (inside) return takeOut(d.a, { x: c.x, y: c.y });
    apps = apps.filter(a => a.path !== c.path); pins = [...pins.filter(p => p.path !== c.path), c]; render(); saveBoard(); select(c.path);
    land(nodeOf(c.path), left, top, d.tilt.v);
  } else if (z === 'list' && d.card) { unpin(d.a.path, from); }
  else { const n = nodeOf(d.a.path), r = n && n.getBoundingClientRect(); if (r && d.card) land(n, left, top, d.tilt.v); if (pending) render(); }
}
function land(n, left, top, tilt) {
  if (!n || REDUCED) return; n.getAnimations().forEach(a => a.cancel());
  const r = n.getBoundingClientRect();
  n.animate({ transform: [`translate(${left - r.left}px,${top - r.top}px)`, 'none'] }, { duration: 380, easing: OUT });
  n.lastElementChild.animate({ scale: [1.06, 1], rotate: [tilt + 'deg', '0deg'] }, { duration: 520, easing: POP });
  n.querySelector('.pin').animate({ transform: ['translateY(-16px) scale(1.7)', 'none'], opacity: [0, 1] }, { duration: 360, delay: 90, easing: POP, fill: 'backwards' });
}
const saveBoard = () => dp.send('board-set', pins.map(({ path, x, y }) => ({ path, x, y })));
function unpin(p) { const c = pins.find(x => x.path === p); pins = pins.filter(x => x.path !== p); if (c && c.desk) { apps = [...apps, c].sort((a, b) => a.name.localeCompare(b.name, 'tr')); } render(); saveBoard(); }
function pinNew(p, at) { // boş bir yere, sırayla
  const a = byPath(p); if (!a) return;
  let x = .02, y = .02; if (at) ({ x, y } = at); else for (let i = 0; i < 60; i++) { const cols = Math.max(1, Math.floor((cards.clientWidth - 32) / 148)); x = (i % cols) / Math.max(1, cols - .2); y = Math.min(1, Math.floor(i / cols) * 148 / Math.max(1, cards.clientHeight - CARD - 24)); if (!pins.some(q => Math.abs(q.x - x) * cards.clientWidth < 120 && Math.abs(q.y - y) * cards.clientHeight < 120)) break; }
  apps = apps.filter(q => q.path !== p); pins = [...pins.filter(q => q.path !== p), { ...a, x, y }]; render(); saveBoard(); select(p);
}
$('#gather').onclick = () => { const back = pins.filter(c => c.desk); pins = []; apps = [...apps, ...back].sort((a, b) => a.name.localeCompare(b.name, 'tr')); render(); saveBoard(); };
// Raftan sürüklenen dosyalar da tahtaya oturur
addEventListener('dragover', e => { e.preventDefault(); const has = [...e.dataTransfer.types].includes('Files'), hot = has && trackSpot(e.clientX, e.clientY, { path: '', dir: false, exe: true }), ok = has && !hot && !(spotNow && spotNow.block) && zone(e.clientX, e.clientY) === 'board'; e.dataTransfer.dropEffect = ok || hot ? 'copy' : 'none'; board.classList.toggle('target', ok); });
addEventListener('dragleave', e => { if (!e.relatedTarget) { board.classList.remove('target'); takeSpot(); } });
addEventListener('drop', e => {
  e.preventDefault(); board.classList.remove('target'); const spot = takeSpot(), into = spot && spot.do === 'into' && [...e.dataTransfer.files].map(f => dp.pathOf(f)).filter(Boolean); if (spot && spot.do === 'none') return;
  if (into) return void (async () => { let n = 0; for (const p of into) { const r = await dp.invoke('drop-on', 'into', p, spot.path, true); if (r.ok) { n++; for (const m of r.moves) follows(m.from, m.to); } else note(r.error); } if (n) note(n === 1 ? base(into[0]) + ', ' + base(spot.path) + ' içinde' : n + ' dosya ' + base(spot.path) + ' içinde', n === 1 ? undoMove : undefined); })();
  if (zone(e.clientX, e.clientY) !== 'board') return;
  const b = cards.getBoundingClientRect();
  [...e.dataTransfer.files].forEach((f, i) => { const p = dp.pathOf(f); if (p) dp.send('board-add', p, Math.max(0, Math.min(1, (e.clientX + i * 26 - b.left - 78) / (b.width - CARD - 32))), Math.max(0, Math.min(1, (e.clientY + i * 26 - b.top - 52) / (b.height - CARD - 24)))); });
});

// ---------- Sağ tık menüsü ----------
const G = { open: 'M5 12h13M12.500 6.500 18 12l-5.500 5.500', admin: 'M12 3.800 18.500 6v5.300c0 4-2.700 7-6.500 8.700-3.800-1.700-6.500-4.700-6.500-8.700V6z', ext: 'M10 6H6.500A1.500 1.500 0 0 0 5 7.500v10A1.500 1.500 0 0 0 6.500 19h10a1.500 1.500 0 0 0 1.500-1.500V14M13.500 5H19v5.500M19 5l-8 8', where: 'M4 8.500V7a2 2 0 0 1 2-2h3.300l2 2.300H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', name: 'M4.500 19.500l1-4L16 5l3 3L8.500 18.500zM14 7l3 3', copy: 'M9 9h10v10.500H9zM15 9V4.500H5V15h4', pin: 'M12 14.500V20M8.500 4.500h7l-1 5 2.500 3.500v1.500H7V13l2.500-3.500z', back: 'M9.500 6.500 4.500 11.500l5 5M5 11.500h9.500a5 5 0 0 1 5 5v1', shelf: 'M4 13.500 6.400 6.600A2 2 0 0 1 8.300 5.200h7.400a2 2 0 0 1 1.900 1.400L20 13.500v3.300a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4.200 13.500h4.300l1.300 2.200h4.400l1.300-2.200h4.300', info: 'M12 11v5.500M12 7.700v.1M12 3.800a8.200 8.200 0 1 0 0 16.400 8.200 8.200 0 0 0 0-16.400z', del: 'M4.500 7h15M9.500 7V5.500a1.200 1.200 0 0 1 1.200-1.200h2.600a1.200 1.200 0 0 1 1.200 1.200V7M6.500 7l.8 11a1.800 1.800 0 0 0 1.800 1.700h5.800a1.800 1.800 0 0 0 1.800-1.700l.8-11', folder: 'M4 8.500V7a2 2 0 0 1 2-2h3.300l2 2.300H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 10.500v5M9.500 13h5', text: 'M7 3.500h7l4 4v13H7zM14 3.500v4h4M10 12h5M10 15.500h5' };
const glyph = d => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`; return t.content.firstChild; };
let menuFor = null;
function showMenu(entries, x, y, owner, side) {
  closeMenu(); menu.textContent = '';
  for (const m of entries) {
    if (!m) { menu.append(el('hr')); continue; }
    const b = el('button', m.red ? 'red' : '', glyph(G[m.g]), m.t); b.setAttribute('role', 'menuitem'); if (m.k) b.append(el('kbd', '', m.k));
    b.onclick = () => { closeMenu(); m.do(); }; b.onmouseenter = () => b.focus(); menu.append(b);
  }
  menuFor = owner; if (owner) owner.classList.add('on');
  const h = menu.offsetHeight, w = menu.offsetWidth, left = x + w > innerWidth - 12 ? x - w - (side ? 0 : 0) : x, top = Math.max(12, Math.min(y, innerHeight - h - 12));
  menu.style.left = left + 'px'; menu.style.top = top + 'px'; menu.style.visibility = 'visible'; menu.style.transformOrigin = `${left < x ? '100%' : '0'} ${Math.max(0, Math.min(h, y + (side ? 26 : 0) - top))}px`;
  menu.animate(REDUCED ? { opacity: [0, 1] } : { opacity: [0, 1], transform: [side ? 'translateX(-26px) scale(.55,.7)' : 'scale(.7)', 'none'] }, { duration: 420, easing: POP });
  if (!REDUCED) [...menu.children].forEach((c, i) => c.animate({ opacity: [0, 1], transform: ['translateX(-10px)', 'none'] }, { duration: 320, delay: 30 + i * 16, easing: OUT, fill: 'backwards' }));
}
function closeMenu() {
  if (menuFor) { if (menuFor.classList.contains('row') || menuFor.id === 'add') menuFor.classList.remove('on'); menuFor = null; }
  if (menu.style.visibility !== 'visible') return; menu.style.visibility = 'hidden';
  if (document.activeElement && menu.contains(document.activeElement)) document.activeElement.blur();
}
function itemMenu(p, n, e) {
  const a = byPath(p), card = n.classList.contains('card'), row = n.classList.contains('row'), r = n.getBoundingClientRect(); if (!a) return; hidePeek(); if (card) select(p);
  const act = (k, m) => async () => { const res = await dp.invoke('item', k, p); if (!res.ok) note(res.error); else if (m) note(m); };
  showMenu([
    { t: 'Aç', g: 'open', do: () => openItem(p, n) },
    !a.exe && !/\.url$/i.test(p) && { t: a.dir ? 'Gezgin’de aç' : 'Kendi programında aç', g: 'ext', do: () => dp.send('apps-launch', p) },
    a.exe && { t: 'Yönetici olarak çalıştır', g: 'admin', do: act('runas') },
    { t: 'Dosya konumunu aç', g: 'where', do: act('reveal') }, null,
    { t: 'Yeniden adlandır', g: 'name', k: 'F2', do: () => rename(p) },
    { t: 'Kopyala', g: 'copy', k: 'Ctrl C', do: act('copy', a.name + ' kopyalandı') },
    card ? { t: a.desk ? 'Listeye geri koy' : 'Tahtadan kaldır', g: 'back', do: () => unpin(p) } : n.classList.contains('fitem') ? { t: 'Klasörden çıkar', g: 'back', do: () => takeOut(a, null) } : { t: 'Tahtaya koy', g: 'pin', do: () => pinNew(p) },
    a.exe && { t: 'Dock’a sabitle', g: 'pin', do: act('dock', a.name + ' Dock’ta') },
    { t: 'Rafa koy', g: 'shelf', do: act('shelf', a.name + ' rafta') }, null,
    { t: 'Özellikler', g: 'info', do: act('props') },
    { t: 'Sil', g: 'del', k: 'Del', red: true, do: () => remove(p) }
  ].filter(m => m !== false && m !== undefined), row ? r.right + 14 : e.clientX, row ? r.top - 6 : e.clientY, n, row);
}
function newMenu(x, y, owner, at) {
  const make = kind => async () => { const r = await dp.invoke('create', kind, at || null); if (!r.ok) return note(r.error); await new Promise(f => setTimeout(f, 60)); const n = nodeOf(r.path); if (n) { n.scrollIntoView({ block: 'nearest' }); rename(r.path); } };
  showMenu([{ t: 'Yeni klasör', g: 'folder', do: make('folder') }, { t: 'Yeni metin belgesi', g: 'text', do: make('text') }, null, { t: 'Masaüstü klasörünü aç', g: 'where', do: () => dp.send('desktop-open') }], x, y, owner, !!owner);
}
$('#add').onclick = () => { if (menuFor === $('#add')) return closeMenu(); const r = $('#add').getBoundingClientRect(); newMenu(r.right + 24, r.top - 6, $('#add')); };
$('#add').onpointerdown = e => e.stopPropagation();
addEventListener('contextmenu', e => {
  e.preventDefault(); if (editing || !isOpen || menu.contains(e.target) || e.target.closest('.win')) return;
  const z = zone(e.clientX, e.clientY); if (!z) return; const b = cards.getBoundingClientRect();
  newMenu(e.clientX, e.clientY, null, z === 'board' ? { x: Math.max(0, Math.min(1, (e.clientX - b.left - 78) / (b.width - CARD - 32))), y: Math.max(0, Math.min(1, (e.clientY - b.top - 66) / (b.height - CARD - 24))) } : null);
});
addEventListener('pointerdown', e => {
  if (menu.contains(e.target)) return; const had = menu.style.visibility === 'visible'; if (e.button === 0) closeMenu();
  if (e.target.closest('.card,.row,.fitem,.win,#note,button,input')) return;
  if (!e.target.closest('.panel')) { if (!had && !editing && e.button === 0) dp.send('apps-close'); } else if (e.button === 0) select(null);
});

// ---------- Yeniden adlandırma ----------
function rename(p) {
  const a = byPath(p), n = nodeOf(p); if (!a || !n || editing) return;
  const label = n.querySelector('.name'), input = el('input', 'edit'); input.value = a.name; input.maxLength = 200; input.spellcheck = false; input.setAttribute('aria-label', 'Yeni ad');
  label.replaceWith(input); n.classList.add('editing'); let done = false;
  const finish = () => { done = true; editing = null; n.classList.remove('editing'); input.replaceWith(label); if (pending) render(); };
  const commit = async next => {
    if (done) return; const v = input.value.trim(); if (!v || v === a.name) { finish(); return follow(next, p); }
    done = true; const r = await dp.invoke('item', 'rename', p, v);
    if (!r.ok) { done = false; note(r.error); if (r.closed) return finish(); input.classList.remove('bad'); input.offsetWidth; input.classList.add('bad'); input.focus(); return; }
    follows(p, r.path); label.textContent = r.name; n.dataset.path = r.path; a.path = r.path; a.name = r.name; finish(); follow(next, r.path);
  };
  editing = { cancel: finish };
  input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') commit(); else if (e.key === 'Escape') finish(); else if (e.key === 'Tab') { e.preventDefault(); commit(e.shiftKey ? -1 : 1); } };
  input.onblur = () => setTimeout(() => { if (!done && document.hasFocus()) commit(); }, 0);
  input.onpointerdown = e => e.stopPropagation();
  input.focus(); const dot = a.name.lastIndexOf('.'); input.setSelectionRange(0, dot > 0 && !a.dir ? dot : a.name.length);
}
// Tab: sıradaki dosyanın adına geç (peş peşe adlandırma)
function follow(step, p) {
  if (!step) { const n = nodeOf(p); if (n) n.focus({ focusVisible: false }); return; }
  setTimeout(() => { const cur = nodeOf(p); if (!cur) return; const all = cur.classList.contains('card') ? $$('#cards .card').sort((a, b) => a.offsetTop - b.offsetTop > 60 ? 1 : b.offsetTop - a.offsetTop > 60 ? -1 : a.offsetLeft - b.offsetLeft)  : cur.classList.contains('fitem') ? [...cur.parentElement.querySelectorAll('.fitem')] : $$('.row'); const n = all[all.indexOf(cur) + step]; if (n) { n.scrollIntoView({ block: 'nearest' }); select(n.dataset.path); rename(n.dataset.path); } }, 120);
}

// ---------- Silme ----------
async function remove(p) {
  const n = nodeOf(p), a = byPath(p); if (!n) return;
  const anim = n.animate({ opacity: 0, transform: 'scale(.82)' }, { duration: 200, easing: 'ease-in', fill: 'forwards' });
  const r = await dp.invoke('item', 'delete', p); await anim.finished.catch(() => {});
  if (!r.ok) { anim.cancel(); return note(r.error); }
  note(a.name + ' çöp kovasında', async () => { note('Geri alınıyor'); note(await dp.invoke('restore', [p]) ? 'Eski yerine döndü' : 'Geri alınamadı, çöp kovasına bak'); });
}
let noteT;
function note(text, undo) {
  const t = $('#note'), b = t.lastElementChild; clearTimeout(noteT); if (!text) return t.classList.remove('on');
  t.firstElementChild.textContent = text; b.hidden = !undo; b.onclick = undo || null; t.classList.add('on'); noteT = setTimeout(() => t.classList.remove('on'), undo ? 8000 : 3200);
}

// ---------- Klavye ----------
rows.addEventListener('dblclick', e => e.preventDefault());
cards.addEventListener('dblclick', e => { const n = e.target.closest('.card'); if (n && !editing) openItem(n.dataset.path, n); });
addEventListener('keydown', e => {
  if (!isOpen) return; const open = menu.style.visibility === 'visible', act = document.activeElement;
  if (e.key === 'Escape') return open ? closeMenu() : wins.length ? closeWin(topWin()) : dp.send('apps-close');
  if (act.closest && act.closest('textarea,video,audio')) return;
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (open) { if (step) { e.preventDefault(); const b = [...menu.querySelectorAll('button')]; b[(b.indexOf(act) + step + b.length) % b.length].focus(); } return; }
  if (step && !act.closest('.card,.fitem')) { e.preventDefault(); const r = $$('.row'), i = r.indexOf(act); (r[i < 0 ? 0 : i + step] || r[i])?.focus(); return; }
  const n = act.closest && act.closest('.row,.card,.fitem') || (act.closest('.win') ? null : $('.card.on')); if (!n) return; const p = n.dataset.path;
  if (e.key === 'Enter') openItem(p, n); else if (e.key === 'F2') rename(p); else if (e.key === 'Delete') remove(p);
  else if (e.key.toLowerCase() === 'c' && e.ctrlKey) dp.invoke('item', 'copy', p).then(r => note(r.ok ? byPath(p).name + ' kopyalandı' : r.error));
});
dp.send('ready');
