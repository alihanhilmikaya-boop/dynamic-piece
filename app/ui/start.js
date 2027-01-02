'use strict';
const $ = s => document.querySelector(s), box = $('#box'), q = $('#q'), left = $('#left'), right = $('#right'), menu = $('#menu'), tip = $('#tip'), lettersBox = $('#letters');
const EASE = 'cubic-bezier(.22,1,.36,1)', fold = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
const svg = d => { const t = el('div', 'ic gl'); t.innerHTML = `<svg viewBox="0 0 24 24">${d}</svg>`; return t; };
const GEAR = '<path d="M4 7.500h8.500M17.500 7.500H20M4 16.500h2.500M11.500 16.500H20"/><circle cx="15" cy="7.500" r="2.400"/><circle cx="9" cy="16.500" r="2.400"/>', GLOBE = '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>', FOLDER = '<path d="M3.500 7.500a2 2 0 0 1 2-2h3.700l2 2.300h7.300a2 2 0 0 1 2 2v7.200a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>';
let shown = null, data = { apps: [], pins: [], recents: [], profile: {} }, icons = new Map(), rows = [], sel = -1, files = [], findId = 0, searching = false, openFolders = new Set(), isOpen = false;

// ---------- Simgeler: yalnızca görünen satırlar için istenir ----------
const eye = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { eye.unobserve(e.target); dp.send('start-icon', e.target.dataset.id); } }, { rootMargin: '160px' });
function pic(a) { if (a.svg) return svg(a.svg); const n = el('div', 'ic ph'); n.dataset.id = a.id; setPic(n, icons.get(a.id)); if (!icons.has(a.id)) eye.observe(n); return n; }
function setPic(n, src) { if (!src) return; n.className = 'ic'; const i = el('img'); n.replaceChildren(i); i.src = src; even(src).then(u => sharp(i, u)); }
dp.on('icon', (id, src) => { icons.set(id, src); document.querySelectorAll('.ic.ph').forEach(n => { if (n.dataset.id === id) setPic(n, src); }); });

// ---------- Satırlar ----------
function mark(name) { const b = el('b'), w = fold(q.value.trim()).split(/\s+/)[0], f = fold(name), i = w && searching && f.length === name.length ? f.indexOf(w) : -1; if (i < 0) b.textContent = name; else b.append(name.slice(0, i), el('mark', '', name.slice(i, i + w.length)), name.slice(i + w.length)); return b; }
function row(a, cls, sub) { const n = el('button', 'r ' + (cls || ''), pic(a), el('div', 't', mark(a.name), ...(sub ? [el('small', '', sub)] : []))); n.item = a; n.tabIndex = -1; n.onclick = () => run(a); n.oncontextmenu = e => { e.preventDefault(); itemMenu(a, e.clientX, e.clientY); }; return n; }
function run(a) { if (a.settings) dp.send('start-go', 'settings', a.settings); else if (a.web) dp.send('start-go', 'web', a.web); else dp.invoke('start-act', 'open', a.id); }

