import * as THREE from 'three';

// Kullanıcının GreenCity modeli (iç + dış). Model tek parça bir "set" (4 modül, uçlarda kabin).
// Burada: ölçeklenir, araç yerel eksenine (z = tren yönü, x = genişlik) çevrilir, kapı boşlukları açılır,
// yürünebilir zemin ızgarası ve oturak noktaları çıkarılır.
export const MODELS = {};
export const GM = (type) => MODELS[type] || null;

// Model başına ayarlar (birimler: model birimi; yLo/yHi/farH metre)
const CFG = {
  grencity: {
    floor: 'Ic_floor', keep: /^Ic_(yellow|orange|red|blue|light|led|scr)/, block: /^Ic_(grey|black|fab|steel|wall|coat|jean|skin)/,
    glass: /^Ic_glass/, noEmis: /^Ic_(led|scr|glass)/, seatPart: /^Ic_(black|fab|grey)/, seatBand: [0.34, 0.62],
    btn: 'Ic_blue', btnOff: 0.0285, hw: 0.0215, inX: 0.065, outX: 0.105, leafX: 0.09, doorH: 1.9, farH: [2.9, 1.35], farColor: 0xa9c468,
  },
  b80: {
    floor: 'Zemin', keep: /^(Sari_Direk|Isik|Afis|Kirmizi|Tabela|Beyaz)/, block: /^(Koltuk|Gri_Panel|Duvar_Krem|Koruk|Celik)/,
    glass: /^Cam$/, noEmis: /^(Isik|Tabela|Cam|Afis)/, seatPart: /^Koltuk/, seatBand: [0.4, 0.62],
    doorsX: [-0.6125, -0.483, -0.31, -0.105, 0.11, 0.307, 0.495], hw: 0.025, inX: 0.062, outX: 0.098, leafX: 0.09, doorH: 2.05, farH: [3.6, 1.3], farColor: 0xa9c468,
  },
};
const partName = (m) => { if (/^Ic_/.test(m.name)) return m.name; const mt = Array.isArray(m.material) ? m.material[0] : m.material; return (mt && mt.name) || m.name || ''; };

function bake(mesh, M, N) {
  const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
  const cnt = p.count;
  const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < cnt; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(M); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    if (n) { v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z; }
    if (u) { uv[i * 2] = u.getX(i); uv[i * 2 + 1] = u.getY(i); }
  }
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  ng.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: cnt }, (_, i) => i);
  ng.setIndex(new THREE.BufferAttribute(idx, 1));
  return ng;
}

