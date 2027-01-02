'use strict';
const { app, BrowserWindow, screen, ipcMain, clipboard, ClipboardItem, nativeImage, shell, session, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const updater = require('./updater');
const files = require('./files');
const dockTool = require('./dock');
const startTool = require('./start');

const WIN = process.platform === 'win32';
const W = 860, H = 380; // çentiğin penceresi; görünen şekil bunun içinde

app.setName('Dynamic Piece');
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);

let island, overlay, helper, quitting = false;
let hit = { x: 0, y: 0, w: 0, h: 0 }, inside = false, overlayOpen = false, foreground = 'desktop';
let appItems = [];
const iconCache = new Map();   // yol -> data URL
const iconWaiting = new Map(); // id -> yol
let nextId = 1;

// ---------- Kayıt ----------
const dataDir = () => app.getPath('userData');
const store = { settings: { hideIcons: true, autoHide: true, timerInApps: true, messages: true, hideMessage: false, dock: true, hideTaskbar: true, gameMode: true, fps: true, winKey: true, glass: true }, startPins: null, shelf: [], clips: [], board: [], timer: null, shot: null, days: {}, dock: null, power: '' };

function log(...a) {
  try { fs.appendFileSync(path.join(dataDir(), 'log.txt'), new Date().toISOString() + ' ' + a.join(' ') + '\n'); } catch {}
}
function load() {
  fs.mkdirSync(path.join(dataDir(), 'clips'), { recursive: true });
  fs.mkdirSync(path.join(dataDir(), 'dropped'), { recursive: true });
  fs.mkdirSync(path.join(dataDir(), 'shots'), { recursive: true });
  try { if (fs.statSync(path.join(dataDir(), 'log.txt')).size > 500000) fs.unlinkSync(path.join(dataDir(), 'log.txt')); } catch {}
  try {
    const d = JSON.parse(fs.readFileSync(path.join(dataDir(), 'data.json'), 'utf8'));
    for (const k in store.settings) if (d.settings && typeof d.settings[k] === 'boolean') store.settings[k] = d.settings[k];
    if (Array.isArray(d.shelf)) store.shelf = d.shelf;
    if (Array.isArray(d.clips)) store.clips = d.clips;
    if (d.days && typeof d.days === 'object') for (const [k, v] of Object.entries(d.days)) if (/^\d{1,2}-\d{1,2}$/.test(k) && typeof v === 'string') store.days[k] = v.slice(0, 60);
    if (Array.isArray(d.dock)) store.dock = d.dock.filter(x => x && typeof x.path === 'string' && typeof x.name === 'string');
    if (Array.isArray(d.startPins)) store.startPins = d.startPins.filter(x => x && typeof x.id === 'string' && typeof x.name === 'string');
    if (typeof d.power === 'string') store.power = d.power;
    if (d.timer && Number.isFinite(d.timer.dur)) store.timer = d.timer;
    if (d.shot && typeof d.shot.path === 'string') store.shot = d.shot;
    if (Array.isArray(d.board)) store.board = d.board.filter(c => c && typeof c.path === 'string');
  } catch {}
}
function save() {
  const file = path.join(dataDir(), 'data.json');
  try { fs.writeFileSync(file + '.tmp', JSON.stringify(store)); fs.renameSync(file + '.tmp', file); }
  catch (e) { log('save', e.message); }
}

// ---------- Pencereler ----------
function makeWindow(opts, page) {
  const w = new BrowserWindow({
    frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, show: false, hasShadow: false, backgroundColor: '#00000000',
    title: 'Dynamic Piece', ...(WIN ? { type: 'toolbar' } : {}), ...opts,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', plugins: page === 'apps.html' }
  });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.on('render-process-gone', (_, d) => { log('renderer', d.reason); if (!quitting) w.reload(); });
  w.on('close', e => { if (!quitting) e.preventDefault(); });
  w.loadFile(path.join(__dirname, 'ui', page));
  return w;
}

function place() {
  const d = screen.getPrimaryDisplay();
  island.setBounds({ x: Math.round(d.bounds.x + (d.bounds.width - W) / 2), y: d.bounds.y, width: W, height: H });
  const a = d.workArea;
  // 1 piksel kısa: Windows bunu tam ekran uygulama sanmasın
  placeDock();
  overlay.setBounds({ x: a.x, y: a.y, width: a.width, height: a.height - 1 });
}

function start() {
  load();
  session.defaultSession.setSpellCheckerEnabled(false);
  island = makeWindow({ width: W, height: H }, 'island.html');
  overlay = makeWindow({ width: 800, height: 600 }, 'apps.html');
  island.setAlwaysOnTop(true, 'screen-saver');
  overlay.setAlwaysOnTop(true, 'floating');
  island.setIgnoreMouseEvents(true);
  place();
  island.once('ready-to-show', () => { island.showInactive(); setTimeout(() => island.webContents.send('peek'), 900); });
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, place);
  // Çentiğe geçmek (raftan tahtaya sürüklemek gibi) ekranı kapatmaz
  overlay.on('blur', () => setTimeout(() => { if (overlayOpen && !overlay.isFocused() && !island.isFocused()) closeOverlay(); }, 60));
  app.on('second-instance', () => island.webContents.send('peek'));
  updater.init({ log, notify: s => island.webContents.send('update', s) });
  setTimeout(() => { if (updater.confirm()) { island.webContents.send('peek'); island.webContents.send('updated', updater.VERSION); } }, 5000);
  startHelper();
  readApps();
  watchDesktops();
  if (!store.dock) { store.dock = dockTool.seed(appItems); save(); }
  if (!store.startPins) { store.startPins = startTool.seed(store.dock, appItems); save(); }
  startTool.init({ log, inGame: () => !!game, changed: () => { if (startOpen) sendStart(); }, found: (id, l, done) => { if (startOpen) startWin.webContents.send('found', id, l.map(withIcon), done); }, system: d => { if (dockWin) dockWin.webContents.send('system', d); } });
  startDock(); makeStart();
  watchShots();
  if (store.shot) retireShot(false);
  (function loop() { trackCursor(); setTimeout(loop, quitting || island.isDestroyed() || low ? 16 : !island.isVisible() ? 400 : far ? 70 : 33); })(); // imleç uzaktayken seyrek bak
  // Her zaman üstte kalma özelliğini başka pencereler bozabiliyor
  setInterval(() => { if (island.isVisible() && !overlayOpen) island.setAlwaysOnTop(true, 'screen-saver'); }, 5000);
}

// İmleci buradan izliyoruz: şeklin dışındaki her tıklama alttaki pencereye geçer,
// dosya sürüklerken de çalışır.
let far = false, low = false, dragging = false;
function trackCursor() {
  if (quitting || island.isDestroyed()) return;
  trackDock();
  if (!island.isVisible()) return;
  const p = screen.getCursorScreenPoint(), b = island.getBounds();
  const x = p.x - b.x, y = p.y - b.y;
  far = !inside && (y > 420 || x < -300 || x > W + 300);
  const now = x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h;
  if (now === inside || (!now && Date.now() < grabUntil)) return;
  inside = now; applyMouse(); if (now && store.settings.glass && hit.h <= 1) behind(island, rectOf(island)); // çentik gizliyken: açılmadan önce arkasını al
  island.webContents.send('hover', now);
}
// Gizliyken üst kenar yalnızca izlenir, tıklamalar alttaki uygulamaya geçmeye devam eder
let ignoring = true, grabUntil = 0;
function applyMouse() {
  const ig = !inside || !!hit.pass || (panelShown && !cursorSeen);
  if (ig !== ignoring) { ignoring = ig; island.setIgnoreMouseEvents(ig); }
}

// Fare Dynamic Piece'in üstündeyken Ctrl+V bize gelir; ayrılınca tuş hemen geri bırakılır
let keysOn = false, lastPaste = 0;
function setKeys(on) {
  if (on === keysOn) return;
  keysOn = on;
  if (!on) return globalShortcut.unregister('CommandOrControl+V');
  const ok = globalShortcut.register('CommandOrControl+V', () => {
    if (Date.now() - lastPaste < 300) return;
    lastPaste = Date.now(); island.webContents.send('paste');
  });
  if (!ok) log('ctrl+v alinamadi');
}