// ---------- Ana görünüm ----------
const letterOf = s => { const c = s.trim()[0] || '#', u = c.toLocaleUpperCase('tr'); return /[A-ZÇĞİÖŞÜ]/.test(u) ? u : '#'; };
function paintHome() {
  searching = false; shown = null; left.textContent = right.textContent = ''; rows = []; sel = -1;
  const fresh = data.apps.filter(a => a.at && Date.now() - a.at < 14 * 864e5).sort((a, b) => b.at - a.at).slice(0, 3);
  if (fresh.length) left.append(el('h2', '', 'En son eklenenler'), ...fresh.map(a => row(a)));
  const groups = new Map(), put = (n, x) => { const l = letterOf(n); if (!groups.has(l)) groups.set(l, []); groups.get(l).push({ n, x }); }, dirs = new Map();
  for (const a of data.apps) if (a.folder) { if (!dirs.has(a.folder)) { dirs.set(a.folder, []); put(a.folder, { folder: a.folder }); } dirs.get(a.folder).push(a); } else put(a.name, a);
  for (const l of [...groups.keys()].sort((a, b) => a === '#' ? -1 : b === '#' ? 1 : a.localeCompare(b, 'tr'))) {
    const k = el('button', 'key', l); k.dataset.letter = l; k.tabIndex = -1; k.onclick = showLetters; left.append(k);
    for (const { x } of groups.get(l).sort((a, b) => a.n.localeCompare(b.n, 'tr'))) left.append(...(x.folder ? folderRow(x.folder, dirs.get(x.folder)) : [row(x)]));
  }
  if (!data.apps.length) left.append(el('div', 'void', 'Uygulamalar hazırlanıyor'));
  const grid = el('div'); grid.id = 'pins'; grid.append(...data.pins.map(pin)); right.append(el('h2', '', 'Sabitlenenler'), data.pins.length ? grid : el('div', 'void', 'Bir uygulamaya sağ tıklayıp Başlat’a sabitle'));
  if (data.recents.length) right.append(el('h2', '', 'Son dosyalar'), ...data.recents.slice(0, 6).map(a => { const n = row({ ...a, file: true }, 'tall', a.where); n.append(el('span', 'when', when(a.at))); return n; }));
}
function when(t) { const d = new Date(t), m = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return m < 1 ? d.toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' }) : m === 1 ? 'Dün' : d.toLocaleDateString('tr', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); }
function folderRow(name, list) {
  const b = el('button', 'r', svg(FOLDER), el('div', 't', el('b', '', name))), c = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), w = el('div', 'fold', el('div', '', ...list.map(a => row(a, 'sub')))); c.setAttribute('viewBox', '0 0 24 24'); c.setAttribute('class', 'chev'); c.innerHTML = '<path d="m9.500 6 6 6-6 6"/>'; b.append(c); b.tabIndex = -1;
  const set = on => { b.classList.toggle('openf', on); w.classList.toggle('on', on); on ? openFolders.add(name) : openFolders.delete(name); }; if (openFolders.has(name)) set(true); b.onclick = () => set(!openFolders.has(name)); return [b, w];
}
function showLetters() {
  const have = new Set([...left.querySelectorAll('.key')].map(k => k.dataset.letter)); lettersBox.replaceChildren(...['#', ...'ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ'].map(l => { const b = el('button', '', l); b.disabled = !have.has(l); b.onclick = () => { lettersBox.hidden = true; const k = [...left.querySelectorAll('.key')].find(k => k.dataset.letter === l); left.scrollTop = k.offsetTop - left.offsetTop - 6; if (!REDUCED) left.animate({ opacity: [0, 1], transform: ['scale(1.030)', 'none'] }, { duration: 300, easing: EASE }); }; return b; }));
  lettersBox.hidden = false; if (!REDUCED) lettersBox.animate({ opacity: [0, 1], transform: ['scale(.96)', 'none'] }, { duration: 260, easing: EASE });
}
lettersBox.onclick = e => { if (e.target === lettersBox) lettersBox.hidden = true; };

// ---------- Sabitler: sürükleyerek sıralanır ----------
let drag = null;
function pin(a) {
  const n = el('button', 'pin', pic(a), el('span', '', a.name)); n.item = a; n.tabIndex = -1; n.oncontextmenu = e => { e.preventDefault(); itemMenu(a, e.clientX, e.clientY); };
  n.onpointerdown = e => { if (e.button) return; drag = { n, x: e.clientX, y: e.clientY, live: false, ox: n.offsetLeft, oy: n.offsetTop }; n.setPointerCapture(e.pointerId); }; return n;
}
addEventListener('pointermove', e => {
  if (!drag) return; const d = drag, dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.live) { if (Math.hypot(dx, dy) < 7) return; d.live = true; d.n.classList.add('lift'); }
  const put = () => { d.n.style.transform = `translate(${dx + d.ox - d.n.offsetLeft}px,${dy + d.oy - d.n.offsetTop}px) scale(1.060)`; }; put();
  const grid = d.n.parentNode, o = [...grid.children].find(x => { if (x === d.n || x.getAnimations().length) return false; const r = x.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; });
  if (o) { const kids = [...grid.children], was = new Map(kids.map(k => [k, [k.offsetLeft, k.offsetTop]])); grid.insertBefore(d.n, kids.indexOf(d.n) < kids.indexOf(o) ? o.nextSibling : o); for (const k of kids) if (k !== d.n) { const [x, y] = was.get(k); if (x !== k.offsetLeft || y !== k.offsetTop) k.animate({ transform: [`translate(${x - k.offsetLeft}px,${y - k.offsetTop}px)`, 'none'] }, { duration: 320, easing: EASE }); } put(); }
});
addEventListener('pointerup', e => {
  if (!drag) return; const d = drag; drag = null; if (!d.live) { if (d.n.contains(document.elementFromPoint(e.clientX, e.clientY))) run(d.n.item); return; }
  const t = d.n.style.transform; d.n.style.transform = ''; d.n.classList.remove('lift'); d.n.animate({ transform: [t, 'none'] }, { duration: 340, easing: EASE }); const ids = [...d.n.parentNode.children].map(n => n.item.id); data.pins.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); dp.send('start-order', ids);
});