// ----- üçgenleri kutuya göre kes (kutunun içi atılır) -----
function splitPoly(poly, axis, val) {
  const ge = [], lt = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a[axis] - val, db = b[axis] - val;
    if (da >= 0) ge.push(a); else lt.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db), c = new Array(8);
      for (let k = 0; k < 8; k++) c[k] = a[k] + (b[k] - a[k]) * t;
      c[axis] = val; ge.push(c); lt.push(c);
    }
  }
  return [ge, lt];
}
// poli: [x,y,z,nx,ny,nz,u,v]
function outsideParts(poly, box) {
  const outs = [];
  let inside = poly;
  for (let a = 0; a < 3 && inside.length >= 3; a++) {
    let [ge, lt] = splitPoly(inside, a, box[a]); // alt sınır
    if (lt.length >= 3) outs.push(lt);
    inside = ge; if (inside.length < 3) break;
    [ge, lt] = splitPoly(inside, a, box[a + 3]); // üst sınır
    if (ge.length >= 3) outs.push(ge);
    inside = lt;
  }
  return outs;
}
function clipGeometry(g, boxes) {
  const pos = g.attributes.position.array, nor = g.attributes.normal.array, uv = g.attributes.uv.array;
  const idx = g.index.array;
  const keep = [];
  const addV = [];
  let nv = g.attributes.position.count;
  const vert = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]];
  let clipped = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ax = pos[a * 3], bx = pos[b * 3], cx = pos[c * 3];
    const ay = pos[a * 3 + 1], by = pos[b * 3 + 1], cy = pos[c * 3 + 1];
    const az = pos[a * 3 + 2], bz = pos[b * 3 + 2], cz = pos[c * 3 + 2];
    const mnx = Math.min(ax, bx, cx), mxx = Math.max(ax, bx, cx);
    if (mxx < 0.9 && mnx > -0.9) { keep.push(a, b, c); continue; }
    const mny = Math.min(ay, by, cy), mxy = Math.max(ay, by, cy);
    const mnz = Math.min(az, bz, cz), mxz = Math.max(az, bz, cz);
    let hit = null;
    for (const bx2 of boxes) {
      if (mxx < bx2[0] || mnx > bx2[3] || mxy < bx2[1] || mny > bx2[4] || mxz < bx2[2] || mnz > bx2[5]) continue;
      (hit || (hit = [])).push(bx2);
    }
    if (!hit) { keep.push(a, b, c); continue; }
    clipped++;
    let pieces = [[vert(a), vert(b), vert(c)]];
    pieces = pieces.map((p) => p);
    for (const bx2 of hit) {
      const next = [];
      for (const p of pieces) {
        // kutu ile örtüşmüyorsa olduğu gibi bırak
        let o = false;
        for (const q of p) if (q[0] >= bx2[0] && q[0] <= bx2[3] && q[1] >= bx2[1] && q[1] <= bx2[4] && q[2] >= bx2[2] && q[2] <= bx2[5]) { o = true; break; }
        const parts = outsideParts(p, bx2);
        if (!o && parts.length === 1 && parts[0].length === p.length) next.push(p); else for (const q of parts) next.push(q);
      }
      pieces = next;
    }
    for (const poly of pieces) {
      for (let k = 1; k < poly.length - 1; k++) {
        for (const q of [poly[0], poly[k], poly[k + 1]]) { addV.push(q); keep.push(nv++); }
      }
    }
  }
  const total = g.attributes.position.count + addV.length;
  const np = new Float32Array(total * 3), nn = new Float32Array(total * 3), nu = new Float32Array(total * 2);
  np.set(pos); nn.set(nor); nu.set(uv);
  const o0 = g.attributes.position.count;
  addV.forEach((q, i) => { const j = o0 + i; np[j * 3] = q[0]; np[j * 3 + 1] = q[1]; np[j * 3 + 2] = q[2]; nn[j * 3] = q[3]; nn[j * 3 + 1] = q[4]; nn[j * 3 + 2] = q[5]; nu[j * 2] = q[6]; nu[j * 2 + 1] = q[7]; });
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(np, 3));
  ng.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
  ng.setAttribute('uv', new THREE.BufferAttribute(nu, 2));
  ng.setIndex(new THREE.BufferAttribute(Uint32Array.from(keep), 1));
  return [ng, clipped];
}

