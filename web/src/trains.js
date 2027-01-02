import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STATIONS } from './data.js';
import { MODELS, GM } from './gcmodel.js';
export { MODELS, GM };


// Gerçekçi ölçüler: araç ~28 m, genişlik 2.65 m, yüksek taban (peron 0.92 m). Set = 4 araç (≈120 m peron).
export const W = 2.65;
export const FLOOR = 0.92; // iç zemin kotu
export const CAR_N = 4;
export const CAR_STEP = 29.3; // araç merkezleri arası
export const SET_LEN = CAR_N * CAR_STEP;
export const HALF = 11.9;
export const DOORS_Z = [-8.6, -2.9, 2.9, 8.6];
export const doorsOf = (type) => (MODELS[type] ? MODELS[type].doors : DOORS_Z);

// Renkler: GreenCity için "zengin yeşil" kaynaklarda geçiyor; B80/Flexity için kesin kaynak bulamadım,
// Bursa yeşili vurgulu açık gövde kullanıldı. İstersen buradan değiştir.
export const SPECS = {
  b80: { name: 'Siemens B80', body: 0x1d9a56, band: 0xffffff, band2: 0x0a4a9a, roof: 0xb9bec4, nose: [[0, 0], [1.1, 0.1], [1.3, 1.0], [0.55, 3.2], [0, 3.45]], ws: [2, 3], H: 3.45, rough: 0.4 },
  flexity: { name: 'Bombardier Flexity Swift', body: 0x1479b8, band: 0xffffff, band2: 0x0d8f4a, roof: 0xa8aeb6, nose: [[0, 0], [0.6, 0.05], [1.3, 0.3], [1.8, 0.95], [1.75, 1.75], [1.1, 3.2], [0.45, 3.46], [0, 3.5]], ws: [4, 6], H: 3.5, rough: 0.32 },
  grencity: { name: 'Durmazlar GreenCity', body: 0x0f7f3f, band: 0xf2c200, band2: 0x0a5a2c, roof: 0xd3d8de, nose: [[0, 0], [1.0, 0.0], [2.0, 0.85], [2.15, 1.5], [0.9, 3.4], [0, 3.55]], ws: [3, 4], H: 3.55, rough: 0.28 },
};
const Y0 = 0.55; // gövde alt kotu