// ---------- Arama ----------
const SET = [['Bluetooth ve aygıtlar', 'bluetooth', 'kulaklık hoparlör aygıt'], ['Ağ ve İnternet', 'network', 'internet bağlantı ethernet'], ['Wi-Fi', 'network-wifi', 'kablosuz internet wifi'], ['VPN', 'network-vpn'], ['Ses', 'sound', 'hoparlör mikrofon ses düzeyi'], ['Görüntü', 'display', 'ekran çözünürlük parlaklık monitör'], ['Gece ışığı', 'nightlight', 'mavi ışık'], ['Bildirimler', 'notifications'], ['Odaklanma yardımı', 'quiethours', 'rahatsız etme'], ['Güç ve uyku', 'powersleep', 'pil enerji'], ['Depolama', 'storagesense', 'disk alan temizlik'], ['Uygulamalar ve özellikler', 'appsfeatures', 'program kaldır sil'], ['Varsayılan uygulamalar', 'defaultapps', 'tarayıcı'], ['Başlangıç uygulamaları', 'startupapps', 'açılış'], ['Kişiselleştirme', 'personalization', 'tema'], ['Arka plan', 'personalization-background', 'duvar kağıdı masaüstü'], ['Renkler', 'colors', 'koyu mod açık mod'], ['Kilit ekranı', 'lockscreen'], ['Görev çubuğu', 'taskbar'], ['Hesap bilgilerin', 'yourinfo', 'profil fotoğraf'], ['Oturum açma seçenekleri', 'signinoptions', 'şifre pin parmak izi'], ['Tarih ve saat', 'dateandtime'], ['Dil ve klavye', 'regionlanguage', 'bölge türkçe'], ['Fare', 'mousetouchpad', 'imleç hız'], ['Yazıcılar', 'printers', 'tarayıcı'], ['Windows Update', 'windowsupdate', 'güncelleme'], ['Windows Güvenliği', 'windowsdefender', 'virüs'], ['Kamera izinleri', 'privacy-webcam', 'gizlilik'], ['Mikrofon izinleri', 'privacy-microphone', 'gizlilik'], ['Oyun modu', 'gaming-gamemode'], ['Sistem bilgisi', 'about', 'hakkında bilgisayar adı ram işlemci'], ['Sorun giderme', 'troubleshoot']].map(([name, s, k]) => ({ id: 'set:' + s, name, settings: 'ms-settings:' + s, key: fold(name + ' ' + (k || '')), svg: GEAR }));
function score(name, words) { const f = fold(name), full = words.join(' '), parts = f.split(/[\s\-_.()]+/); if (f === full || f.replace(/\.[^.]+$/, '') === full) return 100; if (f.startsWith(full)) return 80 - Math.min(20, f.length / 4); if (words.every(w => parts.some(p => p.startsWith(w)))) return 60; if (words.length === 1 && full.length > 1 && parts.map(p => p[0]).join('').startsWith(full)) return 50; return words.every(w => f.includes(w)) ? 30 : 0; }
const KIND = { pdf: 'PDF belgesi', docx: 'Word belgesi', doc: 'Word belgesi', xlsx: 'Excel tablosu', xls: 'Excel tablosu', pptx: 'PowerPoint sunusu', txt: 'Metin belgesi', md: 'Metin belgesi', png: 'Görsel', jpg: 'Görsel', jpeg: 'Görsel', webp: 'Görsel', gif: 'Görsel', mp4: 'Video', mkv: 'Video', mov: 'Video', mp3: 'Müzik', wav: 'Ses', zip: 'Arşiv', rar: 'Arşiv', lnk: 'Kısayol', exe: 'Uygulama' };
const kind = a => a.settings ? 'Ayar' : a.web ? 'Web araması' : a.dir ? 'Klasör' : a.file ? KIND[(a.name.match(/\.(\w+)$/) || [])[1]?.toLowerCase()] || 'Dosya' : 'Uygulama';
const short = p => { const s = p.split(/[\\/]/).filter(Boolean); return s.length > 2 ? '… › ' + s.slice(-2).join(' › ') : s.join(' › '); };
let findT, wait = false;
q.oninput = () => {
  closeMenu(); lettersBox.hidden = true; const v = q.value.trim(); $('#clear').hidden = !q.value; clearTimeout(findT); files = []; findId = 0; if (!v) { dp.invoke('start-find', ''); left.scrollTop = 0; return paintHome(); }
  wait = v.length > 1; paintResults(true); findT = setTimeout(async () => { const mine = q.value; const id = await dp.invoke('start-find', v); if (q.value === mine) findId = id; for (const [i, l, done] of early.splice(0)) got(i, l, done); }, 110);
};
const early = []; dp.on('found', (id, l, done) => findId ? got(id, l, done) : early.push([id, l, done]));
let paintT; function got(id, l, done) { if (id !== findId) return; for (const a of l) if (!files.some(f => f.id === a.id)) files.push(a); if (done) wait = false; clearTimeout(paintT); paintT = setTimeout(() => searching && paintResults(false), done ? 0 : 60); }
function paintResults(reset) {
  const keep = !reset && sel > 0 && rows[sel] ? rows[sel].item.id : null, top = left.scrollTop; searching = true; const words = fold(q.value.trim()).split(/\s+/).filter(Boolean);
  const rank = (l, name = a => a.name) => l.map(a => ({ a, s: score(name(a), words) })).filter(x => x.s).sort((x, y) => y.s - x.s || (y.a.at || 0) - (x.a.at || 0)).map(x => x.a);
  const apps = rank(data.apps).slice(0, 6), sets = SET.filter(s => words.every(w => s.key.split(' ').some(k => k.startsWith(w)))).slice(0, 4), named = files.filter(f => !f.text), dirs = rank(named.filter(f => f.dir)).slice(0, 5), docs = rank(named.filter(f => !f.dir)).slice(0, 14), inside = files.filter(f => f.text).slice(0, 8);
  const web = { id: 'web', name: q.value.trim(), web: q.value.trim(), svg: GLOBE }; left.textContent = ''; rows = []; const add = (title, l) => { if (!l.length) return; left.append(el('h2', '', title)); for (const a of l) { const n = row(a, 'tall', a.file ? short(a.where) : a.web ? 'Web’de ara' : a.settings ? 'Windows ayarı' : a.folder || 'Uygulama'); n.onmousemove = () => { const i = rows.indexOf(n); if (i !== sel) pick(i, true); }; rows.push(n); left.append(n); } };
  const first = apps[0] && score(apps[0].name, words) >= 50 ? apps[0] : null; add('En iyi eşleşme', first ? [first] : []); add('Uygulamalar', apps.filter(a => a !== first)); add('Ayarlar', sets); add('Klasörler', dirs); add('Dosyalar', docs); add('Belgelerin içinde geçenler', inside);
  if (wait) left.append(el('div', 'void', 'Dosyalar aranıyor')); else if (!rows.length) left.append(el('div', 'void', 'Bu adla bir şey bulunamadı')); add('Web', [web]);
  left.scrollTop = reset ? 0 : top; const i = keep ? rows.findIndex(r => r.item.id === keep) : 0; pick(i < 0 ? 0 : i, true);
}
function pick(i, still) { if (!rows.length) { right.textContent = ''; return; } if (rows[sel]) rows[sel].classList.remove('on'); sel = Math.max(0, Math.min(rows.length - 1, i)); rows[sel].classList.add('on'); if (!still) rows[sel].scrollIntoView({ block: 'nearest' }); detail(rows[sel].item); }
function actions(a) {
  if (a.settings || a.web) return [[a.web ? 'Ara' : 'Aç', () => run(a)]]; const app = !a.file || /\.(lnk|exe)$/i.test(a.name), local = a.lnk || !a.id.startsWith('shell:'), pinned = data.pins.some(p => p.id === a.id), act = (k, v) => dp.invoke('start-act', k, a.id, v);
  return [['Aç', () => run(a)], ...(app && !a.dir ? [['Yönetici olarak çalıştır', () => act('runas')]] : []), ...(local ? [[a.dir ? 'Klasörün konumunu aç' : 'Dosya konumunu aç', () => act('reveal')]] : []),
    [pinned ? 'Başlat’tan kaldır' : 'Başlat’a sabitle', async () => { const l = await act('pin', !pinned); if (Array.isArray(l)) { data.pins = l; if (searching) { shown = null; detail(a); } else { const t = left.scrollTop; paintHome(); left.scrollTop = t; } } }], ['Dynamic Bar’a ekle', () => act('dock')], ...(!a.file && data.apps.some(x => x.id === a.id) ? [['Kaldır', () => dp.send('start-go', 'settings', 'ms-settings:appsfeatures')]] : [])];
}
function detail(a) {
  if (shown === a && right.firstChild) return; const same = shown && shown.id === a.id; shown = a; right.textContent = ''; const info = a.file ? a.where : a.web ? 'Tarayıcında Google ile arar' : a.settings ? 'Windows Ayarları’nda açılır' : a.folder || '';
  const c = el('div', 'card', pic(a), el('h3', '', a.name), el('p', '', kind(a) + (a.file && a.at ? ' · ' + when(a.at) : '') + (a.file && !a.dir ? ' · ' + size(a.size) : ''))); if (info) c.append(el('p', '', info));
  c.append(el('div', 'acts', ...actions(a).map(([t, fn], i) => { const b = el('button', '', el('span', '', t)); if (!i) b.append(el('kbd', '', 'Enter')); b.tabIndex = -1; b.onclick = fn; return b; }))); right.append(c); if (!same && !REDUCED) c.animate({ opacity: [.35, 1] }, { duration: 160 });
}
const size = n => n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : (n / 1073741824).toFixed(1).replace('.', ',') + ' GB';
$('#clear').onclick = () => { q.value = ''; q.oninput(); q.focus(); };

