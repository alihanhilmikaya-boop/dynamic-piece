'use strict';
const dock = document.querySelector('#dock'), glass = document.querySelector('#glass'), tip = document.querySelector('#tip'), menu = document.querySelector('#menu');
const st = document.querySelector('#st') || el('div'), panel = document.querySelector('#panel'); st.id = 'st'; let panelOn = null;
const SIZE = 48, CELL = 58, GROW = .46, REACH = 120;
let items = [], nodes = new Map(), shown = false, over = false, mx = -1e4, raf = 0, last = 0, drag = null, menuOpen = false, scale = 1;

// ---------- Çizim ----------
const APPS = { id: '#apps', name: 'Uygulamalar' }, START = { id: '#start', name: 'Başlat' };
function make(a) {
  const pic = el('div', 'p'), n = el('button', 'i', pic, el('i', 'd')); n.dataset.id = a.id; n.setAttribute('aria-label', a.name); n.grow = new Spring(0); n.grow.k = 420; n.grow.c = 34; n.grow.e = .002;
  if (a.id === '#apps') pic.append(el('div', 'gl', ...Array.from({ length: 9 }, () => el('u')))); else if (a.id === '#start') pic.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="10.800" cy="10.800" r="6.600"/><path d="M15.800 15.800 20.500 20.500"/></svg>'; else pic.append(el('div', 'ph'));
  n.onpointerdown = e => press(e, n); n.oncontextmenu = e => { e.preventDefault(); openMenu(n); }; n.onmouseenter = () => hover(n); return n;
}
function render() {
  if (drag && drag.live) return; const list = [START, APPS, ...items.filter(i => i.pinned)], extra = items.filter(i => !i.pinned), old = new Map([...nodes].map(([k, n]) => [k, n.offsetLeft])); dock.querySelectorAll('.s').forEach(s => s.remove());
  const want = [...list, ...(extra.length ? ['|'] : []), ...extra, '|'], keep = new Set(want.filter(w => w !== '|').map(w => w.id));
  for (const [k, n] of nodes) if (!keep.has(k)) { nodes.delete(k); n.remove(); }
  let at = glass;
  for (const w of want) {
    let n; if (w === '|') n = el('div', 's'); else {
      n = nodes.get(w.id); if (!n) { n = make(w); nodes.set(w.id, n); if (shown && !REDUCED) n.animate({ opacity: [0, 1], transform: ['translateY(18px) scale(.5)', 'none'] }, { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)' }); }
      if (w.icon && n.src !== w.icon) { n.src = w.icon; n.px = 0; }
      n.item = w; n.setAttribute('aria-label', w.name); n.classList.toggle('run', !!(w.wins && w.wins.length)); n.classList.toggle('act', !!(w.wins && w.wins.some(x => x.active)));
    }
    if ((at ? at.nextSibling : dock.firstChild) !== n) dock.insertBefore(n, at ? at.nextSibling : dock.firstChild); at = n;
  }
  if (at ? at.nextSibling !== st : dock.firstChild !== st) dock.append(st);
  const full = [...nodes].length * CELL + 60 + st.offsetWidth; scale = Math.min(1, (innerWidth - 60) / (full + 150)); scale = Math.floor(SIZE * scale * devicePixelRatio) / (SIZE * devicePixelRatio); dock.style.zoom = scale; barGlass.draw();
  crisp();
  if (shown && !REDUCED) for (const [k, n] of nodes) { const d = (old.get(k) ?? n.offsetLeft) - n.offsetLeft; if (Math.abs(d) > 2 && Math.abs(d) < 400) n.animate({ transform: [`translateX(${d}px)`, 'none'] }, { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' }); }
  hit();
}
dp.on('dock', l => { items = l; render(); });

// ---------- Sıvı cam ----------
const barGlass = Liquid.add(glass, { rad: 26, edge: 20, bend: 34, frost: .5, dark: .2, rect: () => { const w = dock.offsetWidth * scale, h = 70 * scale; return { x: (innerWidth - w) / 2, y: innerHeight - 10 * scale - h, w, h, zoom: scale }; } });
const menuGlass = Liquid.add(menu, { rad: 18, edge: 15, bend: 22, frost: .95, dark: .5, rect: () => ({ x: menu.offsetLeft, y: menu.offsetTop, w: menu.offsetWidth, h: menu.offsetHeight }) });
addEventListener('mousemove', e => { barGlass.light(e.clientX, e.clientY, true); if (menuOpen) menuGlass.light(e.clientX, e.clientY, true); });

// Dururken ve büyümüşken ayrı ayrı, ekran pikseline tam oturan iki resim
function crisp() { const px = Math.round(SIZE * scale * devicePixelRatio); for (const n of nodes.values()) if (n.src && n.px !== px) { n.px = px; const lo = el('img', 'lo'), hi = el('img', 'hi'); const src = n.src; even(src).then(u => { if (n.src !== src || n.px !== px) return; sharp(lo, u, SIZE * scale); sharp(hi, u, SIZE * scale * (1 + GROW)); n.firstChild.replaceChildren(lo, hi); }); } }

// ---------- Büyüme: imlece yakın simgeler yumuşakça yükselir ----------
function tick(t) {
  const dt = Math.max(.001, Math.min(.032, (t - last) / 1000)); last = t; let busy = false; const active = over && !drag && !menuOpen && !REDUCED;
  const rest = [...nodes.values()].map(n => { const r = n.getBoundingClientRect(); return r.left + r.width / 2; });
  [...nodes.values()].forEach((n, i) => { const d = Math.abs(mx - rest[i]) / scale; n.grow.to = active && d < REACH ? (Math.cos(d / REACH * Math.PI) + 1) / 2 * GROW : 0; busy = n.grow.step(dt) || busy; const g = n.grow.v; n.style.width = CELL + SIZE * g + 'px'; n.classList.toggle('big', g > .004 || !!n.hop); if (!n.hop) n.firstChild.style.transform = g ? `scale(${1 + g})` : ''; });
  if (tipFor) placeTip(); raf = busy || active ? requestAnimationFrame(tick) : 0;
}
function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
addEventListener('mousemove', e => { mx = e.clientX; wake(); });
let tipFor = null; function hover(n) { if (drag || menuOpen) return; tipFor = n; tip.textContent = n.item.name; placeTip(); tip.classList.add('on'); }
function placeTip() { const r = tipFor.firstChild.getBoundingClientRect(), w = tip.offsetWidth; tip.style.left = Math.max(w / 2 + 6, Math.min(innerWidth - w / 2 - 6, r.left + r.width / 2)) + 'px'; tip.style.top = r.top - 42 + 'px'; }
function noTip() { tipFor = null; tip.classList.remove('on'); }

// ---------- Göster / sakla ----------
// Masaüstünde cam berrak, bir uygulamanın üstünde buzlu
dp.on('glass-mode', clear => { barGlass.frost = clear ? .5 : .97; barGlass.draw(); });
dp.on('dock-show', on => { shown = on; document.body.classList.toggle('show', on); if (!on) { noTip(); closeMenu(); closePanel(); } hit(); setTimeout(hit, 650); });
dp.on('dock-hover', on => { over = on; if (on) dp.send('dock-act', 'tools'); if (!on) { mx = -1e4; barGlass.light(0, 0, false); menuGlass.light(0, 0, false); noTip(); if (menuOpen) menuT = setTimeout(closeMenu, 500); } else clearTimeout(menuT); wake(); });
function hit() {
  const w = dock.offsetWidth * scale; let r = { x: (innerWidth - w) / 2 - 8, y: innerHeight - 92 * scale, w: w + 16, h: 92 }; if (over) { r.y -= 34; r.h += 34; }
  if (menuOpen) { const m = menu.getBoundingClientRect(), x = Math.min(r.x, m.left - 10), y = m.top - 10; r = { x, y, w: Math.max(r.x + r.w, m.right + 10) - x, h: innerHeight - y }; }
  let more = null; if (panelOn) { const m = panel.getBoundingClientRect(), h = panel.offsetHeight; more = { x: m.left - 6, y: innerHeight - 92 * scale - 12 - h, w: panel.offsetWidth + 12, h: h + 20 }; } dp.send('dock-hit', r, more);
}

// ---------- Tıklama, sıralama ----------
function press(e, n) { if (e.button) return; closeMenu(); closePanel(); drag = { n, x: e.clientX, live: false, dx: 0 }; n.setPointerCapture(e.pointerId); }
addEventListener('pointermove', e => {
  if (!drag) return; const d = drag, dx = (e.clientX - d.x) / scale; if (!d.live) { if (Math.abs(dx) < 7 || !d.n.item.pinned) return; d.live = true; d.n.classList.add('lift'); noTip(); }
  d.n.style.transform = `translateX(${dx - d.dx}px) translateY(-8px)`;
  const r = d.n.getBoundingClientRect(), mid = r.left + r.width / 2, pins = [...nodes.values()].filter(x => x.item.pinned && x !== d.n);
  for (const o of pins) { const q = o.getBoundingClientRect(), c = q.left + q.width / 2, before = d.n.offsetLeft > o.offsetLeft; if (before ? mid < c : mid > c) { const was = o.offsetLeft, mine = d.n.offsetLeft; before ? dock.insertBefore(d.n, o) : dock.insertBefore(d.n, o.nextSibling); d.dx += d.n.offsetLeft - mine; d.n.style.transform = `translateX(${dx - d.dx}px) translateY(-8px)`; o.animate({ transform: [`translateX(${was - o.offsetLeft}px)`, 'none'] }, { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' }); break; } }
});
addEventListener('pointerup', e => {
  if (!drag) return; const d = drag; drag = null; if (d.live) { const t = d.n.style.transform; d.n.style.transform = ''; d.n.classList.remove('lift'); d.n.animate({ transform: [t, 'none'] }, { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' }); dp.send('dock-order', [...dock.querySelectorAll('.i')].filter(n => n.item.pinned).map(n => n.item.id)); return wake(); }
  const at = document.elementFromPoint(e.clientX, e.clientY); if (!at || !d.n.contains(at)) return; tap(d.n);
});
addEventListener('pointercancel', () => { if (drag) { drag.n.style.transform = ''; drag.n.classList.remove('lift'); drag = null; } });
function tap(n) {
  const a = n.item; if (a.id === '#apps') return dp.send('apps-toggle'); if (a.id === '#start') return dp.send('dock-act', 'start');
  if (!a.wins.length) { bounce(n); return dp.send('dock-act', 'launch', a.id); } if (a.wins.length > 1 && !a.wins.every(w => w.min)) return openMenu(n, true);
  const w = a.wins[0]; dp.send('dock-act', w.active && !w.min ? 'min' : 'focus', w.h);
}
function bounce(n) { if (REDUCED || n.hop) return; n.hop = true; n.classList.add('big'); const g = 1 + n.grow.v; n.firstChild.animate([0, -24, 0, -15, 0, -6, 0].map((y, i) => ({ transform: `translateY(${y}px) scale(${g})`, easing: i % 2 ? 'cubic-bezier(.5,0,.9,.6)' : 'cubic-bezier(.1,.5,.4,1)' })), { duration: 1250 }).onfinish = () => { n.hop = false; wake(); }; }

// ---------- Menü ----------
let menuT; const line = (t, fn, red) => { const b = el('button', red ? 'red' : '', el('span', '', t)); b.onclick = () => { closeMenu(); fn(); }; return b; };
function openMenu(n, only) {
  const a = n.item; if (!a || a.id[0] === '#') return; closePanel(); clearTimeout(menuT); noTip(); menu.replaceChildren(menuGlass.canvas); for (const w of a.wins.slice(0, 9)) menu.append(line(w.title, () => dp.send('dock-act', 'focus', w.h)));
  if (!only) { if (a.wins.length) menu.append(el('hr')); menu.append(line(a.wins.length ? 'Yeni pencere' : 'Aç', () => { bounce(n); dp.send('dock-act', 'launch', a.id); }), line(a.pinned ? 'Dynamic Bar’dan kaldır' : 'Dynamic Bar’a sabitle', () => dp.send('dock-pin', a.id, !a.pinned, a.name))); if (a.wins.length) menu.append(el('hr'), line(a.wins.length > 1 ? 'Tüm pencereleri kapat' : 'Kapat', () => { for (const w of a.wins) dp.send('dock-act', 'close', w.h); }, true)); }
  menuOpen = true; wake(); const r = n.getBoundingClientRect(), w = menu.offsetWidth; menu.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2)) + 'px'; menu.style.top = innerHeight - 92 * scale - menu.offsetHeight + 'px'; menu.style.visibility = 'visible'; menuGlass.draw();
  menu.animate(REDUCED ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(12px) scale(.86)', 'none'] }, { duration: 400, easing: springEasing(420, 32, .4) }); hit();
}
function closeMenu() { clearTimeout(menuT); if (!menuOpen) return; menuOpen = false; menu.style.visibility = 'hidden'; hit(); wake(); }
addEventListener('pointerdown', e => { if (menuOpen && !menu.contains(e.target) && !e.target.closest('.i')) closeMenu(); }); addEventListener('contextmenu', e => e.preventDefault());