let leaveT = null;
function setForeground(state) {
  // Oyundan çıkış ancak kalıcıysa sayılır: bir bildirim ya da katman yüzünden çentik oyunun ortasında belirmesin
  if (state !== 'full' && foreground === 'full') { nextState = state; if (!leaveT) leaveT = setTimeout(() => { leaveT = null; applyForeground(nextState); }, 1500); return; }
  clearTimeout(leaveT); leaveT = null; applyForeground(state);
}
let nextState = '';
function applyForeground(state) {
  if (state === foreground) return;
  foreground = state;
  if (state === 'full' && !overlayOpen) { if (!(game && panelOn)) island.hide(); inside = false; applyMouse(); setKeys(false); island.webContents.send('hover', false); }
  else if (!island.isVisible()) { island.showInactive(); island.setAlwaysOnTop(true, 'screen-saver'); }
  if (state === 'full') closeStart(); else if (state === 'desktop') { sendGlass(); island.webContents.send('glass-snap', null); if (dockWin) dockWin.webContents.send('glass-snap', null); }  syncWinKey(); island.webContents.send('foreground', state); showDock(); syncPanel();
}

// ---------- Oyun modu ----------
let keyLogged = false, cursorSeen = true, game = null, panelOn = false, panelShown = false, fpsNeed = false, fpsAsked = false;
function gameChanged(g) {
  const was = game; game = g || null;
  if (game && !was) {
    panelOn = false; stopDock(); closeStart(); startTool.sleep(); syncWinKey(); // Dock'un işlemi oyun boyunca tamamen kapanır
  } else if (!game && was) { panelOn = false; cursorSeen = true; applyMouse(); startDock(); syncWinKey(); }
  syncPanel();
}
function syncPanel() {
  const on = !!game && panelOn && foreground === 'full'; if (on === panelShown) return; panelShown = on;
  island.setFocusable(!on); // tıklamak oyunu arka plana atmasın
  island.webContents.send('game', on); tell('panel', on ? '1' : '0', store.settings.fps ? '1' : '0');
  if (on) { island.showInactive(); island.setAlwaysOnTop(true, 'screen-saver'); } else if (foreground === 'full') setTimeout(() => { if (!panelShown && foreground === 'full') { island.hide(); inside = false; applyMouse(); } }, 420);
}
ipcMain.on('fps-grant', () => tell('fpsgrant'));

