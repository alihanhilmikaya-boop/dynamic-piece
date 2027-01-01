'use strict';
// Özel günler. Dinî günler Diyanet'in yayımladığı takvimden elle girilir; her yıl yeni yılın satırları eklenmeli.
const FIXED = { // ay-gün: [ad, resmî tatil mi]
  '1-1': ['Yılbaşı', 1], '2-14': ['Sevgililer Günü'], '3-8': ['Dünya Kadınlar Günü'], '3-14': ['Tıp Bayramı'], '3-18': ['Çanakkale Zaferi ve Şehitleri Anma Günü'], '3-21': ['Nevruz'],
  '4-23': ['Ulusal Egemenlik ve Çocuk Bayramı', 1], '5-1': ['Emek ve Dayanışma Günü', 1], '5-19': ['Atatürk’ü Anma, Gençlik ve Spor Bayramı', 1], '7-15': ['Demokrasi ve Millî Birlik Günü', 1],
  '8-30': ['Zafer Bayramı', 1], '10-29': ['Cumhuriyet Bayramı', 1], '11-10': ['Atatürk’ü Anma Günü'], '11-24': ['Öğretmenler Günü'], '12-31': ['Yılbaşı gecesi']
};
const RELIGIOUS = {
  2027: { '1-4': ['Miraç Kandili', 0, 1], '1-22': ['Berat Kandili', 0, 1], '2-8': ['Ramazan başlangıcı'], '3-5': ['Kadir Gecesi', 0, 1], '3-8': ['Ramazan Bayramı arefesi'], '3-9': ['Ramazan Bayramı, 1. gün', 1], '3-10': ['Ramazan Bayramı, 2. gün', 1], '3-11': ['Ramazan Bayramı, 3. gün', 1],
    '5-15': ['Kurban Bayramı arefesi'], '5-16': ['Kurban Bayramı, 1. gün', 1], '5-17': ['Kurban Bayramı, 2. gün', 1], '5-18': ['Kurban Bayramı, 3. gün', 1], '5-19': ['Kurban Bayramı, 4. gün', 1], '6-6': ['Hicri Yılbaşı'], '6-15': ['Aşure Günü'], '8-13': ['Mevlid Kandili', 0, 1], '11-29': ['Üç ayların başlangıcı'], '12-2': ['Regaib Kandili', 0, 1], '12-24': ['Miraç Kandili', 0, 1] }
};
const RAMADAN = { 2027: [[2, 8], [3, 8]] };
const BIRTH = /^do[gğ]um g[uü]n[uü]m?$/i;
let MINE = {}; // kullanıcının ekledikleri, 'ay-gün': ad
function specials(d) { // [{name, off: resmî tatil, night: akşam başlar}]
  const y = d.getFullYear(), m = d.getMonth() + 1, n = d.getDate(), k = m + '-' + n, out = [], put = a => a && out.push({ name: a[0], off: !!a[1], night: !!a[2] });
  if (MINE[k]) out.push({ name: MINE[k], mine: true }); put((RELIGIOUS[y] || {})[k]); put(FIXED[k]); const sunday = Math.ceil(n / 7);
  if (d.getDay() === 0 && m === 5 && sunday === 2) put(['Anneler Günü']); if (d.getDay() === 0 && m === 6 && sunday === 3) put(['Babalar Günü']); return out;
}
// Ana ekranda tarihin altındaki satır: önce bugün, yoksa bir hafta içindeki en yakın gün
function dayLine(d) {
  const now = specials(d); if (now.length) return { today: true, text: now.map(s => BIRTH.test(s.name) ? 'Doğum günün kutlu olsun' : (s.night ? 'Bu gece ' : '') + s.name).join(' · ') };
  const r = RAMADAN[d.getFullYear()], at = new Date(d.getFullYear(), d.getMonth(), d.getDate()); if (r) { const a = new Date(d.getFullYear(), r[0][0] - 1, r[0][1]), b = new Date(d.getFullYear(), r[1][0] - 1, r[1][1]); if (at >= a && at <= b) return { today: true, text: 'Ramazan’ın ' + (Math.round((at - a) / 864e5) + 1) + '. günü' }; }
  for (let i = 1; i <= 7; i++) { const s = specials(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)); if (s.length) return { today: false, text: (i === 1 ? 'Yarın ' : i + ' gün sonra ') + (BIRTH.test(s[0].name) ? 'doğum günün' : s[0].name.replace(', 1. gün', '')) }; }
  return null;
}
if (typeof module !== 'undefined') module.exports = { specials, dayLine };
