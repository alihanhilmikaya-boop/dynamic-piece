'use strict';
// Gerçek yay fiziği: hareket yarıda kesilse bile hızını koruyarak yön değiştirir.
class Spring {
  constructor(v) { this.v = v; this.to = v; this.s = 0; this.k = 300; this.c = 30; this.e = .05; }
  step(dt) {
    for (let n = Math.ceil(dt / 0.004), h = dt / n; n--;) { this.s += (this.k * (this.to - this.v) - this.c * this.s) * h; this.v += this.s * h; }
    if (Math.abs(this.to - this.v) < this.e && Math.abs(this.s) < this.e * 10) { this.v = this.to; this.s = 0; return false; }
    return true;
  }
}
const REDUCED = matchMedia('(prefers-reduced-motion:reduce)').matches;
// Aynı fiziği CSS/WAAPI için linear() eğrisine çevirir
function springEasing(k, c, dur) {
  const s = new Spring(0); s.to = 1; s.k = k; s.c = c; const p = [0];
  for (let i = 1; i <= 48; i++) { s.step(dur / 48); p.push(+s.v.toFixed(4)); }
  p[48] = 1; return `linear(${p.join(',')})`;
}
function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; }
function tapRing(x, y) { // görünmeyen tıklamaya küçük bir karşılık
  const r = el('i', 'tap'); r.style.cssText = `position:fixed;z-index:99;left:${x - 17}px;top:${y - 17}px;width:34px;height:34px;border-radius:50%;border:2px solid #fff;pointer-events:none`;
  document.body.append(r); r.animate({ transform: ['scale(.4)', 'scale(1.25)'], opacity: [.9, 0] }, { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' }).onfinish = () => r.remove();
}

// ---------- Keskin simgeler ----------
// Tarayıcının hızlı küçültmesi logoları bulanıklaştırır. Resmi ekranda kaplayacağı piksele tam oturacak boyda, Lanczos süzgeciyle bir kez küçültür.
const sharpCache = new Map();
function lanczos(src, sw, sh, dw, dh) { // renkler saydamlıkla çarpılarak işlenir: kenarlarda koyu iz kalmaz
  const pass = (a, w, h, to) => { // yatay küçült ve çevir; iki kez uygulanınca resim tamamlanır
    const out = new Float32Array(to * h * 4), k = w / to, r = Math.max(1, k) * 3, f = Math.max(1, k);
    for (let x = 0; x < to; x++) {
      const c = (x + .5) * k - .5, from = Math.max(0, Math.ceil(c - r)), end = Math.min(w - 1, Math.floor(c + r)), ws = []; let sum = 0;
      for (let i = from; i <= end; i++) { const t = (i - c) / f, v = t === 0 ? 1 : Math.abs(t) >= 3 ? 0 : 3 * Math.sin(Math.PI * t) * Math.sin(Math.PI * t / 3) / (Math.PI * Math.PI * t * t); ws.push(v); sum += v; }
      for (let y = 0; y < h; y++) { let R = 0, G = 0, B = 0, A = 0; for (let i = from; i <= end; i++) { const q = (y * w + i) * 4, v = ws[i - from]; R += a[q] * v; G += a[q + 1] * v; B += a[q + 2] * v; A += a[q + 3] * v; } const o = (x * h + y) * 4; out[o] = R / sum; out[o + 1] = G / sum; out[o + 2] = B / sum; out[o + 3] = A / sum; }
    } return out;
  };
  const p = new Float32Array(src.length); for (let i = 0; i < src.length; i += 4) { const a = src[i + 3] / 255; p[i] = src[i] * a; p[i + 1] = src[i + 1] * a; p[i + 2] = src[i + 2] * a; p[i + 3] = src[i + 3]; }
  const q = pass(pass(p, sw, sh, dw), sh, dw, dh), out = new Uint8ClampedArray(dw * dh * 4);
  for (let i = 0; i < out.length; i += 4) { const a = Math.max(0, Math.min(255, q[i + 3])), k = a ? 255 / a : 0; out[i] = q[i] * k; out[i + 1] = q[i + 1] * k; out[i + 2] = q[i + 2] * k; out[i + 3] = a; } return out;
}
async function resample(src, px) {
  let m = sharpCache.get(px); if (!m) sharpCache.set(px, m = new Map()); if (m.has(src)) return m.get(src); if (m.size > 400) m.clear();
  const job = (async () => { try {
    const i = new Image(); i.src = src; await i.decode(); const w = i.naturalWidth, h = i.naturalHeight, k = px / Math.max(w, h); if (k >= 1 || !w) return src; // büyütmek keskinleştirmez
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = w; c.height = h; x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, w, h).data, W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), r = lanczos(d, w, h, W, H);
    c.width = c.height = px; x.putImageData(new ImageData(r, W, H), Math.floor((px - W) / 2), Math.floor((px - H) / 2)); return c.toDataURL();
  } catch { return src; } })(); m.set(src, job); return job;
}
// img'yi hemen gösterir, sonra ekrandaki boyuna göre keskin haliyle değiştirir
function sharp(img, src, size) { img.src = src; img.alt = ''; const go = async () => { const s = Math.round((size || Math.min(img.offsetWidth, img.offsetHeight)) * devicePixelRatio); if (s < 8 || s > 200) return; const u = await resample(src, s); if (img.src === src) img.src = u; }; size ? go() : requestAnimationFrame(go); return img; }

// Logoları aynı görsel ağırlığa getir: düz kare resmin köşesini yuvarla, kutuyu dolduran logoyu yuvarlak olanlarla denk duracak kadar küçült
const evenCache = new Map();
function even(src) {
  if (evenCache.has(src)) return evenCache.get(src); if (evenCache.size > 200) evenCache.clear(); const job = (async () => { try {
    const i = new Image(); i.src = src; await i.decode(); const w = i.naturalWidth, h = i.naturalHeight, S = Math.max(w, h), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); if (!S) return src; c.width = c.height = S; x.drawImage(i, (S - w) / 2, (S - h) / 2);
    const d = x.getImageData(0, 0, S, S).data, at = (X, Y) => d[(Y * S + X) * 4 + 3]; let sum = 0, n = 0; for (let k = 3; k < d.length; k += 4) { sum += d[k]; n++; } const full = sum / n / 255, e = Math.max(1, Math.round(S * .02)), square = [[e, e], [S - 1 - e, e], [e, S - 1 - e], [S - 1 - e, S - 1 - e]].every(([X, Y]) => at(X, Y) > 200);
    if (!square && full < .86) return src; const pad = S * (48 / 44 - 1) / 2, T = Math.round(S + pad * 2); c.width = c.height = T; if (square) { x.beginPath(); x.roundRect(pad, pad, S, S, S * .24); x.clip(); } x.drawImage(i, pad + (S - w) / 2, pad + (S - h) / 2); return c.toDataURL();
  } catch { return src; } })(); evenCache.set(src, job); return job;
}
