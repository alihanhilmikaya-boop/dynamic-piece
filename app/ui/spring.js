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