// ---------- Dock ----------
const DW = 1400, DH = 680;
let dockWin = null, dockReady = false, dockHit = { x: 0, y: 0, w: 0, h: 0 }, dockOver = false, dockShown = false, dockNear = false, dockAway = 0, windows = null, peeking = null, shellUi = false, panelOpen = false;
function startDock() {
  if (!store.settings.dock || dockWin || game) return;
  dockWin = makeWindow({ width: DW, height: DH, focusable: false }, 'dock.html'); dockWin.setAlwaysOnTop(true, 'pop-up-menu'); dockWin.setIgnoreMouseEvents(true); placeDock();
  dockWin.webContents.on('render-process-gone', () => { dockReady = false; syncTaskbar(); });
  dockWin.once('ready-to-show', () => { if (dockWin) dockWin.showInactive(); });
  tell('dock', '1'); for (const p of store.dock) wantIcon(p.path);
}
function stopDock() {
  if (!dockWin) return; tell('dock', '0'); const w = dockWin; dockWin = null; dockReady = dockShown = dockOver = false; if (panelOpen) { panelOpen = false; tell('presses', '0'); wantMixer('dock', false); } endPeek(); windows = null; syncTaskbar(); w.destroy();
}
function placeDock() { if (!dockWin) return; const b = screen.getPrimaryDisplay().bounds, w = Math.min(DW, b.width); dockWin.setBounds({ x: Math.round(b.x + (b.width - w) / 2), y: b.y + b.height - DH, width: w, height: DH }); }
// Duvar kâğıdının küçük bir kopyası: barın buzlu camı bundan yapılır, resim bilgisayardan çıkmaz
let wallAt = 0, wallMsg = null;
function sendGlass(again) {
  const give = w => { if (w && !w.isDestroyed() && wallMsg) w.webContents.send('glass', wallMsg); }; if (again && wallMsg) give(again);
  const f = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper'), d = screen.getPrimaryDisplay().bounds;
  fs.stat(f, (e, s) => {
    const key = e ? 0 : s.mtimeMs + ':' + [d.x, d.y, d.width, d.height]; if (!key || key === wallAt) return; wallAt = key;
    fs.readFile(f, (err, buf) => {
      if (err) { wallAt = 0; return; } const img = nativeImage.createFromBuffer(buf); if (img.isEmpty()) return; const z = img.getSize(), k = Math.min(z.width / d.width, z.height / d.height), w = Math.floor(d.width * k), h = Math.floor(d.height * k), W = Math.min(1600, w);
      const jpg = img.crop({ x: Math.floor((z.width - w) / 2), y: Math.floor((z.height - h) / 2), width: w, height: h }).resize({ width: W, height: Math.round(W * d.height / d.width), quality: 'best' }).toJPEG(90);
      wallMsg = { src: 'data:image/jpeg;base64,' + jpg.toString('base64'), x: d.x, y: d.y, w: d.width, h: d.height }; if (dockReady) give(dockWin); give(startWin); if (store.settings.glass) give(island);
    });
  });
}
// Cam gerçekten arkasını göstersin: bir uygulamanın üstünde belirmeden hemen önce o bölgenin tek karesi alınır.
// Kare yalnızca bellekte durur, diske yazılmaz ve bir yere gönderilmez.
let snapId = 0; const snaps = new Map();
function behind(w, r, done) {
  const wc = w.webContents; if (!helper || foreground !== 'app' || !store.settings.autoHide) { wc.send('glass-snap', foreground === 'app' ? false : null); return done && done(); }
  const d = screen.getPrimaryDisplay().bounds, id = ++snapId, end = img => { if (!snaps.delete(id)) return; clearTimeout(t); if (!w.isDestroyed()) wc.send('glass-snap', img ? { src: 'data:image/jpeg;base64,' + img, ...r } : false); if (done) done(); }, t = setTimeout(end, 140);
  snaps.set(id, end); tell('behind', id, ...[(r.x - d.x) / d.width, (r.y - d.y) / d.height, r.w / d.width, r.h / d.height].map(n => n.toFixed(6)));
}
const rectOf = w => { const b = w.getBounds(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
let dockSnap = '';
function sendDock() {
  if (!dockWin || !dockReady) return; const l = dockTool.build(store.dock, windows || []);
  for (const i of l) wantIcon(i.id); dockWin.webContents.send('dock', l.map(i => ({ ...i, icon: iconCache.get(i.id) || null }))); showDock();
}
// Windows çubuğu ancak Dock gerçekten çalışıyorken gizlenir; Dock kapanır ya da bozulursa hemen geri gelir
let barNow = true;
function syncTaskbar() {
  const show = !((game && store.settings.dock || dockWin && dockReady && windows) && store.settings.hideTaskbar && !peeking);
  if (show !== barNow) { barNow = show; tell('taskbar', show ? '1' : '0'); }
}
function showDock() {
  if (!dockWin || !dockReady) return; const busy = foreground === 'full' || overlayOpen || !!peeking;
  const on = !busy && (startOpen || panelOpen || !store.settings.autoHide || foreground === 'desktop' || dockOver || dockNear);
  if (on && !dockShown && dockSnap !== 'ok') { if (!dockSnap) { dockSnap = 'wait'; behind(dockWin, rectOf(dockWin), () => { dockSnap = 'ok'; if (dockWin) showDock(); dockSnap = ''; }); } return; }
  if (on !== dockShown) { dockShown = on; dockWin.webContents.send('dock-show', on); if (on) { sendGlass(); if (!dockWin.isVisible()) dockWin.showInactive(); dockWin.setAlwaysOnTop(true, 'pop-up-menu'); dockWin.moveTop(); } }
}
function trackDock() {
  if (!dockWin || !dockReady || foreground === 'full') { low = false; return; } const p = screen.getCursorScreenPoint(), b = dockWin.getBounds(), d = screen.getPrimaryDisplay().bounds, end = d.y + d.height, here = p.x >= d.x && p.x < d.x + d.width && p.y < end + 4, x = p.x - b.x, y = p.y - b.y;
  const now = dockShown && (inRect({ ...dockHit, h: DH }, x, y) || (dockHit2 && inRect(dockHit2, x, y))) && !(startOpen && startHas(p));
  low = here && p.y > end - d.height * .3; // alta yaklaşınca sık bak: hızlı hareket kaçmasın
  // Alt kenarın neresine değerse değsin Dock hemen gelir; fare alt şeritte kaldıkça durur
  const near = here && (p.y >= end - 4 || (dockNear && p.y >= end - 100)); if (near) dockAway = Date.now(); dockNear = near;
  if (now !== dockOver) { dockOver = now; dockWin.setIgnoreMouseEvents(!now); dockWin.webContents.send('dock-hover', now); dockAway = Date.now(); }
  if (!now && dockShown && !near && Date.now() - dockAway < 450) return; showDock();
}
ipcMain.on('dock-ready', () => { dockReady = true; sendGlass(dockWin); dockWin.webContents.send('volume', volume); sendDock(); syncTaskbar(); showDock(); });
const isRect = r => r && Number.isFinite(r.x + r.y + r.w + r.h), inRect = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
let dockHit2 = null;
ipcMain.on('dock-hit', (_, r, more) => { if (isRect(r)) dockHit = r; dockHit2 = isRect(more) ? more : null; });
const dockHas = id => store.dock.some(p => p.path === id) || (windows || []).some(w => id === (w.app ? 'shell:AppsFolder\\' + w.app : w.path));
const SETTINGS = /^ms-(settings|availablenetworks):[a-z0-9-]*$/;
// Windows çubuğunu ve simge tepsisini geçici olarak göster; onunla iş bitince Dock hemen döner
function peekTaskbar() {
  if (peeking) return; const began = Date.now(); let away = 0;
  peeking = setInterval(() => {
    const b = screen.getPrimaryDisplay().bounds, low = screen.getCursorScreenPoint().y > b.y + b.height - 72; away = low || shellUi ? 0 : away + 1;
    if ((away > 4 && Date.now() - began > 2500) || Date.now() - began > 180000) endPeek();
  }, 250); syncTaskbar(); showDock();
}
function endPeek() { if (!peeking) return; clearInterval(peeking); peeking = null; syncTaskbar(); showDock(); }
ipcMain.on('dock-act', (_, act, v, arg) => {
  if (act === 'launch' && typeof v === 'string' && dockHas(v)) { const r = dockTool.launch(v); if (r && r.then) r.then(e => { if (e) log('dock launch', e); }); }
  else if (['focus', 'min', 'close'].includes(act) && (windows || []).some(w => w.h === v)) tell('w' + act, v);
  else if (act === 'taskbar') peekTaskbar();
  else if (act === 'start') toggleStart();
  else if (act === 'tools') startTool.wake(); // fare Dock'a gelince araçları ısıt: panel beklemeden dolsun
  else if (act === 'panel') { if (panelOpen === !!v) return; panelOpen = !!v; tell('presses', v ? '1' : '0'); if (v) { closeStart(); startTool.ask('system'); dockWin.webContents.send('volume', volume); dockWin.webContents.send('days', store.days); } else wantMixer('dock', false); showDock(); }
  else if (act === 'mixer') wantMixer('dock', !!v);
  else if (act === 'system') startTool.ask('system');
  else if (act === 'radio' && ['WiFi', 'Bluetooth'].includes(v)) startTool.ask('radio', v, arg ? '1' : '0');
  else if (act === 'bright' && Number.isFinite(v)) startTool.ask('bright', Math.round(v));
  else if (act === 'output' && typeof v === 'string') startTool.ask('output', v);
  else if (act === 'hot' && ['tasks', 'desk', 'notif', 'lang', 'snip'].includes(v)) setTimeout(() => tell('hot', v), 180); // önce panel kapansın
  else if (act === 'open' && SETTINGS.test(v)) shell.openExternal(v).catch(e => log('ayar', e.message));
});
ipcMain.on('dock-pin', (_, id, on, name) => {
  if (typeof id !== 'string' || (on && !dockHas(id))) return;
  store.dock = on ? [...store.dock.filter(p => p.path !== id), { path: id, name: String(name || dockTool.title(id)).slice(0, 80) }] : store.dock.filter(p => p.path !== id); save(); sendDock();
});
ipcMain.on('dock-order', (_, ids) => { if (!Array.isArray(ids)) return; store.dock.sort((a, b) => ids.indexOf(a.path) - ids.indexOf(b.path)); save(); sendDock(); });

// ---------- Başlat ve arama ----------
const SW = 800, SH = 640;
let startWin = null, startOpen = false, startClosed = 0;
function makeStart() {
  startWin = makeWindow({ width: SW, height: SH }, 'start.html'); startWin.setAlwaysOnTop(true, 'pop-up-menu');
  startWin.webContents.on('did-finish-load', () => sendGlass(startWin));
  startWin.on('blur', () => setTimeout(() => { if (startOpen && !startWin.isDestroyed() && !startWin.isFocused()) closeStart(); }, 60)); syncWinKey();
}
let keyOn = false;
function syncWinKey() { const on = store.settings.winKey && !game && foreground !== 'full'; if (on !== keyOn) { keyOn = on; tell('winkey', on ? '1' : '0'); } }
function startHas(p) { const b = startWin.getBounds(); return p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height; }
const withIcon = a => ({ ...a, icon: iconCache.get(a.id) || null });
function sendStart(fresh) { const h = startTool.home(store); startWin.webContents.send('home', { ...h, apps: h.apps.map(withIcon), pins: h.pins.map(withIcon), recents: h.recents.map(withIcon) }, !!fresh); }
function toggleStart() { if (startOpen) closeStart(); else if (Date.now() - startClosed > 250) openStart(); }
function openStart() {
  if (!startWin || game || foreground === 'full') return; if (overlayOpen) closeOverlay(); endPeek();
  const d = screen.getPrimaryDisplay().bounds, w = Math.min(SW, d.width - 24), h = Math.min(SH, d.height - 120); startWin.setBounds({ x: Math.round(d.x + (d.width - w) / 2), y: d.y + d.height - h - (dockWin ? 92 : 56), width: w, height: h });
  sendGlass(); startOpen = true; if (dockWin) dockWin.webContents.send('panel-close'); behind(startWin, rectOf(startWin), () => { if (startOpen) revealStart(); });
}
function revealStart() {
  sendStart(true); startWin.show(); startWin.focus(); startWin.moveTop(); startTool.refresh(); startTool.wake(); showDock();
  // Windows odağı vermezse yardımcı alır: yazmaya hemen başlanabilsin
  setTimeout(() => { if (startOpen && !startWin.isFocused() && WIN) tell('wfocus', startWin.getNativeWindowHandle().readBigUInt64LE(0).toString()); }, 50);
}
function closeStart() { if (!startOpen) return; startOpen = false; startClosed = Date.now(); startWin.webContents.send('close'); startTool.find(''); showDock(); }
ipcMain.on('start-hidden', () => { if (!startOpen) startWin.hide(); });
ipcMain.on('start-close', () => closeStart());
ipcMain.on('start-icon', (_, id) => { if (typeof id === 'string' && startTool.get(id)) { if (iconCache.has(id)) startWin.webContents.send('icon', id, iconCache.get(id)); else wantIcon(id); } });
ipcMain.handle('start-find', (_, q) => startTool.find(q));
const startPath = a => a.lnk || (a.id.startsWith(startTool.SHELL) ? '' : a.id);
ipcMain.handle('start-act', (_, act, id, arg) => {
  const a = startTool.get(id); if (!a) return false; const p = startPath(a);
  if (act === 'open') { closeStart(); const r = a.lnk ? shell.openPath(a.lnk) : dockTool.launch(id); if (r && r.then) r.then(e => { if (e) { log('baslat', e); if (a.lnk) dockTool.launch(id); } }); }
  else if (act === 'runas') { closeStart(); tell('runas', p || id); }
  else if (act === 'reveal' && p) { let t = p; if (/\.lnk$/i.test(p)) try { const x = shell.readShortcutLink(p).target; if (x && fs.existsSync(x)) t = x; } catch {} closeStart(); shell.showItemInFolder(t); }
  else if (act === 'pin') { store.startPins = store.startPins.filter(x => x.id !== id); if (arg) store.startPins.push({ id, name: a.name }); save(); return store.startPins; }
  else if (act === 'dock') { const key = p || id; if (!store.dock.some(d => d.path === key)) { store.dock.push({ path: key, name: a.file ? dockTool.title(key) : a.name }); save(); sendDock(); } }
  else return false; return true;
});
ipcMain.on('start-order', (_, ids) => { if (Array.isArray(ids)) { store.startPins.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); save(); } });
ipcMain.on('start-go', (_, act, v) => {
  if (['off', 'restart', 'sleep', 'logout', 'lock'].includes(act)) { closeStart(); save(); setTimeout(() => startTool.power(act, tell), 320); }
  else if (act === 'folder' && ['documents', 'downloads', 'pictures'].includes(v)) { closeStart(); shell.openPath(app.getPath(v)); }
  else if (act === 'settings' && SETTINGS.test(v)) { closeStart(); shell.openExternal(v).catch(e => log('ayar', e.message)); }
  else if (act === 'web' && typeof v === 'string') { closeStart(); shell.openExternal('https://www.google.com/search?q=' + encodeURIComponent(v.slice(0, 300))); }
});

// ---------- Windows yardımcısı (müzik, simgeler, masaüstü) ----------
let helperRestarts = 0;
function startHelper() {
  if (!WIN) return;
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  helper = spawn(ps, ['-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'helper.ps1'), '-OwnerPid', String(process.pid)],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  helper.stdout.setEncoding('utf8');
  helper.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch { log('helper?', line.slice(0, 200)); continue; }
      onHelper(m);
    }
  });
  helper.stderr.on('data', d => log('helper!', String(d).trim()));
  helper.stdin.on('error', () => {});
  helper.on('error', e => log('helper spawn', e.message));
  helper.on('exit', code => {
    helper = null;
    barNow = true; keyOn = false; shellUi = false; windows = null; if (game) gameChanged(null);
    if (quitting) return;
    log('helper exit', code);
    iconWaiting.clear();
    island.webContents.send('media', null);
    if (helperRestarts++ < 5) setTimeout(startHelper, 2000);
  });
  tell('desktop', store.settings.hideIcons ? '0' : '1');
  if (store.power) { tell('powerback', store.power); store.power = ''; save(); } // oyun sırasında yarım kaldıysak güç planını geri ver
  if (store.settings.gameMode) tell('gamemode', '1');
  if (dockWin) { tell('dock', '1'); for (const p of store.dock) wantIcon(p.path); }
  if (startWin) syncWinKey();
  if (store.settings.messages) tell('notif', '1');
  for (const s of store.shelf) wantIcon(s.path);
  for (const a of [...appItems, ...store.board]) wantIcon(a.path);
}
function tell(...parts) { if (helper) helper.stdin.write(parts.join('\t') + '\n'); }

