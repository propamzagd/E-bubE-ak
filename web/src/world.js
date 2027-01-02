import * as THREE from 'three';
import { STATIONS } from './data.js';
import { ROUTE } from './route.js';

export const KM = 400; // 1 km = 400 metre (oyun içi ölçek)
export const LANE = 4.8; // hat ekseninden ray merkezine
export const PLAT_LEN = 120;

const V = THREE.Vector3;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) {
  return vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.28 + vnoise(x * 4.3, y * 4.3) * 0.17;
}
// GPX hattinin z degeri (x'e gore, x monoton artiyor)
export function routeZ(x) {
  if (x <= ROUTE[0][0]) return ROUTE[0][1];
  let lo = 0, hi = ROUTE.length - 1;
  if (x >= ROUTE[hi][0]) return ROUTE[hi][1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ROUTE[m][0] <= x) lo = m; else hi = m; }
  const a = ROUTE[lo], b = ROUTE[hi], f = (x - a[0]) / (b[0] - a[0] || 1);
  return a[1] + (b[1] - a[1]) * f;
}
export const wig = (c) => routeZ(c * KM);

// ---------- uç istasyon makas sistemi ----------
// d: terminal istasyonundan hat dışına doğru mesafe. Yan yan iki hat arasında çapraz makas (D0..D1),
// sonra depo kolu (SP0..SP1) ve depo binası (SHED0..END).
export const XO = { D0: 85, D1: 145, SP0: 165, SP1: 235, SPW: 14, SHED0: 252, END: 300 };
const smooth01 = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// end: -1 batı (Üniversite), +1 doğu (Kestel). phase: 'exit' (varan tren, çapraz makastan geçer) | 'enter' (depodan çıkan tren)
export function endLat(end, d, phase) {
  const arr = end < 0 ? -LANE : LANE, dep = -arr;
  let lat = dep;
  if (phase === 'exit') lat = d <= XO.D0 ? arr : d >= XO.D1 ? dep : arr + (dep - arr) * smooth01((d - XO.D0) / (XO.D1 - XO.D0));
  return lat + Math.sign(dep) * XO.SPW * smooth01((d - XO.SP0) / (XO.SP1 - XO.SP0));
}

// ---------- hat geometrisi ----------
export function buildLine() {
  const cum = [];
  let acc = 0;
  for (const s of STATIONS) { acc += s.gap; cum.push(acc); }
  const totalKm = acc;
  const cps = ROUTE.map((p) => new V(p[0], 0, p[1]));
  const curve = new THREE.CatmullRomCurve3(cps, false, 'centripetal');
  const L = curve.getLength();
  const N = Math.ceil(L / 2);
  const ds = L / N;
  const pts = [], tans = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    pts.push(curve.getPointAt(u));
    tans.push(curve.getTangentAt(u).setY(0).normalize());
  }
  const stationS = cum.map((c) => (c / totalKm) * L);
  const tmp = new V();
  function frame(s, outP, outT) {
    if (s <= 0) { outT.copy(tans[0]); outP.copy(pts[0]).addScaledVector(tans[0], s); }
    else if (s >= L) { outT.copy(tans[N]); outP.copy(pts[N]).addScaledVector(tans[N], s - L); }
    else {
      const f = s / ds, i = Math.min(N - 1, Math.floor(f)), k = f - i;
      outP.lerpVectors(pts[i], pts[i + 1], k);
      outT.lerpVectors(tans[i], tans[i + 1], k).normalize();
    }
    return outP;
  }
  const right = (t, out) => out.set(-t.z, 0, t.x);
  return { L, stationS, frame, right, totalKm, cum, pts, tans, ds, N };
}

