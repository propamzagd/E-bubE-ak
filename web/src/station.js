import * as THREE from 'three';
import { STATIONS } from './data.js';
import { Parts, box, cyl } from './trains.js';

// İstasyon yerel koordinatları: x = hat yönü (Kestel'e doğru +), z = hattın sağı (+), y yukarı.
export const ST = {
  PLAT_Y: 0.92, PLAT_HX: 60, PLAT_HZ: 3.1,
  BR_Y: 5.9, HALL_Z0: 22.5, HALL_Z1: 31.5, STAIR_Z1: 13.5,
  TRACK_BLOCK: 9.5,
  ROAD0: 38, ROAD1: 48,
  GATE_Z: 27, GATE_X: [-4, -2.4, -0.8, 0.8], EXIT_X: 2.5,
};

const M = {};
function mats() {
  if (M.conc) return M;
  const L = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
  Object.assign(M, {
    conc: L(0xcdd0d3), concD: L(0x7d8085), yellow: L(0xf2c200), tact: L(0xd9a900),
    steel: new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.5, metalness: 0.5 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2a9d8f, roughness: 0.4, transparent: true, opacity: 0.85 }),
    green: new THREE.MeshStandardMaterial({ color: 0x12a050, roughness: 0.5 }),
    wall: L(0xf8f9f6), glass: new THREE.MeshPhongMaterial({ color: 0xe6f0f4, transparent: true, opacity: 0.18, shininess: 90, side: THREE.DoubleSide }),
    glassD: new THREE.MeshPhongMaterial({ color: 0x20303c, shininess: 90 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff1c9 }),
    lampOff: new THREE.MeshBasicMaterial({ color: 0x555555 }),
    bench: L(0xe8731c), kiosk: L(0x1d5fa5), steelL: new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.35, metalness: 0.7 }),
    asphalt: L(0x3d3f43), side: L(0x9a968e), line: L(0xf0f0f0), dark: L(0x16181b), red: L(0xc8202f), guard: L(0x1c2a44),
    skin: L(0xe0b894),
  });
  return M;
}
export const stationMats = mats;

function textTex(lines, w, h, bg) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.font = l.font; g.fillStyle = l.color; g.fillText(l.t, w / 2, (h / (lines.length + 1)) * (i + 1)); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData = { canvas: c };
  return t;
}

// Yerel çarpışma/zemin verisi (tüm istasyonlarda aynı)
export function makeColliders() {
  const walls = []; // {x0,x1,z0,z1,y0,y1}
  const W = (x0, x1, z0, z1, y0 = 0, y1 = 9) => walls.push({ x0, x1, z0, z1, y0, y1 });
  for (const sg of [1, -1]) {
    const a = (z0, z1) => (sg > 0 ? [z0, z1] : [-z1, -z0]);
    let z;
    // hol: yan duvarlar
    z = a(ST.HALL_Z0, ST.HALL_Z1); W(-7.2, -7, z[0], z[1], 0, 5); W(7, 7.2, z[0], z[1], 0, 5);
    // sokak duvarı (kapı x∈[-2.2,2.2])
    z = a(ST.HALL_Z1, ST.HALL_Z1 + 0.2); W(-7.2, -2.2, z[0], z[1], 0, 5); W(2.2, 7.2, z[0], z[1], 0, 5);
    // hat tarafı duvarı (merdiven açıklığı x∈[-1.6,1.6])
    z = a(ST.HALL_Z0 - 0.2, ST.HALL_Z0); W(-7.2, -1.75, z[0], z[1], 0, 5); W(1.75, 7.2, z[0], z[1], 0, 5);
    // turnike gövdeleri
    for (const x of [-4.8, -3.2, -1.6, 0, 1.6, 3.4]) { z = a(ST.GATE_Z - 0.6, ST.GATE_Z + 0.6); W(x - 0.15, x + 0.15, z[0], z[1], 0, 1.3); }
    // turnike arkasında kalan alan (sağ taraf kapalı)
    z = a(ST.GATE_Z - 0.6, ST.GATE_Z + 0.6); W(3.55, 7, z[0], z[1], 0, 1.3);
    z = a(ST.GATE_Z - 0.6, ST.GATE_Z + 0.6); W(-7, -4.95, z[0], z[1], 0, 1.3);
    // dolum makineleri
    z = a(28.4, 30.2); W(5.7, 7, z[0], z[1], 0, 2); W(-7, -5.7, z[0], z[1], 0, 2);
    // güvenlik masası
    z = a(24, 25.2); W(5.2, 7, z[0], z[1], 0, 1.2);
    // merdiven yan duvarları
    z = a(ST.STAIR_Z1, ST.HALL_Z0); W(-1.8, -1.6, z[0], z[1], 0, 9); W(1.6, 1.8, z[0], z[1], 0, 9);
    // köprü yan duvarları
  }
  for (const [z0, z1] of [[-ST.STAIR_Z1, -1.35], [1.35, ST.STAIR_Z1]]) { W(-1.8, -1.6, z0, z1, 4, 9.5); W(1.6, 1.8, z0, z1, 4, 9.5); }
  // peron merdiveni yan duvarları (z=±1.4)
  for (const [a0, a1] of [[-11.6, -1.65], [1.65, 11.6]]) { W(a0, a1, 1.35, 1.5, 0, 9); W(a0, a1, -1.5, -1.35, 0, 9); }
  // köprü uç duvarı kapalı: x=±1.8 boyunca z aralığı dışında zaten yok
  // peron kenarı (ray tarafı)
  W(-62, 62, 3.1, 3.4, 0, 3); W(-62, 62, -3.4, -3.1, 0, 3);
  // peron uç kapıları
  W(60, 61, -3.2, 3.2, 0, 3); W(-61, -60, -3.2, 3.2, 0, 3);
  // hat bariyeri (zemin seviyesinde)
  W(-200, 200, ST.TRACK_BLOCK, ST.TRACK_BLOCK + 0.3, 0, 1.8); W(-200, 200, -ST.TRACK_BLOCK - 0.3, -ST.TRACK_BLOCK, 0, 1.8);
  return walls;
}

