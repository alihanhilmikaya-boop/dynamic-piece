'use strict';
// Tahtada açma ve önizleme için dosya okuma. Dosyaların içindeki hiçbir şey çalıştırılmaz, yalnızca gösterilir.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { pathToFileURL } = require('url');
const IMG = /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i, VID = /\.(mp4|m4v|webm|mov|mkv)$/i, AUD = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i;
const SHORT = /\.(lnk|url|exe|msi|bat|cmd|com|scr|ps1|vbs|js|reg)$/i, HARD = /\.(xlsx?|pptx?|doc|psd|ai|rar|7z|iso|dll|db|blend|jar)$/i;
const MAX = 2 * 1024 * 1024;

function head(p, n) { const f = fs.openSync(p, 'r'); try { const b = Buffer.alloc(n); return b.subarray(0, fs.readSync(f, b, 0, n, 0)); } finally { fs.closeSync(f); } }
function kindOf(p) {
  let s; try { s = fs.statSync(p); } catch { return null; }
  if (s.isDirectory()) return 'folder';
  if (/\.(js|ps1|vbs|bat|cmd|reg)$/i.test(p)) return 'app';
  if (SHORT.test(p)) return 'app';
  if (IMG.test(p)) return 'image'; if (VID.test(p)) return 'video'; if (AUD.test(p)) return 'audio';
  if (/\.pdf$/i.test(p)) return 'pdf'; if (/\.docx$/i.test(p)) return 'word'; if (/\.zip$/i.test(p)) return 'zip'; if (HARD.test(p)) return 'other';
  try { const b = head(p, 4096); return (b[0] === 0xff && b[1] === 0xfe) || !b.includes(0) ? 'text' : 'other'; } catch { return 'other'; }
}

// --- Metin: kodlama ve satır sonu korunur ---
const TR = new TextDecoder('windows-1254').decode(Uint8Array.from({ length: 256 }, (_, i) => i));
function decode(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return { text: b.subarray(2).toString('utf16le'), enc: 'utf16' };
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { text: b.subarray(3).toString('utf8'), enc: 'bom' };
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), enc: 'utf8' }; } catch { return { text: new TextDecoder('windows-1254').decode(b), enc: 'tr' }; }
}
function encode(text, enc) {
  if (enc === 'utf16') return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
  if (enc === 'bom') return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]);
  if (enc === 'tr') { const out = Buffer.alloc(text.length); let ok = true; for (let i = 0; i < text.length; i++) { const k = TR.indexOf(text[i]); if (k < 0) { ok = false; break; } out[i] = k; } if (ok) return out; }
  return Buffer.from(text, 'utf8');
}
function readText(p) {
  const s = fs.statSync(p), cut = s.size > MAX, d = decode(cut ? head(p, MAX) : fs.readFileSync(p)), crlf = d.text.includes('\r\n');
  return { text: d.text.replace(/\r\n/g, '\n'), enc: d.enc, crlf, mtime: s.mtimeMs, cut };
}
function saveText(p, o) {
  const s = fs.statSync(p);
  if (!o.force && Math.abs(s.mtimeMs - o.mtime) > 5) return { ok: false, conflict: true };
  if (s.size > MAX) return { ok: false, error: 'Dosya burada düzenlenemeyecek kadar büyük' };
  const t = String(o.text).replace(/\r\n/g, '\n'); fs.writeFileSync(p, encode(o.crlf ? t.replace(/\n/g, '\r\n') : t, o.enc));
  return { ok: true, mtime: fs.statSync(p).mtimeMs };
}

