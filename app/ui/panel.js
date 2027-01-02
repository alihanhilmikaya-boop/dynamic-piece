'use strict';
// Dock'un sağ ucu: durum simgeleri, saat ve bunlardan açılan denetim paneli / takvim
const P = {
  vol: ['<path d="M4.500 9.800v4.400h2.900l4.100 3.300V6.500L7.400 9.800z"/>', '<path d="M14.800 9.500a3.600 3.600 0 0 1 0 5"/>', '<path d="M17.300 7.200a7 7 0 0 1 0 9.600"/>'], mute: '<path d="M4.500 9.800v4.400h2.900l4.100 3.300V6.500L7.400 9.800zM15 9.800l4.400 4.400M19.400 9.800 15 14.200"/>',
  wifi: '<path d="M3.800 9.800a12 12 0 0 1 16.400 0M6.700 13a7.800 7.800 0 0 1 10.600 0M9.500 16a3.700 3.700 0 0 1 5 0"/><path d="M12 18.900h.01" stroke-width="2.400"/>', lan: '<rect x="8.500" y="3.800" width="7" height="5.400" rx="1.400"/><rect x="3.500" y="14.800" width="7" height="5.400" rx="1.400"/><rect x="13.500" y="14.800" width="7" height="5.400" rx="1.400"/><path d="M12 9.200V12M7 14.800V12h10v2.800"/>',
  bt: '<path d="m7.500 8.200 9 7.600-4.500 4V4.200l4.500 4-9 7.600"/>', sun: '<circle cx="12" cy="12" r="3.600"/><path d="M12 3.500v2M12 18.500v2M3.500 12h2M18.500 12h2M6 6l1.400 1.400M16.600 16.600 18 18M18 6l-1.400 1.400M7.400 16.600 6 18"/>',
  snip: '<path d="M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500"/><path d="M12 9.300v5.400M9.300 12h5.400"/>', bell: '<path d="M6.500 16.500V11a5.500 5.500 0 0 1 11 0v5.500l1.500 1.300H5zM10.300 20.200h3.400"/>', tasks: '<rect x="3.500" y="5" width="10" height="9" rx="2"/><path d="M16.500 8.500H19a1.500 1.500 0 0 1 1.500 1.500v7.500A1.500 1.500 0 0 1 19 19H9.500A1.500 1.500 0 0 1 8 17.500V17"/>', desk: '<rect x="3.500" y="5" width="17" height="11.500" rx="2"/><path d="M9 20h6M12 16.500V20"/>',
  lang: '<rect x="3" y="6.500" width="18" height="11.500" rx="2.500"/><path d="M6.500 10h.01M9.500 10h.01M12.500 10h.01M15.500 10h.01M17.800 10h.01M8 14.500h8"/>', gear: '<path d="M4 7.500h8.500M17.500 7.500H20M4 16.500h2.500M11.500 16.500H20"/><circle cx="15" cy="7.500" r="2.400"/><circle cx="9" cy="16.500" r="2.400"/>', moon: '<path d="M19 14.200A7.600 7.600 0 0 1 9.800 5a7.600 7.600 0 1 0 9.200 9.200z"/>', tray: '<rect x="3.500" y="4.500" width="17" height="15" rx="2.500"/><path d="M3.500 15h17M13 17.300h.01M15.500 17.300h.01M18 17.300h.01"/>',
  left: '<path d="m14.500 6-6 6 6 6"/>', right: '<path d="m9.500 6 6 6-6 6"/>', ok: '<path d="m5.500 12.500 4.200 4.200 8.800-9.400"/>'
};
const pic = d => `<svg viewBox="0 0 24 24">${d}</svg>`, icon = (d, cls) => { const n = el('i', cls || ''); n.style.display = 'grid'; n.innerHTML = pic(d); return n; };
const volPic = v => !v || v.muted || v.level < .005 ? P.mute : P.vol[0] + P.vol[1] + (v.level > .5 ? P.vol[2] : '');
let vol = null, sys, mix = [], bat = null, page = '', calAt = null, pend = {}, sliding = 0, online = navigator.onLine;
const ctl = el('button'), clk = el('button', '', el('b'), el('small')); ctl.id = 'ctl'; clk.id = 'clk'; ctl.setAttribute('aria-label', 'Denetim paneli'); clk.setAttribute('aria-label', 'Saat ve takvim'); st.append(ctl, clk);