// y zemini: verilen noktadaki yüzeyler (prevY'den en fazla 0.6 yukarıda olanların en yükseği)
export function floorAt(x, z, prevY) {
  let best = -99;
  const test = (y) => { if (y <= prevY + 0.62 && y > best) best = y; };
  // zemin
  const az = Math.abs(z);
  if (az >= ST.TRACK_BLOCK) {
    const inStairFoot = Math.abs(x) < 1.7 && az >= ST.STAIR_Z1 && az <= ST.HALL_Z0;
    if (!inStairFoot) test(0);
  }
  // peron
  if (Math.abs(x) <= ST.PLAT_HX && az <= ST.PLAT_HZ) test(ST.PLAT_Y);
  // köprü
  if (Math.abs(x) <= 1.6 && az <= ST.STAIR_Z1) test(ST.BR_Y);
  // hol çıkış merdivenleri
  if (Math.abs(x) <= 1.6 && az >= ST.STAIR_Z1 && az <= ST.HALL_Z0) test(ST.BR_Y * (ST.HALL_Z0 - az) / (ST.HALL_Z0 - ST.STAIR_Z1));
  // peron merdivenleri
  if (az <= 1.2 && Math.abs(x) >= 1.6 && Math.abs(x) <= 11.6) test(ST.BR_Y - (ST.BR_Y - ST.PLAT_Y) * (Math.abs(x) - 1.6) / 10);
  return best < -50 ? null : best;
}