// ---------- Menüler ----------
let menuFor = null;
function showMenu(list, x, y, from) {
  if (from && menuFor === from) return closeMenu(); closeMenu(); menuFor = from || menu; if (from) from.classList.add('on'); menu.replaceChildren(...list.map(i => { if (!i) return el('hr'); const b = el('button', '', i[0]); b.onclick = () => { closeMenu(); i[1](); }; return b; })); const w = 236, h = menu.offsetHeight; let up = false; if (from) { const r = from.getBoundingClientRect(); x = Math.min(r.left, innerWidth - w - 30); y = r.top - h - 8; up = true; } else if (y + h > innerHeight - 26) { y -= h; up = true; }
  x = Math.max(28, Math.min(innerWidth - w - 28, x)); menu.style.cssText = `visibility:visible;left:${x}px;top:${Math.max(8, y)}px;transform-origin:${from && from.id === 'power' ? '90%' : '12%'} ${up ? '100%' : '0'}`; menu.animate(REDUCED ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['scale(.88)', 'none'] }, { duration: 340, easing: springEasing(460, 34, .34) });
}
function closeMenu() { if (!menuFor) return; menuFor.classList.remove('on'); menuFor = null; menu.style.visibility = 'hidden'; }
function itemMenu(a, x, y) { showMenu(actions(a), x, y); }
addEventListener('pointerdown', e => { if (menuFor && !menu.contains(e.target) && !menuFor.contains(e.target)) closeMenu(); }, true); addEventListener('contextmenu', e => e.preventDefault());
const go = (k, v) => () => dp.send('start-go', k, v);
$('#me').onclick = e => showMenu([['Hesap ayarlarını değiştir', go('settings', 'ms-settings:yourinfo')], ['Kilitle', go('lock')], ['Oturumu kapat', go('logout')]], 0, 0, e.currentTarget);
$('#power').onclick = e => showMenu([['Uyku', go('sleep')], ['Bilgisayarı kapat', go('off')], ['Yeniden başlat', go('restart')]], 0, 0, e.currentTarget);
$('#set').onclick = go('settings', 'ms-settings:'); document.querySelectorAll('[data-folder]').forEach(b => { b.onclick = go('folder', b.dataset.folder); });
document.querySelectorAll('nav button').forEach(b => { b.onmouseenter = () => { const r = b.getBoundingClientRect(); tip.textContent = b.getAttribute('aria-label'); tip.style.left = r.left + r.width / 2 + 'px'; tip.style.top = r.top - 36 + 'px'; if (!menuFor) tip.classList.add('on'); }; b.onmouseleave = () => tip.classList.remove('on'); b.addEventListener('click', () => tip.classList.remove('on')); });