// ---------- Durum simgeleri ----------
function paintStatus() {
  const net = sys && sys.net, wired = net && net.on && !net.wifi; ctl.innerHTML = pic(volPic(vol)) + `<span class="${online ? '' : 'off'}">${pic(wired ? P.lan : P.wifi)}</span>` + (bat ? batPic() : '');
}
const batPic = () => { const w = Math.max(1, 13 * bat.level); return `<svg viewBox="0 0 24 24"><rect x="2" y="7.500" width="17.500" height="9.500" rx="2.600"/><path d="M21.800 10.800v3"/><rect x="4.200" y="9.700" width="${w.toFixed(1)}" height="5.100" rx="1" fill="${bat.charging ? '#32d74b' : bat.level < .15 ? '#ff453a' : 'currentColor'}" stroke="none"/></svg>`; };
function paintClock() { const d = new Date(); clk.firstChild.textContent = d.toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' }); clk.lastChild.textContent = d.toLocaleDateString('tr', { day: 'numeric', month: 'short', weekday: 'short' }); setTimeout(paintClock, 60050 - Date.now() % 60000); }
addEventListener('online', () => { online = true; paintStatus(); }); addEventListener('offline', () => { online = false; paintStatus(); });
if (navigator.getBattery) navigator.getBattery().then(b => { const f = () => { const has = !(b.charging && b.level === 1 && b.chargingTime === 0 && b.dischargingTime === Infinity); bat = has ? { level: b.level, charging: b.charging } : null; paintStatus(); if (page === 'main') paint(); }; for (const e of ['chargingchange', 'levelchange']) b.addEventListener(e, f); f(); });
ctl.onwheel = e => { if (vol) setVol(vol.level + (e.deltaY < 0 ? .02 : -.02)); }; // tekerlek Windows'taki gibi sesi değiştirir
function setVol(l, mute) { l = Math.max(0, Math.min(1, l)); vol = { level: l, muted: mute ?? (l > 0 ? false : vol && vol.muted) }; sliding = Date.now(); dp.send('volume', 'master', l, vol.muted); paintStatus(); const b = panel.querySelector('#mv'); if (b) paintBar(b, l, vol.muted); }

// ---------- Panel ----------
function bar(level, muted, glyph, slide, tap) {
  const b = el('div', 'bar', el('u')); if (glyph) { const m = el('button', '', icon(glyph)); m.onclick = tap; m.onpointerdown = e => { if (tap) e.stopPropagation(); }; b.append(m); } paintBar(b, level, muted);
  const at = e => { const r = b.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); }; b.onpointerdown = e => { if (e.button) return; b.setPointerCapture(e.pointerId); b.live = true; slide(at(e), b); }; b.onpointermove = e => { if (b.live) slide(at(e), b); }; b.onpointerup = b.onpointercancel = () => { b.live = false; }; b.onwheel = e => slide(Math.max(0, Math.min(1, b.val + (e.deltaY < 0 ? .04 : -.04))), b); return b;
}
function paintBar(b, l, m) { b.val = l; b.style.setProperty('--v', l); b.classList.toggle('mute', !!m); }
function tile(glyph, on, title, sub, toggle, open, waiting) { const k = el('button', 'k' + (on ? ' on' : '') + (toggle ? ' can' : '') + (waiting ? ' wait' : ''), icon(glyph)); k.setAttribute('aria-label', title); if (toggle) k.onclick = toggle; const x = el('button', 'x', el('b', '', title), el('small', '', sub)); x.onclick = open; return el('div', 'sw', k, x, icon(P.right, 'v')); }
const act = (k, v, a) => dp.send('dock-act', k, v, a), leave = (k, v) => () => { closePanel(); act(k, v); };
function radio(kind, on) { pend[kind] = on; act('radio', kind, on); paint(); setTimeout(() => { delete pend[kind]; if (panelOn) paint(); }, 6000); }
function paintMain() {
  const out = [], n = sys && sys.net || {}, b = sys && sys.bt, wOn = 'WiFi' in pend ? pend.WiFi : n.radio, bOn = 'Bluetooth' in pend ? pend.Bluetooth : b && b.on, wait = sys === undefined, hasWifi = n.radio !== null && n.radio !== undefined;
  const net = tile(n.on && !n.wifi ? P.lan : P.wifi, hasWifi ? wOn : online, n.on && !n.wifi ? 'Ağ' : 'Wi-Fi', wait ? 'Bakılıyor' : n.on ? (n.wifi ? n.name : 'Kabloyla bağlı') : hasWifi && !wOn ? 'Kapalı' : online ? 'Bağlı' : 'Bağlı değil', hasWifi ? () => radio('WiFi', !wOn) : null, hasWifi ? leave('open', 'ms-availablenetworks:') : leave('open', 'ms-settings:network'), 'WiFi' in pend);
  const bt = tile(P.bt, bOn, 'Bluetooth', wait ? 'Bakılıyor' : !b ? 'Bu bilgisayarda yok' : !bOn ? 'Kapalı' : b.devices.length ? [].concat(b.devices).join(', ') : 'Açık', b ? () => radio('Bluetooth', !bOn) : null, leave('open', 'ms-settings:bluetooth'), 'Bluetooth' in pend);
  out.push(el('div', 'g', net, bt)); out[0].style.marginBottom = '10px';
  const outs = sys && [].concat(sys.outs || []) || [], cur = outs.find(o => o.on), s = el('div', 'g sl', el('header', '', el('span', '', 'Ses'))), more = el('button', '', cur ? cur.name : 'Çıkış ve uygulamalar'); more.onclick = () => turn('sound'); s.firstChild.append(more);
  const mv = bar(vol ? vol.level : 0, !vol || vol.muted, volPic(vol), v => setVol(v), () => { if (vol) { setVol(vol.level, !vol.muted); paint(); } }); mv.id = 'mv'; s.append(mv); out.push(s);
  if (sys && sys.bright >= 0) { const g = el('div', 'g sl', el('header', '', el('span', '', 'Parlaklık'))); let t = 0; g.append(bar(sys.bright / 100, false, P.sun, (v, me) => { paintBar(me, v); sys.bright = Math.round(v * 100); sliding = Date.now(); clearTimeout(t); t = setTimeout(() => act('bright', sys.bright), 90); })); out.push(g); }
  const quick = [[P.snip, 'Alıntı al', leave('hot', 'snip')], [P.bell, 'Bildirimler', leave('hot', 'notif')], [P.tasks, 'Pencereler', leave('hot', 'tasks')], [P.desk, 'Masaüstü', leave('hot', 'desk')], [P.moon, 'Gece ışığı', leave('open', 'ms-settings:nightlight')], ...(sys && sys.langs > 1 ? [[P.lang, 'Klavye dili', leave('hot', 'lang')]] : []), [P.gear, 'Ayarlar', leave('open', 'ms-settings:')], [P.tray, 'Tepsi', leave('taskbar')]];
  const g = el('div', 'q', ...quick.map(([d, t, f]) => { const k = el('button', '', icon(d), t); k.onclick = f; return k; })); out.push(g); if (bat) out.push(el('h4', '', `Pil %${Math.round(bat.level * 100)}${bat.charging ? ', şarj oluyor' : ''}`)); return out;
}
function back(t) { const b = el('button', 'back', icon(P.left), t); b.onclick = () => turn('main'); return b; }
function paintSound() {
  const l = el('div', 'list', el('h4', '', 'Çıkış')), outs = sys && [].concat(sys.outs || []) || [];
  for (const o of outs) { const b = el('button', 'o', el('span', '', o.name)); if (o.on) b.append(icon(P.ok)); b.onclick = () => { for (const x of outs) x.on = x === o; act('output', o.id); paint(); }; l.append(b); } if (!outs.length) l.append(el('button', 'o', el('span', '', sys === undefined ? 'Bakılıyor' : 'Çıkış bulunamadı')));
  l.append(el('h4', '', 'Uygulamalar')); for (const m of mix) { const i = m.icon ? el('img') : el('div', 'ph'); if (m.icon) sharp(i, m.icon, 26); const b = bar(m.level, m.muted, '', (v, me) => { paintBar(me, v); m.level = v; sliding = Date.now(); dp.send('volume', m.id, v, false); }); l.append(el('div', 'app', i, el('div', '', el('b', '', m.name), b))); } if (!mix.length) l.append(el('button', 'o', el('span', '', 'Ses çıkaran uygulama yok'))); return [back('Ses'), l];
}
function paintCal() {
  const now = new Date(), y = calAt.getFullYear(), m = calAt.getMonth(), from = new Date(y, m, 1 - (new Date(y, m, 1).getDay() + 6) % 7), h = el('header', '', el('b', '', calAt.toLocaleDateString('tr', { month: 'long', year: 'numeric' }))), nav = el('div'), g = el('div', 'days', ...['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'].map(d => el('i', '', d))), evs = [];
  for (const [d, k, t] of [[-1, P.left, 'Önceki ay'], [1, P.right, 'Sonraki ay']]) { const b = el('button', '', icon(k)); b.setAttribute('aria-label', t); b.onclick = () => { calAt = new Date(y, m + d, 1); paint(); }; nav.append(b); } h.append(nav);
  for (let i = 0; i < 42; i++) { const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i); if (i === 35 && d.getMonth() !== m) break; const s = specials(d), inM = d.getMonth() === m, today = d.toDateString() === now.toDateString(); g.append(el('span', [inM ? '' : 'out', inM && s.some(x => x.off) ? 'off' : '', inM && s.length ? 'sp' : '', today ? 'now' : ''].join(' ').trim(), String(d.getDate()))); if (inM) for (const x of s) evs.push([x.name, d]); }
  const out = [el('div', 'cal', h, g)]; if (evs.length) out.push(el('div', 'g evs', ...evs.slice(0, 5).map(([t, d]) => el('p', '', el('span', '', t), el('span', '', d.toLocaleDateString('tr', { day: 'numeric', month: 'long' })))))); return out;
}
function paint() { panel.replaceChildren(panelGlass.canvas, ...(page === 'cal' ? paintCal() : page === 'sound' ? paintSound() : paintMain())); placePanel(); }
const panelGlass = Liquid.add(panel, { rad: 30, edge: 22, bend: 34, frost: .72, cap: .32, busy: .93, rect: () => ({ x: panel.offsetLeft, y: panel.offsetTop, w: panel.offsetWidth, h: panel.offsetHeight }) });
addEventListener('mousemove', e => { if (panelOn) { const r = panel.getBoundingClientRect(); panelGlass.light(e.clientX, e.clientY, e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom); } });
function placePanel() { if (!panelOn) return; const r = st.getBoundingClientRect(), w = panel.offsetWidth; panel.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w + 8)) + 'px'; panel.style.bottom = 92 * scale + 6 + 'px'; panelGlass.draw(); hit(); }
function turn(p) { const from = panel.offsetHeight; page = p; act('mixer', p === 'sound'); paint(); if (REDUCED) return; const to = panel.offsetHeight; panel.animate({ height: [from + 'px', to + 'px'] }, { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' }); for (const k of panel.children) if (k !== panelGlass.canvas) k.animate({ opacity: [0, 1], transform: [`translateX(${p === 'main' ? -18 : 18}px)`, 'none'] }, { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' }); }
function openPanel(btn, p) {
  if (panelOn === btn) return closePanel(); const swap = !!panelOn; if (panelOn) { panelOn.classList.remove('on'); act('mixer', false); } closeMenu(); noTip(); panelOn = btn; btn.classList.add('on'); page = p; calAt = new Date(); paint(); panel.style.visibility = 'visible'; if (!swap) act('panel', true); panel.getAnimations().forEach(a => a.cancel());
  panel.animate(REDUCED ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(16px) scale(.88)', 'none'] }, { duration: 430, easing: springEasing(380, 31, .43) }); hit(); wake();
}
function closePanel() { if (!panelOn) return; panelOn.classList.remove('on'); panelOn = null; act('panel', false); panel.getAnimations().forEach(a => a.cancel()); const a = panel.animate(REDUCED ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ['none', 'translateY(10px) scale(.95)'] }, { duration: 150, easing: 'ease-in' }); a.onfinish = () => { if (!panelOn) panel.style.visibility = 'hidden'; }; hit(); }
ctl.onclick = () => openPanel(ctl, 'main'); clk.onclick = () => openPanel(clk, 'cal'); st.onmouseenter = noTip;
const calm = () => Date.now() - sliding > 1200 && !panel.querySelector('.bar:active');
dp.on('panel-close', closePanel); dp.on('days', d => { MINE = d || {}; if (page === 'cal' && panelOn) paint(); });
dp.on('volume', v => { if (!calm() && vol) return; vol = v; paintStatus(); const b = panelOn && panel.querySelector('#mv'); if (b) { paintBar(b, v ? v.level : 0, !v || v.muted); b.querySelector('i').innerHTML = pic(volPic(v)); } });
dp.on('mixer', l => { mix = l; if (panelOn && page === 'sound' && calm()) { const k = panel.querySelector('.list'), t = k ? k.scrollTop : 0; paint(); panel.querySelector('.list').scrollTop = t; } });
dp.on('system', s => { if (!s) { if (sys === undefined) sys = null; } else { sys = s; for (const k of Object.keys(pend)) { const v = k === 'WiFi' ? s.net && s.net.radio : s.bt && s.bt.on; if (v === pend[k]) delete pend[k]; } } paintStatus(); if (panelOn && page !== 'cal' && calm()) paint(); });
setInterval(() => { if (panelOn && page !== 'cal') act('system'); }, 4000);
paintStatus(); paintClock(); render(); dp.send('dock-ready');
