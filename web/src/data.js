// Bursaray M2 hattı: Uludağ Üniversitesi -> Kestel (32 istasyon, batıdan doğuya)
// gap: önceki istasyona yaklaşık mesafe (km). ug: yer altı / kapalı kesim. lm: çevredeki simge yapı.
export const STATIONS = [
  { n: 'Uludağ Üniversitesi', ilce: 'Nilüfer', gap: 0, lm: 'campus', info: 'Hattın batı terminali. Uludağ Üniversitesi Görükle Kampüsü ve depo hattı yakınında.' },
  { n: 'Batıkent / 19 Mayıs', ilce: 'Nilüfer', gap: 0.8, lm: 'blocks', info: 'Batıkent ve 19 Mayıs mahalleleri; yoğun konut bölgesi.' },
  { n: 'Yüzüncüyıl', ilce: 'Nilüfer', gap: 0.9, ug: true, lm: 'blocks', info: 'Yer altı istasyonu.' },
  { n: 'Özlüce / 29 Ekim', ilce: 'Nilüfer', gap: 1.0, lm: 'training', info: 'Bursaspor İbrahim Yazıcı Tesisleri yakınında.' },
  { n: 'Ertuğrul / Dörtçelik Çocuk Hastanesi', short: 'Ertuğrul', ilce: 'Nilüfer', gap: 0.9, lm: 'hospital', info: 'Dörtçelik Çocuk Hastalıkları Hastanesi yanında.' },
  { n: 'Altınşehir', ilce: 'Nilüfer', gap: 0.9, lm: 'blocks', info: 'Nilüfer\'in yeni konut bölgesi.' },
  { n: 'Küçük Sanayi', ilce: 'Nilüfer', gap: 0.9, lm: 'industry', info: 'Küçük Sanayi Sitesi.' },
  { n: 'Ataevler / 23 Nisan', ilce: 'Nilüfer', gap: 0.9, lm: 'blocks', info: 'Ataevler ve 23 Nisan mahalleleri.' },
  { n: 'Beşevler / Barış', ilce: 'Nilüfer', gap: 0.8, lm: 'blocks', info: 'Beşevler ve Barış mahalleleri.' },
  { n: 'Fatih Sultan Mehmet', short: 'F. S. Mehmet', ilce: 'Nilüfer', gap: 0.9, lm: 'blocks', info: 'Fatih Sultan Mehmet Mahallesi.' },
  { n: 'Nilüfer', ilce: 'Nilüfer', gap: 0.9, lm: 'mall', info: 'Nilüfer merkezi ve alışveriş merkezleri.' },
  { n: 'Odunluk', ilce: 'Nilüfer', gap: 0.9, ug: true, lm: 'mall', info: '2021\'de açılan, depo yanındaki istasyon.' },
  { n: 'Bursaspor / Acemler', short: 'Acemler', ilce: 'Osmangazi', gap: 0.9, ug: true, lm: 'stadium', info: 'Yer altı. M1 ile aktarma merkezi, stadyum yakınında.' },
  { n: 'Paşaçiftliği', ilce: 'Osmangazi', gap: 0.9, lm: 'blocks', info: 'Paşaçiftliği Mahallesi.' },
  { n: 'Sırameşeler / Kükürtlü', short: 'Sırameşeler', ilce: 'Osmangazi', gap: 0.8, lm: 'blocks', info: 'Sırameşeler ve Kükürtlü.' },
  { n: 'Kültürpark', ilce: 'Osmangazi', gap: 0.9, lm: 'park', info: 'Kültürpark ve fuar alanı.' },
  { n: 'Merinos', ilce: 'Osmangazi', gap: 0.9, ug: true, lm: 'factory', info: 'Merinos Atatürk Kongre ve Kültür Merkezi, eski yünlü fabrikası.' },
  { n: 'Osmangazi', ilce: 'Osmangazi', gap: 0.7, ug: true, lm: 'plaza', info: 'Şehir merkezi, Heykel ve Atatürk Caddesi.' },
  { n: 'Şehreküstü / Ulucami', short: 'Şehreküstü', ilce: 'Osmangazi', gap: 0.9, ug: true, lm: 'mosque', info: 'Yer altı. Ulucami, Kapalı Çarşı ve tarihi çarşı bölgesi.' },
  { n: 'Demirtaşpaşa', ilce: 'Yıldırım', gap: 0.8, ug: true, lm: 'blocks', info: 'Demirtaşpaşa Mahallesi.' },
  { n: 'Gökdere', ilce: 'Yıldırım', gap: 0.9, lm: 'bridge', info: 'Gökdere deresi üzerinde.' },
  { n: 'Yıldırım / Davutdede', short: 'Davutdede', ilce: 'Yıldırım', gap: 0.9, lm: 'blocks', info: 'Yıldırım Belediyesi bölgesi.' },
  { n: 'Duaçınarı', ilce: 'Yıldırım', gap: 0.9, lm: 'blocks', info: 'Duaçınarı Mahallesi.' },
  { n: '152 Evler', ilce: 'Yıldırım', gap: 0.9, lm: 'blocks', info: '152 Evler Mahallesi.' },
  { n: 'Arabayatağı / Yavuz Selim', short: 'Arabayatağı', ilce: 'Yıldırım', gap: 0.9, lm: 'blocks', info: 'M1 ile ikinci aktarma noktası.' },
  { n: 'Mimar Sinan / BTÜ', short: 'BTÜ', ilce: 'Yıldırım', gap: 1.1, lm: 'campus', info: 'Bursa Teknik Üniversitesi, Mimar Sinan Kampüsü.' },
  { n: 'Hacivat / Esenler', short: 'Hacivat', ilce: 'Yıldırım', gap: 1.1, lm: 'blocks', info: 'Hacivat ve Esenler.' },
  { n: 'Şirinevler / Yiğitler', short: 'Şirinevler', ilce: 'Yıldırım', gap: 1.1, lm: 'blocks', info: 'Şirinevler ve Yiğitler.' },
  { n: 'Otosansit', ilce: 'Yıldırım', gap: 1.1, lm: 'industry', info: 'Oto Sanayi Sitesi.' },
  { n: 'Cumalıkızık / Değirmenönü', short: 'Cumalıkızık', ilce: 'Yıldırım', gap: 1.1, lm: 'village', info: 'UNESCO Dünya Mirası Cumalıkızık köyüne yakın.' },
  { n: 'Gürsu', ilce: 'Gürsu', gap: 1.0, lm: 'blocks', info: 'Gürsu ilçesi.' },
  { n: 'Kestel', ilce: 'Kestel', gap: 1.0, lm: 'terminal', info: 'Hattın doğu terminali, BURULAŞ otobüs peronları.' },
];