// --- Zip ve Word ---
function zipEntries(p) {
  const size = fs.statSync(p).size, f = fs.openSync(p, 'r');
  try {
    const n = Math.min(size, 66000), t = Buffer.alloc(n); fs.readSync(f, t, 0, n, size - n);
    let e = n - 22; while (e >= 0 && t.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('zip degil');
    const len = t.readUInt32LE(e + 12), off = t.readUInt32LE(e + 16); if (len > 20e6) throw new Error('cok buyuk');
    const d = Buffer.alloc(len); fs.readSync(f, d, 0, len, off); const out = [];
    for (let i = 0; i + 46 <= len && d.readUInt32LE(i) === 0x02014b50 && out.length < 5000;) {
      const a = d.readUInt16LE(i + 28), b = d.readUInt16LE(i + 30), c = d.readUInt16LE(i + 32);
      out.push({ name: d.toString('utf8', i + 46, i + 46 + a), method: d.readUInt16LE(i + 10), csize: d.readUInt32LE(i + 20), size: d.readUInt32LE(i + 24), at: d.readUInt32LE(i + 42) }); i += 46 + a + b + c;
    }
    return out;
  } finally { fs.closeSync(f); }
}
function zipRead(p, x) {
  if (x.csize > 30e6) throw new Error('cok buyuk'); const f = fs.openSync(p, 'r');
  try { const h = Buffer.alloc(30); fs.readSync(f, h, 0, 30, x.at); const b = Buffer.alloc(x.csize); fs.readSync(f, b, 0, x.csize, x.at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28)); return x.method === 8 ? zlib.inflateRawSync(b, { maxOutputLength: 60e6 }) : b; }
  finally { fs.closeSync(f); }
}
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
function readWord(p) { // [{t: metin, h: başlık düzeyi, b: madde}]
  const x = zipEntries(p).find(e => e.name === 'word/document.xml'); if (!x) throw new Error('word degil');
  const xml = zipRead(p, x).toString('utf8'), out = [];
  for (const m of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const t = unxml([...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)\b[^>]*\/>/g)].map(r => r[2] ? (r[2] === 'tab' ? '\t' : '\n') : r[1]).join(''));
    const h = m[0].match(/<w:pStyle w:val="(?:Heading|Balk|Ba[^"\d]*|Title|KonuBa[^"\d]*)(\d?)"/); out.push({ t, h: h ? Math.min(3, +h[1] || 1) : 0, b: /<w:numPr[ >\/]/.test(m[0]) }); if (out.length > 4000) break;
  }
  return out;
}

const url = p => pathToFileURL(p).href;
function info(p) { const s = fs.statSync(p); return { size: s.size, time: s.mtimeMs }; }
function listDir(p) {
  return fs.readdirSync(p, { withFileTypes: true }).filter(d => !/^(desktop\.ini|thumbs\.db)$/i.test(d.name) && !d.name.startsWith('.') && !d.name.startsWith('~$')).slice(0, 600).map(d => ({ file: d.name, dir: d.isDirectory() }))
    .sort((a, b) => b.dir - a.dir || a.file.localeCompare(b.file, 'tr', { numeric: true }));
}
// Üzerine gelince: küçük ve hızlı bir bakış
function peek(p) {
  const kind = kindOf(p); if (!kind || kind === 'app') return null; const o = { kind, ...info(p) };
  try {
    if (kind === 'text') { const t = decode(head(p, 6000)).text.replace(/\r/g, ''); o.text = t.slice(0, 1100); o.empty = !t.trim(); }
    else if (['image', 'video', 'pdf'].includes(kind)) o.url = url(p);
    else if (kind === 'word') o.text = readWord(p).map(x => x.t).filter(Boolean).join('\n').slice(0, 1100);
    else if (kind === 'zip') { const l = zipEntries(p).filter(e => !e.name.endsWith('/')); o.count = l.length; o.list = l.slice(0, 7).map(e => e.name); }
    else if (kind === 'folder') { const l = listDir(p); o.count = l.length; o.list = l.slice(0, 7).map(e => e.file); }
  } catch { o.broken = true; }
  return o;
}
function open(p) {
  const kind = kindOf(p); if (!kind || kind === 'app' || kind === 'other') return { kind };
  const o = { kind, ...info(p) };
  if (kind === 'text') Object.assign(o, readText(p)); else if (kind === 'word') o.word = readWord(p);
  else if (kind === 'zip') o.list = zipEntries(p).filter(e => !e.name.endsWith('/')).map(e => ({ name: e.name, size: e.size }));
  else if (kind !== 'folder') o.url = url(p);
  return o;
}
module.exports = { kindOf, peek, open, saveText, listDir };