// ---------- şerit geometrisi (ray yatağı, duvar vb.) ----------
function strip(line, s0, s1, step, lat0, lat1, y0, y1, caps = true) {
  const P = new V(), T = new V(), R = new V();
  const pos = [], idx = [];
  const n = Math.max(2, Math.ceil((s1 - s0) / step));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    line.frame(s, P, T);
    line.right(T, R);
    const a = P.clone().addScaledVector(R, lat0), b = P.clone().addScaledVector(R, lat1);
    // 0: sol-alt, 1: sol-üst, 2: sağ-üst, 3: sağ-alt
    pos.push(a.x, y0, a.z, a.x, y1, a.z, b.x, y1, b.z, b.x, y0, b.z);
  }
  for (let i = 0; i < n; i++) {
    const o = i * 4, q = o + 4;
    // üst
    idx.push(o + 1, q + 2, q + 1, o + 1, o + 2, q + 2);
    // sol yan
    idx.push(o, q + 1, q, o, o + 1, q + 1);
    // sağ yan
    idx.push(o + 2, q + 3, q + 2, o + 2, o + 3, q + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- canvas yardımcıları ----------
function textTex(lines, w, h, bg, fg, font) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    g.font = (l.font || font);
    g.fillStyle = l.color || fg;
    g.fillText(l.t, w / 2, (h / (lines.length + 1)) * (i + 1));
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function windowTextures() {
  const mk = (lit) => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = lit ? '#000' : '#e8e4dc';
    g.fillRect(0, 0, 64, 64);
    const r = rng(7);
    for (let i = 0; i < 2; i++) {
      const x = 8 + i * 28;
      if (lit) {
        g.fillStyle = r() > 0.55 ? '#ffd78a' : '#000';
      } else {
        g.fillStyle = '#5d7a96';
      }
      g.fillRect(x, 14, 20, 34);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { day: mk(false), lit: mk(true) };
}

// ---------- ana dünya ----------

// ---------- prosedürel gürültü dokuları ----------
// Dikişsiz (tileable) değer gürültüsü: fBm. n: doku boyutu, oct: oktav sayısı
function tileNoise(n, oct, seed) {
  const r = rng(seed), out = new Float32Array(n * n);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const f = 4 << o; // kafes sıklığı
    const lat = new Float32Array(f * f); for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * f, fy = (y / n) * f, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = lat[(y0 % f) * f + (x0 % f)], b = lat[(y0 % f) * f + ((x0 + 1) % f)];
      const c = lat[((y0 + 1) % f) * f + (x0 % f)], d = lat[((y0 + 1) % f) * f + ((x0 + 1) % f)];
      out[y * n + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
// zemin: çim/toprak lekeleri (parlaklık 0.8-1.0, hafif yeşil/kahve kayması)
function groundNoiseTex(repX, repY) {
  const n = 256, v = tileNoise(n, 5, 7), w = tileNoise(n, 3, 19);
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const b = 0.78 + v[i] * 0.22, t = w[i] - 0.5; // t: toprak(+)/çim(-) kayması
    im.data[i * 4] = Math.min(255, 255 * b * (1 + t * 0.22));
    im.data[i * 4 + 1] = Math.min(255, 255 * b * (1 - Math.abs(t) * 0.04 + (t < 0 ? 0.05 : -0.02)));
    im.data[i * 4 + 2] = Math.min(255, 255 * b * (1 - t * 0.3));
    im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repX, repY);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// balast: sert çakıl benekleri
function gravelNoiseTex() {
  const n = 128, v = tileNoise(n, 3, 31), r = rng(5);
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const sp = r(), b = 0.62 + v[i] * 0.3 + (sp > 0.93 ? 0.2 : sp < 0.1 ? -0.22 : 0);
    const k = Math.max(0, Math.min(1, b)) * 255;
    im.data[i * 4] = k; im.data[i * 4 + 1] = k * 0.99; im.data[i * 4 + 2] = k * 0.96; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// yükseklik alanından normal harita (tileable, kenarlar sarmal)
function normalTexFrom(h, n, strength, repX, repY) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n);
  const H = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    im.data[i] = (-dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repX, repY); t.anisotropy = 4;
  return t; // renk alanı: lineer (normal harita)
}
function groundNormalTex(repX, repY) {
  const n = 256, v = tileNoise(n, 5, 7), f = tileNoise(n, 2, 43);
  const h = new Float32Array(n * n); for (let i = 0; i < h.length; i++) h[i] = v[i] * 0.7 + f[i] * 0.3;
  return normalTexFrom(h, n, 14, repX, repY);
}
function gravelNormalTex() {
  const n = 128, v = tileNoise(n, 3, 31), r = rng(77), h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = v[i] * 0.4 + r() * 0.6; // taneli yüzey
  return normalTexFrom(h, n, 2.6, 1, 1);
}

// pürüzlülük haritası (G kanalı): koyu = parlak/ıslak, açık = mat. n: boyut
function roughTexFrom(vals, n, repX, repY) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const k = Math.max(0, Math.min(1, vals[i])) * 255;
    im.data[i * 4] = k; im.data[i * 4 + 1] = k; im.data[i * 4 + 2] = k; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repX, repY); t.anisotropy = 4;
  return t;
}
function groundRoughTex(repX, repY) {
  const n = 256, v = tileNoise(n, 5, 7), w = tileNoise(n, 3, 19), o = new Float32Array(n * n);
  // çim (w<.5) tam mat, çıplak toprak biraz daha düzgün; ince leke varyasyonu
  for (let i = 0; i < o.length; i++) o[i] = 0.82 + (w[i] > 0.5 ? -0.12 * (w[i] - 0.5) * 2 : 0.0) + (v[i] - 0.5) * 0.18;
  return roughTexFrom(o, n, repX, repY);
}
function gravelRoughTex() {
  const n = 128, v = tileNoise(n, 3, 31), r = rng(91), o = new Float32Array(n * n);
  for (let i = 0; i < o.length; i++) { const sp = r(); o[i] = 0.78 + (v[i] - 0.5) * 0.3 + (sp > 0.9 ? -0.3 : 0); } // parlak taş yüzeyleri
  return roughTexFrom(o, n, 1, 1);
}

// ---------- ambient occlusion (mobil dostu, pişirilmiş) ----------
// AO haritası: çukurlar koyu. R kanalı kullanılır.
function aoTexFrom(h, n, repX, repY, lo) {
  let mn = 1e9, mx = -1e9; for (const x of h) { if (x < mn) mn = x; if (x > mx) mx = x; }
  const o = new Float32Array(n * n); for (let i = 0; i < o.length; i++) { const t = (h[i] - mn) / (mx - mn || 1); o[i] = lo + (1 - lo) * t * t * (3 - 2 * t); }
  return roughTexFrom(o, n, repX, repY);
}
function groundAoTex(repX, repY) {
  const n = 256, v = tileNoise(n, 5, 7), f = tileNoise(n, 2, 43), h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = v[i] * 0.7 + f[i] * 0.3; // normal harita ile aynı yükseklik
  return aoTexFrom(h, n, repX, repY, 0.55);
}
function gravelAoTex() {
  const n = 128, v = tileNoise(n, 3, 31), r = rng(77), h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = v[i] * 0.4 + r() * 0.6;
  return aoTexFrom(h, n, 1, 1, 0.4);
}
// yumuşak yuvarlak gölge (çalı/kaya altı) ve kenar gradyanı
function blobAlphaTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, '#999'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function edgeAlphaTex() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#777'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; return t;
}
// dünya koordinatından UV (sc metrede bir tekrar)
function worldUV(geo, sc) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / sc; uv[i * 2 + 1] = p.getZ(i) / sc; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function buildWorld(scene, line, quality) {
  const world = { stations: [], night: 0, dyn: { lamps: [], lampsMat: null, litMats: [], tunnelRoof: [] } };
  const r = rng(1234);
  const P = new V(), T = new V(), R = new V();

  // zemin
  const GX = quality >= 2 ? 900 : quality === 1 ? 450 : 260, GZ = quality >= 2 ? 200 : quality === 1 ? 100 : 60, SX = line.L + 3000, SZ = 5600, cx = line.L / 2, cz = 1000;
  const gg = new THREE.PlaneGeometry(SX, SZ, GX, GZ);
  gg.rotateX(-Math.PI / 2);
  const gp = gg.attributes.position;
  const cols = new Float32Array(gp.count * 3);
  const col = new THREE.Color();
  const cs = line.cum.length ? line.totalKm : 1;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + cx, z = gp.getZ(i) + cz;
    const zc = routeZ(x);
    const dz = z - zc;
    let h = 0;
    const away = clamp((Math.abs(dz) - 160) / 500, 0, 1);
    const south = clamp((dz - 500) / 1700, 0, 1);
    h += fbm(x * 0.002, z * 0.002) * 60 * away;
    h += Math.pow(south, 1.5) * 1250 * (0.6 + fbm(x * 0.0012 + 9, z * 0.0012) * 0.8);
    h += fbm(x * 0.0007 + 40, z * 0.0007) * 40 * clamp((-dz - 600) / 1000, 0, 1);
    gp.setXYZ(i, gp.getX(i) + cx, h, gp.getZ(i) + cz);
    const n = fbm(x * 0.01, z * 0.01);
    if (h > 700) col.setRGB(0.95, 0.96, 0.98);
    else if (h > 520) col.setRGB(0.5 + n * 0.1, 0.49 + n * 0.1, 0.48 + n * 0.1);
    else if (h > 160) col.setRGB(0.18 + n * 0.08, 0.32 + n * 0.1, 0.17 + n * 0.06);
    else if (away > 0.3) col.setRGB(0.42 + n * 0.12, 0.55 + n * 0.1, 0.3 + n * 0.1);
    else col.setRGB(0.52 + n * 0.1, 0.58 + n * 0.08, 0.38 + n * 0.08);
    cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b;
  }
  gg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  gg.computeVertexNormals();
  const ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, map: groundNoiseTex(SX / 22, SZ / 22), normalMap: groundNormalTex(SX / 22, SZ / 22), normalScale: new THREE.Vector2(1, 1), roughness: 1, roughnessMap: groundRoughTex(SX / 22, SZ / 22), aoMap: groundAoTex(SX / 22, SZ / 22), aoMapIntensity: 0.9, metalness: 0 }));
  ground.receiveShadow = true;
  scene.add(ground);

  // ray yatağı
  const bedGeo = strip(line, -140, line.L + 140, 4, -7.6, 7.6, -0.02, 0.32);
  const gravelTex = gravelNoiseTex(), gravelNrm = gravelNormalTex(), gravelRgh = gravelRoughTex(), gravelAo = gravelAoTex();
  const bed = new THREE.Mesh(worldUV(bedGeo, 2.5), new THREE.MeshStandardMaterial({ color: 0xa09d98, map: gravelTex, normalMap: gravelNrm, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1, roughnessMap: gravelRgh, aoMap: gravelAo, metalness: 0.05 }));
  bed.receiveShadow = true;
  scene.add(bed);
  // beton/çim bandı (ray arası)
  const mid = new THREE.Mesh(worldUV(strip(line, -140, line.L + 140, 4, -2.6, 2.6, 0.2, 0.34), 3), new THREE.MeshStandardMaterial({ color: 0x8a8b80, map: gravelTex, normalMap: gravelNrm, roughness: 1, roughnessMap: gravelRgh, aoMap: gravelAo, metalness: 0.05 }));
  scene.add(mid);

  // raylar (4 adet) + traversler
  const railMat = new THREE.MeshStandardMaterial({ color: 0xb7bcc2, metalness: 0.7, roughness: 0.35 });
  for (const lane of [-LANE, LANE]) for (const o of [-0.72, 0.72]) {
    const g = strip(line, -140, line.L + 140, 3, lane + o - 0.05, lane + o + 0.05, 0.32, 0.5);
    scene.add(new THREE.Mesh(g, railMat));
  }
  const slN = Math.floor((line.L + 280) / 1.7);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 0.14, 0.3), new THREE.MeshLambertMaterial({ color: 0x5a5148 }), slN * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V(1, 1, 1), up = new V(0, 1, 0);
  let si = 0;
  for (let i = 0; i < slN; i++) {
    const s = -140 + i * 1.7;
    line.frame(s, P, T);
    line.right(T, R);
    q.setFromAxisAngle(up, Math.atan2(T.x, T.z));
    for (const lane of [-LANE, LANE]) {
      m4.compose(P.clone().addScaledVector(R, lane).setY(0.4), q, sc);
      sleepers.setMatrixAt(si++, m4);
    }
  }
  scene.add(sleepers);

  // ---------- makaslar ----------
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x8e8b86, map: gravelTex, normalMap: gravelNrm, roughness: 1, roughnessMap: gravelRgh, aoMap: gravelAo, metalness: 0.05, side: THREE.DoubleSide });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide });
  // değişken yanal konumlu şerit: latFn(sOrd) -> merkez lat, w: yarı genişlik
  const latStrip = (sa, sb, latFn, w, y0, y1, mat, step = 2.5) => {
    const pos = [], idx = [];
    const n = Math.max(2, Math.ceil(Math.abs(sb - sa) / step));
    for (let i = 0; i <= n; i++) {
      const sS = sa + ((sb - sa) * i) / n;
      line.frame(sS, P, T); line.right(T, R);
      const c = latFn(sS);
      const a = P.clone().addScaledVector(R, c - w), b2 = P.clone().addScaledVector(R, c + w);
      pos.push(a.x, y1, a.z, b2.x, y1, b2.z);
    }
    for (let i = 0; i < n; i++) { const o = i * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    if (mat === bedMat) worldUV(g, 2.5);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m;
  };
  // bir hat parçası: yatak + iki ray
  const trackPiece = (sa, sb, latFn) => {
    latStrip(sa, sb, latFn, 1.8, 0, 0.33, bedMat);
    for (const o of [-0.72, 0.72]) latStrip(sa, sb, (sS) => latFn(sS) + o, 0.06, 0.33, 0.5, steelMat, 2);
  };
  const frog = (sS, c, ang) => { // makas dili / kurbağa görseli
    line.frame(sS, P, T);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 5.5), steelMat);
    const p = P.clone().addScaledVector(R.set(-T.z, 0, T.x), c); m.position.set(p.x, 0.56, p.z);
    m.rotation.y = Math.atan2(T.x, T.z) - ang; scene.add(m);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.6), new THREE.MeshLambertMaterial({ color: 0x3a4048 }));
    const p2 = P.clone().addScaledVector(R, c + 1.4); box.position.set(p2.x, 0.45, p2.z); box.rotation.y = Math.atan2(T.x, T.z); scene.add(box);
  };
  const sigMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const signal = (sS, c) => {
    line.frame(sS, P, T); line.right(T, R);
    const p = P.clone().addScaledVector(R, c);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 14), new THREE.MeshLambertMaterial({ color: 0x555a60 }));
    pole.position.set(p.x, 1.6, p.z); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 0.3), new THREE.MeshLambertMaterial({ color: 0x1f2328 }));
    lamp.position.set(p.x, 3.3, p.z); lamp.rotation.y = Math.atan2(T.x, T.z); scene.add(lamp);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), sigMat);
    dot.position.set(p.x - T.x * 0.2, 3.45, p.z - T.z * 0.2); scene.add(dot);
  };
  const shedMat = new THREE.MeshLambertMaterial({ color: 0xb8bcc2 });
  const shedRoof = new THREE.MeshLambertMaterial({ color: 0x6a7480 });
  const shed = (sS, c, len, wid, dirS) => { // sS: başlangıç, dirS: uzama yönü (+1/-1)
    line.frame(sS + dirS * len / 2, P, T); line.right(T, R);
    const p = P.clone().addScaledVector(R, c);
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(T.x, T.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(wid, 7, len), shedMat); body.position.y = 3.5; body.castShadow = true; g.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(wid + 1, 0.6, len + 1), shedRoof); roof.position.y = 7.3; g.add(roof);
    scene.add(g);
  };
  const Sw = line.stationS[0], Se = line.stationS[line.stationS.length - 1];
  for (const end of [-1, 1]) {
    const S0 = end < 0 ? Sw : Se, arr = end < 0 ? -LANE : LANE, dep = -arr, sp = Math.sign(dep);
    const sOf = (d) => S0 + end * d;
    // d -> s dönüşümüyle şeritler (s artan olacak şekilde sırala)
    const piece = (d0, d1, f) => { const a = sOf(d0), b2 = sOf(d1); trackPiece(Math.min(a, b2), Math.max(a, b2), (sS) => f(Math.abs(sS - S0))); };
    piece(135, XO.D0, () => arr);                                   // varış hattı devamı
    piece(XO.D0, XO.D1 + 20, (d) => arr);                            // sonu tampon (çıkmaz)
    piece(135, XO.SP0, () => dep);                                   // çıkış hattı devamı
    piece(XO.D0, XO.D1, (d) => arr + (dep - arr) * smooth01((d - XO.D0) / (XO.D1 - XO.D0)));   // çapraz 1
    piece(XO.D0, XO.D1, (d) => dep + (arr - dep) * smooth01((d - XO.D0) / (XO.D1 - XO.D0)));   // çapraz 2 (makas X)
    piece(XO.SP0, XO.END, (d) => dep + sp * XO.SPW * smooth01((d - XO.SP0) / (XO.SP1 - XO.SP0)));   // depo kolu
    // ikinci depo rayı (paralel)
    piece(XO.SP1 - 10, XO.END, (d) => dep + sp * (XO.SPW + 5) * smooth01((d - XO.SP1 + 10) / 40));
    frog(sOf(XO.D0 + 4), arr, 0); frog(sOf(XO.D0 + 4), dep, 0); frog(sOf(XO.SP0 + 3), dep, 0);
    signal(sOf(XO.D0 - 12), (arr + dep) / 2 + sp * 0.0 + (-sp) * 7.6 * 0 + (end < 0 ? -7.2 : 7.2) * 0);
    // tampon
    for (const c of [arr]) {
      line.frame(sOf(XO.D1 + 22), P, T); line.right(T, R);
      const p = P.clone().addScaledVector(R, c);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 0.4), new THREE.MeshLambertMaterial({ color: 0xcf3a2f }));
      bm.position.set(p.x, 0.85, p.z); bm.rotation.y = Math.atan2(T.x, T.z); scene.add(bm);
    }
    // depo binası
    shed(sOf(XO.SHED0), dep + sp * (XO.SPW + 2.5), XO.END - XO.SHED0 + 18, 22, end);
  }
  // ara istasyon çapraz makasları (görsel): Acemler ve Arabayatağı
  for (const si of [12, 24]) {
    const s0 = line.stationS[si] + 175, s1 = s0 + 62;
    for (const sg of [-1, 1]) trackPiece(s0, s1, (sS) => -sg * LANE + sg * 2 * LANE * smooth01((sS - s0) / (s1 - s0)));
    frog(s0 + 4, -LANE, 0); frog(s0 + 4, LANE, 0); signal(s0 - 10, 0);
  }
  // Odunluk depo kolu (kuzeye ayrılan ray + depo)
  {
    const si = 11, s0 = line.stationS[si] - 300, s1 = s0 + 80, w = 15;
    trackPiece(s0, s1 + 90, (sS) => -LANE - w * smooth01((sS - s0) / (s1 - s0)));
    trackPiece(s1 - 10, s1 + 90, (sS) => -LANE - (w + 5.5) * smooth01((sS - s1 + 10) / 40));
    frog(s0 + 3, -LANE, 0); signal(s0 - 10, -LANE - 2.4);
    shed(s1 + 20, -LANE - w - 2.7, 100, 22, 1);
  }

  // katener direkleri + tel
  const poleN = Math.floor((line.L + 200) / 36);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x6f757c });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 16, 6), poleMat, poleN * 2);
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 9.6), poleMat, poleN);
  let pi = 0;
  for (let i = 0; i < poleN; i++) {
    const s = -100 + i * 36;
    line.frame(s, P, T);
    line.right(T, R);
    q.setFromAxisAngle(up, Math.atan2(T.x, T.z));
    const side = i % 2 ? 1 : -1;
    // ortada tek direk ile iki hat yerine: iki yanda
    m4.compose(P.clone().addScaledVector(R, side * 7.4).setY(4), q, sc);
    poles.setMatrixAt(pi, m4);
    m4.compose(P.clone().addScaledVector(R, side * 7.4 + 0).setY(4), new THREE.Quaternion(), sc);
    pi++;
    // kol
    const q2 = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(R.x, R.z) + Math.PI / 2 + Math.PI / 2);
    const mid2 = P.clone().addScaledVector(R, side * 3.2).setY(7.6);
    q2.setFromAxisAngle(up, Math.atan2(T.x, T.z) + Math.PI / 2 * 0); // kol çapraz hatta uzansın
    const q3 = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(T.x, T.z) + Math.PI / 2);
    m4.compose(mid2, q3, sc);
    arms.setMatrixAt(i, m4);
  }
  poles.count = pi;
  poles.instanceMatrix.needsUpdate = true;
  scene.add(poles, arms);
  const wirePts = [];
  for (const lane of [-LANE, LANE]) {
    let prev = null;
    for (let s = -100; s < line.L + 100; s += 6) {
      line.frame(s, P, T);
      line.right(T, R);
      const p = P.clone().addScaledVector(R, lane + Math.sin(s * 0.05) * 0.2).setY(6.0);
      if (prev) wirePts.push(prev, p);
      prev = p;
    }
  }
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wirePts), new THREE.LineBasicMaterial({ color: 0x20242a })));

  // ---------- tüneller (yer altı istasyonlar) ----------
  // Her yer altı istasyon grubu: beton kutu + toprakla kaplı tepe + iki uçta portal.
  // Merdiven (x=0) çıkışlarında toprak/duvar kesilir, iç mekan açık kalır.
  const tunnels = [];
  const ugIdx = STATIONS.map((s, i) => (s.ug ? i : -1)).filter((i) => i >= 0);
  const groups = [];
  for (const i of ugIdx) {
    const last = groups[groups.length - 1];
    if (last && i - last[last.length - 1] === 1) last.push(i); else groups.push([i]);
  }
  const concrete = new THREE.MeshLambertMaterial({ color: 0x9a9b9e, side: THREE.DoubleSide });
  const ceilMat = new THREE.MeshLambertMaterial({ color: 0xb9bbbe, side: THREE.DoubleSide });
  const earthMat = new THREE.MeshStandardMaterial({ color: 0x8aa860, map: groundNoiseTex(1, 1), normalMap: groundNormalTex(1, 1), roughness: 1, roughnessMap: groundRoughTex(1, 1), aoMap: groundAoTex(1, 1), metalness: 0, side: THREE.DoubleSide });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xcfe9ff });
  const TW = 14.5, TH = 9.6, TOPY = 10.2, SLOPE = 22, GAP = 2.7;
  // kesit şeridi: (lat, y) noktalarını boyuna uzatır
  const ribbon = (s0, s1, prof) => {
    const pos = [], idx = [];
    const n = Math.max(2, Math.ceil((s1 - s0) / 4));
    for (let i = 0; i <= n; i++) {
      const sS = s0 + ((s1 - s0) * i) / n;
      line.frame(sS, P, T); line.right(T, R);
      for (const [lat, y] of prof) { const p = P.clone().addScaledVector(R, lat); pos.push(p.x, y, p.z); }
    }
    const m = prof.length;
    for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) {
      const o = i * m + k, q2 = o + m;
      idx.push(o, q2, o + 1, o + 1, q2, q2 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const add = (g, mat, shadow) => { const m = new THREE.Mesh(g, mat); if (shadow) { m.castShadow = true; m.receiveShadow = true; } scene.add(m); return m; };
  for (const gr of groups) {
    const s0 = line.stationS[gr[0]] - 78, s1 = line.stationS[gr[gr.length - 1]] + 78;
    tunnels.push([s0, s1]);
    const gaps = gr.map((i) => [line.stationS[i] - GAP, line.stationS[i] + GAP]);
    const ivs = []; let cur = s0;
    for (const [ga, gb] of gaps) { ivs.push([cur, ga]); cur = gb; }
    ivs.push([cur, s1]);
    // tavan döşemesi (kesintisiz)
    add(ribbon(s0, s1, [[-TW, TH], [TW, TH]]), ceilMat, true);
    world.dyn.tunnelRoof.push();
    for (const [a1, b1] of ivs) {
      // yan duvarlar
      for (const sg of [-1, 1]) add(ribbon(a1, b1, [[sg * TW, 0], [sg * TW, TH]]), concrete, true);
      // toprak tepe (kesit: duvar üstünden zemine eğimli)
      add(worldUV(ribbon(a1, b1, [[-SLOPE, 0], [-TW, TOPY], [TW, TOPY], [SLOPE, 0]]), 22), earthMat, true);
    }
    // merdiven kanalı yan duvarları (x = ±GAP, lat TW..SLOPE)
    for (const i of gr) for (const sx of [-1, 1]) for (const sg of [-1, 1]) {
      const sc2 = line.stationS[i] + sx * GAP;
      add(strip(line, sc2 - 0.2, sc2 + 0.2, 1, sg > 0 ? TW : -SLOPE, sg > 0 ? SLOPE : -TW, 0, 6.6), concrete, true);
    }
    // portallar (uçlar)
    for (const [s, sg] of [[s0, -1], [s1, 1]]) {
      line.frame(s, P, T);
      const portal = new THREE.Group();
      portal.position.copy(P);
      portal.rotation.y = Math.atan2(T.x, T.z);
      const top = new THREE.Mesh(new THREE.BoxGeometry(17, 1.6, 1.8), concrete);
      top.position.set(0, 7.6, 0);
      portal.add(top);
      for (const x of [-8.1, 8.1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8.4, 1.8), concrete);
        p.position.set(x, 4.2, 0);
        portal.add(p);
      }
      // kutu ile portal arası dolgu (portal açıklığı dışı kapalı)
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(TW - 8.9, TH, 0.6), concrete);
        w.position.set(sx * (8.9 + (TW - 8.9) / 2), TH / 2, -sg * 0.3);
        portal.add(w);
      }
      const above = new THREE.Mesh(new THREE.BoxGeometry(17, TH - 8.4, 0.6), concrete);
      above.position.set(0, 8.4 + (TH - 8.4) / 2, -sg * 0.3);
      portal.add(above);
      scene.add(portal);
    }
    // tavan lambaları
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.1, 4), lampMat, Math.ceil((s1 - s0) / 10) * 2);
    let li = 0;
    for (let sS = s0 + 5; sS < s1; sS += 10) {
      line.frame(sS, P, T);
      line.right(T, R);
      q.setFromAxisAngle(up, Math.atan2(T.x, T.z));
      for (const lane of [-LANE, LANE]) {
        m4.compose(P.clone().addScaledVector(R, lane).setY(TH - 0.2), q, sc);
        lamps.setMatrixAt(li++, m4);
      }
    }
    lamps.count = li;
    scene.add(lamps);
  }
  world.tunnels = tunnels;

  // ---------- hat kenarı detayları (prosedürel dağılım): çakıl taşları, çalılar, kayalar ----------
  {
    const r = rng(1234);
    const nearStation = (sS) => line.stationS.some((x) => Math.abs(sS - x) < 105);
    const inTunnel = (sS) => tunnels.some(([a, b]) => sS > a - 30 && sS < b + 30);
    const Sw0 = line.stationS[0], Se0 = line.stationS[line.stationS.length - 1];
    const endZone = (sS) => sS < Sw0 + 330 && sS > Sw0 - 340 || sS > Se0 - 330;
    const odZone = (sS) => sS > line.stationS[11] - 340 && sS < line.stationS[11] - 60;
    const xoZone = (sS) => [12, 24].some((i) => sS > line.stationS[i] + 160 && sS < line.stationS[i] + 260);
    const ok = (sS) => !nearStation(sS) && !inTunnel(sS) && !endZone(sS) && !xoZone(sS);
    const m4s = new THREE.Matrix4(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), sc2 = new THREE.Vector3(), up2 = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), Rr = new THREE.Vector3(), Tt = new THREE.Vector3();
    const place = (inst, k, sS, lat, y, size, squash) => {
      line.frame(sS, vv, Tt); Rr.set(-Tt.z, 0, Tt.x);
      tmp.copy(vv).addScaledVector(Rr, lat); tmp.y = y;
      qq.setFromAxisAngle(up2, r() * 6.28);
      sc2.set(size * (0.8 + r() * 0.5), size * squash * (0.8 + r() * 0.5), size * (0.8 + r() * 0.5));
      m4s.compose(tmp, qq, sc2); inst.setMatrixAt(k, m4s);
      if (inst !== stones && blobs.count < 13990) { const bx = tmp.x, bz = tmp.z, bw = Math.max(sc2.x, sc2.z) * 2.7; blobAt(bx, bz, bw); }
    };
    const blobGeo = new THREE.PlaneGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
    const blobs = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: blobAlphaTex(), transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 14000);
    blobs.count = 0; blobs.renderOrder = 1; scene.add(blobs);
    const blobAt = (x, z, w) => { m4s.compose(vv.set(x, 0.06, z), qq.identity(), sc2.set(w, 1, w)); blobs.setMatrixAt(blobs.count++, m4s); };
    const mk = (geo, mat, cap) => { const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.castShadow = false; scene.add(im); return im; };
    const stones = mk(new THREE.DodecahedronGeometry(0.12, 1), new THREE.MeshLambertMaterial({ color: 0x8d8a85 }), 9000);
    const bushes = mk(new THREE.IcosahedronGeometry(1, quality >= 2 ? 1 : 0), new THREE.MeshLambertMaterial({ color: 0x4f7a3a }), quality >= 2 ? 3600 : quality === 1 ? 1800 : 900);
    const bushes2 = mk(new THREE.IcosahedronGeometry(1, quality >= 2 ? 1 : 0), new THREE.MeshLambertMaterial({ color: 0x6d8f45 }), quality >= 2 ? 2600 : quality === 1 ? 1300 : 600);
    const rocks = mk(new THREE.DodecahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0x7b7a74 }), 1800);
    for (let sS = 0; sS < line.L; sS += 1.6 + r() * 2.4) {
      if (!ok(sS) || stones.count >= 9000) continue;
      const sg = r() < 0.5 ? -1 : 1;
      place(stones, stones.count++, sS, sg * (7.7 + r() * 1.6), 0.12, 0.7 + r() * 0.8, 0.6);
    }
    for (let sS = 0; sS < line.L; sS += 1.1 + r() * 2.4) {
      if (!ok(sS)) continue;
      const sg = r() < 0.5 ? -1 : 1, lat = sg * (10.5 + r() * r() * 17);
      if (sg < 0 && odZone(sS)) continue;
      if (r() < 0.62) { if (bushes.count < bushes.instanceMatrix.count) place(bushes, bushes.count++, sS, lat, 0.5, 0.7 + r() * 0.9, 0.7); }
      else if (bushes2.count < bushes2.instanceMatrix.count) place(bushes2, bushes2.count++, sS, lat, 0.4, 0.5 + r() * 0.7, 0.6);
      if (r() < 0.18 && rocks.count < 1800) place(rocks, rocks.count++, sS + r() * 3, sg * (9.5 + r() * 14), 0.2, 0.35 + r() * 0.6, 0.65);
    }
    for (const im of [stones, bushes, bushes2, rocks, blobs]) im.instanceMatrix.needsUpdate = true;
    // balast kenarlarında temas gölgesi (yatak sınırından dışa doğru solar)
    const eTex = edgeAlphaTex();
    const eMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: eTex, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    for (const sg of [-1, 1]) {
      const pos = [], uvs = [], idx2 = [], n2 = Math.ceil((line.L + 280) / 8);
      for (let i = 0; i <= n2; i++) {
        const sS = -140 + ((line.L + 280) * i) / n2;
        line.frame(sS, vv, Tt); Rr.set(-Tt.z, 0, Tt.x);
        for (const [l, u] of [[7.6, 0], [9.8, 1]]) { const p = vv.clone().addScaledVector(Rr, sg * l); pos.push(p.x, 0.05, p.z); uvs.push(u, u); }
      }
      for (let i = 0; i < n2; i++) { const o = i * 2; idx2.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g2.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g2.setIndex(idx2);
      const em = new THREE.Mesh(g2, eMat); em.renderOrder = 1; scene.add(em);
    }
  }

  // ---------- şehir (binalar, ağaçlar) ----------
  const wt = windowTextures();
  const bmats = [];
  const mkBuildClass = (floors, count) => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * floors);
    const mat = new THREE.MeshLambertMaterial({ map: wt.day, emissiveMap: wt.lit, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0 });
    bmats.push(mat);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return { mesh, floors, count, used: 0 };
  };
  const QB = quality > 1 ? 1 : quality > 0 ? 0.6 : 0.4;
  const classes = [mkBuildClass(4, 700 * QB | 0), mkBuildClass(6, 800 * QB | 0), mkBuildClass(9, 600 * QB | 0), mkBuildClass(14, 250 * QB | 0)];
  world.dyn.litMats = bmats;
  const palette = [0xeeeae0, 0xe5d9c4, 0xd8c8b0, 0xf0e6d6, 0xcfd6da, 0xe9c9a8, 0xd9b99b, 0xf4f0e8];
  const city = (s) => {
    // merkez yoğunluk
    const km = (s / line.L) * line.totalKm;
    const c = Math.exp(-Math.pow((km - 17.5) / 5.5, 2));
    return c;
  };
  const stationNear = (s, d) => line.stationS.some((ss) => Math.abs(ss - s) < d);
  const inTunnel = (s) => tunnels.some(([a, b]) => s > a - 20 && s < b + 20);
  const placed = [], brec = [];
  let attempts = 0;
  while (attempts < 24000 && classes.reduce((a, c) => a + c.used, 0) < 2300 * QB) {
    attempts++;
    const s = r() * line.L;
    if (stationNear(s, 95)) continue;
    const side = r() > 0.5 ? 1 : -1;
    const lat = 38 + r() * 220;
    const cd = city(s);
    const floorsR = r();
    let ci = cd * 0.9 + 0.1 > floorsR ? (r() < cd ? 2 + (r() < 0.2 ? 1 : 0) : 1) : 0;
    if (r() > 0.2 + cd * 0.8 + (lat < 60 ? 0.2 : 0)) continue;
    const cl = classes[ci];
    if (cl.used >= cl.count) continue;
    line.frame(s, P, T);
    line.right(T, R);
    const pos = P.clone().addScaledVector(R, side * lat);
    const w = 14 + r() * 14, d = 12 + r() * 10, hh = cl.floors * 3.1;
    if (placed.some(([x, z, rr]) => Math.hypot(x - pos.x, z - pos.z) < rr + Math.max(w, d) * 0.8)) continue;
    placed.push([pos.x, pos.z, Math.max(w, d) * 0.8]);
    q.setFromAxisAngle(up, Math.atan2(T.x, T.z) + (r() < 0.1 ? 0.3 : 0));
    m4.compose(new V(pos.x, hh / 2, pos.z), q, new V(w, hh, d));
    brec.push({ x: pos.x, z: pos.z, yaw: Math.atan2(T.x, T.z), w, d, hh, fl: cl.floors });
    cl.mesh.setMatrixAt(cl.used, m4);
    cl.mesh.setColorAt(cl.used, new THREE.Color(palette[Math.floor(r() * palette.length)]));
    cl.used++;
  }
  for (const c of classes) {
    c.mesh.count = c.used;
    c.mesh.instanceMatrix.needsUpdate = true;
    if (c.mesh.instanceColor) c.mesh.instanceColor.needsUpdate = true;
    scene.add(c.mesh);
  }

  // bina detayları: çatı korkuluğu, merdiven kulesi/klima kutusu, su deposu, kat balkon silmeleri, giriş saçağı
  if (quality >= 1) {
    const bx = new THREE.BoxGeometry(1, 1, 1);
    const cap = Math.max(1, brec.length);
    const par = new THREE.InstancedMesh(bx, new THREE.MeshLambertMaterial({ color: 0xb9b2a6 }), cap * 4);
    const tow = new THREE.InstancedMesh(bx, new THREE.MeshLambertMaterial({ color: 0xa8a49c }), cap * 2);
    const tank = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), new THREE.MeshLambertMaterial({ color: 0x6b7480 }), cap);
    let nb = 0; for (const b of brec) nb += b.fl;
    const bal = new THREE.InstancedMesh(bx, new THREE.MeshLambertMaterial({ color: 0xc9c2b6 }), nb * 2 + cap);
    const awn = new THREE.InstancedMesh(bx, new THREE.MeshLambertMaterial({ color: 0x7a2f2a }), cap);
    const lp = new THREE.Vector3(), ls = new THREE.Vector3(), lq = new THREE.Quaternion(), upv = new THREE.Vector3(0, 1, 0), mm = new THREE.Matrix4();
    let ip = 0, it = 0, ik = 0, ib = 0, ia = 0;
    const put = (im, k, b, ox, oy, oz, sx, sy, sz) => { // bina yerel -> dünya
      const c = Math.cos(b.yaw), s2 = Math.sin(b.yaw);
      lp.set(b.x + ox * c + oz * s2, oy, b.z - ox * s2 + oz * c);
      lq.setFromAxisAngle(upv, b.yaw); ls.set(sx, sy, sz); mm.compose(lp, lq, ls); im.setMatrixAt(k, mm);
    };
    for (const b of brec) {
      const hw = b.w / 2, hd = b.d / 2, top = b.hh;
      put(par, ip++, b, 0, top + 0.45, hd - 0.15, b.w + 0.2, 0.9, 0.3); put(par, ip++, b, 0, top + 0.45, -hd + 0.15, b.w + 0.2, 0.9, 0.3);
      put(par, ip++, b, hw - 0.15, top + 0.45, 0, 0.3, 0.9, b.d); put(par, ip++, b, -hw + 0.15, top + 0.45, 0, 0.3, 0.9, b.d);
      put(tow, it++, b, hw * 0.35, top + 1.6, -hd * 0.3, 3.4, 3.2, 3.4);
      put(tow, it++, b, -hw * 0.45, top + 0.6, hd * 0.35, 2.2, 1.2, 1.6);
      put(tank, ik++, b, -hw * 0.3, top + 1.5, -hd * 0.45, 2.2, 2.4, 2.2);
      for (let f = 1; f < b.fl; f++) { const y = f * 3.1; put(bal, ib++, b, 0, y, hd + 0.35, b.w * 0.92, 0.18, 0.9); put(bal, ib++, b, 0, y, -hd - 0.35, b.w * 0.92, 0.18, 0.9); }
      put(awn, ia++, b, 0, 3.0, hd + 0.8, Math.min(b.w * 0.7, 9), 0.18, 1.7);
    }
    for (const [im, n] of [[par, ip], [tow, it], [tank, ik], [bal, ib], [awn, ia]]) { im.count = n; im.instanceMatrix.needsUpdate = true; im.castShadow = false; scene.add(im); }
  }

  // ağaçlar
  const treeN = quality > 1 ? 3200 : quality > 0 ? 1800 : 1000;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 2.4, 14), new THREE.MeshLambertMaterial({ color: 0x5b4330 }), treeN);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), treeN);
  let ti = 0;
  for (let k = 0; k < treeN * 3 && ti < treeN; k++) {
    const s = r() * line.L;
    if (stationNear(s, 75) || inTunnel(s)) continue;
    const side = r() > 0.5 ? 1 : -1;
    const lat = 24 + r() * 160;
    line.frame(s, P, T);
    line.right(T, R);
    const pos = P.clone().addScaledVector(R, side * lat);
    if (placed.some(([x, z, rr]) => Math.hypot(x - pos.x, z - pos.z) < rr + 2)) continue;
    const sz = 0.8 + r() * 1.2;
    m4.compose(new V(pos.x, 1.2 * sz, pos.z), q.identity(), new V(sz, sz, sz));
    trunks.setMatrixAt(ti, m4);
    m4.compose(new V(pos.x, 3.4 * sz, pos.z), q.identity(), new V(sz, sz * 1.2, sz));
    crowns.setMatrixAt(ti, m4);
    crowns.setColorAt(ti, new THREE.Color().setHSL(0.26 + r() * 0.07, 0.45, 0.2 + r() * 0.12));
    ti++;
  }
  trunks.count = crowns.count = ti;
  scene.add(trunks, crowns);

  // ---------- istasyonlar ----------
  buildLandmarks(scene, line, world);
  world.placed = placed;
  return world;
}

