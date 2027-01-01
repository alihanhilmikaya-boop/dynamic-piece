# Dynamic Piece

Windows masaüstü için ekranın üst kenarına birleşik, çok işlevli bir çentik: müzik, dosya rafı, pano, çöp kovası ve uygulamalar.

## Yeni sürüm yayınlama

1. `app/` içinde değişikliği yap, `app/package.json` içindeki `version` değerini artır.
2. `node release.mjs "Kısa değişiklik notu"` komutu `updates/` klasörünü yazar.
3. `main` dalına gönder. Uygulama kendiliğinden bakmaz: ayarlardaki **Güncellemeleri denetle** düğmesi `updates/latest.json` dosyasını okur, yeni sürüm varsa **Güncelle** düğmesi çıkar.

`app/boot.js` güncellemeyle değişmez, yalnızca tam kurulumla yenilenir. Electron sürümü değişirse `release.mjs` içindeki `minEngine` artırılmalı ve yeni kurulum dosyası verilmelidir (`build.sh`).

## Her yıl

`app/ui/days.js` içindeki `RELIGIOUS` ve `RAMADAN` tablolarına yeni yılın Diyanet takvimi eklenmeli (şu an 2027 var).