// ---------- Klavye ----------
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (menuFor) closeMenu(); else if (!lettersBox.hidden) lettersBox.hidden = true; else if (q.value) $('#clear').click(); else dp.send('start-close'); return e.preventDefault(); }
  if (e.target.closest && e.target.closest('footer') && ['Enter', ' ', 'Tab'].includes(e.key)) return;
  if (!searching && ['ArrowDown', 'ArrowUp'].includes(e.key)) { rows = [...left.querySelectorAll('.r')].filter(n => n.checkVisibility({ visibilityProperty: true })); if (rows[sel]) rows[sel].classList.remove('on'); sel = Math.max(0, Math.min(rows.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); rows[sel].classList.add('on'); rows[sel].scrollIntoView({ block: 'nearest' }); return e.preventDefault(); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { pick(sel + (e.key === 'ArrowDown' ? 1 : -1)); e.preventDefault(); }
  else if (e.key === 'Enter' && rows[sel]) { e.preventDefault(); if (e.ctrlKey && e.shiftKey && searching && !rows[sel].item.settings) dp.invoke('start-act', 'runas', rows[sel].item.id); else rows[sel].click(); }
  else if (document.activeElement !== q && e.key.length === 1 && !e.ctrlKey && !e.altKey) q.focus();
});

// ---------- Aç / kapat ----------
dp.on('home', (d, fresh) => {
  for (const l of [d.apps, d.pins, d.recents]) for (const a of l) if (a.icon) icons.set(a.id, a.icon); const top = left.scrollTop; data = d; const i = $('#me i'); $('#me span').textContent = d.profile.name; i.textContent = d.profile.img ? '' : d.profile.name.trim()[0].toLocaleUpperCase('tr'); i.style.backgroundImage = d.profile.img ? `url(data:image/png;base64,${d.profile.img})` : '';
  if (!fresh) { if (searching) paintResults(false); else { paintHome(); left.scrollTop = top; } return; }
  isOpen = true; closeMenu(); lettersBox.hidden = true; q.value = ''; $('#clear').hidden = true; files = []; openFolders.clear(); paintHome(); left.scrollTop = right.scrollTop = 0; document.body.classList.add('open'); q.focus(); box.getAnimations().forEach(a => a.cancel());
  box.animate(REDUCED ? { opacity: [0, 1] } : [{ opacity: 0, transform: 'translateY(46px) scale(.94)' }, { opacity: 1, offset: .35 }, { opacity: 1, transform: 'none' }], { duration: 460, easing: REDUCED ? 'ease' : springEasing(300, 30, .46), fill: 'forwards' });
});
dp.on('close', () => { isOpen = false; closeMenu(); document.body.classList.remove('open'); box.animate(REDUCED ? { opacity: 0 } : { opacity: 0, transform: 'translateY(26px) scale(.97)' }, { duration: 170, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' }).onfinish = () => { if (!isOpen) dp.send('start-hidden'); }; });

// Sıvı cam
const boxGlass = Liquid.add(box, { rad: 32, edge: 24, bend: 38, frost: .85, cap: .26, busy: .95, rect: () => ({ x: 20, y: 14, w: box.offsetWidth, h: box.offsetHeight }) });
addEventListener('mousemove', e => boxGlass.light(e.clientX, e.clientY, true)); document.documentElement.addEventListener('mouseleave', () => boxGlass.light(0, 0, false)); addEventListener('focus', boxGlass.draw);
