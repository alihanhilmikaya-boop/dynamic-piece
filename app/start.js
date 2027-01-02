'use strict';
// Başlat ve arama: uygulama listesi, sabitler, son dosyalar, arama, profil ve güç. Pencereyi main.js yönetir.
const { shell, app } = require('electron');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process'), { Worker } = require('worker_threads');
const SHELL = 'shell:AppsFolder\\', WIN = process.platform === 'win32';
const fold = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
let env, tools = null, idle, buf = '', list = { apps: [], drives: [], profile: null }, readAt = 0, worker = null, known = new Map();

// ---------- Araç süreci: gerekince açılır, üç dakika boş kalınca kapanır ----------
function wake() {
  clearTimeout(idle); idle = setTimeout(sleep, 180000); if (tools || !WIN || env.inGame()) return !!tools;
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const p = tools = spawn(ps, ['-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'tools.ps1'), '-OwnerPid', String(process.pid)], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  buf = ''; p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => { if (p !== tools) return; buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; let m; try { m = JSON.parse(l); } catch { env.log('arac?', l.slice(0, 160)); continue; } onTools(m); } });
  p.stderr.on('data', d => env.log('arac!', String(d).trim().slice(0, 300))); p.stdin.on('error', () => {});
  p.on('error', e => env.log('arac', e.message)); p.on('exit', () => { if (p === tools) { tools = null; asking = null; } });
  return true;
}
function sleep() { clearTimeout(idle); const p = tools; tools = null; asking = next = null; if (p) { try { p.stdin.end(); } catch {} setTimeout(() => { try { p.kill(); } catch {} }, 1500); } if (worker) { worker.terminate(); worker = null; } }
function ask(...parts) { if (wake() && tools) tools.stdin.write(parts.map(s => String(s).replace(/[\t\r\n]/g, ' ')).join('\t') + '\n'); }
function onTools(m) {
  if (m.type === 'log') env.log('arac', m.data);
  else if (m.type === 'system') env.system(m.data);
  else if (m.type === 'apps') { setApps(m.data); env.changed(); }
  else if (m.type === 'found') {
    if (asking && String(asking.id) === String(m.id) && m.data) { const d = m.data; deliver(asking.id, [].concat(d.names || []).map(p => ({ path: p })), 'name'); deliver(asking.id, [].concat(d.text || []).map(p => ({ path: p })), 'text'); }
    if (!m.data || !m.data.more) { asking = null; if (next) { const n = next; next = null; query(n); } }
  }
}

// ---------- Uygulamalar ----------
const cacheFile = () => path.join(app.getPath('userData'), 'start.json');
const JUNK = /\b(uninstall|kaldır(ma)?|readme|release notes|license)\b/i;
function setApps(d) {
  if (!d || !Array.isArray(d.apps)) return; readAt = Date.now();
  const menu = new Map(), count = {}; for (const m of [].concat(d.menu || [])) if (m && m.n && !menu.has(fold(m.n))) menu.set(fold(m.n), m);
  const apps = []; for (const a of d.apps) {
    if (!a || !a.n || !a.id || JUNK.test(a.n)) continue; const m = menu.get(fold(a.n)); let at = 0; if (m) { try { at = Math.round(fs.statSync(m.p).birthtimeMs); } catch {} if (m.f) count[m.f] = (count[m.f] || 0) + 1; }
    apps.push({ id: SHELL + a.id, name: a.n, folder: m ? m.f : '', lnk: m ? m.p : '', at });
  }
  for (const a of apps) if (!a.folder || count[a.folder] < 2 || /^(startup|başlangıç)$/i.test(a.folder)) a.folder = '';
  list = { apps: apps.sort((a, b) => a.name.localeCompare(b.name, 'tr')), drives: [].concat(d.drives || []), profile: d.profile || null };
  try { fs.writeFileSync(cacheFile(), JSON.stringify(list)); } catch {}
}
function init(e) { env = e; try { const d = JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); if (Array.isArray(d.apps)) list = d; } catch {} setTimeout(() => { if (!readAt) ask('apps'); }, 9000); }
const refresh = () => { if (Date.now() - readAt > 60000) ask('apps'); };

function recents() {
  const dir = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Recent'), out = []; let l = [];
  try { l = fs.readdirSync(dir).filter(f => /\.lnk$/i.test(f)).map(f => { const p = path.join(dir, f); return { p, t: fs.statSync(p).mtimeMs }; }).sort((a, b) => b.t - a.t).slice(0, 40); } catch { return out; }
  for (const { p, t } of l) { let to = ''; try { to = shell.readShortcutLink(p).target; } catch {} if (!to || to.startsWith('\\\\') || out.some(o => o.id === to)) continue; try { if (!fs.statSync(to).isFile()) continue; } catch { continue; } out.push({ id: to, name: path.basename(to), at: t, where: path.basename(path.dirname(to)) }); if (out.length === 8) break; }
  return out;
}
function seed(pins, desktop) { // ilk açılışta: Dock'takiler, sonra masaüstündeki uygulamalar
  const out = []; for (const a of [...pins.map(p => ({ id: p.path, name: p.name })), ...desktop.filter(a => a.exe).map(a => ({ id: a.path, name: a.name }))]) if (!out.some(o => fold(o.name) === fold(a.name))) out.push(a); return out.slice(0, 12);
}
function home(store) {
  known = new Map(); const keep = a => { known.set(a.id, a); return a; };
  for (const a of list.apps) keep(a); store.startPins = store.startPins.filter(p => p.id.startsWith(SHELL) || fs.existsSync(p.id)); store.startPins.forEach(p => { if (!known.has(p.id)) keep({ ...p }); });
  const r = recents(); r.forEach(keep); return { apps: list.apps, pins: store.startPins, recents: r, profile: { name: (list.profile && list.profile.name) || process.env.USERNAME || 'Kullanıcı', img: list.profile && list.profile.img || null } };
}

// ---------- Arama: önce Windows dizini, aynı anda disklerde ada göre ----------
let asking = null, next = null, searchId = 0, given = new Set();
const HIDE = /\\(appdata|\$recycle\.bin|node_modules|\.git|windows|program files( \(x86\))?|programdata)(\\|$)/i;
function find(q) {
  searchId++; given = new Set(); q = String(q || '').trim().slice(0, 120); if (worker) worker.postMessage({ stop: true }); if (q.length < 2) return searchId;
  const job = { id: searchId, q }; if (asking) next = job; else query(job);
  if (!worker) { worker = new Worker(path.join(__dirname, 'walk.js')); worker.on('message', m => { deliver(m.id, m.hits, 'name'); if (m.done && m.id === searchId) env.found(m.id, [], true); }); worker.on('error', e => { env.log('arama', e.message); worker = null; }); }
  const h = app.getPath('home'), roots = [...new Set([...['desktop', 'downloads', 'documents', 'pictures', 'videos', 'music'].map(k => { try { return app.getPath(k); } catch { return ''; } }), h, ...list.drives].filter(Boolean))]; worker.postMessage({ id: searchId, q, roots });
  return searchId;
}
function query(job) { if (!WIN || job.id !== searchId) return; asking = job; ask('find', job.id, job.q); if (!tools) asking = null; }
function deliver(id, hits, how) {
  if (id !== searchId) return; const out = [];
  for (const h of hits) {
    if (typeof h.path !== 'string' || !path.isAbsolute(h.path) || given.has(h.path.toLowerCase()) || (WIN && HIDE.test(h.path)) || given.size > 260) continue; let s; try { s = fs.statSync(h.path); } catch { continue; }
    given.add(h.path.toLowerCase()); const a = { id: h.path, name: path.basename(h.path), file: true, dir: s.isDirectory(), at: s.mtimeMs, size: s.size, where: path.dirname(h.path), text: how === 'text' }; known.set(a.id, a); out.push(a);
  }
  if (out.length) env.found(id, out, false);
}

// ---------- Güç ve hesap: Windows'un kendi komutları; kaydedilmemiş iş varsa Windows sorar ----------
function power(act, tell) {
  const run = (...a) => { if (WIN) spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'shutdown.exe'), a, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); };
  if (act === 'off') run('/s', '/hybrid', '/t', '0'); else if (act === 'restart') run('/r', '/t', '0'); else if (act === 'logout') run('/l'); else if (act === 'sleep' || act === 'lock') tell(act);
}
module.exports = { init, wake, sleep, ask, refresh, home, seed, find, power, get: id => known.get(id), setApps, onTools, SHELL };