// ---------- görsel ----------
export function buildStationVisual(scene, line, i, world) {
  const Mt = mats();
  const st = STATIONS[i];
  const g = new THREE.Group();
  const P = new THREE.Vector3(), T = new THREE.Vector3();
  line.frame(line.stationS[i], P, T);
  g.position.copy(P);
  g.rotation.y = Math.atan2(-T.z, T.x);
  const S = new Parts();
  const dyn = { gates: [], leds: [] };
  const sgns = [1, -1];

  // peron
  S.add(box(120, 0.92, 6.2), Mt.conc, 0, 0.46, 0);
  for (const z of [-2.8, 2.8]) {
    S.add(box(120, 0.03, 0.6), Mt.tact, 0, 0.935, z);
    S.add(box(120, 0.031, 0.1), Mt.yellow, 0, 0.936, z * 0.93);
  }
  // sürekli kenar ve zemin deseni
  for (let x = -55; x <= 55; x += 10) S.add(box(0.2, 0.02, 4.6), Mt.concD, x, 0.93, 0);
  // saçak
  S.add(box(104, 0.22, 6.9), Mt.roof, 0, 4.7, 0);
  S.add(box(104, 0.3, 0.2), Mt.green, 0, 4.85, 3.5);
  S.add(box(104, 0.3, 0.2), Mt.green, 0, 4.85, -3.5);
  for (let x = -48; x <= 48; x += 8) for (const z of [-2.2, 2.2]) S.add(cyl(0.12, 3.8, 8), Mt.steel, x, 2.8, z);
  // lamba
  for (let x = -48; x <= 48; x += 6) S.add(box(1.4, 0.06, 0.4), Mt.lamp, x, 4.55, 0);
  // bank
  for (const x of [-35, -20, 20, 35, 48, -48]) for (const z of [-1.3, 1.3]) S.add(box(2.4, 0.5, 0.5), Mt.bench, x, 1.2, z);
  // çöp kutusu, acil durum telefonu
  for (const x of [-26, 26]) { S.add(box(0.5, 0.9, 0.5), Mt.dark, x, 1.4, 0); S.add(box(0.4, 0.6, 0.15), Mt.red, x + 3, 1.7, 2.6); }
  // peron uç rampa ve kapılar
  for (const sx of [-1, 1]) S.add(box(1, 1.2, 6.2), Mt.steel, sx * 60.5, 1.5, 0);

  // köprü + merdivenler
  const bw = 3.4;
  S.add(box(bw, 0.3, 27), Mt.conc, 0, ST.BR_Y - 0.15, 0);
  S.add(box(bw + 0.2, 0.25, 27.2), Mt.green, 0, ST.BR_Y + 3.0, 0);
  for (const sx of [-1, 1]) {
    for (const zc of [-7.45, 7.45]) S.add(box(0.1, 1.1, 12.1), Mt.wall, sx * 1.7, ST.BR_Y + 0.55, zc);
    for (const zc of [-7.45, 7.45]) S.add(box(0.1, 1.5, 12.1), Mt.glass, sx * 1.7, ST.BR_Y + 1.85, zc);
  }
  for (const z of [-12, 0, 12]) for (const sx of [-1, 1]) S.add(box(0.4, ST.BR_Y, 0.4), Mt.steel, sx * 1.6, ST.BR_Y / 2, z);
  for (const sx of [-1, 1]) {
    // peron merdivenleri (eğimli)
    const len = 10, rise = ST.BR_Y - ST.PLAT_Y;
    const ang = Math.atan2(rise, len);
    const ramp = box(Math.hypot(len, rise), 0.25, 2.4);
    S.add(ramp, Mt.concD, sx * (1.6 + len / 2), (ST.BR_Y + ST.PLAT_Y) / 2 - 0.12, 0, 0, 0);
    const last = S.map.get(Mt.concD);
    const gg = last.pop();
    gg.applyMatrix4(new THREE.Matrix4().makeTranslation(-sx * (1.6 + len / 2), -((ST.BR_Y + ST.PLAT_Y) / 2 - 0.12), 0));
    gg.applyMatrix4(new THREE.Matrix4().makeRotationZ(sx > 0 ? -ang : ang));
    gg.applyMatrix4(new THREE.Matrix4().makeTranslation(sx * (1.6 + len / 2), (ST.BR_Y + ST.PLAT_Y) / 2 - 0.12, 0));
    last.push(gg);
    for (const z of [-1.3, 1.3]) {
      const rl = box(Math.hypot(len, rise), 1.0, 0.08);
      S.add(rl, Mt.glass, 0, 0, 0);
      const l2 = S.map.get(Mt.glass);
      const g3 = l2.pop();
      g3.applyMatrix4(new THREE.Matrix4().makeRotationZ(sx > 0 ? -ang : ang));
      g3.applyMatrix4(new THREE.Matrix4().makeTranslation(sx * (1.6 + len / 2), (ST.BR_Y + ST.PLAT_Y) / 2 + 0.55, z));
      l2.push(g3);
    }
    // merdiven sahanlığı kolonları
    S.add(box(0.4, 3, 0.4), Mt.steel, sx * 11.4, 1.5, 1.3);
    S.add(box(0.4, 3, 0.4), Mt.steel, sx * 11.4, 1.5, -1.3);
  }
  // sarı kenar çizgili çatı yok: peron üstü kaplama zaten var
  // girişler (iki taraf)
  for (const sg of sgns) {
    const zc = sg * (ST.HALL_Z0 + ST.HALL_Z1) / 2;
    const zr = sg * ST.HALL_Z0, zs = sg * ST.HALL_Z1;
    // zemin ve çatı
    S.add(box(14.4, 0.1, 9), Mt.conc, 0, 0.05, zc);
    S.add(box(14.8, 0.4, 9.8), Mt.green, 0, 4.9, zc);
    // duvarlar
    S.add(box(0.2, 4.8, 9), Mt.wall, -7.1, 2.4, zc);
    S.add(box(0.2, 4.8, 9), Mt.wall, 7.1, 2.4, zc);
    S.add(box(5.0, 4.8, 0.2), Mt.wall, -4.7, 2.4, zs); S.add(box(5.0, 4.8, 0.2), Mt.wall, 4.7, 2.4, zs);
    S.add(box(4.4, 0.8, 0.2), Mt.wall, 0, 4.4, zs);
    S.add(box(4.4, 2.2, 0.06), Mt.glass, 0, 1.1, zs * 1.0);
    S.add(box(5.5, 4.8, 0.2), Mt.wall, -4.45, 2.4, zr); S.add(box(5.5, 4.8, 0.2), Mt.wall, 4.45, 2.4, zr);
    S.add(box(3.2, 1.6, 0.2), Mt.wall, 0, 4.0, zr);
    // turnikeler
    for (const x of [-4.8, -3.2, -1.6, 0, 1.6, 3.4]) {
      S.add(box(0.3, 1.0, 1.2), Mt.steelL, x, 0.55, sg * ST.GATE_Z);
      S.add(box(0.28, 0.12, 0.4), Mt.dark, x, 1.08, sg * (ST.GATE_Z - 0.2));
    }
    S.add(box(3.4, 0.05, 1.4), Mt.red, 2.5, 0.12, sg * ST.GATE_Z); // çıkış şeridi
    // dolum makineleri
    for (const x of [-6.4, 6.4]) { S.add(box(0.8, 2.0, 1.6), Mt.kiosk, x, 1.0, sg * 29.3); S.add(box(0.04, 0.5, 0.7), Mt.glassD, x - Math.sign(x) * 0.42, 1.4, sg * 29.3); }
    // güvenlik masası
    S.add(box(1.8, 1.0, 1.2), Mt.bench, 6.1, 0.5, sg * 24.6);
    // sütunlar
    for (const x of [-6.8, 6.8]) S.add(box(0.3, 4.8, 0.3), Mt.steel, x, 2.4, sg * ST.HALL_Z1 + 0.2);
    // merdiven yapısı (kapalı koridor)
    const sh = ST.BR_Y;
    const sloped = (w, h, d, ox, oy, oz) => {
      const gtmp = box(w, h, d);
      return gtmp;
    };
    const run = ST.HALL_Z0 - ST.STAIR_Z1, ang = Math.atan2(sh, run);
    const addSlope = (geo, mat, x, y, zlocalCenter) => {
      S.add(geo, mat, 0, 0, 0);
      const arr = S.map.get(mat);
      const gm = arr.pop();
      gm.applyMatrix4(new THREE.Matrix4().makeRotationX(sg > 0 ? ang : -ang));
      gm.applyMatrix4(new THREE.Matrix4().makeTranslation(x, y, zlocalCenter));
      arr.push(gm);
    };
    const mid = sg * (ST.STAIR_Z1 + ST.HALL_Z0) / 2;
    addSlope(box(3.4, 0.25, Math.hypot(run, sh)), Mt.concD, 0, sh / 2 - 0.12, mid);
    addSlope(box(3.4, 0.2, Math.hypot(run, sh)), Mt.green, 0, sh / 2 + 3.0, mid);
    for (const sx of [-1, 1]) {
      addSlope(box(0.1, 1.1, Math.hypot(run, sh)), Mt.wall, sx * 1.7, sh / 2 + 0.55, mid);
      addSlope(box(0.1, 1.5, Math.hypot(run, sh)), Mt.glass, sx * 1.7, sh / 2 + 1.85, mid);
    }
    // sokak yüzü tabelası dayanak
    S.add(box(8, 1.1, 0.25), Mt.green, 0, 5.6, zs);
    // yol
    S.add(box(300, 0.04, 10), Mt.asphalt, 0, 0.02, sg * (ST.ROAD0 + 5));
    for (let x = -140; x <= 140; x += 12) S.add(box(5, 0.05, 0.18), Mt.line, x, 0.045, sg * (ST.ROAD0 + 5));
    S.add(box(300, 0.05, 4.5), Mt.side, 0, 0.025, sg * (ST.HALL_Z1 + 2.2)); // kaldırım
    S.add(box(60, 0.05, 6), Mt.side, 0, 0.03, sg * (ST.HALL_Z1 + 9));
    // sokak lambaları
    for (let x = -120; x <= 120; x += 24) { S.add(cyl(0.1, 8, 6), Mt.steel, x, 4, sg * (ST.ROAD0 - 1.2)); S.add(box(0.9, 0.12, 0.35), Mt.lamp, x, 8, sg * (ST.ROAD0 - 1.6)); }
  }

  S.build(g, true);

  // isim tabelaları
  const nm = st.n.length > 26 ? (st.short || st.n) : st.n;
  const nameTex = textTex([{ t: nm, font: 'bold 78px sans-serif', color: '#ffffff' }, { t: st.ilce.toLocaleUpperCase('tr') + ' • BURSARAY', font: '40px sans-serif', color: '#bfe3ff' }], 1024, 256, '#0e5a3a');
  const nameMat = new THREE.MeshBasicMaterial({ map: nameTex });
  for (const sg of sgns) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 2.2), nameMat);
    sign.position.set(0, 5.7, sg * (ST.HALL_Z1 + 0.15)); if (sg < 0) sign.rotation.y = Math.PI; sign.position.y = 6.0;
    sign.scale.set(0.9, 0.5, 1); sign.position.y = 5.7;
    g.add(sign);
  }
  for (const x of [-18, 18, -45, 45]) for (const sg of sgns) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), nameMat);
    p.position.set(x, 3.4, sg * 3.62); if (sg < 0) p.rotation.y = Math.PI;
    g.add(p);
  }
  // asılı bilgi panoları (iki yüzlü, yaklaşan tren ekranı)
  const boardTex = textTex([], 768, 384, '#06151f');
  const boardMat = new THREE.MeshBasicMaterial({ map: boardTex });
  const boards = [];
  for (const x of [-30, -8, 8, 30]) {
    const pole = new THREE.Mesh(box(0.08, 1.1, 0.08), Mt.steel); pole.position.set(x, 4.1, 0); g.add(pole);
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), boardMat);
      b.position.set(x + sx * 0.06, 3.1, 0); b.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(b); boards.push(b);
    }
  }
  // turnike yaprakları ve LED'ler
  for (const sg of sgns) {
    for (const x of ST.GATE_X) {
      const flap = new THREE.Mesh(box(1.25, 0.95, 0.05), Mt.glass);
      flap.position.set(x, 0.6, sg * ST.GATE_Z);
      g.add(flap);
      const ledM = new THREE.MeshBasicMaterial({ color: 0x20d060 });
      const led = new THREE.Mesh(box(0.2, 0.05, 0.2), ledM);
      led.position.set(x - 0.0, 1.16, sg * (ST.GATE_Z - 0.2));
      g.add(led);
      dyn.gates.push({ sg, x, flap, ledM });
    }
  }
  // ekran (hol girişinde Bursakart yazısı)
  scene.add(g);
  g.userData.dyn = dyn;
  return { group: g, boards, boardTex, dyn, nameTex, index: i, boardRows: '' };
}

