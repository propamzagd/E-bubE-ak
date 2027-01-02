// Her istasyonun mahallesi: cadde cepheleri, dükkanlar, tabelalar, cami, pazar, otobüs durağı, ağaçlar.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STATIONS } from './data.js';
import { rng } from './world.js';

const V = THREE.Vector3;
const TILE = 3.4, FLOOR_H = 3.1;
const allMats = []; // gece için

// ---------- cephe dokuları ----------
const texCache = {};
function facadeTex(kind) {
  if (texCache[kind]) return texCache[kind];
  const mk = (lit) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const r = rng(kind.length * 31 + 5);
    const wall = { apt: '#f1ece0', brick: '#d8957c', modern: '#dfe6ea', old: '#efe4cc', pastel: '#f6efe3' }[kind];
    g.fillStyle = lit ? '#000' : wall; g.fillRect(0, 0, 128, 128);
    const on = r() > 0.4;
    const glass = lit ? (on ? '#ffd88c' : '#000') : '#5f84a3';
    if (kind === 'modern') {
      g.fillStyle = lit ? (on ? '#ffe3a8' : '#000') : '#6f93b3'; g.fillRect(0, 26, 128, 74);
      if (!lit) { g.fillStyle = '#e9eef0'; g.fillRect(62, 26, 4, 74); g.fillRect(0, 60, 128, 3); }
    } else if (kind === 'old') {
      if (!lit) { g.fillStyle = '#7b5232'; g.fillRect(30, 30, 14, 62); g.fillRect(84, 30, 14, 62); }
      g.fillStyle = glass; g.fillRect(46, 34, 36, 54);
      if (!lit) { g.fillStyle = '#fff'; g.fillRect(63, 34, 2, 54); g.fillStyle = '#6b4a30'; g.fillRect(24, 100, 80, 6); }
    } else {
      if (!lit) { g.fillStyle = '#fbfbf8'; g.fillRect(30, 24, 68, 78); }
      g.fillStyle = glass; g.fillRect(34, 28, 60, 70);
      if (!lit) {
        g.fillStyle = '#fbfbf8'; g.fillRect(62, 28, 4, 70);
        const bc = ['#6a7a86', '#8b5a4a', '#4d6b57', '#7a6a8f'][Math.floor(r() * 4)];
        g.fillStyle = bc; g.fillRect(6, 108, 116, 20);
        g.fillStyle = 'rgba(255,255,255,.55)'; for (let x = 10; x < 122; x += 9) g.fillRect(x, 110, 2, 16);
      }
    }
    if (!lit) { g.fillStyle = wall; g.fillRect(0, 0, 4, 4); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  return (texCache[kind] = { day: mk(false), lit: mk(true) });
}
const fmatCache = {};
function facadeMat(kind, tint) {
  const k = kind + tint;
  if (fmatCache[k]) return fmatCache[k];
  const t = facadeTex(kind);
  const m = new THREE.MeshLambertMaterial({ map: t.day, emissiveMap: t.lit, emissive: 0xffffff, emissiveIntensity: 0, color: tint });
  m.userData.night = 0.85; allMats.push(m);
  return (fmatCache[k] = m);
}
const plainCache = {};
function plain(c, night = 0) {
  const k = c + ':' + night;
  if (plainCache[k]) return plainCache[k];
  const m = new THREE.MeshLambertMaterial({ color: c, emissive: night ? 0xffd9a0 : 0x000000, emissiveIntensity: 0 });
  if (night) { m.userData.night = night; allMats.push(m); }
  return (plainCache[k] = m);
}
const signCache = {};
function signMat(text, bg) {
  const k = text + bg;
  if (signCache[k]) return signCache[k];
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = '#ffffffcc'; g.lineWidth = 3; g.strokeRect(3, 3, 250, 58);
  g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let s = text, fs = 30; g.font = `bold ${fs}px sans-serif`;
  while (g.measureText(s).width > 236 && fs > 14) { fs -= 2; g.font = `bold ${fs}px sans-serif`; }
  g.fillText(s, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.1 });
  m.userData.night = 0.9; m.userData.base = 0.1; allMats.push(m);
  return (signCache[k] = m);
}