export function processTrainModel(type, root, { carStep, floorY, refStep }) {
  const hFix = (refStep || carStep) / carStep; // aralık nedeniyle küçülen ölçeği oturak bandı için telafi et
  const C = CFG[type];
  const KEEP_NAMES = C.keep, BLOCK_NAMES = C.block;
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((n) => { if (n.isMesh) meshes.push(n); });
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const longX = size.x >= size.z;
  const len = longX ? size.x : size.z;
  const s = carStep / len;
  // modelin uzun ekseni -> z
  const R = new THREE.Matrix4().makeRotationY(longX ? Math.PI / 2 : 0);
  const floorMesh = meshes.find((m) => partName(m) === C.floor);
  const fb = floorMesh ? new THREE.Box3().setFromObject(floorMesh) : null;
  const floorTop = fb ? fb.max.y : box.min.y + size.y * 0.3;
  const S = new THREE.Matrix4().makeScale(s, s, s);
  const T = new THREE.Matrix4().makeTranslation(0, floorY - floorTop * s, 0);
  const holderM = new THREE.Matrix4().multiplyMatrices(T, new THREE.Matrix4().multiplyMatrices(S, R));

  // ---- pişir ----
  const parts = [];
  for (const m of meshes) {
    const M = new THREE.Matrix4().multiplyMatrices(holderM, m.matrixWorld);
    const N = new THREE.Matrix3().getNormalMatrix(M);
    const g = bake(m, M, N);
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    parts.push({ name: partName(m), geo: g, mat: mats[0], src: m });
  }
  // dış gövde = dokulu en büyük parça
  let ext = parts[0];
  for (const p of parts) if (p.geo.attributes.position.count > ext.geo.attributes.position.count) ext = p;
  ext.isExt = true;

  // ---- kapı konumları (Ic_blue butonlarından) ----
  const blue = C.btn ? parts.find((p) => p.name === C.btn) : null;
  const doors = [];
  if (blue) {
    const a = blue.geo.attributes.position.array;
    const pts = [];
    for (let i = 0; i < a.length; i += 3) if (a[i] > 0) pts.push(a[i + 2]);
    pts.sort((x, y) => x - y);
    let cur = null; const cl = [];
    for (const z of pts) { if (cur && z - cur.mx < 0.25) { cur.mx = z; cur.sum += z; cur.n++; } else cl.push(cur = { mx: z, sum: z, n: 1 }); }
    const dz = 0.0285 * s * (longX ? 1 : -1); // model x'te -0.0285 => z'de +0.0285*s
    for (const c of cl) doors.push(+((c.sum / c.n) + dz).toFixed(3));
  }
  if (C.doorsX) for (const x of C.doorsX) doors.push(+((longX ? -x : x) * s).toFixed(3));
  doors.sort((a, b) => a - b);
  const hw = C.hw * s;           // kapı yarı genişliği (m)
  const yLo = floorY - 0.08, yHi = floorY + C.doorH;
  const wallIn = C.inX * s, wallOut = C.outX * s;
  const boxes = [];
  for (const dzc of doors) for (const sg of [-1, 1]) boxes.push(sg > 0 ? [wallIn, yLo, dzc - hw, wallOut, yHi, dzc + hw] : [-wallOut, yLo, dzc - hw, -wallIn, yHi, dzc + hw]);
  let clippedN = 0;
  for (const p of parts) {
    if (KEEP_NAMES.test(p.name)) continue;
    const [ng, n] = clipGeometry(p.geo, boxes); p.geo.dispose(); p.geo = ng; clippedN += n;
  }

  // ---- yürünebilir ızgara ----
  const CELL = 0.1, X0 = -1.5, Z0 = -carStep / 2 - 0.5, NX = 30, NZ = Math.ceil((carStep + 1) / CELL);
  const floorG = new Uint8Array(NX * NZ), block = new Uint8Array(NX * NZ);
  const cx = (x) => Math.floor((x - X0) / CELL), cz = (z) => Math.floor((z - Z0) / CELL);
  const fl = parts.find((p) => p.name === C.floor);
  if (fl) {
    const pa = fl.geo.attributes.position.array, ix = fl.geo.index.array;
    for (let t = 0; t < ix.length; t += 3) {
      let mnx = 9, mxx = -9, mnz = 9, mxz = -9, ymin = 9;
      for (let k = 0; k < 3; k++) { const i = ix[t + k]; mnx = Math.min(mnx, pa[i * 3]); mxx = Math.max(mxx, pa[i * 3]); mnz = Math.min(mnz, pa[i * 3 + 2]); mxz = Math.max(mxz, pa[i * 3 + 2]); ymin = Math.min(ymin, pa[i * 3 + 1]); }
      if (ymin < floorY - 0.05) continue; // üst yüz
      for (let ci = cx(mnx); ci <= cx(mxx); ci++) for (let cj = cz(mnz); cj <= cz(mxz); cj++) if (ci >= 0 && ci < NX && cj >= 0 && cj < NZ) floorG[ci * NZ + cj] = 1;
    }
  }
  const R_BLK = 3; // 0.3 m
  const mark = (x, z, r) => {
    const ci = cx(x), cj = cz(z);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a * a + b * b <= r * r) { const i = ci + a, j = cj + b; if (i >= 0 && i < NX && j >= 0 && j < NZ) block[i * NZ + j] = 1; }
  };
  const yA = floorY + 0.12, yB = floorY + 1.5;
  for (const p of parts) {
    if (!BLOCK_NAMES.test(p.name)) continue;
    const a = p.geo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) if (a[i + 1] > yA && a[i + 1] < yB) mark(a[i], a[i + 2], p.name === 'Ic_wall' ? 2 : R_BLK - 1);
  }
  // ---- oturaklar: minder yüksekliğinden küme ----
  const seatCell = new Uint8Array(NX * NZ);
  for (const p of parts) {
    if (!C.seatPart.test(p.name)) continue;
    const a = p.geo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      const h = (a[i + 1] - floorY) * hFix;
      if (h > C.seatBand[0] && h < C.seatBand[1] && Math.abs(a[i]) > 0.45 * hFix * 0.93 && Math.abs(a[i]) < 1.3 / hFix) { const ci = cx(a[i]), cj = cz(a[i + 2]); for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const i2 = ci + da, j2 = cj + db; if (i2 >= 0 && i2 < NX && j2 >= 0 && j2 < NZ) seatCell[i2 * NZ + j2] = 1; } }
    }
  }
  const seats = [];
  const seen = new Uint8Array(NX * NZ);
  for (let ci = 0; ci < NX; ci++) for (let cj = 0; cj < NZ; cj++) {
    if (!seatCell[ci * NZ + cj] || seen[ci * NZ + cj]) continue;
    const st = [[ci, cj]]; seen[ci * NZ + cj] = 1;
    let mnx = ci, mxx = ci, mnz = cj, mxz = cj, n = 0;
    while (st.length) {
      const [i, j] = st.pop(); n++;
      mnx = Math.min(mnx, i); mxx = Math.max(mxx, i); mnz = Math.min(mnz, j); mxz = Math.max(mxz, j);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const a = i + di, b = j + dj;
        if (a >= 0 && a < NX && b >= 0 && b < NZ && seatCell[a * NZ + b] && !seen[a * NZ + b]) { seen[a * NZ + b] = 1; st.push([a, b]); }
      }
    }
    const w = (mxx - mnx + 1) * CELL, l = (mxz - mnz + 1) * CELL;
    if (n < 9) continue;
    const xc = X0 + (mnx + mxx + 1) / 2 * CELL, zc = Z0 + (mnz + mxz + 1) / 2 * CELL;
    const along = l >= w; // uzun yön
    const L = along ? l : w;
    const k = Math.max(1, Math.round(L / 0.5));
    for (let q = 0; q < k; q++) {
      const off = (q + 0.5) / k * L - L / 2;
      seats.push(along ? { x: xc, z: zc + off, sx: Math.sign(xc) } : { x: xc + off, z: zc, sx: Math.sign(xc + off) });
    }
  }
  const walk = (x, z) => {
    const i = cx(x), j = cz(z);
    if (i < 0 || i >= NX || j < 0 || j >= NZ) return false;
    return floorG[i * NZ + j] === 1 && block[i * NZ + j] === 0;
  };

  // ---- grupları kur ----
  const extGeo = ext.geo;
  const extMat = ext.mat.clone();
  if (extMat.map) { extMat.emissiveMap = extMat.map; extMat.emissive = new THREE.Color(0x9a9a9a); extMat.emissiveIntensity = 0.2; }
  extMat.side = THREE.FrontSide;
  const inner = [];
  const intMats = [];
  for (const p of parts) {
    if (p.isExt) continue;
    const m = p.mat.clone();
    if (C.glass.test(p.name)) { m.transparent = true; m.opacity = 0.12; m.depthWrite = false; m.color = new THREE.Color(0xbcd4e0); m.side = THREE.DoubleSide; }
    else if (m.color && !C.noEmis.test(p.name)) { m.emissive = m.color.clone(); m.emissiveIntensity = 0.2; intMats.push(m); }
    inner.push({ name: p.name, geo: p.geo, mat: m });
  }
  const st = { active: true, type, doors, seats, walk, intMats, extMat, floorY, len: carStep, hw, yLo, yHi, scale: s, leafX: C.leafX * s, farH: C.farH, farColor: C.farColor };
  st.grid = { floorG, block, NX, NZ, CELL, X0, Z0 };
  st.info = `Ölçek: ${s.toFixed(2)}\nKapı sayısı (taraf başına): ${doors.length}\nKapı z (m): ${doors.map((d) => d.toFixed(1)).join(', ')}\nOturak: ${seats.length}\nKesilen üçgen: ${clippedN}\nParçalar: ${parts.map((p) => p.name || 'dış gövde').join(', ')}`;
  MODELS[type] = st;
  return { extGeo, extMat, inner, doors, hw, yLo, yHi, floorY, seats, st, size: [size.x * s, size.y * s, size.z * s] };
}