const mats = {};
function typeMats(type) {
  if (mats[type]) return mats[type];
  const sp = SPECS[type];
  const m = {
    body: new THREE.MeshStandardMaterial({ color: sp.body, roughness: 0.6, metalness: 0, emissive: sp.body, emissiveIntensity: 0.28 }),
    band: new THREE.MeshStandardMaterial({ color: sp.band, roughness: 0.5, emissive: sp.band, emissiveIntensity: 0.25 }),
    band2: new THREE.MeshStandardMaterial({ color: sp.band2, roughness: 0.45 }),
    roof: new THREE.MeshStandardMaterial({ color: sp.roof, roughness: 0.6, metalness: 0.2 }),
    skirt: new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: 0.7 }),
    black: new THREE.MeshLambertMaterial({ color: 0x0c0d0f }),
    glass: new THREE.MeshPhongMaterial({ color: 0xcfe0ea, shininess: 140, specular: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    door: new THREE.MeshStandardMaterial({ color: sp.body === 0xffffff ? 0xdadfe4 : new THREE.Color(sp.body).multiplyScalar(0.92).getHex(), roughness: 0.45 }),
    doorGlass: new THREE.MeshPhongMaterial({ color: 0xcfe0ea, transparent: true, opacity: 0.12, depthWrite: false }),
    inner: new THREE.MeshLambertMaterial({ color: 0xd9dcdf, emissive: 0xfff0cc, emissiveIntensity: 0.12, side: THREE.DoubleSide }),
    floor: new THREE.MeshLambertMaterial({ color: 0x5b5f66, emissive: 0xfff0cc, emissiveIntensity: 0.08 }),
    seat: new THREE.MeshLambertMaterial({ color: 0x2f7d63, emissive: 0xfff0cc, emissiveIntensity: 0.08 }),
    seatFrame: new THREE.MeshLambertMaterial({ color: 0x45494f }),
    pole: new THREE.MeshStandardMaterial({ color: 0xe8b800, roughness: 0.4, metalness: 0.5 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }),
    lampW: new THREE.MeshBasicMaterial({ color: 0xfff3d0 }),
    lampR: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
    lampOff: new THREE.MeshBasicMaterial({ color: 0x3a3a3a }),
  };
  mats[type] = m;
  return m;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData = { canvas: c };
  return t;
}
let LOGO = null;
function logoMat() {
  if (!LOGO) {
    const t = canvasTex(512, 96, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('BURSARAY', w / 2, h / 2 + 4);
    });
    LOGO = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide });
  }
  return LOGO;
}
const LED = {};
function ledTex(text) {
  if (!LED[text]) LED[text] = canvasTex(256, 48, (g, w, h) => {
    g.fillStyle = '#080808'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffa31a'; g.font = 'bold 30px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
  return LED[text];
}

function rrShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  s.moveTo(x + r, 0); s.lineTo(x + w - r, 0); s.quadraticCurveTo(x + w, 0, x + w, r);
  s.lineTo(x + w, h - r * 1.6); s.quadraticCurveTo(x + w, h, x + w - r * 1.6, h);
  s.lineTo(x + r * 1.6, h); s.quadraticCurveTo(x, h, x, h - r * 1.6);
  s.lineTo(x, r); s.quadraticCurveTo(x, 0, x + r, 0);
  return s;
}

export class Parts {
  constructor() { this.map = new Map(); }
  add(geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, sx = 1) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(sx, 1, 1));
    g.applyMatrix4(m);
    g.deleteAttribute('uv2');
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  addRaw(geo, mat) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  build(parent, shadow = true) {
    const out = [];
    for (const [mat, list] of this.map) {
      const geo = mergeGeometries(list, false);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow && !mat.transparent && mat !== LOGO;
      parent.add(mesh);
      out.push(mesh);
    }
    return out;
  }
}
const gcache = {};
export const box = (w, h, d) => gcache[`b${w}|${h}|${d}`] || (gcache[`b${w}|${h}|${d}`] = new THREE.BoxGeometry(w, h, d));
export const cyl = (r, h, n = 8) => gcache[`c${r}|${h}|${n}`] || (gcache[`c${r}|${h}|${n}`] = new THREE.CylinderGeometry(r, r, h, n));

function noseGeo(spec) {
  const shape = new THREE.Shape();
  spec.nose.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  shape.closePath();
  const bevel = spec.rough > 0.3;
  const g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: bevel, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 });
  g.rotateY(-Math.PI / 2);
  g.translate(W / 2, 0, 0);
  return g;
}