// ---------- geometri ----------
function ni(g) { return g.index ? g.toNonIndexed() : g; }
function facadeBox(w, h, d, floors) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    if (f < 2) uv.setXY(i, uv.getX(i) * (d / TILE), uv.getY(i) * floors);
    else if (f < 4) uv.setXY(i, 0.02, 0.02);
    else uv.setXY(i, uv.getX(i) * (w / TILE), uv.getY(i) * floors);
  }
  g.translate(0, h / 2, 0);
  return g;
}
function hipRoof(w, d, h) { const g = new THREE.ConeGeometry(0.7071, 1, 4); g.rotateY(Math.PI / 4); g.scale(w * 1.04, h, d * 1.04); g.translate(0, h / 2, 0); return g; }

const SHOPS_CITY = ['ECZANE', 'İSKENDER KEBAP', 'KESTANE ŞEKERİ', 'İPEK ÇARŞISI', 'PİDE SALONU', 'KUYUMCU', 'KAFE', 'FIRIN', 'KASAP', 'KUAFÖR', 'ÇAY OCAĞI', 'SİMİT SARAYI', 'TEKEL', 'GİYİM', 'KIRTASİYE', 'MARKET'];
const SHOPS_CAMPUS = ['KAMPÜS KAFE', 'KIRTASİYE', 'FOTOKOPİ', 'ÖĞRENCİ YURDU', 'DÖNER', 'KİTABEVİ', 'COPY CENTER', 'PİDE'];
const SHOPS_IND = ['OTO TAMİR', 'KAYNAK', 'MOBİLYA', 'YEDEK PARÇA', 'LASTİK', 'BOYA', 'HIRDAVAT', 'OTO YIKAMA'];
const SHOPS_VILL = ['KÖY KAHVESİ', 'KIZIK KAHVALTI', 'HEDİYELİK EŞYA', 'KÖY EKMEĞİ', 'ÇINAR CAFE', 'EL SANATLARI'];
const SIGN_BG = ['#b3261e', '#1f5fa5', '#2a7d4f', '#7a3e9d', '#c76a00', '#005f73', '#444b53'];
const TINTS = [0xffffff, 0xf3e3c3, 0xe9c9a8, 0xd6e0e6, 0xf0d6d0, 0xd9e8cf, 0xfaf0d8, 0xe6d3b8];
const AWN = [0xc62828, 0x1565c0, 0x2e7d32, 0xef6c00, 0x6a1b9a, 0xf9a825];

const THEME = {
  campus: { f: [3, 6], kinds: ['modern', 'modern', 'apt'], shops: SHOPS_CAMPUS, rw: 1 },
  blocks: { f: [5, 9], kinds: ['apt', 'apt', 'brick', 'pastel', 'modern'], shops: SHOPS_CITY, rw: 1 },
  hospital: { f: [4, 7], kinds: ['apt', 'modern'], shops: ['ECZANE', 'OPTİK', 'KAFE', 'ÇİÇEKÇİ', 'MARKET'], rw: 1 },
  industry: { f: [1, 3], kinds: ['brick', 'modern'], shops: SHOPS_IND, rw: 2.2 },
  mall: { f: [3, 6], kinds: ['modern', 'apt'], shops: SHOPS_CITY, rw: 1.6 },
  training: { f: [3, 6], kinds: ['apt', 'pastel'], shops: SHOPS_CITY, rw: 1 },
  stadium: { f: [5, 8], kinds: ['apt', 'brick'], shops: ['BURSASPOR STORE', 'KAFE', 'SPOR GİYİM', 'KEBAPÇI', 'BÜFE'], rw: 1 },
  park: { f: [4, 7], kinds: ['apt', 'pastel'], shops: ['KAFE', 'DONDURMA', 'ÇAY BAHÇESİ', 'MISIR', 'SİMİT'], rw: 1, sparse: 0.45 },
  factory: { f: [5, 9], kinds: ['brick', 'apt', 'old'], shops: SHOPS_CITY, rw: 1 },
  plaza: { f: [6, 10], kinds: ['modern', 'brick', 'apt', 'old'], shops: SHOPS_CITY, rw: 1 },
  mosque: { f: [3, 6], kinds: ['old', 'brick', 'apt'], shops: ['İPEK ÇARŞISI', 'KESTANE ŞEKERİ', 'KUYUMCU', 'İSKENDER KEBAP', 'HAN', 'BAHARATÇI'], rw: 1 },
  bridge: { f: [4, 8], kinds: ['apt', 'brick'], shops: SHOPS_CITY, rw: 1 },
  village: { f: [1, 2], kinds: ['old', 'old', 'pastel'], shops: SHOPS_VILL, rw: 0.8, pitched: true },
  terminal: { f: [2, 5], kinds: ['apt', 'pastel', 'brick'], shops: SHOPS_CITY, rw: 1, pitched: true },
};
// bazı istasyonlara özel ayar
const SPECIAL = { 29: { f: [1, 2] }, 30: { f: [2, 4], pitched: true }, 31: { f: [2, 5], pitched: true } };