export function drawBoard(tex, stationName, rows, clock, closed) {
  const c = tex.userData.canvas, g = c.getContext('2d');
  g.fillStyle = '#06151f'; g.fillRect(0, 0, 768, 384);
  g.fillStyle = '#1f8a4c'; g.fillRect(0, 0, 768, 64);
  g.fillStyle = '#fff'; g.font = 'bold 36px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
  let n = stationName; if (n.length > 22) n = n.slice(0, 21) + '…';
  g.fillText(n, 18, 34);
  g.textAlign = 'right'; g.font = 'bold 36px monospace'; g.fillText(clock, 750, 34);
  g.textBaseline = 'middle';
  if (closed) {
    g.textAlign = 'center'; g.fillStyle = '#ffb02e'; g.font = 'bold 40px sans-serif';
    g.fillText('SEFERLER SONA ERDİ', 384, 190);
    g.font = '30px sans-serif'; g.fillStyle = '#fff'; g.fillText('İlk sefer 05:47', 384, 250);
  } else {
    rows.forEach((r, k) => {
      const y = 112 + k * 105;
      g.fillStyle = r.col; g.fillRect(14, y - 38, 10, 76);
      g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif';
      g.fillText(r.dir, 38, y - 12);
      g.fillStyle = '#9fb4c2'; g.font = '24px sans-serif';
      g.fillText(r.sub, 38, y + 22);
      g.textAlign = 'right'; g.fillStyle = '#ffd24a'; g.font = 'bold 64px monospace';
      g.fillText(r.t, 740, y);
    });
  }
  tex.needsUpdate = true;
}
