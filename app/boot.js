'use strict';
// Açılış: indirilen güncelleme varsa onu, yoksa kurulumla gelen sürümü çalıştırır.
// Yeni sürüm iki denemede sağlıklı açılamazsa kendiliğinden eskisine döner.
const { app } = require('electron');
const fs = require('fs'), path = require('path');
app.setName('Dynamic Piece');
const root = path.join(app.getPath('userData'), 'updates'), stateFile = path.join(root, 'current.json');
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
let dir = __dirname;
try {
  const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const d = path.join(root, s.version);
  if (/^\d+\.\d+\.\d+$/.test(s.version) && newer(s.version, require('./package.json').version) && fs.existsSync(path.join(d, 'main.js')) && (s.ok || (s.tries || 0) < 2)) {
    if (!s.ok) { s.tries = (s.tries || 0) + 1; fs.writeFileSync(stateFile, JSON.stringify(s)); }
    dir = d;
  }
} catch {}
try { require(path.join(dir, 'main.js')); }
catch (e) { if (dir === __dirname) throw e; app.relaunch(); app.exit(1); }