// ---------- detaylı araç (iç mekanlı) ----------
function buildCar(type, shared) {
  const sp = SPECS[type], M = typeMats(type), H = sp.H;
  const car = new THREE.Group();
  const P = new Parts(), I = new Parts();
  const bodyGeo = shared.body || (shared.body = new THREE.ExtrudeGeometry(rrShape(W, H, 0.22), { depth: HALF, bevelEnabled: false }));
  const nG = shared.nose || (shared.nose = noseGeo(sp));
  const off = sp.rough > 0.3 ? 0.15 : 0.04;
  const [wa, wb] = sp.ws;
  const p1 = sp.nose[wa], p2 = sp.nose[wb];
  const dz = p2[0] - p1[0], dy = p2[1] - p1[1], wl = Math.hypot(dz, dy);
  const nz = dy / wl, ny = -dz / wl;
  const glassG = new THREE.PlaneGeometry(W * 0.86, wl * 0.9);

  for (const sgn of [-1, 1]) {
    // gövde yarısı: z = sgn*(0.5 .. 0.5+HALF)
    const bz = sgn > 0 ? 0.5 : -0.5 - HALF;
    {
      const czz = sgn * (0.5 + HALF / 2);
      const yb = FLOOR + 0.85, yt = FLOOR + 1.95, ytop = Y0 + H;
      P.add(box(W, yb - Y0, HALF), M.body, 0, Y0 + (yb - Y0) / 2, czz);
      P.add(box(W, ytop - yt, HALF), M.body, 0, yt + (ytop - yt) / 2, czz);
      for (let z = 0.5 + 0.2; z < 0.5 + HALF - 0.05; z += 1.5) {
        const zz = sgn * z;
        if (DOORS_Z.some((d) => Math.abs(zz - d) < 0.95)) continue;
        for (const sx of [-1, 1]) P.add(box(0.14, yt - yb, 0.16), M.body, sx * (W / 2 - 0.07), (yb + yt) / 2, zz);
      }
    }
    // bantlar
    const cz = sgn * (0.5 + HALF / 2);
    P.add(box(W + 0.04, 0.5, HALF), M.band, 0, Y0 + 0.35, cz);
    P.add(box(W + 0.04, 0.1, HALF), M.band2, 0, Y0 + 0.62, cz);
    P.add(box(W + 0.04, 0.14, HALF), M.band, 0, Y0 + H - 0.3, cz);
    // pencere bandı
    // çatı
    P.add(box(W * 0.72, 0.14, HALF * 0.8), M.roof, 0, Y0 + H + 0.06, cz);
    P.add(box(1.5, 0.32, 2.2), M.roof, 0, Y0 + H + 0.22, cz + sgn * 3.3);
    // etek
    P.add(box(W - 0.1, 0.32, HALF * 0.92), M.skirt, 0, Y0 + 0.02, cz);
    // logo
    for (const sx of [-1, 1]) {
      const lg = new THREE.PlaneGeometry(3.4, 0.64);
      P.add(lg, logoMat(), sx * (W / 2 + 0.05), Y0 + 0.9, cz + sgn * 0.2, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
    }
    // boji
    const bzz = sgn * 7.1;
    P.add(box(W * 0.72, 0.4, 2.8), M.black, 0, 0.62, bzz);
    for (const sx of [-0.72, 0.72]) for (const d of [-0.9, 0.9]) P.add(cyl(0.42, 0.14, 12), M.black, sx, 0.46, bzz + d, 0, 0, 1);
    // pantograf (sadece bir yarıda)
    if (sgn > 0) {
      P.add(box(1.5, 0.1, 1.3), M.skirt, 0, Y0 + H + 0.45, cz - 2.0);
      P.add(box(0.08, 0.08, 1.9), M.skirt, 0, Y0 + H + 0.9, cz - 2.45);
      P.add(box(1.7, 0.07, 0.3), M.skirt, 0, Y0 + H + 1.95, cz - 2.0);
    }
  }
  // körük
  P.add(box(W * 0.9, H * 0.9, 1.1), M.black, 0, Y0 + H * 0.47, 0);
  P.add(box(W * 0.8, 0.12, 1.0), M.skirt, 0, Y0 + H * 0.95, 0);
  // burunlar (iki uç)
  for (const sgn of [-1, 1]) {
    const ez = sgn * (0.5 + HALF);
    P.add(nG, M.body, 0, Y0, ez, sgn > 0 ? 0 : Math.PI);
    P.add(box(W + 0.04, 0.5, 1.0), M.band, 0, Y0 + 0.35, ez + sgn * 0.5);
    const zc = (p1[0] + p2[0]) / 2 + nz * off, yc = (p1[1] + p2[1]) / 2 + ny * off;
    const g2 = glassG.clone();
    g2.rotateX(-Math.atan2(ny, nz));
    if (sgn < 0) g2.rotateY(Math.PI);
    g2.translate(0, Y0 + yc, ez + sgn * zc);
    P.addRaw(g2, M.glass);
    P.add(box(W * 0.9, 0.3, 0.5), M.skirt, 0, 0.9, ez + sgn * (sp.nose[1][0] - 0.2));
  }
  // dış mekan statikleri
  const ext = P.build(car);
  // kapı yaprakları: taraf başına iki grup (A: -z, B: +z)
  const doorGroups = { '-1': [new THREE.Group(), new THREE.Group()], '1': [new THREE.Group(), new THREE.Group()] };
  for (const sx of [-1, 1]) {
    const A = new Parts(), B = new Parts();
    for (const dz0 of DOORS_Z) {
      A.add(box(0.07, 2.05, 0.65), M.door, sx * (W / 2 + 0.03), FLOOR + 1.05, dz0 - 0.33);
      A.add(box(0.075, 1.0, 0.45), M.doorGlass, sx * (W / 2 + 0.035), FLOOR + 1.35, dz0 - 0.33);
      B.add(box(0.07, 2.05, 0.65), M.door, sx * (W / 2 + 0.03), FLOOR + 1.05, dz0 + 0.33);
      B.add(box(0.075, 1.0, 0.45), M.doorGlass, sx * (W / 2 + 0.035), FLOOR + 1.35, dz0 + 0.33);
    }
    const gA = doorGroups[sx][0], gB = doorGroups[sx][1];
    A.build(gA, false); B.build(gB, false);
    car.add(gA, gB);
  }
  // ---------- iç mekan ----------
  const IW = W - 0.12;
  I.add(box(IW, 0.1, 22.6), M.floor, 0, FLOOR - 0.05, 0);
  I.add(box(IW, 0.06, 22.6), M.inner, 0, FLOOR + 2.4, 0);
  const walls = [[-11.3, -9.25], [-7.95, -3.55], [-2.25, 2.25], [3.55, 7.95], [9.25, 11.3]];
  for (const sx of [-1, 1]) {
    for (const [a, b] of walls) I.add(box(0.05, 0.95, b - a), M.inner, sx * (IW / 2), FLOOR + 0.47, (a + b) / 2);
    I.add(box(0.05, 0.3, 22.6), M.inner, sx * (IW / 2), FLOOR + 2.25, 0);
    // kapı üstü
    // oturaklar
    for (const [a, b] of [[-7.95, -3.55], [-2.25, 2.25], [3.55, 7.95]]) {
      for (let z = a + 0.3; z < b - 0.2; z += 0.52) {
        I.add(box(0.46, 0.1, 0.46), M.seat, sx * (IW / 2 - 0.27), FLOOR + 0.46, z);
        I.add(box(0.07, 0.42, 0.46), M.seat, sx * (IW / 2 - 0.05), FLOOR + 0.7, z);
        I.add(box(0.4, 0.4, 0.4), M.seatFrame, sx * (IW / 2 - 0.27), FLOOR + 0.22, z);
      }
    }
    // direkler ve tutamaklar
    for (const z of [-6.2, -0.0, 6.2]) I.add(cyl(0.025, 2.4, 6), M.pole, sx * 0.55, FLOOR + 1.2, z);
    I.add(cyl(0.02, 22, 6), M.pole, sx * 0.55, FLOOR + 2.2, 0, 0, Math.PI / 2);
    for (const dz0 of DOORS_Z) { I.add(cyl(0.03, 2.4, 6), M.pole, sx * (IW / 2 - 0.1), FLOOR + 1.2, dz0 - 0.8); I.add(cyl(0.03, 2.4, 6), M.pole, sx * (IW / 2 - 0.1), FLOOR + 1.2, dz0 + 0.8); }
  }
  for (const sz of [-1, 1]) I.add(box(IW, 2.4, 0.1), M.inner, 0, FLOOR + 1.2, sz * 11.3); // kabin bölmesi
  for (let z = -9; z <= 9; z += 3) I.add(box(0.5, 0.05, 1.8), M.lamp, 0, FLOOR + 2.36, z);
  I.build(car, false);

  // iç ekranlar (kapı üstü)
  const dispMat = shared.dispMat, stripMat = shared.stripMat;
  const dg = [];
  for (const sx of [-1, 1]) for (const dz0 of DOORS_Z) {
    const pl = new THREE.PlaneGeometry(1.15, 0.3);
    pl.rotateY(sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    pl.translate(sx * (IW / 2 - 0.02), FLOOR + 2.08, dz0);
    dg.push(pl);
  }
  car.add(new THREE.Mesh(mergeGeometries(dg.map((g) => g.toNonIndexed())), dispMat));
  const sg = [];
  for (const sx of [-1, 1]) for (const zz of [-5.8, 5.8]) {
    const pl = new THREE.PlaneGeometry(2.6, 0.22);
    pl.rotateY(sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    pl.translate(sx * (IW / 2 - 0.02), FLOOR + 2.06, zz);
    sg.push(pl);
  }
  car.add(new THREE.Mesh(mergeGeometries(sg.map((g) => g.toNonIndexed())), stripMat));

  // uç ışıkları ve LED tabelalar
  const ends = [];
  for (const sgn of [-1, 1]) {
    const lg = new THREE.Group();
    const ez = sgn * (0.5 + HALF);
    const lp = new Parts();
    for (const sx of [-0.92, 0.92]) {
      lp.add(box(0.34, 0.16, 0.08), M.lampW, sx, Y0 + 0.58, ez + sgn * (sp.nose[1][0] + 0.02));
    }
    const lm = lp.build(lg, false)[0];
    const led = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.26), new THREE.MeshBasicMaterial({ map: ledTex('') }));
    const t = 0.88;
    const lz = p1[0] + dz * t + nz * (off + 0.03), ly = p1[1] + dy * t + ny * (off + 0.03);
    led.position.set(0, Y0 + ly, ez + sgn * lz);
    led.rotation.order = 'YXZ';
    led.rotation.set(-Math.atan2(ny, nz), sgn > 0 ? 0 : Math.PI, 0);
    lg.add(led);
    car.add(lg);
    ends.push({ lamp: lm, led });
  }
  return { group: car, ends, doorGroups, ext };
}

let EXT = null, EXT_CLIPS = [];
const EXTS = {};
export function setExternalModel(root, clips = []) { EXT = root; EXT_CLIPS = clips || []; }
export function setTrainPack(type, pack) { EXTS[type] = { pack }; }
// ---- kullanıcının iç+dış GreenCity modeli ----
const LEAFS = {};
function leafGeos(type) {
  if (LEAFS[type]) return LEAFS[type];
  const GC = MODELS[type];
  const hw = GC.hw, h = GC.yHi - GC.yLo, yc = (GC.yHi + GC.yLo) / 2;
  const mk = (sg, part) => {
    const gs = [];
    for (const dz of GC.doors) {
      const w = hw + 0.03, zc = dz + (part === 0 ? -w / 2 + 0.01 : w / 2 - 0.01);
      const x = sg * GC.leafX;
      const fr = new THREE.BoxGeometry(0.07, h, w); fr.translate(x, yc, zc);
      const gl = new THREE.BoxGeometry(0.08, h - 0.26, w - 0.16); gl.translate(x, yc + 0.04, zc);
      const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
      paint(fr, new THREE.Color(0x0b0d10)); paint(gl, new THREE.Color(0x27343e));
      gs.push(fr, gl);
    }
    return mergeGeometries(gs.map((g) => g.toNonIndexed()));
  };
  LEAFS[type] = { '-1': [mk(-1, 0), mk(-1, 1)], '1': [mk(1, 0), mk(1, 1)], mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.4, emissive: 0x1a2630, emissiveIntensity: 0.4 }) };
  return LEAFS[type];
}
function applyGC(api) {
  api.extApplied = true; api.gc = true;
  api.wheels = []; api.mixers = []; api.doorActs = []; api.allActs = [];
  const GC = MODELS[api.type], P = EXTS[api.type].pack, LG = leafGeos(api.type);
  api.cars.forEach((c) => {
    c.group.children.forEach((ch) => { if (!ch.isInstancedMesh && !ch.isCamera && !ch.isLight) ch.visible = false; });
    const o = new THREE.Group();
    const ext = new THREE.Mesh(P.extGeo, P.extMat);
    const inn = new THREE.Group();
    for (const p of P.inner) { const m = new THREE.Mesh(p.geo, p.mat); if (p.name === 'Ic_glass') m.renderOrder = 3; inn.add(m); }
    const leaves = {};
    const lm = [];
    for (const sg of ['-1', '1']) leaves[sg] = [0, 1].map((k) => { const m = new THREE.Mesh(LG[sg][k], LG.mat); lm.push(m); return m; });
    const far = new THREE.Group();
    const fb = new THREE.Mesh(box(2.55, GC.farH[0], GC.len - 0.4), new THREE.MeshLambertMaterial({ color: GC.farColor }));
    fb.position.y = GC.farH[1]; far.add(fb);
    const fg = new THREE.Mesh(box(2.58, 0.9, GC.len - 3), new THREE.MeshLambertMaterial({ color: 0x1f2a33 })); fg.position.y = GC.floorY + 1.45; far.add(fg);
    far.visible = false;
    o.add(ext, inn, far, ...lm);
    o.traverse((n) => { if (n.isMesh) n.userData.train = true; });
    c.group.add(o);
    c.m = { ext, inn, far, leaves, lm };
  });
}
export function applyExternal(api) {
  if (api.extApplied) return;
  if (EXTS[api.type]) return applyGC(api);
  if (!EXT || api.type !== 'grencity') return;
  api.extApplied = true;
  api.wheels = []; api.mixers = []; api.doorActs = []; api.allActs = [];
  api.cars.forEach((c) => {
    c.ext.forEach((m) => { m.visible = false; });
    const o = EXT.clone(true);
    o.traverse((n) => {
      if (n.isMesh) n.frustumCulled = true;
      if (/wheel|tekerlek|teker|aks|axle/i.test(n.name || '')) api.wheels.push(n);
    });
    c.group.add(o);
    if (EXT_CLIPS.length) {
      try {
        const mx = new THREE.AnimationMixer(o);
        api.mixers.push(mx);
        for (const clip of EXT_CLIPS) {
          const a = mx.clipAction(clip);
          if (/door|kap[ıi]/i.test(clip.name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.paused = true; api.doorActs.push(a); }
          else { a.play(); api.allActs.push(a); }
        }
      } catch (e) {}
    }
  });
}
// kare başına: tekerlek dönüşü ve model animasyonları
const SLIDE_PAD = 0.05;
export function updateExternal(api, dt, v, doorOpen, cam) {
  if (!api.extApplied) return;
  if (api.gc) {
    if (cam) for (const c of api.cars) {
      const d = c.group.position.distanceTo(cam);
      const near = d < 130, vis = c.group.visible !== false;
      c.m.ext.visible = near; c.m.far.visible = !near;
      c.m.inn.visible = d < 42;
      for (const m of c.m.lm) m.visible = near;
    }
    return;
  }
  for (const w of api.wheels) w.rotation.x += (v * dt) / 0.42;
  for (const m of api.mixers) m.update(dt);
  for (const a of api.allActs) a.timeScale = Math.min(1, v / 4);
  if (api.doorOpenPrev !== doorOpen) {
    api.doorOpenPrev = doorOpen;
    for (const a of api.doorActs) { a.paused = false; a.timeScale = doorOpen ? 1 : -1; if (!doorOpen && a.time === 0) a.time = a.getClip().duration; a.play(); }
  }
}
export function createDetailTrain(type) {
  const M = typeMats(type);
  const shared = {};
  shared.dispTex = canvasTex(512, 128, () => {});
  shared.stripTex = canvasTex(1024, 96, () => {});
  shared.dispMat = new THREE.MeshBasicMaterial({ map: shared.dispTex });
  shared.stripMat = new THREE.MeshBasicMaterial({ map: shared.stripTex });
  const group = new THREE.Group();
  const cars = [];
  for (let i = 0; i < CAR_N; i++) {
    const c = buildCar(type, shared);
    c.group.userData.index = i;
    group.add(c.group);
    cars.push(c);
  }
  const api = {
    group, cars, type, shared,
    applyExternal() { applyExternal(api); },
    setRoles(dir) {
      cars.forEach((c, i) => {
        c.ends.forEach((e, k) => {
          const sgn = k === 1 ? 1 : -1; // k=1 -> +z ucu
          const front = (dir > 0 && i === CAR_N - 1 && sgn > 0) || (dir < 0 && i === 0 && sgn < 0);
          const rear = (dir > 0 && i === 0 && sgn < 0) || (dir < 0 && i === CAR_N - 1 && sgn > 0);
          e.lamp.material = front ? M.lampW : rear ? M.lampR : M.lampOff;
          e.led.visible = front;
          if (front) { e.led.material.map = ledTex(dir > 0 ? 'KESTEL' : 'ÜNİVERSİTE'); e.led.material.needsUpdate = true; }
        });
      });
    },
    setNight(n) {
      M.inner.emissiveIntensity = 0.1 + 0.7 * n;
      M.floor.emissiveIntensity = 0.06 + 0.5 * n;
      M.seat.emissiveIntensity = 0.06 + 0.5 * n;
      for (const k in MODELS) for (const m of MODELS[k].intMats) m.emissiveIntensity = 0.18 + 0.55 * n;
    },
    // k: 0..1, side: -1/+1 (yerel x işareti)
    setDoors(side, k) {
      if (api.gc) {
        const sl = MODELS[api.type].hw + SLIDE_PAD;
        for (const c of cars) { const L = c.m.leaves[side]; if (L) { L[0].position.z = -sl * k; L[1].position.z = sl * k; } }
        return;
      }
      for (const c of cars) {
        const [a, b] = c.doorGroups[side];
        a.position.z = -0.62 * k;
        b.position.z = 0.62 * k;
      }
    },
    closeAll() { if (api.gc) { api.setDoors(1, 0); api.setDoors(-1, 0); return; } for (const c of cars) for (const s of ['-1', '1']) { c.doorGroups[s][0].position.z = 0; c.doorGroups[s][1].position.z = 0; } },
    drawInfo(nextName, dirLabel, idx, dirSign) {
      const g = shared.dispTex.userData.canvas.getContext('2d');
      g.fillStyle = '#04141f'; g.fillRect(0, 0, 512, 128);
      g.fillStyle = '#7be0a0'; g.font = 'bold 26px sans-serif'; g.textAlign = 'left';
      g.fillText('SONRAKİ DURAK', 14, 34);
      g.fillStyle = '#ffffff'; g.font = 'bold 46px sans-serif';
      let t = nextName; if (t.length > 20) t = t.slice(0, 19) + '…';
      g.fillText(t, 14, 88);
      g.fillStyle = '#ffb02e'; g.font = '22px sans-serif'; g.textAlign = 'right';
      g.fillText(dirLabel, 498, 30);
      shared.dispTex.needsUpdate = true;
      const s = shared.stripTex.userData.canvas.getContext('2d');
      s.fillStyle = '#04141f'; s.fillRect(0, 0, 1024, 96);
      const n = STATIONS.length, x0 = 30, x1 = 994;
      s.strokeStyle = '#2a9d5b'; s.lineWidth = 6;
      s.beginPath(); s.moveTo(x0, 48); s.lineTo(x1, 48); s.stroke();
      for (let i = 0; i < n; i++) {
        const x = x0 + ((x1 - x0) * i) / (n - 1);
        s.fillStyle = i < idx ? '#5b6670' : (i === idx ? '#ffd24a' : '#ffffff');
        s.beginPath(); s.arc(x, 48, i === idx ? 10 : 6, 0, 7); s.fill();
      }
      s.fillStyle = '#7be0a0'; s.font = '20px sans-serif'; s.textAlign = 'left';
      s.fillText('Üniversite', 20, 24);
      s.textAlign = 'right'; s.fillText('Kestel', 1004, 24);
      shared.stripTex.needsUpdate = true;
    },
  };
  api.setRoles(1);
  api.drawInfo('—', '', 0, 1);
  group.traverse((o) => { if (o.isMesh) o.userData.train = true; });
  applyExternal(api);
  return api;
}

// ---------- uzak LOD (basit kutular) ----------
export function createFarTrain(type) {
  const sp = SPECS[type], M = typeMats(type);
  const group = new THREE.Group();
  const H = sp.H;
  for (let i = 0; i < CAR_N; i++) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(box(W, H, 27.8), M.body); b.position.y = Y0 + H / 2; g.add(b);
    const s1 = new THREE.Mesh(box(W + 0.04, 0.55, 27.8), M.band); s1.position.y = Y0 + 0.4; g.add(s1);
    const gl = new THREE.Mesh(box(W + 0.03, 1.1, 26.8), new THREE.MeshLambertMaterial({ color: 0x1f2a33 })); gl.position.y = FLOOR + 1.45; g.add(gl);
    group.add(g);
  }
  return { group, cars: group.children };
}


