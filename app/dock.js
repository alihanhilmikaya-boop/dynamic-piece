'use strict';
// Dock: sabitlenen uygulamalar + açık pencereler. Windows ile konuşan kısım helper.ps1'de.
const { shell, app } = require('electron');
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const SHELL = 'shell:AppsFolder\\';

// Kısayolun hangi programı açtığı: açık pencerelerle eşleştirmek için
const keys = new Map();
function keyOf(p) {
  if (keys.has(p)) return keys.get(p);
  let k = { key: p.toLowerCase(), exe: '' };
  if (p.startsWith(SHELL)) k.key = 'app:' + p.slice(SHELL.length).toLowerCase();
  else if (/^(file explorer|dosya gezgini)\.lnk$/i.test(path.basename(p))) k.key = path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe').toLowerCase();
  else if (/\.lnk$/i.test(p)) {
    try {
      const l = shell.readShortcutLink(p); if (l.target) k.key = l.target.toLowerCase();
      const m = /--processStart\s+"?([^"\s]+\.exe)/i.exec(l.args || ''); if (m) k.exe = m[1].toLowerCase(); // Discord gibi kendini güncelleyenler
    } catch {}
  }
  keys.set(p, k); return k;
}
const title = f => { const n = path.basename(f).replace(/\.(lnk|url|exe)$/i, ''); return /^file explorer$/i.test(n) ? 'Dosya Gezgini' : n; };

// İlk açılışta Windows görev çubuğuna sabitlenmiş kısayolları al
function seed(desktop) {
  const dir = path.join(app.getPath('appData'), 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'); let l = [];
  try { l = fs.readdirSync(dir).filter(f => /\.lnk$/i.test(f)).map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => a.t - b.t).map(({ f }) => ({ path: path.join(dir, f), name: title(f) })); } catch {}
  if (!l.length) l = desktop.filter(a => a.exe).slice(0, 7).map(a => ({ path: a.path, name: a.name }));
  return l.slice(0, 16);
}
// Sabitler sırasıyla, sonra açık olup sabitlenmemişler
function build(pins, windows) {
  const groups = new Map();
  for (const w of windows) { const k = w.app ? 'app:' + w.app.toLowerCase() : w.path.toLowerCase(); if (!groups.has(k)) groups.set(k, { key: k, path: w.app ? SHELL + w.app : w.path, exe: path.win32.basename(w.path).toLowerCase(), name: w.name, wins: [] }); groups.get(k).wins.push({ h: w.h, title: w.title, active: w.active, min: w.min }); }
  const out = [];
  for (const p of pins) {
    const k = keyOf(p.path), g = groups.get(k.key) || (k.exe && [...groups.values()].find(x => x.exe === k.exe)); if (g) groups.delete(g.key);
    out.push({ id: p.path, name: p.name, pinned: true, wins: g ? g.wins : [] });
  }
  for (const g of groups.values()) out.push({ id: g.path, name: g.name, pinned: false, wins: g.wins });
  return out;
}
function launch(id) {
  if (id.startsWith(SHELL)) spawn('explorer.exe', [id], { detached: true, stdio: 'ignore' }).unref(); else return shell.openPath(id);
}
module.exports = { seed, build, launch, title };