export function buildDistricts(scene, line, world) {
  const groups = [];
  const P = new V(), T = new V(), R = new V();
  const q = new THREE.Quaternion(), up = new V(0, 1, 0), one = new V(1, 1, 1), m4 = new THREE.Matrix4();
  for (let i = 0; i < STATIONS.length; i++) {
    const st = STATIONS[i];
    const th = { ...(THEME[st.lm] || THEME.blocks), ...(SPECIAL[i] || {}) };
    const r = rng(1000 + i * 17);
    const bins = new Map();
    const bin = (mat) => { let b = bins.get(mat); if (!b) { b = []; bins.set(mat, b); } return b; };
    const sS = line.stationS[i];
    const frame = (s) => { line.frame(s, P, T); R.set(-T.z, 0, T.x); return Math.atan2(T.x, T.z); };
    const put = (geo, mat, x, y, z, ry = 0) => { // dünya konumu x,z; geometri yerel
      q.setFromAxisAngle(up, ry); m4.compose(new V(x, y, z), q, one);
      const g = ni(geo.clone()); g.applyMatrix4(m4); bin(mat).push(g);
    };
    const tinyBox = (w, h, d) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); return g; };
    const palette = [TINTS[Math.floor(r() * TINTS.length)], TINTS[Math.floor(r() * TINTS.length)], TINTS[Math.floor(r() * TINTS.length)]];
    const hood = (st.short || st.n).split(' / ')[0];
    const gap = st.lm !== 'blocks' && st.lm !== 'terminal' && st.lm !== 'village' ? 48 : 0;
    const placedLocal = [];

    function building(t, side, lat, floorsMin, floorsMax, shop) {
      const ry = frame(sS + t);
      const px = P.x + R.x * side * lat, pz = P.z + R.z * side * lat;
      const wBase = (14 + r() * 8) * th.rw;
      const w = wBase, d = (11 + r() * 6) * Math.min(th.rw, 1.4);
      const fl = floorsMin + Math.floor(r() * (floorsMax - floorsMin + 1));
      const h = fl * FLOOR_H + (th.pitched ? 0 : 0.0);
      if (world.placed.some(([x, z, rr]) => Math.hypot(x - px, z - pz) < rr + Math.max(w, d) * 0.55)) return;
      world.placed.push([px, pz, Math.max(w, d) * 0.6]);
      const kind = th.kinds[Math.floor(r() * th.kinds.length)];
      const tint = kind === 'brick' ? 0xffffff : palette[Math.floor(r() * palette.length)];
      put(facadeBox(w, h, d, fl), facadeMat(kind, tint), px, 0, pz, ry);
      const fx = side > 0 ? 1 : -1; // izlenen yüz (yerel x), yola bakan
      const c = Math.cos(ry), sn = Math.sin(ry);
      // yerel -> dünya ofset (x yerel, z yerel)
      const off = (lx, lz) => [px + lx * c + lz * sn, pz - lx * sn + lz * c];
      if (th.pitched) {
        const [rx, rz] = off(0, 0);
        put(hipRoof(w, d, 2.6 + r() * 1.2), plain(0xa8482f), rx, h, rz, ry);
      } else {
        put(tinyBox(w + 0.4, 0.5, d + 0.4), plain(0xb9bcc0), px, h, pz, ry);
        if (r() < 0.5) { const [rx, rz] = off((r() - 0.5) * w * 0.4, (r() - 0.5) * d * 0.4); const cyl = new THREE.CylinderGeometry(0.9, 0.9, 1.6, 16); cyl.translate(0, 0.8, 0); put(cyl, plain(0x5d6b78), rx, h + 0.5, rz, 0); }
        if (r() < 0.4) { const [rx, rz] = off(0, 0); put(tinyBox(2.2, 1.6, 2.2), plain(0xaaaaaa), rx, h + 0.5, rz, ry); }
      }
      if (shop && fl >= 2) {
        const sw = w * 0.92, sh = 3.2;
        const [sx, sz] = off(fx * (d / 2 + 0.18), 0);
        put(tinyBox(0.35, sh, sw), plain(0x28323c, 0.75), sx, 0, sz, ry);
        const [ax, az] = off(fx * (d / 2 + 0.75), 0);
        put(tinyBox(1.5, 0.12, sw * 0.98), plain(AWN[Math.floor(r() * AWN.length)]), ax, sh + 0.05, az, ry);
        const txt = th.shops[Math.floor(r() * th.shops.length)];
        const pg = new THREE.PlaneGeometry(Math.min(sw * 0.75, 7.5), 0.95); pg.rotateY(fx > 0 ? Math.PI / 2 : -Math.PI / 2);
        const [gx, gz] = off(fx * (d / 2 + 0.38), 0);
        put(pg, signMat(txt, SIGN_BG[Math.floor(r() * SIGN_BG.length)]), gx, sh + 0.75, gz, ry);
      }
    }

    // cadde cepheleri (1. sıra), istasyon bölgesi hariç
    for (const side of [1, -1]) {
      for (let t = -220; t <= 220; t += 17 + Math.floor(r() * 4)) {
        if (Math.abs(t) < 32 && gap === 0) continue; // peron/hol çevresi boş kalsın (yol)
        if (Math.abs(t) < gap) continue;
        if (th.sparse && r() > th.sparse) continue;
        building(t, side, 60 + r() * 3, th.f[0], th.f[1], true);
      }
      // arka sıralar (yakın bölgede)
      for (const lat of [94, 128]) for (let t = -110; t <= 110; t += 21 + Math.floor(r() * 5)) {
        if (Math.abs(t) < gap) continue;
        if (th.sparse && r() > th.sparse) continue;
        building(t + (r() - 0.5) * 6, side, lat + r() * 6, th.f[0] + 1, th.f[1] + 2, false);
      }
    }

    // mahalle camisi (herkes için)
    {
      const side = r() > 0.5 ? 1 : -1, t = (r() > 0.5 ? 1 : -1) * (70 + r() * 50);
      const ry = frame(sS + t);
      const px = P.x + R.x * side * 84, pz = P.z + R.z * side * 84;
      if (!world.placed.some(([x, z, rr]) => Math.hypot(x - px, z - pz) < rr + 16)) {
        world.placed.push([px, pz, 15]);
        const stone = plain(0xe6dcc6), dome = plain(0x7f9a95), dk = plain(0x666e70);
        put(tinyBox(18, 9, 18), stone, px, 0, pz, ry);
        const dg = new THREE.SphereGeometry(6.2, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2); put(dg, dome, px, 9, pz, 0);
        const cl = new THREE.CylinderGeometry(1.0, 1.25, 32, 10); cl.translate(0, 13, 0);
        const cone = new THREE.ConeGeometry(1.4, 14, 10); cone.translate(0, 2.5, 0);
        const bal = new THREE.CylinderGeometry(1.7, 1.7, 0.4, 20); bal.translate(0, 0.2, 0);
        const c = Math.cos(ry), sn = Math.sin(ry);
        const mx = px + 11 * c, mz = pz - 11 * sn;
        put(cl, stone, mx, 0, mz, 0); put(bal, stone, mx, 19, mz, 0); put(cone, dk, mx, 26, mz, 0);
        const mx2 = px - 11 * c, mz2 = pz + 11 * sn;
        put(cl, stone, mx2, 0, mz2, 0); put(bal, stone, mx2, 19, mz2, 0); put(cone, dk, mx2, 26, mz2, 0);
        placedLocal.push([px, pz, 18]);
      }
    }

    // sokak ağaçları, otobüs durağı, mahalle tabelası, pazar yeri
    const trunk = plain(0x5b4330), leaf = plain(0x3f7d3a), leaf2 = plain(0x5c9a45);
    for (const side of [1, -1]) {
      for (let t = -200; t <= 200; t += 16) {
        if (Math.abs(t) < 12) continue;
        const ry = frame(sS + t);
        const px = P.x + R.x * side * 51.5, pz = P.z + R.z * side * 51.5;
        const tg = new THREE.CylinderGeometry(0.15, 0.2, 2.6, 14); tg.translate(0, 1.3, 0);
        put(tg, trunk, px, 0, pz);
        const cg = new THREE.IcosahedronGeometry(1.8, 1); cg.translate(0, 4.2, 0);
        put(cg, r() > 0.5 ? leaf : leaf2, px, 0, pz);
      }
    }
    {
      const ry = frame(sS - 24);
      const side = 1, px = P.x + R.x * side * 50.2, pz = P.z + R.z * side * 50.2;
      put(tinyBox(5, 0.15, 1.8), plain(0x2a9d8f), px, 2.7, pz, ry);
      for (const dx of [-2.3, 2.3]) { const c = Math.cos(ry), sn = Math.sin(ry); put(tinyBox(0.12, 2.7, 0.12), plain(0x444444), px + dz0(dx, c), pz + dz1(dx, sn), 0, ry); }
      const sg = new THREE.PlaneGeometry(1.8, 0.5); sg.rotateY(-Math.PI / 2 * side);
      put(sg, signMat('BURULAŞ', '#1f8a4c'), px, 2.2, pz, ry);
      const bench = tinyBox(3.6, 0.5, 0.5); put(bench, plain(0x6b4a30), px, 0, pz, ry);
    }
    {
      const ry = frame(sS + 22);
      const px = P.x + R.x * 50.8, pz = P.z + R.z * 50.8;
      const pole = tinyBox(0.15, 3.2, 0.15);
      put(pole, plain(0x333333), px, 0, pz, ry);
      const pg = new THREE.PlaneGeometry(3.4, 0.85); pg.rotateY(-Math.PI / 2);
      put(pg, signMat(hood.toUpperCase().slice(0, 18) + ' MAH.', '#1f5fa5'), px - 0.1, 3.3, pz, ry);
    }
    if (i % 3 === 1 && th.rw <= 1.2) { // semt pazarı
      const side = i % 2 ? 1 : -1;
      for (let k = 0; k < 10; k++) {
        const ry = frame(sS + 42 + k * 4.5);
        const px = P.x + R.x * side * 54.5, pz = P.z + R.z * side * 54.5;
        const col = AWN[k % AWN.length];
        const g = new THREE.ConeGeometry(2.1, 0.9, 14); g.translate(0, 2.7, 0);
        put(g, plain(col), px, 0, pz); put(tinyBox(0.08, 2.5, 0.08), plain(0x555555), px, 0, pz);
        put(tinyBox(1.6, 0.9, 1.1), plain(0x8a6a44), px, 0, pz + 0.0, ry);
      }
    }

    // birleştir
    const group = new THREE.Group();
    for (const [mat, geos] of bins) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      group.add(mesh);
    }
    group.visible = false;
    scene.add(group);
    groups.push(group);
  }
  return {
    groups,
    applyNight(n) { for (const m of allMats) m.emissiveIntensity = n * (m.userData.night || 0.8) + (m.userData.base || 0); },
  };
}
function dz0(dx, c) { return dx * c; }
function dz1(dx, s) { return -dx * s; }
