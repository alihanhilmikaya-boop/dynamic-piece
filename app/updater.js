'use strict';
const { app, net } = require('electron');
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const FEED = 'https://raw.githubusercontent.com/alihanhilmikaya-boop/dynamic-piece/main/updates/';
const VERSION = require('./package.json').version;
const root = () => path.join(app.getPath('userData'), 'updates');
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

let state = { status: 'idle' }, manifest = null, last = 0, busy = false, notify = () => {}, log = () => {};
function set(s) { state = s; notify(s); }

async function get(file, max, onPart) {
  const ctl = new AbortController(); let t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await net.fetch(FEED + file + '?t=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const parts = []; let n = 0;
    for await (const c of r.body) {
      parts.push(Buffer.from(c)); n += c.length; if (n > max) throw new Error('dosya beklenenden buyuk');
      clearTimeout(t); t = setTimeout(() => ctl.abort(), 20000); if (onPart) onPart(n);
    }
    return Buffer.concat(parts);
  } finally { clearTimeout(t); }
}

async function check(manual) {
  if (busy || (!manual && Date.now() - last < 60000)) return;
  busy = true; last = Date.now(); if (state.status !== 'available') set({ status: 'checking' });
  try {
    const m = JSON.parse(await get('latest.json', 65536));
    if (!/^\d+\.\d+\.\d+$/.test(m.version) || !/^[a-f0-9]{64}$/.test(m.sha256) || !/^app-[\d.]+\.json\.gz$/.test(m.file)) throw new Error('liste bozuk');
    manifest = m;
    if (!newer(m.version, VERSION)) set({ status: 'current' });
    else if (m.minEngine && parseInt(process.versions.electron, 10) < m.minEngine) set({ status: 'reinstall', version: m.version });
    else set({ status: 'available', version: m.version, notes: String(m.notes || '').slice(0, 120) });
  } catch (e) { log('update check', e.message); set({ status: 'offline' }); }
  busy = false;
}

async function install() {
  if (busy || !manifest || state.status !== 'available') return;
  busy = true; const m = manifest;
  try {
    set({ status: 'downloading', version: m.version, part: 0 });
    const raw = await get(m.file, 30e6, n => set({ status: 'downloading', version: m.version, part: Math.min(1, n / m.size) }));
    if (crypto.createHash('sha256').update(raw).digest('hex') !== m.sha256) throw new Error('dogrulama tutmadi');
    const files = JSON.parse(zlib.gunzipSync(raw, { maxOutputLength: 100e6 })), dir = path.join(root(), m.version), tmp = dir + '.tmp';
    fs.rmSync(tmp, { recursive: true, force: true });
    for (const [name, data] of Object.entries(files)) {
      if (!/^[\w-]+(\/[\w-]+)*\.\w+$/.test(name)) throw new Error('gecersiz dosya adi');
      fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true }); fs.writeFileSync(path.join(tmp, name), Buffer.from(data, 'base64'));
    }
    if (JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8')).version !== m.version || !fs.existsSync(path.join(tmp, 'main.js'))) throw new Error('paket eksik');
    fs.rmSync(dir, { recursive: true, force: true }); fs.renameSync(tmp, dir);
    fs.writeFileSync(path.join(root(), 'current.json'), JSON.stringify({ version: m.version, ok: false, tries: 0 }));
    set({ status: 'restarting', version: m.version });
    setTimeout(() => { app.relaunch(); app.quit(); }, 700);
  } catch (e) { log('update install', e.message); set({ status: 'failed', version: m.version }); setTimeout(() => { if (state.status === 'failed') set({ status: 'available', version: m.version, notes: m.notes }); }, 4000); }
  busy = false;
}

// Sürüm sorunsuz açıldı: kalıcı say, eskileri temizle. İlk açılışsa true döner.
function confirm() {
  try {
    const f = path.join(root(), 'current.json'), s = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (s.version !== VERSION || s.ok) return false;
    fs.writeFileSync(f, JSON.stringify({ version: VERSION, ok: true }));
    for (const d of fs.readdirSync(root())) if (/^\d+\.\d+\.\d+(\.tmp)?$/.test(d) && d !== VERSION) fs.rmSync(path.join(root(), d), { recursive: true, force: true });
    return true;
  } catch { return false; }
}
function init(o) { notify = o.notify; log = o.log; setTimeout(() => check(), 8000); setInterval(() => check(), 2 * 3600e3); }
module.exports = { VERSION, init, check, install, confirm, state: () => state };
