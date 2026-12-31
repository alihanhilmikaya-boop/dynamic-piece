'use strict';
const grid = document.querySelector('#grid'), dim = document.querySelector('#dim'), scroll = document.querySelector('#scroll');
let apps = [], isOpen = false, origin = { x: innerWidth / 2, y: 16 }, run = 0;
const FALL = springEasing(150, 15, 1), OUT = 'cubic-bezier(.22,1,.36,1)', IN = 'cubic-bezier(.5,0,.75,0)';

function pickCols(n, max) { // son satırda en az boşluk bırakan, yatay duran düzen
  const ideal = Math.sqrt(n * 2.2); let best = 1, score = 1e9;
  for (let c = 1; c <= Math.min(max, 9, n); c++) { const v = Math.abs(c - ideal) + ((c - n % c) % c) * .7; if (v < score) { score = v; best = c; } }
  return best;
}
function build() {
  grid.textContent = '';
  if (!apps.length) { grid.style.gridTemplateColumns = ''; const n = el('div', '', 'Masaüstünde uygulama yok. Bir kısayol ekle, burada görünsün.'); n.id = 'none'; grid.append(n); return; }
  const max = Math.max(3, Math.floor(innerWidth * .88 / 136)), cols = pickCols(apps.length, max);
  grid.style.gridTemplateColumns = `repeat(${cols},118px)`;
  for (const a of apps) {
    const pic = el(a.icon ? 'img' : 'div', a.icon ? '' : 'ph'); if (a.icon) { pic.src = a.icon; pic.alt = ''; }
    const b = el('button', '', pic, el('div', 'n', a.name)); b.onclick = () => dp.send('apps-launch', a.path);
    const cell = el('div', 'a', el('span', '', b)); cell.dataset.path = a.path; grid.append(cell);
  }
}
dp.on('apps', list => {
  if (list.length === apps.length && list.every((a, i) => a.path === apps[i].path && a.icon === apps[i].icon)) return;
  apps = list;
  if (!isOpen) return build();
  // açıkken gelen simgeleri animasyonu bozmadan yerleştir
  const cells = new Map([...grid.querySelectorAll('.a')].map(c => [c.dataset.path, c]));
  if (list.length !== cells.size || list.some(a => !cells.has(a.path))) return build();
  for (const a of list) { const ph = cells.get(a.path).querySelector('.ph'); if (ph && a.icon) { const i = el('img'); i.src = a.icon; i.alt = ''; ph.replaceWith(i); } }
});
const offsets = () => [...grid.querySelectorAll('.a')].map(c => { const r = c.getBoundingClientRect(); return { c, x: origin.x - (r.left + r.width / 2), y: origin.y - (r.top + 44) }; });

dp.on('open', o => {
  run++; isOpen = true; origin = o; scroll.scrollTop = 0; build();
  dim.animate({ opacity: [0, 1] }, { duration: 320, easing: 'ease-out', fill: 'both' });
  const list = offsets();
  // Ortadakiler önce, kenardakiler sonra; alt sıralar üsttekileri takip eder
  const rank = [...list].sort((a, b) => (Math.abs(a.x) - a.y * .6) - (Math.abs(b.x) - b.y * .6));
  rank.forEach(({ c, x, y }, i) => {
    const delay = REDUCED ? 0 : i * 24, s = c.firstChild;
    if (REDUCED) return void s.animate({ opacity: [0, 1] }, { duration: 200, fill: 'both' });
    // x yumuşak açılır, y yerçekimi gibi düşüp hafifçe seker: yol kavisli olur
    c.animate({ transform: [`translateX(${x}px)`, 'none'] }, { duration: 620, delay, easing: OUT, fill: 'both' });
    s.animate({ transform: [`translateY(${y}px) scale(.18)`, 'none'] }, { duration: 1000, delay, easing: FALL, fill: 'both' });
    s.animate({ opacity: [0, 1] }, { duration: 160, delay, fill: 'both' });
  });
  setTimeout(() => { const b = grid.querySelector('button'); if (b && isOpen) b.focus({ focusVisible: false }); }, 50);
});
dp.on('close', launched => {
  const me = ++run; isOpen = false; let end = 0;
  dim.animate({ opacity: 0 }, { duration: 300, delay: 90, easing: 'ease-in', fill: 'both' });
  offsets().sort((a, b) => a.y - b.y).forEach(({ c, x, y }, i) => {
    const s = c.firstChild;
    if (c.dataset.path === launched) { s.animate({ transform: 'scale(1.55)', opacity: 0 }, { duration: 360, easing: OUT, fill: 'forwards' }); end = Math.max(end, 360); return; }
    const delay = REDUCED ? 0 : i * 9, o = { duration: 260, delay, easing: IN, fill: 'forwards' };
    if (!REDUCED) { c.animate({ transform: `translateX(${x}px)` }, o); s.animate({ transform: `translateY(${y}px) scale(.18)` }, o); }
    s.animate({ opacity: 0 }, { duration: 110, delay: delay + 150, fill: 'forwards' }); end = Math.max(end, delay + 270);
  });
  setTimeout(() => { if (me !== run) return; grid.getAnimations({ subtree: true }).forEach(a => a.cancel()); dim.getAnimations().forEach(a => a.cancel()); grid.textContent = ''; dp.send('apps-hidden'); }, Math.max(end, 400) + 30);
});
scroll.addEventListener('click', e => { if (!e.target.closest('button')) dp.send('apps-close'); });
addEventListener('keydown', e => {
  if (e.key === 'Escape') return dp.send('apps-close');
  const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: getComputedStyle(grid).gridTemplateColumns.split(' ').length }[e.key] ?? (e.key === 'ArrowUp' ? -getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0);
  if (d) { e.preventDefault(); const b = [...grid.querySelectorAll('button')], i = b.indexOf(document.activeElement); (b[i < 0 ? 0 : i + d] || b[i])?.focus(); }
});
dp.send('ready');