function onHelper(m) {
  if (quitting || island.isDestroyed()) return;
  if (m.type === 'media') island.webContents.send('media', m.data);
  else if (m.type === 'cover') island.webContents.send('cover', m.data);
  else if (m.type === 'fg') setForeground(m.data);
  else if (m.type === 'holding') { dragging = !!m.data; if (!dragging && overlayOpen && !overlay.isFocused()) setTimeout(() => { if (overlayOpen) overlay.focus(); }, 150); }
  else if (m.type === 'rclick') {
    const p = screen.getCursorScreenPoint(), to = inside && island.isVisible() ? island : overlayOpen ? overlay : null;
    if (to) { const b = to.getBounds(); to.webContents.send('drag-click', { x: p.x - b.x, y: p.y - b.y }); }
  }
  else if (m.type === 'drag') { if (island.isVisible()) island.webContents.send('file-drag', !!m.data); }
  else if (m.type === 'bin') { binCount = m.data; island.webContents.send('bin', binCount); }
  else if (m.type === 'shot') { clearTimeout(clipShotT); clipShotT = setTimeout(() => clipShot().catch(e => log('ekran görüntüsü', e.message)), 250); }
  else if (m.type === 'shotsaved') { if (shotReply) shotReply(!!m.data); }
  else if (m.type === 'volume') { volume = m.data; island.webContents.send('volume', volume); if (dockWin) dockWin.webContents.send('volume', volume); }
  else if (m.type === 'game') gameChanged(m.data);
  else if (m.type === 'rctrl') { if (!keyLogged) { keyLogged = true; log('sag ctrl goruldu', foreground, !!game); } if (!game) return; if (m.data === 'hold') tell('toggle'); else { panelOn = !panelOn; syncPanel(); } }
  else if (m.type === 'fps' || m.type === 'ping') island.webContents.send(m.type, m.data);
  else if (m.type === 'fps-state') { fpsNeed = m.data === 5; island.webContents.send('fps-state', m.data); sendSettings(); }
  else if (m.type === 'fps-grant') { fpsAsked = !!m.data; island.webContents.send('note', m.data ? 'FPS izni verildi, oturumu kapatıp aç' : 'FPS izni verilmedi'); sendSettings(); }
  else if (m.type === 'cursor') { cursorSeen = !!m.data; applyMouse(); }
  else if (m.type === 'power') { store.power = m.data || ''; save(); }
  else if (m.type === 'windows') { windows = [].concat(m.data || []); sendDock(); syncTaskbar(); }
  else if (m.type === 'notif') { const d = m.data; if (d && store.settings.messages && island.isVisible()) island.webContents.send('msg', store.settings.hideMessage && !d.call ? { ...d, body: 'Yeni mesaj' } : d); }
  else if (['notif-gone', 'notif-call', 'notif-did'].includes(m.type)) island.webContents.send(m.type, m.data);
  else if (m.type === 'notif-state') { notifState = m.data; island.webContents.send('notif-state', notifState); }
  else if (m.type === 'mixer') { mixer = [].concat(m.data || []); for (const s of mixer) if (s.id !== 'system') wantIcon(s.id); sendMixer(); }
  else if (m.type === 'winkey') toggleStart();
  else if (m.type === 'behind') { const f = snaps.get(m.id); if (f) f(m.data); }
  else if (m.type === 'shellui') shellUi = !!m.data;
  else if (m.type === 'press') { if (panelOpen && !dockOver && dockWin) dockWin.webContents.send('panel-close'); }
  else if (m.type === 'shellop') { if (shellReply) shellReply(!!m.data); shellReply = null; }
  else if (m.type === 'restored') { if (restoreReply) restoreReply(!!m.data); restoreReply = null; }
  else if (m.type === 'clipfiles') { if (filesReply) filesReply(m.data); filesReply = null; }
  else if (m.type === 'log') log('helper', m.data);
  else if (m.type === 'icon') {
    const p = iconWaiting.get(String(m.id)); iconWaiting.delete(String(m.id));
    if (!p || !m.data) return;
    iconCache.set(p, 'data:image/png;base64,' + m.data); if (folders.size) overlay.webContents.send('icon', p, iconCache.get(p)); if (startOpen) startWin.webContents.send('icon', p, iconCache.get(p));
    clearTimeout(iconTimer); iconTimer = setTimeout(() => { sendApps(); sendShelf(); sendDock(); if (mixer) sendMixer(); }, 60);
  }
}
let iconTimer;
function wantIcon(p) {
  if (!helper || iconCache.has(p) || [...iconWaiting.values()].includes(p)) return;
  const id = String(nextId++);
  iconWaiting.set(id, p);
  tell('icon', id, p);
}

// ---------- Uygulamalar ----------
const label = f => /\.(lnk|url)$/i.test(f) ? f.replace(/\.[^.]+$/, '') : f;
const blank = s => !s.replace(/[\s\p{C}\u2800\u3164]/gu, '');

