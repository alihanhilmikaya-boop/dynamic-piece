// node release.mjs "Bu sürümde ne değişti"  ->  updates/ klasörünü yazar
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import crypto from 'crypto';
const out = process.env.OUT || 'updates', files = {};
(function walk(d) { for (const n of fs.readdirSync(path.join('app', d)).sort()) { const r = d ? d + '/' + n : n; if (fs.statSync(path.join('app', r)).isDirectory()) walk(r); else { let b = fs.readFileSync(path.join('app', r)); if (r.endsWith('.ps1')) b = Buffer.from(b.toString('utf8').replace(/\r?\n/g, '\r\n')); files[r] = b.toString('base64'); } } })('');
const version = JSON.parse(fs.readFileSync('app/package.json')).version, gz = zlib.gzipSync(JSON.stringify(files), { level: 9 }), file = `app-${version}.json.gz`;
fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, file), gz);
fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify({ version, file, size: gz.length, sha256: crypto.createHash('sha256').update(gz).digest('hex'), notes: process.argv[2] || '', minEngine: 45 }, null, 2) + '\n');
console.log(version, gz.length);