// ---------- istasyonlar ----------
function buildStations(scene, line, world, tunnels) {
  const P = new V(), T = new V(), R = new V();
  const plat = new THREE.MeshLambertMaterial({ color: 0xb4b7bb });
  const platDark = new THREE.MeshLambertMaterial({ color: 0x6e7074 });
  const yellow = new THREE.MeshLambertMaterial({ color: 0xf2c200 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1d6fa5, roughness: 0.4, metalness: 0.3, transparent: true, opacity: 0.88 });
  const post = new THREE.MeshLambertMaterial({ color: 0x4a4f55 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
  const barrierMat = new THREE.MeshLambertMaterial({ color: 0xff7a00 });
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
  world.dyn.lampsMat = lampMat;
  world.dyn.lampOff = new THREE.MeshBasicMaterial({ color: 0x444444 });

  line.stationS.forEach((s, i) => {
    const st = STATIONS[i];
    const g = new THREE.Group();
    line.frame(s, P, T);
    g.position.copy(P);
    g.rotation.y = Math.atan2(T.x, T.z) + Math.PI / 2; // local +x = hat yönü
    const inTun = !!st.ug;
    const S = {}; // durum
    // peron (yerel x: hat boyu, z: yanal)
    const p = new THREE.Mesh(new THREE.BoxGeometry(PLAT_LEN, 0.95, 6.2), plat);
    p.position.y = 0.475;
    p.receiveShadow = true; p.castShadow = true;
    g.add(p);
    for (const z of [-2.95, 2.95]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(PLAT_LEN, 0.03, 0.4), yellow);
      e.position.set(0, 0.96, z);
      g.add(e);
    }
    // peron sonu rampaları
    for (const sx of [-1, 1]) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 6.2), plat);
      ramp.position.set(sx * (PLAT_LEN / 2 + 2.2), 0.25, 0);
      ramp.rotation.z = sx * -0.17;
      g.add(ramp);
    }
    // tavan / saçak
    if (!inTun) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(PLAT_LEN - 8, 0.22, 6.8), canopyMat);
      roof.position.set(0, 4.5, 0);
      roof.castShadow = true;
      g.add(roof);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(PLAT_LEN - 8, 0.34, 0.2), white);
      edge.position.set(0, 4.62, 3.45);
      g.add(edge);
      const edge2 = edge.clone();
      edge2.position.z = -3.45;
      g.add(edge2);
      for (let x = -PLAT_LEN / 2 + 6; x <= PLAT_LEN / 2 - 6; x += 9) {
        for (const z of [-2.2, 2.2]) {
          const pp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 4.4, 14), post);
          pp.position.set(x, 2.7, z);
          g.add(pp);
        }
      }
    }
    // lambalar (geceleri yanar)
    const lamps = [];
    for (let x = -PLAT_LEN / 2 + 5; x <= PLAT_LEN / 2 - 5; x += 7) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.4), lampMat);
      l.position.set(x, inTun ? 6.8 : 4.36, 0);
      g.add(l);
      lamps.push(l);
    }
    S.lamps = lamps;
    // tabelalar
    const nameLines = [{ t: st.n.length > 24 ? (st.short || st.n) : st.n, font: 'bold 54px sans-serif', color: '#ffffff' }, { t: st.ilce.toLocaleUpperCase('tr') + '  •  BURSARAY', font: '30px sans-serif', color: '#bfe3ff' }];
    const tex = textTex(nameLines, 1024, 192, '#0e3b63', '#fff', 'bold 54px sans-serif');
    for (const sx of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.0), new THREE.MeshBasicMaterial({ map: tex }));
      sign.position.set(sx * (PLAT_LEN / 2 - 4), 2.6, 2.2);
      g.add(sign);
      const back = sign.clone();
      back.position.z = -2.2;
      back.rotation.y = Math.PI;
      g.add(back);
    }
    // büyük tabela direği
    const big = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7), new THREE.MeshBasicMaterial({ map: tex }));
    big.position.set(0, inTun ? 5.6 : 6.6, 3.3);
    const bigPole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 0.2), post);
    bigPole.position.set(-4.6, 4.5, 3.35);
    const bigPole2 = bigPole.clone();
    bigPole2.position.x = 4.6;
    g.add(big, bigPole, bigPole2);
    if (inTun) { g.remove(big, bigPole, bigPole2); }
    // banklar ve bilet gişesi
    for (const x of [-12, 12]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.6), new THREE.MeshLambertMaterial({ color: 0x3b4650 }));
      b.position.set(x, 1.2, 0);
      g.add(b);
    }
    for (let k = 0; k < 4; k++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, 0.9), new THREE.MeshLambertMaterial({ color: 0x2e3a44 }));
      t.position.set(PLAT_LEN / 2 - 7 + k * 1.2, 1.5, -1.8);
      g.add(t);
    }
    // giriş binası
    const side = i % 2 ? 1 : -1;
    const ent = new THREE.Group();
    const eb = new THREE.Mesh(new THREE.BoxGeometry(14, 4, 9), new THREE.MeshLambertMaterial({ color: 0xe4e6e8 }));
    eb.position.y = 2;
    eb.castShadow = true;
    ent.add(eb);
    const er = new THREE.Mesh(new THREE.BoxGeometry(15, 0.5, 10), new THREE.MeshLambertMaterial({ color: 0x1d6fa5 }));
    er.position.y = 4.25;
    ent.add(er);
    const eg = new THREE.Mesh(new THREE.BoxGeometry(9, 2.4, 0.1), new THREE.MeshPhongMaterial({ color: 0x1a2530, shininess: 90 }));
    eg.position.set(0, 1.5, 4.55);
    ent.add(eg);
    const esign = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.9), new THREE.MeshBasicMaterial({ map: textTex([{ t: 'BURSARAY', font: 'bold 60px sans-serif' }], 512, 96, '#c8202f', '#fff', 'bold 60px sans-serif') }));
    esign.position.set(0, 3.6, 4.58);
    ent.add(esign);
    ent.position.set(0, 0, side * 22);
    ent.rotation.y = side > 0 ? Math.PI : 0;
    g.add(ent);
    // yaya yolu
    const walk = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 22), new THREE.MeshLambertMaterial({ color: 0x9a968e }));
    walk.position.set(0, 0.05, side * 11 + 0);
    g.add(walk);

    // inşaat bariyeri (satın alınmamış)
    const bar = new THREE.Group();
    for (const sx of [-1, 1]) {
      for (const z of [-2.8, 2.8]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.1, 0.15), barrierMat);
        b.position.set(sx * (PLAT_LEN / 2 - 6), 1.5, z);
        bar.add(b);
      }
      for (const y of [1.65, 1.2]) {
        const tape = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 5.6), barrierMat);
        tape.position.set(sx * (PLAT_LEN / 2 - 6), y + 0.05, 0);
        bar.add(tape);
      }
    }
    const cone = new THREE.ConeGeometry(0.28, 0.7, 16);
    for (let k = -3; k <= 3; k++) {
      const c = new THREE.Mesh(cone, barrierMat);
      c.position.set(k * 6, 1.3, k % 2 ? 2.4 : -2.4);
      bar.add(c);
    }
    g.add(bar);
    S.bar = bar;
    S.plat = p;
    S.group = g;
    S.s = s;
    S.lampsOn = false;
    g.userData.station = i;
    scene.add(g);
    world.stations.push(S);
  });

  // satın alma işaretçisi
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 192;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  spr.scale.set(24, 9, 1);
  spr.renderOrder = 10;
  spr.visible = false;
  scene.add(spr);
  world.marker = {
    sprite: spr,
    set(i, label, sub, afford) {
      if (i < 0) { spr.visible = false; return; }
      spr.visible = true;
      line.frame(line.stationS[i], P, T);
      spr.position.set(P.x, 17, P.z);
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, 512, 192);
      g.fillStyle = afford ? 'rgba(18,140,70,0.94)' : 'rgba(30,40,55,0.92)';
      g.beginPath();
      g.roundRect(6, 6, 500, 150, 26);
      g.fill();
      g.strokeStyle = afford ? '#9bf5c4' : '#8fa4bd';
      g.lineWidth = 5;
      g.stroke();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = 'bold 46px sans-serif';
      g.fillText(label, 256, 68);
      g.font = '34px sans-serif';
      g.fillStyle = afford ? '#e6fff0' : '#b8c6d8';
      g.fillText(sub, 256, 120);
      g.fillStyle = afford ? 'rgba(18,140,70,0.94)' : 'rgba(30,40,55,0.92)';
      g.beginPath();
      g.moveTo(236, 156); g.lineTo(276, 156); g.lineTo(256, 186); g.fill();
      tex.needsUpdate = true;
    },
  };
}