// ---------- körükler (araçlar arası geçit) ----------
const BEL_GAP = 2.0; // modelli araçlar arası boşluk (körük bu aralığı kapatır)
export const BELLOWS_GAP = BEL_GAP;
const BEL_M = 16; // halka sayısı (kıvrım)
let belMat = null;
function makeBellows() {
  if (!belMat) belMat = new THREE.MeshLambertMaterial({ color: 0x1b1e22, side: THREE.DoubleSide });
  const w = 1.16, y0 = 0.62, y1 = 3.1;
  const prof = [[-w + 0.2, y0], [w - 0.2, y0], [w, y0 + 0.25], [w, y1 - 0.55], [w - 0.5, y1], [-w + 0.5, y1], [-w, y1 - 0.55], [-w, y0 + 0.25]];
  const np = prof.length;
  const pos = new Float32Array((BEL_M + 1) * np * 3);
  const idx = [];
  for (let k = 0; k < BEL_M; k++) for (let i = 0; i < np; i++) {
    const a = k * np + i, b = k * np + (i + 1) % np, c = (k + 1) * np + i, d = (k + 1) * np + (i + 1) % np;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, belMat);
  m.frustumCulled = false;
  m.userData.prof = prof;
  return m;
}
// api.cars[j].group konumları ayarlandıktan sonra çağır. halfLen: araç gövdesinin yarı uzunluğu.
export function updateBellows(api, halfLen) {
  if (!api.bel) {
    api.bel = [];
    for (let j = 0; j < CAR_N - 1; j++) { const m = makeBellows(); api.group.add(m); api.bel.push(m); }
  }
  for (let j = 0; j < CAR_N - 1; j++) {
    const ca = api.cars[j].group, cb = api.cars[j + 1].group, m = api.bel[j];
    m.visible = ca.visible !== false && api.group.visible;
    if (!m.visible) continue;
    const ya = ca.rotation.y, yb = cb.rotation.y;
    let dy = yb - ya; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    const ax = ca.position.x + Math.sin(ya) * (halfLen - 0.1), az = ca.position.z + Math.cos(ya) * (halfLen - 0.1);
    const bx = cb.position.x - Math.sin(yb) * (halfLen - 0.1), bz = cb.position.z - Math.cos(yb) * (halfLen - 0.1);
    const prof = m.userData.prof, np = prof.length, pa = m.geometry.attributes.position.array;
    let o = 0;
    for (let k = 0; k <= BEL_M; k++) {
      const u = k / BEL_M, cx = ax + (bx - ax) * u, cz = az + (bz - az) * u, yw = ya + dy * u;
      const lx = Math.cos(yw), lz = -Math.sin(yw);
      const f = (k === 0 || k === BEL_M) ? 1 : (k % 2 ? 0.93 : 1); // kıvrımlar
      const mid = 1.86;
      for (let i = 0; i < np; i++) {
        const px = prof[i][0] * f, py = mid + (prof[i][1] - mid) * f;
        pa[o++] = cx + lx * px; pa[o++] = py + ca.position.y; pa[o++] = cz + lz * px;
      }
    }
    m.geometry.attributes.position.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }
}
