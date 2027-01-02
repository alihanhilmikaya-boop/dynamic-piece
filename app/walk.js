'use strict';
// Dosya adlarında canlı arama: Windows dizininin kapsamadığı diskler ve klasörler için. Ayrı iş parçacığında çalışır.
const fs = require('fs'), path = require('path'), { parentPort } = require('worker_threads');
const SKIP = /^(windows|program files( \(x86\))?|programdata|appdata|node_modules|\$.*|\..*|system volume information|recovery|msocache|perflogs|windows\.old|intel|amd|nvidia|windowsapps|xboxgames|steamapps|steamlibrary|__pycache__)$/i;
const fold = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
let current = 0;
async function search({ id, q, roots, ms }) {
  current = id; const words = fold(q).split(/\s+/).filter(Boolean), end = Date.now() + (ms || 9000), seen = new Set(), queue = roots.slice(); let out = [], total = 0, sent = Date.now();
  const flush = done => { if (current !== id) return; if (out.length || done) parentPort.postMessage({ id, hits: out, done }); out = []; sent = Date.now(); };
  const step = async () => {
    while (queue.length && current === id && Date.now() < end && total < 120) {
      const dir = queue.shift(), key = dir.toLowerCase(); if (seen.has(key)) continue; seen.add(key); let list; try { list = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const d of list) {
        const isDir = d.isDirectory(); if ((isDir && SKIP.test(d.name)) || /^(desktop\.ini|thumbs\.db|ntuser.*|~\$.*|.*\.(tmp|log\d))$/i.test(d.name) || d.name[0] === '.') continue;
        const n = fold(d.name); if (words.every(w => n.includes(w))) { out.push({ path: path.join(dir, d.name), dir: isDir }); total++; }
        if (isDir) queue.push(path.join(dir, d.name));
      }
      if (out.length && Date.now() - sent > 140) flush(false);
    }
  };
  // Kuyruk ilk anda kısa: işçiler birbirini beklesin
  let busy = 0; await new Promise(done => { const pump = () => { if (current !== id || Date.now() > end || total >= 120 || (!queue.length && !busy)) { if (!busy) done(); return; } while (busy < 6 && queue.length > busy) { busy++; step().finally(() => { busy--; pump(); }); } if (!busy && queue.length) { busy++; step().finally(() => { busy--; pump(); }); } }; pump(); });
  flush(true);
}
parentPort.on('message', m => { if (m.stop) current = 0; else search(m); });
module.exports = { fold };