export function setStationState(world, i, owned, level) {
  const S = world.stations[i];
  S.bar.visible = !owned;
  S.plat.material = owned ? S.plat.material : S.plat.material;
  S.owned = owned;
  S.level = level;
}

// ---------- simge yapılar ----------
function buildLandmarks(scene, line, world) {
  const P = new V(), T = new V(), R = new V();
  const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
  const rr = rng(99);
  const place = (i, lat, fn) => {
    line.frame(line.stationS[i], P, T);
    line.right(T, R);
    const g = new THREE.Group();
    g.position.copy(P).addScaledVector(R, lat);
    g.rotation.y = Math.atan2(T.x, T.z);
    fn(g);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
  };
  const add = (g, geo, m, x, y, z, ry = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    g.add(mesh);
    return mesh;
  };
  STATIONS.forEach((st, i) => {
    switch (st.lm) {
      case 'mosque': place(i, -62, (g) => {
        const stone = mat(0xd9ccb0), dome = mat(0x8a9a95), dark = mat(0x70787a);
        add(g, new THREE.BoxGeometry(50, 16, 34), stone, 0, 8, 0);
        for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) {
          const d = add(g, new THREE.SphereGeometry(5.2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), dome, -20 + a * 10, 16, -12 + b * 8);
          add(g, new THREE.CylinderGeometry(0.2, 0.2, 2.4, 14), mat(0xc9a227), -20 + a * 10, 22, -12 + b * 8);
        }
        for (const x of [-30, 30]) {
          add(g, new THREE.CylinderGeometry(1.6, 2.1, 32, 10), stone, x, 21, 18);
          add(g, new THREE.CylinderGeometry(2.8, 2.8, 0.7, 24), stone, x, 30, 18);
          add(g, new THREE.CylinderGeometry(2.1, 2.1, 0.6, 24), stone, x, 36, 18);
          add(g, new THREE.ConeGeometry(2.1, 18, 10), dark, x, 46.5, 18);
        }
        add(g, new THREE.BoxGeometry(60, 0.2, 52), mat(0x8a8d86), 0, 0.1, 6);
      }); break;
      case 'factory': place(i, 54, (g) => {
        const brick = mat(0xa7503a);
        add(g, new THREE.BoxGeometry(44, 10, 20), brick, 0, 5, 0);
        for (let k = 0; k < 4; k++) {
          const saw = add(g, new THREE.BoxGeometry(10, 5, 20), mat(0x6a6e72), -16 + k * 11, 12, 0);
          saw.rotation.z = 0.0;
        }
        add(g, new THREE.CylinderGeometry(1.4, 2.2, 32, 10), brick, 24, 26, 12);
        add(g, new THREE.CylinderGeometry(1.8, 1.4, 1.4, 20), mat(0x222222), 24, 52.5, 12);
        add(g, new THREE.BoxGeometry(18, 8, 16), mat(0xd7d2c6), -34, 4, 4);
      }); break;
      case 'stadium': place(i, -70, (g) => {
        const bowl = add(g, new THREE.CylinderGeometry(42, 32, 16, 28, 1, true), mat(0xd7d9dc, { side: THREE.DoubleSide }), 0, 8, 0);
        add(g, new THREE.CylinderGeometry(35, 32, 0.3, 28), mat(0x2f8f3a), 0, 0.2, 0);
        add(g, new THREE.RingGeometry(34, 44, 28).rotateX(-Math.PI / 2), mat(0x7e8286), 0, 0.15, 0);
        add(g, new THREE.TorusGeometry(40, 1.6, 6, 30).rotateX(Math.PI / 2), mat(0x1f6b3e), 0, 16.5, 0);
        for (const [x, z] of [[-34, -26], [34, -26], [-34, 26], [34, 26]]) {
          add(g, new THREE.CylinderGeometry(0.4, 0.5, 32, 5), mat(0x777b80), x, 14, z);
          add(g, new THREE.BoxGeometry(5, 2.5, 0.5), mat(0xf5f3d8), x, 29, z);
        }
      }); break;
      case 'campus': place(i, i === 0 ? -56 : 56, (g) => {
        for (let k = 0; k < 4; k++) add(g, new THREE.BoxGeometry(24, 11 + (k % 2) * 4, 14), mat(k % 2 ? 0xe5e7e9 : 0xd8dce0), -38 + k * 26, 6 + (k % 2) * 2, (k % 2) * 14);
        add(g, new THREE.CylinderGeometry(2.2, 2.2, 32, 8), mat(0xe9e2d2), 0, 14, -20);
        add(g, new THREE.ConeGeometry(2.8, 14, 8), mat(0x9b2d22), 0, 30.5, -20);
        add(g, new THREE.CylinderGeometry(1.3, 1.3, 0.3, 28).rotateX(Math.PI / 2), mat(0xffffff), 0, 23, -17.8);
      }); break;
      case 'hospital': place(i, 52, (g) => {
        add(g, new THREE.BoxGeometry(46, 20, 18), mat(0xf3f3f1), 0, 10, 0);
        add(g, new THREE.BoxGeometry(18, 28, 18), mat(0xe7ecef), -14, 14, 0);
        const cross = mat(0xd22b2b);
        add(g, new THREE.BoxGeometry(7, 2, 0.4), cross, 12, 17, 9.3);
        add(g, new THREE.BoxGeometry(2, 7, 0.4), cross, 12, 17, 9.3);
      }); break;
      case 'mall': place(i, -58, (g) => {
        add(g, new THREE.BoxGeometry(70, 14, 34), mat(0xe9e5dc), 0, 7, 0);
        add(g, new THREE.BoxGeometry(70, 1.6, 34.8), mat(0xc8202f), 0, 14.2, 0);
        const sgn = textTex([{ t: 'AVM', font: 'bold 120px sans-serif' }], 512, 192, '#1d6fa5', '#fff', 'bold 120px sans-serif');
        const pl = add(g, new THREE.PlaneGeometry(22, 8), new THREE.MeshBasicMaterial({ map: sgn }), 0, 10, 17.4);
        for (let k = 0; k < 6; k++) add(g, new THREE.BoxGeometry(2.6, 1.4, 5), mat([0xcc3333, 0x3366cc, 0x888888, 0xeeeeee][k % 4]), -30 + k * 4, 0.7, 28);
      }); break;
      case 'park': place(i, -48, (g) => {
        add(g, new THREE.CylinderGeometry(42, 32, 0.2, 30), mat(0x4f9a46), 0, 0.1, 0);
        add(g, new THREE.CylinderGeometry(11, 22, 0.25, 24), new THREE.MeshPhongMaterial({ color: 0x3f8fc9, shininess: 90 }), 0, 0.22, -6);
        for (let k = 0; k < 40; k++) {
          const a = rr() * Math.PI * 2, d = 14 + rr() * 24;
          add(g, new THREE.CylinderGeometry(0.25, 0.3, 3, 5), mat(0x5b4330), Math.cos(a) * d, 1.5, Math.sin(a) * d);
          add(g, new THREE.IcosahedronGeometry(2.4, 1), mat(0x2f7a38), Math.cos(a) * d, 4.6, Math.sin(a) * d);
        }
        add(g, new THREE.CylinderGeometry(4, 4, 0.5, 8), mat(0xe6dcc9), 22, 0.35, 10);
        add(g, new THREE.ConeGeometry(5, 3, 8), mat(0x9b2d22), 22, 4.8, 10);
        for (const a of [0, 1, 2, 3]) add(g, new THREE.CylinderGeometry(0.15, 0.15, 3.2, 14), mat(0xffffff), 22 + Math.cos(a * Math.PI / 2) * 3, 2.1, 10 + Math.sin(a * Math.PI / 2) * 3);
      }); break;
      case 'plaza': place(i, -40, (g) => {
        add(g, new THREE.BoxGeometry(50, 0.2, 36), mat(0xb9b2a4), 0, 0.1, 0);
        add(g, new THREE.CylinderGeometry(6, 14, 1.2, 20), mat(0x9aa0a5), 0, 0.6, 0);
        add(g, new THREE.CylinderGeometry(5, 14, 0.3, 20), new THREE.MeshPhongMaterial({ color: 0x47a5d8, shininess: 100 }), 0, 1.25, 0);
        add(g, new THREE.BoxGeometry(3, 4, 3), mat(0xc9ccd0), 0, 3, 14);
        add(g, new THREE.CylinderGeometry(0.8, 0.9, 3, 8), mat(0x8e6b3c), 0, 7, 14);
        add(g, new THREE.SphereGeometry(1, 16, 12), mat(0x8e6b3c), 0, 9, 14.4).scale.set(1.3, 1.6, 2.2);
      }); break;
      case 'bridge': place(i, 0, (g) => {
        add(g, new THREE.BoxGeometry(400, 0.12, 24), new THREE.MeshPhongMaterial({ color: 0x3d86b5, shininess: 100, transparent: true, opacity: 0.9 }), 0, 0.09, 0);
        add(g, new THREE.BoxGeometry(14.6, 0.3, 17.5), mat(0x9d9fa3), 0, 0.2, 0);
        for (const x of [-7.4, 7.4]) add(g, new THREE.BoxGeometry(0.4, 1.1, 17.5), mat(0x777b80), x, 1.1, 0);
      }); break;
      case 'village': place(i, -50, (g) => {
        for (let k = 0; k < 14; k++) {
          const x = -40 + (k % 7) * 13 + (rr() - 0.5) * 3, z = -8 + Math.floor(k / 7) * 17 + (rr() - 0.5) * 3;
          const w = 8 + rr() * 3, d = 8 + rr() * 3;
          add(g, new THREE.BoxGeometry(w, 4.2, d), mat(0xe6dcc6), x, 2.1, z);
          add(g, new THREE.BoxGeometry(w + 0.3, 3.2, d + 0.3), mat(0x8b6b4a), x, 5.8, z);
          const roof = add(g, new THREE.ConeGeometry(Math.max(w, d) * 0.78, 3.2, 4), mat(0xa6492f), x, 9, z);
          roof.rotation.y = Math.PI / 4;
        }
        add(g, new THREE.CylinderGeometry(2, 2.4, 32, 8), mat(0xe9e3d3), 40, 10, 14);
        add(g, new THREE.ConeGeometry(2.6, 5.5, 16), mat(0x7b8a8c), 40, 22.7, 14);
      }); break;
      case 'industry': place(i, 54, (g) => {
        for (let k = 0; k < 4; k++) add(g, new THREE.BoxGeometry(20, 8 + (k % 2) * 2, 26), mat(k % 2 ? 0xc6cacd : 0xb2b8bd), -36 + k * 24, 4 + (k % 2), 0);
        for (let k = 0; k < 3; k++) add(g, new THREE.CylinderGeometry(3, 3, 14, 10), mat(0xdfe3e6), -20 + k * 8, 7, 24);
      }); break;
      case 'training': place(i, 56, (g) => {
        for (let k = 0; k < 2; k++) {
          add(g, new THREE.BoxGeometry(60, 0.15, 38), mat(0x3a963f), 0, 0.1, -20 + k * 46);
          add(g, new THREE.BoxGeometry(0.4, 0.2, 38), mat(0xffffff), 0, 0.2, -20 + k * 46);
        }
        add(g, new THREE.BoxGeometry(24, 7, 10), mat(0xeeeeee), -36, 3.5, 12).rotation.y = 0;
        add(g, new THREE.BoxGeometry(24, 1, 10.6), mat(0x1f6b3e), -36, 7.4, 12);
      }); break;
      case 'terminal': place(i, 50, (g) => {
        add(g, new THREE.BoxGeometry(60, 0.8, 24), mat(0xcfd2d4), 0, 4.8, 0);
        for (const x of [-26, 0, 26]) add(g, new THREE.BoxGeometry(1, 4.8, 1), mat(0x6c7075), x, 2.4, 10);
        for (let k = 0; k < 5; k++) add(g, new THREE.BoxGeometry(2.6, 3, 12), mat(k % 2 ? 0xc8202f : 0x1d6fa5), -22 + k * 11, 1.7, -2);
        const sg = textTex([{ t: 'KESTEL', font: 'bold 110px sans-serif' }], 512, 192, '#0e3b63', '#fff', 'bold 110px sans-serif');
        add(g, new THREE.PlaneGeometry(14, 5), new THREE.MeshBasicMaterial({ map: sg }), 0, 8.4, 12.5);
      }); break;
      default: break;
    }
  });
}