const desktops = () => WIN ? [app.getPath('desktop'), path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')] : [app.getPath('desktop')];
const isExe = p => /\.(lnk|exe|bat|cmd|msi)$/i.test(p);
function readApps() {
  const out = [];
  for (const dir of desktops()) {
    let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const { name: n, ...d } of list.map(d => ({ name: d.name, dir: d.isDirectory() }))) {
      if (/^(desktop\.ini|thumbs\.db)$/i.test(n) || n.startsWith('.') || n.startsWith('~$') || blank(label(n))) continue;
      out.push({ path: path.join(dir, n), name: d.dir ? n : label(n), dir: d.dir, exe: !d.dir && isExe(n), desk: true });
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  appItems = out;
  const had = store.board.length;
  store.board = store.board.filter(c => fs.existsSync(c.path));
  if (store.board.length !== had) save();
  for (const a of [...out, ...store.board]) wantIcon(a.path);
  sendApps();
}
function boardItems() {
  return store.board.map(c => {
    const a = appItems.find(a => a.path === c.path);
    if (a) return { ...a, x: c.x, y: c.y };
    let dir = false; try { dir = fs.statSync(c.path).isDirectory(); } catch {}
    const n = path.basename(c.path);
    return { path: c.path, name: dir ? n : label(n), dir, exe: !dir && isExe(n), desk: false, x: c.x, y: c.y };
  });
}
function sendApps() {
  const pic = a => ({ ...a, icon: iconCache.get(a.path) || null });
  island.webContents.send('apps', appItems.map(pic));
  overlay.webContents.send('apps', appItems.filter(a => !store.board.some(c => c.path === a.path)).map(pic), boardItems().map(pic));
}
let deskT;
function watchDesktops() {
  for (const dir of desktops()) {
    try { fs.watch(dir, () => { clearTimeout(deskT); deskT = setTimeout(readApps, 250); }).on('error', e => log('watch', e.message)); } catch (e) { log('watch', e.message); }
  }
}

// ---------- Öğe işlemleri (sağ tık menüsü) ----------
const ours = p => typeof p === 'string' && (appItems.some(a => a.path === p) || store.board.some(c => c.path === p));
const bad = error => ({ ok: false, error });
const within = (p, dir) => p === dir || p.startsWith(dir + path.sep), repath = (p, from, to) => within(p, from) ? to + p.slice(from.length) : p;
function moved(from, to) { // ad ya da yer değişince tahta, raf, simge ve açık pencereler aynı dosyayı izler
  for (const l of [store.board, store.shelf]) for (const c of l) c.path = repath(c.path, from, to);
  for (const p of [...opened]) if (within(p, from)) { opened.delete(p); opened.add(repath(p, from, to)); }
  for (const [p, w] of [...folders]) if (within(p, from)) { if (w) w.close(); folders.delete(p); }
  if (iconCache.has(from)) { iconCache.set(to, iconCache.get(from)); iconCache.delete(from); }
  save(); readApps(); sendShelf();
}
let shellReply = null;
// Ortak masaüstündeki kısayollar yönetici izni ister: Windows'un kendi izin penceresini açtır
function withPermission(op, from, to) {
  closeOverlay();
  shellReply = ok => {
    if (ok && to) moved(from, to); else readApps();
    if (ok && op === 'delete') { store.shelf = store.shelf.filter(s => s.path !== from); save(); sendShelf(); }
    tell('bin');
    island.webContents.send('note', !ok ? 'İzin verilmedi, değişiklik yapılmadı' : op === 'delete' ? label(path.basename(from)) + ' çöpte' : 'Adı değişti');
  };
  tell('shellop', op, from, to || '');
  return { ok: false, closed: true, error: 'Windows yönetici izni istiyor' };
}
const denied = e => ['EPERM', 'EACCES'].includes(e.code);
async function renameItem(p, name) {
  name = String(name).trim().replace(/[. ]+$/, '');
  if (!name || name.length > 200) return bad('Bu ad kullanılamaz');
  if (/[<>:"/\\|?*\x00-\x1f]/.test(name)) return bad('Adda şu karakterler olamaz: \\ / : * ? " < > |');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) return bad('Bu ad Windows için ayrılmış');
  const old = path.basename(p); let dir = false; try { dir = fs.statSync(p).isDirectory(); } catch { return bad('Dosya bulunamadı'); }
  const full = !dir && label(old) !== old ? name + path.extname(old) : name, to = path.join(path.dirname(p), full);
  if (to.toLowerCase() !== p.toLowerCase() && fs.existsSync(to)) return bad('Bu adda bir öğe zaten var');
  release(p);
  try { fs.renameSync(p, to); }
  catch (e) { log('rename', e.code, p); if (denied(e) && helper && path.dirname(p) !== app.getPath('desktop')) return withPermission('rename', p, to); return bad(['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'Dosya şu an kullanımda' : 'Ad değiştirilemedi'); }
  moved(p, to);
  return { ok: true, path: to, name: dir ? full : label(full) };
}
// ---------- Tahtada açma, önizleme, içine koyma ----------
const opened = new Set(), folders = new Map(); // tahtada açılmış dosyalar ve klasörler: yalnızca bunların içeriğine dokunulabilir
const allowed = p => typeof p === 'string' && path.isAbsolute(p) && path.normalize(p) === p && (ours(p) || opened.has(p) || folders.has(path.dirname(p)));
const guarded = fn => async (_, p, ...a) => { if (!allowed(p)) return null; try { return await fn(p, ...a); } catch (e) { log('file', e.message); return null; } };
ipcMain.handle('file-peek', guarded(p => files.peek(p)));
ipcMain.handle('file-open', guarded(p => { const o = files.open(p); opened.add(p); return o; }));
ipcMain.handle('file-save', async (_, p, o) => {
  if (!opened.has(p) || !o || typeof o.text !== 'string' || files.kindOf(p) !== 'text') return bad('Dosya kaydedilemedi');
  try { return files.saveText(p, o); } catch (e) { log('save', e.message); return bad(e.code === 'ENOENT' ? 'Dosya artık yerinde değil' : 'Dosya kaydedilemedi, salt okunur olabilir'); }
});
ipcMain.handle('dir-list', async (_, dir) => {
  if (!allowed(dir) && ![...opened].some(f => typeof dir === 'string' && path.normalize(dir) === dir && within(dir, f))) return null;
  try {
    const l = files.listDir(dir);
    if (!folders.get(dir)) { let t, w = null; try { w = fs.watch(dir, () => { clearTimeout(t); t = setTimeout(() => overlay.webContents.send('dir-changed', dir), 200); }); w.on('error', () => {}); } catch {} folders.set(dir, w); }
    return l.map(({ file, dir: d }) => { const p = path.join(dir, file); wantIcon(p); return { path: p, name: d ? file : label(file), dir: d, exe: !d && isExe(file), icon: iconCache.get(p) || null }; });
  } catch (e) { log('dir', e.message); return null; }
});
ipcMain.on('dir-close', (_, dir) => { const w = folders.get(dir); if (w) w.close(); folders.delete(dir); });

function freeName(dir, name) { const e = path.extname(name), b = path.basename(name, e); let p = path.join(dir, name); for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${b} (${i})${e}`); return p; }
// Windows, izlenen bir klasörün üst klasörünü taşıtmaz: önce izlemeyi bırak
function release(p) { for (const [d, w] of folders) if (w && within(d, p)) { w.close(); folders.set(d, null); } }
function relocate(from, dir) {
  release(from);
  const to = freeName(dir, path.basename(from));
  try { fs.renameSync(from, to); }
  catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false }); fs.rmSync(from, { recursive: true }); } // başka diske taşıma
  return { from, to };
}
const moveError = e => { log('move', e.code, e.message); return bad(denied(e) ? 'Taşınamadı: dosya kullanımda ya da yönetici izni gerekiyor' : e.code === 'EBUSY' ? 'Dosya şu an kullanımda' : 'Taşınamadı'); };
let lastMove = null;
ipcMain.handle('drop-on', async (_, how, src, dst, outside) => {
  if (outside && how === 'into' && typeof src === 'string' && path.isAbsolute(src) && path.parse(src).root !== src) opened.add(src); // Gezgin'den bırakılan dosya
  if (!allowed(src) || !fs.existsSync(src) || !(allowed(dst) || folders.has(dst)) || !fs.existsSync(dst) || src === dst) return bad('Dosya bulunamadı');
  if (how === 'with') {
    let target = dst, args = [];
    try { if (/\.lnk$/i.test(dst)) { const l = shell.readShortcutLink(dst); target = l.target; args = l.args ? l.args.match(/"[^"]*"|\S+/g).map(a => a.replace(/^"|"$/g, '')) : []; } } catch { target = ''; }
    if (!/\.exe$/i.test(target || '') || !fs.existsSync(target)) return bad('Bu uygulama dosyayı böyle açamıyor');
    const ok = await new Promise(done => { try { const c = spawn(target, [...args, src], { detached: true, stdio: 'ignore', cwd: path.dirname(target) }); c.once('error', () => done(false)); c.once('spawn', () => { c.unref(); done(true); }); } catch { done(false); } });
    if (ok) closeOverlay(dst); return ok ? { ok: true, moves: [] } : bad('Uygulama açılamadı');
  }
  const pin = p => store.board.find(c => c.path === p);
  if (how === 'into') {
    if (!fs.statSync(dst).isDirectory() || within(dst, src)) return bad('Bir klasör kendi içine konamaz');
    try {
      const m = relocate(src, dst), at = pin(src); lastMove = { moves: [m], pins: at ? [{ ...at }] : [], folder: null };
      store.board = store.board.filter(c => c.path !== src); moved(src, m.to); return { ok: true, moves: [m] };
    } catch (e) { return moveError(e); }
  }
  if (how === 'group') {
    const at = pin(dst), home = desktops().slice(1).includes(path.dirname(dst)) ? app.getPath('desktop') : path.dirname(dst), done = []; let dir;
    const pinsBefore = [src, dst].map(pin).filter(Boolean).map(c => ({ ...c }));
    try {
      dir = freeName(home, 'Yeni klasör'); fs.mkdirSync(dir);
      for (const p of [dst, src]) done.push(relocate(p, dir));
    } catch (e) { for (const m of done.reverse()) try { fs.renameSync(m.to, m.from); } catch {} try { fs.rmdirSync(dir); } catch {} return moveError(e); }
    lastMove = { moves: done, pins: pinsBefore, folder: dir };
    store.board = store.board.filter(c => c.path !== src && c.path !== dst); store.board.push({ path: dir, x: at ? at.x : .4, y: at ? at.y : .4 });
    for (const m of done) moved(m.from, m.to); return { ok: true, moves: done, folder: dir };
  }
  return bad('Yapılamadı');
});
ipcMain.handle('move-undo', () => {
  const l = lastMove; lastMove = null; if (!l) return bad('Geri alınacak bir şey yok'); const back = [];
  try {
    let folder = l.folder;
    for (const m of [...l.moves].reverse()) { let cur = m.to; if (folder && !fs.existsSync(cur)) { const k = store.board.map(c => path.join(c.path, path.basename(m.to))).find(p => fs.existsSync(p)); if (k) { cur = k; folder = path.dirname(k); } } // klasörün adı değişmiş olabilir
      if (!fs.existsSync(cur)) throw Object.assign(new Error('yok'), { code: 'ENOENT' }); const to = fs.existsSync(m.from) ? freeName(path.dirname(m.from), path.basename(m.from)) : m.from; fs.renameSync(cur, to); back.push({ from: cur, to }); }
    if (folder) { try { fs.rmdirSync(folder); store.board = store.board.filter(c => c.path !== folder); } catch {} }
  } catch (e) { for (const m of back) moved(m.from, m.to); return moveError(e); }
  for (const m of back) { store.board = store.board.filter(c => c.path !== m.from); moved(m.from, m.to); const src = l.moves.find(x => path.basename(x.from) === path.basename(m.to)), p = src && l.pins.find(c => c.path === src.from); if (p) store.board.push({ ...p, path: m.to }); }
  save(); readApps(); return { ok: true, moves: back };
});
ipcMain.handle('take-out', (_, p, at) => {
  const dir = typeof p === 'string' ? path.dirname(p) : ''; if (!folders.has(dir) || !fs.existsSync(p)) return bad('Dosya bulunamadı');
  try {
    const m = relocate(p, path.dirname(dir)); lastMove = { moves: [m], pins: [], folder: null }; moved(m.from, m.to);
    if (at || !desktops().includes(path.dirname(m.to))) store.board.push({ path: m.to, x: unit(at ? at.x : .5), y: unit(at ? at.y : .3) }); save(); readApps(); return { ok: true, moves: [m] };
  } catch (e) { return moveError(e); }
});

ipcMain.handle('item', async (_, action, p, arg) => {
  if (!allowed(p)) return bad('Dosya bulunamadı');
  if (action === 'rename') return renameItem(p, arg);
  if (!fs.existsSync(p)) { readApps(); return bad('Dosya artık yerinde değil'); }
  if (action === 'delete') {
    const r = await trash([p]);
    if (r.done.length) { store.board = store.board.filter(c => c.path !== p); save(); readApps(); return { ok: true }; }
    return helper && path.dirname(p) !== app.getPath('desktop') ? withPermission('delete', p) : bad('Silinemedi, dosya kullanımda olabilir');
  }
  if (action === 'dock') { if (!store.dock.some(d => d.path === p)) { store.dock.push({ path: p, name: label(path.basename(p)) }); save(); sendDock(); } return { ok: true }; }
  if (action === 'shelf') { addFiles([p]); return { ok: true }; }
  if (action === 'reveal') {
    let target = p;
    if (WIN && /\.lnk$/i.test(p)) { try { const t = shell.readShortcutLink(p).target; if (t && fs.existsSync(t)) target = t; } catch {} }
    closeOverlay(); shell.showItemInFolder(target); return { ok: true };
  }
  if (!helper) return bad('Şu an yapılamıyor, birazdan yeniden dene');
  if (action === 'copy') { tell('setclip', p); return { ok: true }; }
  if (action === 'runas' && isExe(p)) { closeOverlay(p); tell('runas', p); return { ok: true }; }
  if (action === 'props') { closeOverlay(); tell('props', p); return { ok: true }; }
  return bad('Yapılamadı');
});
const unit = v => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
ipcMain.handle('create', (_, kind, at) => {
  const base = kind === 'folder' ? 'Yeni klasör' : 'Yeni metin belgesi', ext = kind === 'folder' ? '' : '.txt', dir = app.getPath('desktop');
  let p = path.join(dir, base + ext); for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${base} (${i})${ext}`);
  try { if (kind === 'folder') fs.mkdirSync(p); else fs.writeFileSync(p, '', { flag: 'wx' }); } catch (e) { log('create', e.message); return bad('Oluşturulamadı'); }
  if (at) { store.board.push({ path: p, x: unit(at.x), y: unit(at.y) }); save(); }
  readApps();
  return { ok: true, path: p };
});
ipcMain.on('board-set', (_, l) => {
  if (!Array.isArray(l)) return;
  store.board = l.filter(c => c && ours(c.path)).map(c => ({ path: c.path, x: unit(c.x), y: unit(c.y) }));
  save(); sendApps();
});
ipcMain.on('board-add', (_, p, x, y) => {
  if (typeof p !== 'string' || !path.isAbsolute(p) || !fs.existsSync(p)) return;
  store.board = [...store.board.filter(c => c.path !== p), { path: p, x: unit(x), y: unit(y) }];
  save(); readApps();
});
ipcMain.on('desktop-open', () => { closeOverlay(); shell.openPath(app.getPath('desktop')); });

function openOverlay() {
  if (overlayOpen) return closeOverlay();
  if (Date.now() - closedAt < 400) return; // düğmeye basmak odağı alıp zaten kapattı
  readApps();
  closeStart(); overlayOpen = true; showDock();
  if (dragging) overlay.showInactive(); else { overlay.show(); overlay.focus(); } // sürükleme sürerken odağı çalma, sürükleme kopmasın
  island.moveTop();
  const ib = island.getBounds(), ob = overlay.getBounds();
  overlay.webContents.send('open', { x: ib.x + W / 2 - ob.x, y: ib.y - ob.y + 16 });
  island.webContents.send('overlay', true);
}
let closedAt = 0;
function closeOverlay(launch) {
  if (!overlayOpen) return;
  overlayOpen = false; closedAt = Date.now(); showDock();
  overlay.webContents.send('close', launch || null);
  island.webContents.send('overlay', false);
}

// ---------- Raf ----------
const known = new Set(); // yalnızca kullanıcının koyduğu yollar açılabilir / sürüklenebilir
function sendShelf() {
  known.clear();
  island.webContents.send('shelf', store.shelf.map(s => {
    known.add(s.id);
    return { id: s.id, name: path.basename(s.path), icon: iconCache.get(s.path) || null, missing: !fs.existsSync(s.path) };
  }));
}
function addFiles(paths) {
  for (const p of paths) {
    if (typeof p !== 'string' || !path.isAbsolute(p) || !fs.existsSync(p)) continue;
    if (store.shelf.some(s => s.path === p)) continue;
    store.shelf.unshift({ id: crypto.randomUUID(), path: p });
    wantIcon(p);
  }
  save(); sendShelf();
}
function dropOwned(p) { // yalnızca bizim kopyaladığımız dosyayı sil, kullanıcının aslına dokunma
  if (['dropped', 'shots'].some(d => path.dirname(p) === path.join(dataDir(), d))) fs.rm(p, { force: true }, () => {});
}

// ---------- Ses ----------
let volume = null, mixer = null;
function sendMixer() { const l = (mixer || []).map(s => ({ ...s, icon: iconCache.get(s.id) || null })); island.webContents.send('mixer', l); if (panelOpen && dockWin) dockWin.webContents.send('mixer', l); }
const mixers = new Set();
function wantMixer(who, on) { const was = mixers.size; on ? mixers.add(who) : mixers.delete(who); if (!was === !mixers.size) return; mixer = mixers.size ? [] : null; tell('mixer', mixers.size ? '1' : '0'); }
const volQueue = new Map(); let volT = null;
ipcMain.on('mixer', (_, on) => wantMixer('island', !!on));
ipcMain.on('volume', (_, id, level, mute) => { // kaydırıcı çok hızlı gelir; yalnızca son değeri ilet
  if (typeof id !== 'string' || /[\t\r\n]/.test(id)) return;
  const q = volQueue.get(id) || { level: -1, mute: -1 };
  if (Number.isFinite(level)) q.level = Math.max(0, Math.min(1, level)); if (typeof mute === 'boolean') q.mute = mute ? 1 : 0;
  volQueue.set(id, q);
  if (!volT) volT = setTimeout(() => { volT = null; for (const [i, v] of volQueue) tell('setvol', i, v.level.toFixed(3), v.mute); volQueue.clear(); }, 35);
});

// ---------- Ekran görüntüsü ----------
const SHOT_FRESH = 5 * 60000;
let shotT, lastFileShot = 0;
const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}`; };
function sendShot(quiet) {
  const s = store.shot; if (!s) return island.webContents.send('shot', null);
  const img = nativeImage.createFromPath(s.path); if (img.isEmpty()) { store.shot = null; return island.webContents.send('shot', null); }
  const z = img.getSize(), k = Math.min(1, 720 / z.width, 420 / z.height);
  island.webContents.send('shot', { src: img.resize({ width: Math.round(z.width * k), quality: 'good' }).toDataURL(), w: z.width, h: z.height, name: path.basename(s.path), at: s.at, quiet: !!quiet });
}
function newShot(p, own) {
  const prev = store.shot, replace = prev && prev.own && !own && Date.now() - prev.at < 6000;
  if (replace) fs.rm(prev.path, { force: true }, () => {}); else if (prev) retireShot(false);
  store.shot = { path: p, own, at: Date.now() }; save(); sendShot(replace);
  clearTimeout(shotT); shotT = setTimeout(() => retireShot(true), SHOT_FRESH);
}
// Süresi geçen ya da kullanılan görüntü kaybolmaz, rafa geçer (kendiliğinden gelenlerin son 5'i)
function retireShot(tell) {
  const s = store.shot; store.shot = null; clearTimeout(shotT);
  if (s && fs.existsSync(s.path) && !store.shelf.some(x => x.path === s.path)) {
    store.shelf.unshift({ id: crypto.randomUUID(), path: s.path, auto: true }); wantIcon(s.path);
    for (const old of store.shelf.filter(x => x.auto).slice(5)) { store.shelf = store.shelf.filter(x => x !== old); dropOwned(old.path); }
  }
  save(); sendShelf(); if (tell) sendShot();
}
let shotReply = null, clipShotT = null, lastShotSum = '';
function saveShot(p) { // görüntüyü Windows'un kendi pano yolundan al
  if (!helper) return Promise.resolve(false); return new Promise(done => { const t = setTimeout(() => { shotReply = null; log('ekran görüntüsü: yardımcı cevap vermedi'); done(false); }, 6000); shotReply = ok => { clearTimeout(t); shotReply = null; done(ok); }; tell('saveshot', p); });
}
async function clipShot() {
  if (Date.now() - lastFileShot < 3000) return;
  const p = path.join(dataDir(), 'shots', `Ekran görüntüsü ${stamp()}.png`); let ok = await saveShot(p) && fs.existsSync(p) && !nativeImage.createFromPath(p).isEmpty();
  if (!ok) try {
    for (const item of await clipboard.read()) {
      const type = item.types.find(t => t === 'image/png') || item.types.find(t => t.startsWith('image/') && t !== 'image/svg+xml'); if (!type) continue;
      const img = nativeImage.createFromBuffer(Buffer.from(await (await item.getType(type)).arrayBuffer())); if (img.isEmpty()) continue; fs.writeFileSync(p, img.toPNG()); ok = true; break;
    }
  } catch (e) { log('ekran görüntüsü', e.message); }
  if (!ok) { fs.rm(p, { force: true }, () => {}); return log('ekran görüntüsü alınamadı'); }
  // Aynı görüntü panoya iki kez düşebilir; dosya olarak da geldiyse onu kullan
  const sum = crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex'), again = sum === lastShotSum && store.shot && Date.now() - store.shot.at < 10000;
  if (again && store.shot.path === p) return; if (again || Date.now() - lastFileShot < 3000) { fs.rm(p, { force: true }, () => {}); return; }
  lastShotSum = sum; newShot(p, true);
}
const shotDirs = () => [path.join(app.getPath('pictures'), 'Screenshots'), path.join(app.getPath('pictures'), 'Ekran Görüntüleri'), path.join(app.getPath('videos'), 'Captures')];
const watched = new Set();
function watchShots() {
  for (const dir of shotDirs()) {
    if (watched.has(dir) || !fs.existsSync(dir)) continue;
    try {
      const seen = new Set(fs.readdirSync(dir)); watched.add(dir);
      fs.watch(dir, async (_, name) => {
        if (!name || seen.has(name) || !/\.(png|jpe?g)$/i.test(name)) return; seen.add(name);
        const p = path.join(dir, name); lastFileShot = Date.now();
        for (let i = 0, size = -1; i < 25; i++) { // yazılması bitsin
          await new Promise(r => setTimeout(r, 90)); let n = 0; try { n = fs.statSync(p).size; } catch { seen.delete(name); return; }
          if (n && n === size && !nativeImage.createFromPath(p).isEmpty()) return newShot(p, false); size = n;
        }
      }).on('error', () => watched.delete(dir));
    } catch (e) { log('shots', e.message); }
  }
  setTimeout(watchShots, 60000);
}
ipcMain.on('shot-drag', e => {
  const s = store.shot; if (!s || !fs.existsSync(s.path)) return sendShot();
  const icon = nativeImage.createFromPath(s.path).resize({ width: 128 });
  try { e.sender.startDrag({ file: s.path, icon }); } catch (err) { log('drag', err.message); }
  e.sender.send('drag-done');
});
ipcMain.handle('shot-act', async (_, act) => {
  const s = store.shot; if (!s || !fs.existsSync(s.path)) return false;
  if (act === 'copy') { await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromPath(s.path).toPNG()], { type: 'image/png' }) })]); return true; }
  if (act === 'open') { shell.openPath(s.path); return true; }
  if (act === 'shelf') { retireShot(true); return true; }
  if (act === 'delete') {
    if (s.own) fs.rmSync(s.path, { force: true }); else { const r = await trash([s.path]); if (!r.done.length) return false; }
    store.shot = null; clearTimeout(shotT); save(); sendShot(); return true;
  }
  return false;
});

// ---------- Mesajlar ----------
let notifState = '';
const OPEN = { whatsapp: 'whatsapp://', discord: 'discord://' };
ipcMain.on('msg-act', (_, act, id, which) => {
  if (!/^\d{1,10}$/.test(String(id))) return;
  if (act === 'dismiss') tell('ntfremove', id);
  else if (act === 'accept' || act === 'decline') tell('ntfcall', id, act);
  else if (act === 'open' && OPEN[which]) {
    const shortcut = appItems.find(a => a.exe && a.name.toLowerCase().includes(which));
    shell.openExternal(OPEN[which]).catch(() => { if (shortcut) shell.openPath(shortcut.path); });
  }
});
ipcMain.on('msg-permission', () => { shell.openExternal('ms-settings:privacy-notifications').catch(() => {}); });

// ---------- Kişisel özel günler: yalnızca bu bilgisayarda durur ----------
ipcMain.on('day-set', (_, k, name) => {
  if (!/^(1[0-2]|[1-9])-(3[01]|[12]\d|[1-9])$/.test(k)) return; name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (name) store.days[k] = name; else delete store.days[k]; save(); island.webContents.send('days', store.days);
});

// ---------- Zamanlayıcı ----------
ipcMain.on('timer', (_, t) => { store.timer = t && Number.isFinite(t.dur) ? { dur: t.dur, end: Number(t.end) || 0, left: Number(t.left) || 0, paused: !!t.paused } : null; save(); });

// ---------- Çöp kovası ----------
let binCount = null, restoreReply = null;
async function trash(paths) {
  const done = [], failed = [];
  for (const p of paths) {
    if (typeof p !== 'string' || !path.isAbsolute(p) || path.parse(p).root === p || !fs.existsSync(p)) { failed.push(p); continue; }
    try { await shell.trashItem(p); done.push(p); } catch (e) { log('trash', p, e.message); failed.push(p); }
  }
  store.shelf = store.shelf.filter(s => !done.includes(s.path));
  save(); sendShelf(); tell('bin');
  return { done, failed: failed.length };
}
ipcMain.handle('trash', (_, paths) => trash([].concat(paths).slice(0, 200)));
ipcMain.handle('trash-shelf', (_, id) => { const s = store.shelf.find(s => s.id === id); return trash(s ? [s.path] : []); });
ipcMain.handle('restore', async (_, paths) => {
  if (!helper) return false;
  let ok = true;
  for (const p of paths) {
    ok = await new Promise(done => {
      const t = setTimeout(() => done(false), 8000);
      restoreReply = r => { clearTimeout(t); done(r); };
      tell('restore', p);
    }) && ok;
  }
  tell('bin'); readApps();
  return ok;
});
ipcMain.handle('file-icon', async (_, p) => {
  wantIcon(p);
  for (let i = 0; helper && i < 12 && !iconCache.has(p); i++) await new Promise(r => setTimeout(r, 25));
  return iconCache.get(p) || null;
});
ipcMain.on('bin-open', () => { if (WIN) spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref(); });
ipcMain.on('bin-empty', () => tell('emptybin')); // onayı Windows'un kendi penceresi sorar

// ---------- Pano ----------
function sendClips() {
  island.webContents.send('clips', store.clips.map(c => c.kind === 'image'
    ? { id: c.id, kind: 'image', src: readImage(c.file) } : { id: c.id, kind: 'text', text: c.text.slice(0, 400) }));
}
function readImage(f) {
  const img = nativeImage.createFromPath(path.join(dataDir(), 'clips', f));
  return img.isEmpty() ? null : img.resize({ height: Math.min(240, img.getSize().height) }).toDataURL();
}
// Gezgin'de kopyalanan dosyaların yolları (yardımcı üzerinden)
let filesReply = null;
function copiedFiles() {
  if (!helper) return Promise.resolve([]);
  return new Promise(done => {
    const t = setTimeout(() => done([]), 800);
    filesReply = list => { clearTimeout(t); done([].concat(list || []).filter(p => typeof p === 'string' && fs.existsSync(p))); };
    tell('clipfiles');
  });
}
async function readClipboard() {
  const files = await copiedFiles();
  if (files.length) return { kind: 'file', files };
  const text = await clipboard.readText().catch(() => '');
  if (text.trim()) return { kind: 'text', text };
  for (const item of await clipboard.read().catch(() => [])) {
    const type = item.types.find(t => t === 'image/png') || item.types.find(t => t.startsWith('image/') && t !== 'image/svg+xml');
    if (!type) continue;
    const img = nativeImage.createFromBuffer(Buffer.from(await (await item.getType(type)).arrayBuffer()));
    if (!img.isEmpty()) return { kind: 'image', img };
  }
  return null;
}
async function peekClipboard() {
  const c = await readClipboard();
  if (!c) return null;
  if (c.kind === 'file') return { kind: 'file', text: c.files.map(f => path.basename(f)).join('\n') };
  if (c.kind === 'text') return { kind: 'text', text: c.text.slice(0, 200) };
  return { kind: 'image', src: c.img.resize({ height: Math.min(200, c.img.getSize().height) }).toDataURL() };
}
function addText(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  store.clips = store.clips.filter(c => c.text !== text);
  store.clips.unshift({ id: crypto.randomUUID(), kind: 'text', text });
  trimClips(); return true;
}
function trimClips() {
  for (const c of store.clips.splice(40)) if (c.file) fs.rm(path.join(dataDir(), 'clips', c.file), { force: true }, () => {});
  save(); sendClips();
}
async function pinClipboard() {
  const c = await readClipboard();
  if (!c) return null;
  if (c.kind === 'file') { addFiles(c.files); return 'file'; }
  if (c.kind === 'text') { addText(c.text); return 'clip'; }
  const id = crypto.randomUUID();
  fs.writeFileSync(path.join(dataDir(), 'clips', id + '.png'), c.img.toPNG());
  store.clips.unshift({ id, kind: 'image', file: id + '.png' });
  trimClips();
  return 'clip';
}

// ---------- Arayüzden gelenler ----------
function sendSettings() {
  island.webContents.send('settings', { ...store.settings, autostart: app.getLoginItemSettings().openAtLogin, version: updater.VERSION, fpsNeed, fpsAsked });
  island.webContents.send('update', updater.state());
}
ipcMain.on('ready', e => {
  if (e.sender === island.webContents) { island.webContents.send('days', store.days); sendShelf(); sendClips(); sendSettings(); island.webContents.send('foreground', foreground); if (store.settings.glass) sendGlass(island); island.webContents.send('bin', binCount); island.webContents.send('notif-state', notifState); island.webContents.send('volume', volume); island.webContents.send('timer', store.timer); }
  sendApps();
});
ipcMain.on('hit', (_, r) => { hit = r; applyMouse(); });
ipcMain.on('grab', (_, on) => { grabUntil = on ? Date.now() + 15000 : 0; });
ipcMain.on('keys', (_, on) => setKeys(!!on && island.isVisible()));
ipcMain.on('media', (_, cmd, arg) => {
  if (['toggle', 'next', 'prev'].includes(cmd)) tell(cmd);
  else if (cmd === 'seek' && Number.isFinite(arg)) tell('seek', String(Math.round(arg * 1000)));
});
ipcMain.on('apps-toggle', openOverlay);
ipcMain.on('apps-close', () => closeOverlay());
ipcMain.on('apps-hidden', () => { if (!overlayOpen) overlay.hide(); });
ipcMain.on('apps-launch', (_, p) => {
  if (!allowed(p) && !folders.has(p)) return;
  closeOverlay(p);
  shell.openPath(p).then(err => { if (err) log('open', p, err); });
});
ipcMain.on('files-add', (_, list) => addFiles(list));
ipcMain.on('files-data', (_, name, data) => { // tarayıcıdan sürüklenen görsel gibi, diskte yolu olmayanlar
  const safe = path.basename(String(name)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'dosya';
  let p = path.join(dataDir(), 'dropped', safe);
  for (let i = 2; fs.existsSync(p); i++) p = path.join(dataDir(), 'dropped', `${path.parse(safe).name} ${i}${path.parse(safe).ext}`);
  fs.writeFileSync(p, Buffer.from(data));
  addFiles([p]);
});
ipcMain.on('files-remove', (_, id) => {
  for (const s of store.shelf) if (id === 'all' || s.id === id) dropOwned(s.path);
  store.shelf = id === 'all' ? [] : store.shelf.filter(s => s.id !== id);
  save(); sendShelf();
});
ipcMain.on('files-open', (_, id) => { const s = store.shelf.find(s => s.id === id); if (s) shell.openPath(s.path); });
ipcMain.on('files-drag', (e, id) => {
  const s = store.shelf.find(s => s.id === id);
  if (!s || !fs.existsSync(s.path)) return sendShelf();
  const url = iconCache.get(s.path);
  let icon = url ? nativeImage.createFromDataURL(url) : nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
  icon = icon.resize({ width: 56 });
  try { e.sender.startDrag({ file: s.path, icon }); } catch (err) { log('drag', err.message); }
  e.sender.send('drag-done');
});
ipcMain.handle('clip-peek', peekClipboard);
ipcMain.handle('clip-pin', pinClipboard);
ipcMain.handle('clip-text', (_, t) => addText(t));
ipcMain.handle('clip-copy', async (_, id) => {
  const c = store.clips.find(c => c.id === id);
  if (!c) return false;
  if (c.kind === 'text') await clipboard.writeText(c.text);
  else await clipboard.write([new ClipboardItem({ 'image/png': new Blob([fs.readFileSync(path.join(dataDir(), 'clips', c.file))], { type: 'image/png' }) })]);
  return true;
});
ipcMain.on('clip-remove', (_, id) => {
  for (const c of store.clips) if ((id === 'all' || c.id === id) && c.file) fs.rm(path.join(dataDir(), 'clips', c.file), { force: true }, () => {});
  store.clips = id === 'all' ? [] : store.clips.filter(c => c.id !== id);
  save(); sendClips();
});
ipcMain.on('setting', (_, key, val) => {
  val = !!val;
  if (key === 'autostart') app.setLoginItemSettings({ openAtLogin: val });
  else if (key in store.settings) { store.settings[key] = val; save(); }
  if (key === 'gameMode') tell('gamemode', val ? '1' : '0');
  if (key === 'dock') { if (val) startDock(); else stopDock(); }
  if (key === 'hideTaskbar') syncTaskbar();
  if (key === 'winKey') syncWinKey();
  if (key === 'glass' && store.settings.glass) sendGlass(island);
  if (key === 'messages') { if (!val) notifState = ''; tell('notif', val ? '1' : '0'); }
  if (key === 'hideIcons') tell('desktop', val ? '0' : '1');
  sendSettings();
});
ipcMain.on('update-check', (_, manual) => updater.check(!!manual));
ipcMain.on('update-install', () => updater.install());
ipcMain.on('quit', () => app.quit());
app.on('before-quit', () => { quitting = true; globalShortcut.unregisterAll(); startTool.sleep(); if (helper) { try { helper.stdin.end(); } catch {} } }); // yardımcı kapanırken masaüstü simgelerini geri getirir
app.on('window-all-closed', () => app.quit());
process.on('unhandledRejection', e => log('söz', (e && e.stack) || e));
process.on('uncaughtException', e => log('main', e.stack || e));
module.exports = { onHelper };
