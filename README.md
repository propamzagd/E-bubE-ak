# BursaRay 3D (propamzagd) — birinci şahıs

Uludağ Üniversitesi istasyonunun dışında doğarsın; holden girip turnikede Bursakart okutur, üst geçitten perona çıkar, ekrandaki "X dk" bilgisine göre otomatik gelen trene binersin. 32 istasyon, Kestel'e kadar.

Kontroller: sol joystick yürü, sağ taraf bak, "Kartı Okut / Bakiye Yükle / Otur" butonu, "Treni bekle", Hat haritası, Pasaport, Ayarlar (saat atlama dahil).

## Derleme
GitHub'a `web/`, `android/`, `.github/` klasörlerini repo kökünde yükle → Actions → APK (artifact).
Elle: `cd web && npm install && npm run build`, sonra `dist/index.html` ve `dist/game.js` dosyalarını `android/app/src/main/assets/` içine kopyala.
Tren renkleri: `web/src/trains.js` içindeki `SPECS`.

## Kendi GreenCity modelini ekleme
`greencity.fbx` veya `greencity.glb` dosyasını (tek vagon) repo köküne (zip ile derliyorsan zip'in yanına) ya da `web/models/` içine koy. Derleme otomatik gömer, oyunda GreenCity trenlerin dışı bu model olur. 10 MB altı önerilir.


## GreenCity modeli (iç + dış)
`web/models/greencity.glb` varsa derleme sırasında otomatik hazırlanır (KTX2 dokular JPEG'e çevrilir, gövde sadeleştirilir, meshopt ile sıkıştırılır) ve oyuna gömülür. Kapılar modelden otomatik bulunur, oturaklar ve yürünebilir zemin modelin içinden çıkarılır.