// ---------- peron yolcuları ----------
function buildPeople(scene, line, world) {
  const per = 12;
  const geo = new THREE.CapsuleGeometry(0.24, 0.8, 6, 12);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), STATIONS.length * per);
  const rr = rng(55);
  const base = [];
  const m4 = new THREE.Matrix4();
  STATIONS.forEach((_, i) => {
    const S = world.stations[i];
    for (let k = 0; k < per; k++) {
      const local = new V((rr() - 0.5) * (PLAT_LEN - 12), 1.0 + 0.62, (rr() - 0.5) * 4.6);
      const w = local.clone().applyMatrix4(S.group.matrixWorld.identity().compose(S.group.position, S.group.quaternion, new V(1, 1, 1)));
      base.push(w);
      mesh.setColorAt(i * per + k, new THREE.Color().setHSL(rr(), 0.5, 0.35 + rr() * 0.25));
    }
  });
  world.people = {
    mesh, per, base,
    set(i, count) {
      for (let k = 0; k < per; k++) {
        const w = base[i * per + k];
        const s = k < count ? 1 : 0.0001;
        m4.compose(w, new THREE.Quaternion(), new V(s, s, s));
        mesh.setMatrixAt(i * per + k, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
  for (let i = 0; i < STATIONS.length; i++) world.people.set(i, 0);
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
}

// ---------- gece/gündüz ----------
export function applyNight(world, n) {
  world.night = n;
  const d = world.dyn;
  for (const m of d.litMats) m.emissiveIntensity = n * 0.9;
}
export function applyStationLamps(world) {
  // owned istasyon lambaları gece daha parlak; sahipsizler sönük
  for (const S of world.stations) {
    const on = !!S.owned;
    if (on !== S.lampsOn) {
      for (const l of S.lamps) l.material = on ? world.dyn.lampsMat : world.dyn.lampOff;
      S.lampsOn = on;
    }
  }
}