export const TRAIN_INFO = {
  b80: {
    name: 'Siemens B80',
    maker: 'Siemens',
    desc: 'Hattın ilk nesil aracı: yüksek tabanlı, 48 araçlık filo. Köşeli ön yüz.',
    mult: 1.0,
  },
  flexity: {
    name: 'Bombardier Flexity Swift',
    maker: 'Bombardier',
    desc: 'Orta nesil, alçak profilli modern araç; 30 araçlık filo. Yuvarlak ön yüz.',
    mult: 1.25,
  },
  grencity: {
    name: 'Durmazlar GrenCity',
    maker: 'Durmazlar',
    desc: 'Yerli üretim, 60 araçlık en yeni filo. Keskin kamalı ön yüz.',
    mult: 1.5,
  },
};

export const LEVEL_MAX = 5;
export const baseCost = (i) => Math.round(60 * Math.pow(1.45, i - 1)); // i>=1
export const stationIncome = (i, lvl) => 2.4 * Math.pow(1.32, i) * (1 + 0.75 * lvl); // puan/sn
export const upgradeCost = (i, lvl) => Math.round(Math.max(40, baseCost(Math.max(i, 1)) * 0.5) * Math.pow(2.0, lvl));

export function fmt(n) {
  if (n < 1000) return Math.floor(n).toString();
  const u = ['K', 'M', 'B', 'T'];
  let k = -1;
  while (n >= 1000 && k < u.length - 1) { n /= 1000; k++; }
  return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : n.toFixed(0)) + u[k];
}
