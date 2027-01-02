import * as THREE from 'three';
import { STATIONS, fmt } from './data.js';
import { buildLine, buildWorld, applyNight, LANE, rng, endLat, XO } from './world.js';
import MODELS_DATA from './model_data.js';
import SOUND_DATA from './sound_data.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { processTrainModel } from './gcmodel.js';
import { createRain, createWeather } from './rain.js';
import { createMotionBlur } from './mblur.js';
import { startRemote } from './remote.js';
import { setExternalModel, updateExternal, createDetailTrain, createFarTrain, SPECS, CAR_N, CAR_STEP, SET_LEN, W as CAR_W, FLOOR, DOORS_Z, doorsOf, GM, MODELS, setTrainPack, updateBellows, BELLOWS_GAP } from './trains.js';
import { buildDistricts } from './districts.js';
import { buildStationVisual, makeColliders, floorAt, drawBoard, ST } from './station.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const V = THREE.Vector3;
const NS = STATIONS.length;
const R_CLOCK = 3; // 1 gerçek sn = 3 oyun sn
const FARES = { tam: 50, ogrenci: 12.5 };
const trf = (n) => n.toFixed(2).replace('.', ',') + ' TL';

// ---------- kayıt ----------
let fogFarBase = 0;
const save = { score: 0, coins: 0, missions: 0, rides: 0, ach: {}, mission: null, music: true, card: 'ogrenci', bal: 100, cash: 300, visited: [0], sens: 1, tts: true, mute: false, rain: 1, mb: -1, cg: -1, q: -1, started: false, taps: 0 };
try { const o = JSON.parse(localStorage.getItem('bursaray_fp_v1') || 'null'); if (o) Object.assign(save, o); } catch (e) {}
function persist() { try { localStorage.setItem('bursaray_fp_v1', JSON.stringify(save)); } catch (e) {} }
if (save.q < 0 || save.v !== 4) { save.q = Math.min(Math.max(save.q, 0), 1); save.v = 4; save.tts = false; }

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.type = THREE.PCFShadowMap; // PCF: shadow.radius ile yumuşaklık ayarlanabilir
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbfdcf2, 250, 2800);
const camera = new THREE.PerspectiveCamera(70, 1, 0.12, 9000);
camera.rotation.order = 'YXZ';
scene.add(camera);
const cabin = new THREE.PointLight(0xfff4e0, 0, 14, 1.6);
camera.add(cabin);

const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x6a6a55, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dd, 2.2);
sun.shadow.camera.left = -70; sun.shadow.camera.right = 70; sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 500; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3.2;
scene.add(sun, sun.target);

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x4a90d9) }, bot: { value: new THREE.Color(0xbfdcf2) } },
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y*1.4+0.12,0.0,1.0); gl_FragColor = vec4(mix(bot, top, pow(h,0.65)),1.0); }',
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 40, 28), skyMat);
scene.add(sky);
const starGeo = new THREE.BufferGeometry();
{ const p = []; for (let i = 0; i < 900; i++) { const a = Math.random() * 6.283, b = Math.acos(Math.random() * 0.95 + 0.04); p.push(Math.sin(b) * Math.cos(a) * 4800, Math.cos(b) * 4800, Math.sin(b) * Math.sin(a) * 4800); } starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 9, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
scene.add(stars);
const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(150, 24), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false, depthWrite: false }));
const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(100, 24), new THREE.MeshBasicMaterial({ color: 0xdfe6f5, fog: false, depthWrite: false }));
scene.add(sunDisc, moonDisc);
const pal = {
  day: { top: new THREE.Color(0x3f86d6), bot: new THREE.Color(0xbddcf4) },
  dusk: { top: new THREE.Color(0x35487a), bot: new THREE.Color(0xf0a560) },
  night: { top: new THREE.Color(0x040916), bot: new THREE.Color(0x111a32) },
};
const tmpC = new THREE.Color();

function applyQuality() {
  renderer.setPixelRatio([0.65, 0.85, Math.min(window.devicePixelRatio || 1, 1.5)][save.q]);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = save.q >= 2;
  sun.castShadow = save.q >= 2;
  sun.shadow.mapSize.set(save.q === 2 ? 2048 : 1024, save.q === 2 ? 2048 : 1024);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  scene.fog.far = fogFarBase = [1100, 1800, 2800][save.q];
  scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true)); });
  $('qLabel').textContent = ['Düşük', 'Orta', 'Yüksek'][save.q];
}

// ---------- hat & dünya ----------
const line = buildLine();
const world = buildWorld(scene, line, save.q); // kalite değişince yeniden açılışta etkili
const colliders = makeColliders();
const sv = [];
for (let i = 0; i < NS; i++) sv.push(buildStationVisual(scene, line, i, world));
const districts = buildDistricts(scene, line, world);
const P = new V(), T = new V(), Rr = new V(), P2 = new V(), T2 = new V();
const stFrames = line.stationS.map((s) => { const p = new V(), t = new V(); line.frame(s, p, t); return { p, t, r: new V(-t.z, 0, t.x), yaw: Math.atan2(-t.z, t.x) }; });
const toLocal = (i, wx, wz) => { const f = stFrames[i]; const dx = wx - f.p.x, dz = wz - f.p.z; return [dx * f.t.x + dz * f.t.z, dx * f.r.x + dz * f.r.z]; };
const toWorld = (i, lx, lz) => { const f = stFrames[i]; return [f.p.x + f.t.x * lx + f.r.x * lz, f.p.z + f.t.z * lx + f.r.z * lz]; };

// hatta en yakın nokta
function nearest(wx, wz, hint) {
  const N = line.N, pts = line.pts;
  let lo = 0, hi = N;
  if (hint >= 0) { lo = Math.max(0, hint - 40); hi = Math.min(N, hint + 40); }
  let bi = lo, bd = 1e18;
  for (let i = lo; i <= hi; i++) { const dx = wx - pts[i].x, dz = wz - pts[i].z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } }
  const t = line.tans[bi];
  const lat = (wx - pts[bi].x) * -t.z + (wz - pts[bi].z) * t.x;
  return { i: bi, s: bi * line.ds, lat, d: Math.sqrt(bd) };
}

// çit (hat boyunca)
{
  const fm = new THREE.MeshLambertMaterial({ color: 0x8a8d90 });
  const pts = [];
  for (const sg of [-1, 1]) {
    const L = line.L;
    const n = Math.floor(L / 6);
    const geo = new THREE.BoxGeometry(0.15, 1.1, 6.1);
    const im = new THREE.InstancedMesh(geo, fm, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V(0, 1, 0);
    for (let k = 0; k < n; k++) {
      line.frame(k * 6 + 3, P, T);
      Rr.set(-T.z, 0, T.x);
      q.setFromAxisAngle(up, Math.atan2(T.x, T.z));
      m4.compose(new V(P.x + Rr.x * sg * 9.7, 0.55, P.z + Rr.z * sg * 9.7), q, new V(1, 1, 1));
      im.setMatrixAt(k, m4);
    }
    scene.add(im);
  }
}

// ---------- araba trafiği ----------
const cars = (() => {
  const n = 120;
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.75, 4.2), new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
  const cab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.6, 2.2), new THREE.MeshLambertMaterial({ color: 0x1a2630 }), n);
  const rr = rng(5);
  const list = [];
  const cols = [0xc8202f, 0xeeeeee, 0x2b4a7a, 0x222222, 0xd8b230, 0x7d8b8f, 0xffffff, 0x3a7d44];
  for (let i = 0; i < n; i++) {
    const sg = i % 2 ? 1 : -1;
    list.push({ s: rr() * line.L, sg, v: 8 + rr() * 6, lane: sg * (ST.ROAD0 + (sg > 0 ? 3.0 : 7.0)) });
    body.setColorAt(i, new THREE.Color(cols[Math.floor(rr() * cols.length)]));
  }
  scene.add(body, cab);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V(0, 1, 0);
  let tick = 0; const pv = new V(), one = new V(1, 1, 1);
  return {
    update(dt) {
      tick ^= 1; if (tick) return; dt *= 2;
      list.forEach((c, i) => {
        c.s += c.sg * c.v * dt; // sağ şerit: sg>0 doğuya
        if (c.s > line.L + 100) c.s = -100; if (c.s < -100) c.s = line.L + 100;
        line.frame(c.s, P, T); Rr.set(-T.z, 0, T.x);
        const lat = c.sg > 0 ? ST.ROAD0 + 3 : -(ST.ROAD0 + 3);
        q.setFromAxisAngle(up, Math.atan2(T.x, T.z) + (c.sg > 0 ? 0 : Math.PI));
        m4.compose(pv.set(P.x + Rr.x * lat, 0.7, P.z + Rr.z * lat), q, one);
        body.setMatrixAt(i, m4);
        m4.compose(pv.set(P.x + Rr.x * lat, 1.3, P.z + Rr.z * lat), q, one);
        cab.setMatrixAt(i, m4);
      });
      body.instanceMatrix.needsUpdate = true; cab.instanceMatrix.needsUpdate = true;
    },
  };
})();

// ---------- yolcular (peron) ----------
const crowd = (() => {
  const per = 18;
  const geo = new THREE.CapsuleGeometry(0.23, 0.85, 6, 12);
  const body = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), NS * per);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshLambertMaterial({ color: 0xe0b894 }), NS * per);
  const rr = rng(77);
  const pos = [];
  for (let i = 0; i < NS; i++) for (let k = 0; k < per; k++) {
    const lx = (rr() - 0.5) * 90, lz = (rr() - 0.5) * 4.6;
    const [wx, wz] = toWorld(i, lx, lz);
    pos.push([wx, wz]);
    body.setColorAt(i * per + k, new THREE.Color().setHSL(rr(), 0.4, 0.3 + rr() * 0.25));
  }
  scene.add(body, head);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  return {
    set(level) {
      for (let i = 0; i < NS; i++) for (let k = 0; k < per; k++) {
        const on = k < Math.round(per * level * (0.4 + 0.6 * ((i * 7 + k) % 5) / 4));
        const sc = on ? 1 : 0.0001;
        const [wx, wz] = pos[i * per + k];
        m4.compose(new V(wx, ST.PLAT_Y + 0.65 * sc, wz), q, new V(sc, sc, sc));
        body.setMatrixAt(i * per + k, m4);
        m4.compose(new V(wx, ST.PLAT_Y + 1.5 * sc, wz), q, new V(sc, sc, sc));
        head.setMatrixAt(i * per + k, m4);
      }
      body.instanceMatrix.needsUpdate = true; head.instanceMatrix.needsUpdate = true;
    },
  };
})();

// güvenlik görevlisi (hol içinde, ilk istasyon)
function guard(i) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.9, 6, 12), new THREE.MeshLambertMaterial({ color: 0x1c2a44 }));
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshLambertMaterial({ color: 0xe0b894 }));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 16), new THREE.MeshLambertMaterial({ color: 0x1c2a44 }));
  const g = new THREE.Group();
  m.position.y = 0.95; h.position.y = 1.75; cap.position.y = 1.9;
  g.add(m, h, cap);
  for (const sg of [1, -1]) { const gg = g.clone(); const [wx, wz] = toWorld(i, 5.6, sg * 25.6); gg.position.set(wx, 0, wz); gg.rotation.y = stFrames[i].yaw + (sg > 0 ? 0 : Math.PI); scene.add(gg); }
}
for (let i = 0; i < NS; i++) guard(i);

// ---------- saat & çizelge ----------
const START_TOD = 8 * 3600 + 10 * 60;
let clock = START_TOD + 86400 * 100; // mutlak oyun saniyesi
const tod = () => ((clock % 86400) + 86400) % 86400;
const hhmm = (t = tod()) => { const h = Math.floor(t / 3600) % 24, m = Math.floor((t % 3600) / 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };
function headway(t) { if (t < 9 * 3600 + 5 * 60) return 450; if (t < 20 * 3600 + 15 * 60) return 510; return 960; }
const inService = (t = tod()) => t >= 5 * 3600 + 40 * 60; // 00:00'da son sefer çıkıyor

// ---------- trenler ----------
const ACC = 1.6, VMAX = 22, DWELL = 7;
const HAS = MODELS_DATA || {};
const TYPES = (HAS.grencity && HAS.b80) ? ['grencity', 'b80', 'grencity', 'b80', 'flexity'] : HAS.grencity ? ['grencity', 'b80', 'grencity', 'flexity', 'grencity'] : HAS.b80 ? ['b80', 'flexity', 'b80', 'grencity'] : ['b80', 'flexity', 'grencity'];
const TYPES_UNIQUE = ['b80', 'flexity', 'grencity'];
let trainSeq = 0;
const trains = [];
const nextDep = { 1: 0, '-1': 0 };
function initDeps() {
  const t = tod();
  for (const d of [1, -1]) {
    // bir sonraki planlı kalkış (günün başından itibaren zincir)
    let k = 5 * 3600 + 47 * 60 + (d < 0 ? 120 : 0);
    while (k < t - 150 || k < 5 * 3600 + 40 * 60) k += headway(k);
    nextDep[d] = clock - t + k;
  }
}
const farPool = [];
function spawnTrain(dir, depAt) {
  const type = TYPES[trainSeq++ % TYPES.length];
  const tr = { id: trainSeq, type, dir, s: line.stationS[dir > 0 ? 0 : NS - 1], v: 0, state: 'dwell', at: dir > 0 ? 0 : NS - 1, next: -1, dwellLeft: 1e9, departAt: depAt, door: 0, fin: false, detail: null, far: createFarTrain(type), lat: dir * LANE, finLeft: 0 };
  // depodan çıkış: terminalin dışındaki depo kolundan makasla hatta girer
  const S0 = line.stationS[dir > 0 ? 0 : NS - 1];
  tr.entering = true; tr.state = 'run'; tr.next = tr.at; tr.v = 0; tr.s = S0 - dir * (XO.END - 40);
  tr.lat = endLat(dir > 0 ? -1 : 1, XO.END - 40, 'enter');
  scene.add(tr.far.group);
  trains.push(tr);
}
// uç istasyon makas bölgesindeki yanal konum / yön eğimi
function stubPose(tr) {
  const dir = tr.dir, exit = tr.state === 'exit';
  const Send = line.stationS[(dir > 0) === exit ? NS - 1 : 0];
  const end = (dir > 0) === exit ? 1 : -1;
  const d = exit ? (tr.s - Send) * dir : (Send - tr.s) * dir;
  const ph = exit ? 'exit' : 'enter';
  tr.lat = endLat(end, d, ph);
  const k = (endLat(end, d + 0.5, ph) - endLat(end, d - 0.5, ph)); // d lat / d d
  tr.latSlope = (exit ? dir : -dir) * k;
}
function segTime(d) { const dv = VMAX * VMAX / ACC; return d >= dv ? 2 * VMAX / ACC + (d - dv) / VMAX : 2 * Math.sqrt(d / ACC); }
const announce = { q: [] };
let playerTrain = null;
function simStep(dt, quiet) {
  clock += dt * R_CLOCK;
  // kalkış planı
  for (const d of [1, -1]) {
    if (inService() || true) {
      const t0 = nextDep[d];
      if (clock >= t0 - 270 && !(tod() < 5 * 3600 + 30 * 60)) {
        spawnTrain(d, t0);
        let k = tod() + (t0 - clock);
        let nk = k + headway(k);
        if (nk >= 86400) nk = 86400 + 5 * 3600 + 47 * 60 + (d < 0 ? 120 : 0); // gece seferi yok, sabaha
        nextDep[d] = t0 + (nk - k);
      } else if (tod() < 5 * 3600 + 30 * 60 && nextDep[d] < clock) {
        nextDep[d] = clock - tod() + 5 * 3600 + 47 * 60 + (d < 0 ? 120 : 0);
      }
    }
  }
  for (let ti = trains.length - 1; ti >= 0; ti--) {
    const tr = trains[ti];
    const dir = tr.dir;
    if (tr.state === 'exit') {
      tr.v = Math.min(8, tr.v + 1.2 * dt); tr.s += dir * tr.v * dt; tr.door = 0;
      const Send = line.stationS[dir > 0 ? NS - 1 : 0];
      if ((tr.s - Send) * dir > XO.END - 30) { removeTrain(ti); continue; }
    } else if (tr.state === 'dwell') {
      const timeToLeave = tr.at === (dir > 0 ? 0 : NS - 1) && !tr.started;
      tr.door += ((tr.doorTarget ?? 1) - tr.door) * Math.min(1, 2.5 * dt);
      if (tr.dtPrev !== undefined && tr.dtPrev !== tr.doorTarget && !quiet) trainSound(tr, tr.doorTarget ? 'open' : 'close');
      tr.dtPrev = tr.doorTarget;
      if (timeToLeave) {
        tr.doorTarget = (tr.departAt - clock) > 20 ? 1 : 0;
        if (clock >= tr.departAt) { tr.started = true; tr.doorTarget = 0; tr.dwellLeft = 1.4; }
      } else {
        if (tr.dwellLeft === undefined || tr.dwellLeft > 1e8) tr.dwellLeft = DWELL;
        tr.dwellLeft -= dt;
        tr.doorTarget = tr.dwellLeft > 1.6 && tr.arrivedT > 1 ? 1 : (tr.dwellLeft > 1.6 ? 1 : 0);
        tr.arrivedT = (tr.arrivedT || 0) + dt;
        if (tr.fin) { tr.finLeft -= dt; if (tr.finLeft <= 0) { if (playerTrain === tr) forceExit(); tr.state = 'exit'; tr.exiting = true; tr.v = 0; tr.next = tr.at; tr.door = 0; tr.doorTarget = 0; } }
      }
      if (!timeToLeave && !tr.fin && tr.dwellLeft <= 0 || (timeToLeave && tr.started && (tr.dwellLeft -= dt) <= 0)) {
        tr.state = 'run'; tr.v = 0; tr.next = tr.at + dir; tr.dwellLeft = 1e9; tr.arrivedT = 0; tr.door = 0; tr.doorTarget = 0;
        if (!quiet && playerTrain === tr) onTrainDepart(tr);
        if (!quiet) trainSound(tr, 'depart');
      }
    } else {
      const target = line.stationS[tr.next];
      const dist = (target - tr.s) * dir;
      const vb = Math.sqrt(2 * ACC * Math.max(0, dist - 0.4)) + 0.4;
      let vmax = Math.min(VMAX, vb);
      if (tr.entering) { const Sd = line.stationS[tr.next]; if (Math.abs(tr.s - Sd) > 30) vmax = Math.min(vmax, 8); }
      // aynı yönde öndeki tren
      let lim = vmax;
      for (const o of trains) {
        if (o === tr || o.dir !== dir) continue;
        const ah = (o.s - tr.s) * dir;
        if (ah > 0 && ah < 600) lim = Math.min(lim, Math.sqrt(2 * ACC * Math.max(0, ah - SET_LEN - 40)));
      }
      if (tr.v < lim) tr.v = Math.min(lim, tr.v + ACC * dt); else tr.v = Math.max(lim, tr.v - ACC * 1.3 * dt);
      tr.acc = dt > 0 ? (tr.v - (tr.vPrev || 0)) / dt : 0; tr.vPrev = tr.v;
      tr.s += dir * tr.v * dt;
      tr.door = 0;
      if ((target - tr.s) * dir < 0.5 && tr.v < 1.6) {
        tr.entering = false; tr.s = target; tr.v = 0; tr.at = tr.next; tr.state = 'dwell'; tr.dwellLeft = DWELL; tr.arrivedT = 0; tr.doorTarget = 1; tr.started = false;
        if (tr.at === (dir > 0 ? NS - 1 : 0)) { tr.fin = true; tr.finLeft = 11; }
        if (!quiet) { onArrive(tr); trainSound(tr, 'arrive'); }
        tr.horned = false;
      }
    }
  }
}
function removeTrain(i) {
  const tr = trains[i];
  if (tr.detail) { tr.detail.group.visible = false; tr.detail.busy = false; }
  scene.remove(tr.far.group);
  if (playerTrain === tr) { /* oyuncu trende kalırsa son durakta atılır */ forceExit(); }
  trains.splice(i, 1);
}

// ---------- ETA ----------
function etaTo(tr, i) {
  const dir = tr.dir;
  if (tr.state === 'dwell' ? (tr.at - i) * dir > 0 : (tr.next - i) * dir > 0) return null; // istasyonu geçmiş (sonsuz döngü koruması)
  if (tr.state === 'dwell') {
    if (tr.at === i) return 0;
    if (tr.fin) return null;
    let t = tr.started || tr.at !== (dir > 0 ? 0 : NS - 1) ? (tr.dwellLeft > 1e8 ? DWELL : Math.max(0, tr.dwellLeft)) : Math.max(0, (tr.departAt - clock) / R_CLOCK);
    let k = tr.at;
    while (k !== i && k >= 0 && k < NS) { t += segTime(Math.abs(line.stationS[k + dir] - line.stationS[k])); k += dir; if (k !== i) t += DWELL; }
    return t;
  }
  const target = tr.next;
  let t = Math.max(0, Math.abs(line.stationS[target] - tr.s)) / Math.max(10, tr.v * 0.85 + 2);
  let k = target;
  while (k !== i && k >= 0 && k < NS) { t += DWELL + segTime(Math.abs(line.stationS[k + dir] - line.stationS[k])); k += dir; }
  return t;
}
function nextTrain(i, dir) {
  let best = null, bt = 1e9;
  for (const tr of trains) {
    if (tr.dir !== dir || tr.exiting) continue;
    const passed = dir > 0 ? tr.s > line.stationS[i] + 3 : tr.s < line.stationS[i] - 3;
    if (passed) continue;
    if (tr.fin && tr.at !== i) continue;
    const e = etaTo(tr, i);
    if (e === null) continue;
    if (e < bt) { bt = e; best = tr; }
  }
  return best ? { tr: best, eta: bt } : null;
}
const minLabel = (eta) => (eta <= 3 ? 'ŞİMDİ' : Math.max(1, Math.ceil((eta * R_CLOCK) / 60)) + ' dk');

// ---------- ses ----------
let recDest = null;
let actx = null, rumbleG = null, noiseBuf = null, whiteBuf = null, motorG = null, motorO1 = null, motorO2 = null, brakeG = null, trafficG = null, windG = null;
function audio() {
  if (!save.started) return null;
  if (!actx) {
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      try {
        recDest = actx.createMediaStreamDestination();
        const oc = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (d, ...a) { const r = oc.call(this, d, ...a); if (d === actx.destination && recDest) { try { oc.call(this, recDest); } catch (e) {} } return r; };
      } catch (e) {}
      const buf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
      const d = buf.getChannelData(0); let last = 0;
      for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      noiseBuf = buf;
      const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
      const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
      rumbleG = actx.createGain(); rumbleG.gain.value = 0;
      src.connect(lp); lp.connect(rumbleG); rumbleG.connect(actx.destination); src.start();
      const wb = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate), wd = wb.getChannelData(0);
      for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
      whiteBuf = wb;
      const loopNoise = (type, freq, q) => { const s = actx.createBufferSource(); s.buffer = wb; s.loop = true; const f = actx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 1; const g = actx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(actx.destination); s.start(); return [g, f]; };
      brakeG = loopNoise('bandpass', 3300, 7);
      windG = loopNoise('lowpass', 900, 0.7);
      trafficG = loopNoise('lowpass', 420, 0.7);
      motorG = actx.createGain(); motorG.gain.value = 0;
      const mlp = actx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 900;
      motorO1 = actx.createOscillator(); motorO1.type = 'sawtooth'; motorO2 = actx.createOscillator(); motorO2.type = 'square';
      motorO1.connect(mlp); motorO2.connect(mlp); mlp.connect(motorG); motorG.connect(actx.destination); motorO1.start(); motorO2.start();
    } catch (e) { actx = null; }
  }
  if (actx && actx.state === 'suspended') actx.resume();
  if (actx && motorG) loadSounds();
  return actx;
}
function tone(f, d, type = 'sine', g = 0.15, t0 = 0, f2 = null) {
  if (save.mute || !audio()) return;
  const t = actx.currentTime + t0;
  const o = actx.createOscillator(), ga = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  ga.gain.setValueAtTime(0.0001, t); ga.gain.exponentialRampToValueAtTime(g, t + 0.015); ga.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(ga); ga.connect(actx.destination); o.start(t); o.stop(t + d + 0.05);
}
// ---- harici ses dosyalari (web/sounds) ----
const SBUF = {};
let sndLoading = false, loopSyncT = 0, loopLast = null;
function loadSounds() {
  if (sndLoading || !actx) return; sndLoading = true;
  for (const [k, b64] of Object.entries(SOUND_DATA || {})) {
    try {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      actx.decodeAudioData(u.buffer, (buf) => { SBUF[k] = buf; loopSyncT = 0; }, () => {});
    } catch (e) {}
  }
}
const ALIAS = { grencity: 'durmazlar', b80: 'siemens', flexity: 'bombardier' };
const sbuf = (name, type) => (type && SBUF[name + '_' + ALIAS[type]]) || SBUF[name];
function play(name, vol = 1, rate = 1, type = null) {
  const b = sbuf(name, type); if (!b) return false;
  if (save.mute || !audio()) return true;
  const s = actx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
  const g = actx.createGain(); g.gain.value = vol; s.connect(g); g.connect(actx.destination); s.start();
  return true;
}
let motorSrc = null, rideSrc = null, rideG = null, loopType = {};
function mkLoop(buf, dest) { const s = actx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(dest); s.start(); return s; }
function startLoops() {}
// en yakin trenin tipine gore dongu seslerini degistir (motor_siemens vb., yoksa genel motor)
function syncLoops(type) {
  if (!actx || !motorG) return;
  const set = (key, cur, dest, setter, pre) => {
    const b = sbuf(key, type); if (!b) return cur;
    if (cur && cur.buffer === b) return cur;
    if (cur) { try { cur.stop(); cur.disconnect(); } catch (e) {} } else pre && pre();
    return mkLoop(b, dest);
  };
  motorSrc = set('motor', motorSrc, motorG, null, () => { try { motorO1.disconnect(); motorO2.disconnect(); } catch (e) {} });
  if (brakeG) brakeG.ext = set('fren', brakeG.ext, brakeG[0], null, () => { try { brakeG[1].disconnect(); } catch (e) {} });
  if (!rideG && (SBUF.tekerlek || Object.keys(SBUF).some((k) => k.startsWith('tekerlek_')))) { rideG = actx.createGain(); rideG.gain.value = 0; rideG.connect(actx.destination); }
  if (rideG) rideSrc = set('tekerlek', rideSrc, rideG);
}
const sfx = {
  ok() { if (play('onay', 1)) return; tone(1300, 0.12, 'square', 0.06); tone(1700, 0.18, 'square', 0.06, 0.12); },
  err() { if (play('hata', 1)) return; tone(300, 0.35, 'square', 0.07); tone(300, 0.35, 'square', 0.07, 0.45); },
  chime() { if (play('anons', 1)) return; tone(880, 0.5, 'sine', 0.12); tone(660, 0.7, 'sine', 0.12, 0.35); },
  doors() { if (play('kapi', 1)) return; tone(1000, 0.18, 'sine', 0.1); tone(1000, 0.18, 'sine', 0.1, 0.25); tone(1000, 0.18, 'sine', 0.1, 0.5); },
  step() { if (play('adim', 0.5)) return; const hard = pl.y > 0.5; tone((hard ? 150 : 85) + Math.random() * 35, 0.06, hard ? 'square' : 'triangle', hard ? 0.025 : 0.045); },
  coin() { if (play('jeton', 1)) return; tone(1568, 0.08, 'square', 0.05); tone(2093, 0.16, 'square', 0.05, 0.07); },
  horn(g = 1, type = null) { if (play('korna', g, 1, type)) return; tone(311, 0.7, 'sawtooth', 0.07 * g); tone(392, 0.7, 'sawtooth', 0.07 * g); },
  click() { if (play('tik', 0.8)) return; tone(760, 0.05, 'triangle', 0.05); },
  bell(g = 1) { if (play('zil', g)) return; tone(1250, 0.4, 'sine', 0.08 * g); tone(1250, 0.4, 'sine', 0.08 * g, 0.22); },
};

// ---------- puan, seviye, jeton, görev, başarım ----------
const LEVELS = [[0, 'Yolcu'], [100, 'Düzenli Yolcu'], [300, 'Hat Gezgini'], [650, 'Makinist Adayı'], [1100, 'Hat Ustası'], [1800, 'Şehir Efsanesi'], [3000, 'BursaRay Efendisi']];
const levelOf = (s) => { let l = 0; LEVELS.forEach(([a], i) => { if (s >= a) l = i; }); return l; };
function updateScoreUI() {
  const l = levelOf(save.score), nx = LEVELS[l + 1];
  $('score').textContent = `⭐ ${save.score} · Sv.${l + 1} ${LEVELS[l][1]}` + (nx ? ` (${nx[0] - save.score} puan sonra ${LEVELS[l + 1][1]})` : '');
}
let ptsT = 0;
function addScore(n, why) {
  const before = levelOf(save.score);
  save.score += n; persist(); updateScoreUI();
  const el = $('pts'); el.textContent = '+' + n + (why ? ' ' + why : ''); el.classList.add('on'); clearTimeout(ptsT); ptsT = setTimeout(() => el.classList.remove('on'), 1400);
  const after = levelOf(save.score);
  if (after > before) { sfx.chime(); toast(`🎉 Seviye ${after + 1}!`, `Yeni unvan: ${LEVELS[after][1]}`); }
}
const ACH = [
  ['first', '🎫 İlk Giriş', 'Turnikeden ilk kez geç', () => save.taps >= 1],
  ['ride', '🚆 İlk Yolculuk', 'Bir trene bin', () => save.rides >= 1],
  ['v10', '🧭 Gezgin', '10 farklı istasyonu gez', () => save.visited.length >= 10],
  ['v32', '🏅 Hat Ustası', '32 istasyonun hepsini gez', () => save.visited.length >= NS],
  ['kestel', '🏁 Son Durak', 'Kestel istasyonuna ulaş', () => save.visited.includes(NS - 1)],
  ['c25', '🪙 Jeton Avcısı', '25 jeton topla', () => save.coins >= 25],
  ['c100', '💰 Jeton Kralı', '100 jeton topla', () => save.coins >= 100],
  ['m5', '🎯 Düzenli Yolcu', '5 görevi tamamla', () => save.missions >= 5],
  ['m20', '👑 Hat Efendisi', '20 görevi tamamla', () => save.missions >= 20],
  ['lv4', '⭐ Makinist Adayı', 'Seviye 4\'e ulaş', () => levelOf(save.score) >= 3],
];
function checkAch() { for (const [id, t, , f] of ACH) if (!save.ach[id] && f()) { save.ach[id] = 1; persist(); sfx.chime(); addScore(50, 'başarım'); toast('🏆 Başarım: ' + t); } }

// jetonlar
const coinList = [];
{
  const spots = [];
  for (const lx of [-50, -35, -20, 20, 35, 50]) spots.push([lx, lx % 2 ? 1.7 : -1.7, ST.PLAT_Y]);
  spots.push([0, -9, ST.BR_Y], [0, 9, ST.BR_Y], [0, 6, ST.BR_Y], [0, -6, ST.BR_Y]);
  spots.push([-3, 25, 0], [3, -25, 0], [-3, -25, 0], [-9, 36, 0], [9, -36, 0], [14, 36, 0]);
  for (let i = 0; i < NS; i++) spots.forEach(([lx, lz, y], k) => { const [wx, wz] = toWorld(i, lx, lz); coinList.push({ i, x: wx, z: wz, y: y + 1.0, back: 0 }); });
}
const coinGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.06, 32); coinGeo.rotateX(Math.PI / 2);
const coinMesh = new THREE.InstancedMesh(coinGeo, new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xffa000, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 }), coinList.length);
coinMesh.frustumCulled = false; scene.add(coinMesh);
const cm4 = new THREE.Matrix4(), cq = new THREE.Quaternion(), cup = new V(0, 1, 0), cp3 = new V(), cs3 = new V(1, 1, 1), c0 = new V(0, 0, 0);
let coinT = 0;
function coinsUpdate(dt, now) {
  coinT += dt;
  if (pl.mode === 'ground') {
    for (const c of coinList) {
      if (c.back > clock) continue;
      const dx = c.x - pl.x, dz = c.z - pl.z;
      if (dx * dx + dz * dz < 1.3 && Math.abs(c.y - 1 - pl.y) < 1.4) { c.back = clock + 2400; save.coins++; save.cash += 2; sfx.coin(); addScore(10, '🪙'); updateCardUI(); }
    }
  }
  if (coinT < 0.05) return; coinT = 0;
  const ang = now * 0.003;
  cq.setFromAxisAngle(cup, ang);
  coinList.forEach((c, k) => {
    const on = c.back <= clock && Math.abs(line.stationS[c.i] - playerS) < 300;
    cm4.compose(on ? cp3.set(c.x, c.y + Math.sin(now * 0.004 + k) * 0.08, c.z) : c0, cq, on ? cs3 : c0);
    coinMesh.setMatrixAt(k, cm4);
  });
  coinMesh.instanceMatrix.needsUpdate = true;
}

// görevler
function newMission() {
  const from = pl.mode === 'train' ? pl.tr.at : pl.st >= 0 ? pl.st : (save.visited[save.visited.length - 1] ?? 0);
  let dirn = Math.random() < 0.5 ? 1 : -1;
  const k = 3 + Math.floor(Math.random() * 9);
  let to = from + dirn * k;
  if (to < 0 || to >= NS) { dirn = -dirn; to = from + dirn * k; }
  to = clamp(to, 0, NS - 1);
  if (to === from) to = from === 0 ? 5 : from - 5;
  const n = Math.abs(to - from);
  const est = n * 120 + 420;
  save.mission = { to, pts: 40 + n * 12, cash: n * 4, deadline: clock + est * 1.5, est: est };
  persist(); updateMissionUI();
}
function updateMissionUI() {
  const ms = save.mission, el = $('mis');
  if (!ms) { el.textContent = ''; return; }
  const left = ms.deadline - clock;
  const nm = STATIONS[ms.to].short || STATIONS[ms.to].n.split(' / ')[0];
  el.innerHTML = `🎯 <b>${nm}</b> istasyonuna git · ${left > 0 ? '⏱ ' + Math.ceil(left / 60) + ' oyun dk' : '<span style="color:#ff9">süre doldu</span>'} · +${ms.pts} puan <small>(dokun: yeni görev)</small>`;
}
function missionCheck(i) {
  const ms = save.mission;
  if (!ms || ms.to !== i) return;
  const fast = ms.deadline - clock > ms.est * 0.5;
  let pts = ms.pts, tag = '';
  if (clock > ms.deadline) { pts = Math.round(pts / 2); tag = ' (geç kaldın)'; } else if (fast) { pts = Math.round(pts * 1.5); tag = ' (hızlı varış x1,5)'; }
  save.missions++; save.cash += ms.cash; updateCardUI();
  sfx.chime(); toast('✅ Görev tamamlandı' + tag, `+${pts} puan · +${trf(ms.cash)} harçlık`);
  addScore(pts);
  save.mission = null; setTimeout(newMission, 2500);
}

// ---------- neşeli arka plan müziği ----------
let musicTimer = null, musicStep = 0, musicNext = 0;
const MEL = [0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 7, 12, 9, 7, 4, 2, 5, 7, 9, 12, 9, 7, 5, 4, 2, 4, 7, 4, 0, -1, 0, null];
const BASS = [0, 0, 5, 5, -3, -3, 7, 7];
const hz = (n) => 261.63 * Math.pow(2, n / 12);
function mNote(f, t, d, type, g) {
  const o = actx.createOscillator(), ga = actx.createGain();
  o.type = type; o.frequency.value = f;
  ga.gain.setValueAtTime(0.0001, t); ga.gain.exponentialRampToValueAtTime(g, t + 0.02); ga.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(ga); ga.connect(musicBus); o.start(t); o.stop(t + d + 0.05);
}
let musicBus = null;
function musicTick() {
  if (!actx || save.mute || !save.music) return;
  const beat = 60 / 118 / 2;
  while (musicNext < actx.currentTime + 0.4) {
    if (musicNext < actx.currentTime) musicNext = actx.currentTime + 0.05;
    const i = musicStep, t = musicNext;
    const m = MEL[i % MEL.length];
    if (m !== null) mNote(hz(m + 12), t, beat * 1.6, 'triangle', 0.5);
    if (i % 2 === 0) mNote(hz(BASS[(i >> 2) % BASS.length] - 12), t, beat * 1.8, 'sine', 0.7);
    if (i % 4 === 2) mNote(hz(BASS[(i >> 2) % BASS.length] + 4), t, beat * 0.8, 'square', 0.08);
    if (i % 4 === 0 || i % 4 === 2) { // vurmalı
      const nb = actx.createBufferSource(); nb.buffer = noiseBuf; const hp = actx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = i % 4 === 0 ? 200 : 6000;
      const ga = actx.createGain(); ga.gain.setValueAtTime(i % 4 === 0 ? 0.5 : 0.18, t); ga.gain.exponentialRampToValueAtTime(0.0001, t + (i % 4 === 0 ? 0.12 : 0.05));
      nb.connect(hp); hp.connect(ga); ga.connect(musicBus); nb.start(t, Math.random()); nb.stop(t + 0.15);
    }
    musicStep++; musicNext += beat;
  }
}
function startMusic() {
  if (!audio() || musicTimer) return;
  musicBus = actx.createGain(); musicBus.gain.value = 0.07; musicBus.connect(actx.destination);
  musicNext = actx.currentTime + 0.1;
  musicTimer = setInterval(musicTick, 150);
}
function setMusic() { if (save.music) startMusic(); }
function speak(text) {
  showSub(text);
  if (!save.tts || save.mute) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR'; u.rate = 0.95;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) {}
}
let subT = 0;
function showSub(t) { const el = $('sub'); el.textContent = t; el.classList.add('on'); clearTimeout(subT); subT = setTimeout(() => el.classList.remove('on'), 6000); }
function toast(a, b) { const el = $('toast'); el.innerHTML = a + (b ? `<small>${b}</small>` : ''); el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3800); }

// ---------- oyuncu ----------
const pl = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, mode: 'ground', tr: null, car: 0, lx: 0, lz: 0, hint: -1, st: -1, sit: null, bobT: 0, run: false, lastStep: 0, onPlat: false, ly: 0 };
let gate = { until: 0, st: -1, denied: 0 };
const dirLabel = (d) => (d > 0 ? 'KESTEL YÖNÜ' : 'ÜNİVERSİTE YÖNÜ');
function spawnPlayer() {
  const [wx, wz] = toWorld(0, -14, 41);
  pl.x = wx; pl.z = wz; pl.y = 0; pl.yaw = stFrames[0].yaw; pl.pitch = -0.05; pl.mode = 'ground';
  pl.hint = nearest(wx, wz, -1).i;
}
function stationZone() {
  const n = nearest(pl.x, pl.z, pl.hint);
  pl.hint = n.i;
  let bi = -1, bd = 1e9;
  for (let i = 0; i < NS; i++) { const d = Math.abs(n.s - line.stationS[i]); if (d < bd) { bd = d; bi = i; } }
  return { st: bd < 160 ? bi : -1, n };
}

function bodyBlocked(lx, lz, y, st) {
  const r = 0.24;
  const gopen = clock < gate.until && gate.st === st;
  for (const w of colliders) {
    if (gopen && w.y1 === 1.3 && w.x1 < 1.7 && w.x0 > -5.1) continue;
    if (lx > w.x0 - r && lx < w.x1 + r && lz > w.z0 - r && lz < w.z1 + r && w.y0 < y + 1.6 && w.y1 > y + 0.35) return true;
  }
  return false;
}
function dynGateBlocked(lx, lz, plz, st) {
  const open = clock < gate.until && gate.st === st;
  const az = Math.abs(lz);
  if (az < 26.6 || az > 27.4) return false;
  if (!open && lx > -4.95 && lx < 1.75) return true; // girişler
  if (lx > 1.75 && lx < 3.25 && Math.abs(plz) > 27.2) return true; // çıkış şeridi sokaktan kapalı
  return false;
}
function tryMove(nx, nz) {
  const { st, n } = stationZone();
  if (st >= 0) {
    const [lx, lz] = toLocal(st, nx, nz);
    const [plx, plz] = toLocal(st, pl.x, pl.z);
    if (bodyBlocked(lx, lz, pl.y, st)) return null;
    if (dynGateBlocked(lx, lz, plz, st)) return null;
    if (pl.y < 0.5) for (const [bx, bz, br] of world.placed) { const dx = bx - nx, dz = bz - nz; if (dx * dx + dz * dz < (br + 0.4) * (br + 0.4)) return null; }
    const fy = floorAt(lx, lz, pl.y);
    if (fy === null) return null;
    if (fy < 0.5 && Math.abs(nearest(nx, nz, pl.hint).lat) < 9.6 && Math.abs(lx) > 62) return null;
    return { fy, st };
  }
  const nn = nearest(nx, nz, pl.hint);
  if (Math.abs(nn.lat) < 9.6 && pl.y < 0.5) return null;
  for (const [bx, bz, br] of world.placed) { const dx = bx - nx, dz = bz - nz; if (dx * dx + dz * dz < (br + 0.4) * (br + 0.4)) return null; }
  return { fy: 0, st: -1 };
}
function funnel(dt, mz) {
  if (pl.y > 0.3 || mz <= 0.1) return;
  const { st } = stationZone(); if (st < 0) return;
  const [lx, lz] = toLocal(st, pl.x, pl.z);
  const az = Math.abs(lz);
  if (az < 22.7 || az > 26.6 || lx < -5.2 || lx > 3.4) return;
  // yönüne göre: içeri (hatta doğru) ise x=0'a, dışarı ise çıkış şeridine
  const fwdLz = (-Math.cos(pl.yaw)) * stFrames[st].r.z + (-Math.sin(pl.yaw)) * 0; // yaklaşık
  const [fx, fz] = [-Math.sin(pl.yaw), -Math.cos(pl.yaw)];
  const f = stFrames[st];
  const dLz = (fx * f.r.x + fz * f.r.z) * Math.sign(lz); // >0: sokaktan uzaklaşıyor mu? (lz işaretine göre)
  const inward = dLz < 0;
  const target = inward ? 0 : 2.5;
  const d = clamp(target - lx, -2 * dt, 2 * dt);
  if (!d) return;
  const nx = pl.x + f.t.x * d, nz = pl.z + f.t.z * d;
  const [nlx, nlz] = toLocal(st, nx, nz);
  if (!bodyBlocked(nlx, nlz, pl.y, st)) { pl.x = nx; pl.z = nz; }
}
function stepGround(dt, mx, mz) {
  // mx: yan, mz: ileri (-1..1)
  const sp = (pl.run ? 3.6 : 1.7) * dt;
  const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), rx = Math.cos(pl.yaw), rz = -Math.sin(pl.yaw);
  let dx = (fx * mz + rx * mx) * sp, dz = (fz * mz + rz * mx) * sp;
  const mag = Math.hypot(mx, mz); if (mag < 0.05) return false;
  const tries = [[dx, dz], [dx, 0], [0, dz]];
  for (const [ax, az] of tries) {
    if (!ax && !az) continue;
    const r = tryMove(pl.x + ax, pl.z + az);
    if (r) { pl.x += ax; pl.z += az; funnel(dt, mz); pl.y += (r.fy - pl.y) * Math.min(1, dt * 14); if (Math.abs(r.fy - pl.y) < 0.02) pl.y = r.fy; return true; }
  }
  return false;
}

// tren içi
const SEATS = [];
{ const IW = CAR_W - 0.12; for (const sx of [-1, 1]) for (const [a, b] of [[-7.95, -3.55], [-2.25, 2.25], [3.55, 7.95]]) for (let z = a + 0.3; z < b - 0.2; z += 0.52) SEATS.push({ x: sx * (IW / 2 - 0.27), z, sx }); }
function nearestWalk(GC, x0, z0) {
  let best = null, bd = 9;
  for (let r = 0.1; r <= 2 && !best; r += 0.1) for (let k = 0; k < 24; k++) {
    const a = k / 24 * Math.PI * 2, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
    if (GC.walk(x, z)) { const d = r + Math.abs(x) * 0.2; if (d < bd) { bd = d; best = [x, z]; } }
  }
  return best;
}
const seatsOf = (type) => { const g = GM(type); return g ? g.seats : SEATS; };
function stepTrain(dt, mx, mz) {
  if (pl.sit) return;
  const G0 = pl.tr && GM(pl.tr.type);
  if (G0 && !G0.walk(pl.lx, pl.lz) && Math.abs(pl.lx) < 1.0) { const b = nearestWalk(G0, pl.lx, pl.lz); if (b) { pl.lx = b[0]; pl.lz = b[1]; } }
  const sp = (pl.run ? 3.4 : 1.6) * dt;
  const fy = pl.lyaw; // yerel yaw
  const fx = -Math.sin(fy), fz = -Math.cos(fy), rx = Math.cos(fy), rz = -Math.sin(fy);
  const dx = (fx * mz + rx * mx) * sp, dz = (fz * mz + rz * mx) * sp;
  const tr = pl.tr;
  const side = tr.dir > 0 ? 1 : -1;
  const open = tr.state === 'dwell' && tr.door > 0.7;
  const doors = doorsOf(tr.type), GC = GM(tr.type), gcm = !!GC, seats = seatsOf(tr.type);
  const allow = (x, z) => {
    const inDoor = doors.some((d) => Math.abs(z - d) < (gcm ? 0.42 : 0.85));
    if (gcm) {
      if (open && inDoor && Math.sign(x) === side && Math.abs(x) > 0.85) return Math.abs(x) < 3.2;
      return GC.walk(x, z);
    }
    if (Math.abs(z) > 10.9) return false;
    const lim = (open && inDoor && Math.sign(x) === side) ? 3.2 : 1.08;
    if (Math.abs(x) > lim) return false;
    // oturak blokları
    for (const s of seats) if (Math.abs(x - s.x) < 0.3 && Math.abs(z - s.z) < 0.28) return false;
    return true;
  };
  if (allow(pl.lx + dx, pl.lz + dz)) { pl.lx += dx; pl.lz += dz; }
  else if (allow(pl.lx + dx, pl.lz)) pl.lx += dx;
  else if (allow(pl.lx, pl.lz + dz)) pl.lz += dz;
  if (open && Math.abs(pl.lx) > CAR_W / 2 + 0.2 && Math.sign(pl.lx) === side) exitTrain();
}

function board(tr, carIdx, doorZ) {
  pl.mode = 'train'; pl.tr = tr; pl.car = carIdx; pl.lx = (tr.dir > 0 ? 1 : -1) * 0.8; pl.lz = doorZ;
  pl.lyaw = pl.yaw - (tr.detail.cars[carIdx].group.rotation.y);
  playerTrain = tr; save.rides++;
  if (tr.state === 'dwell' && !tr.started && tr.at === (tr.dir > 0 ? 0 : NS - 1) && tr.departAt > clock + 45) { tr.departAt = clock + 45; showSub('Tren birazdan hareket edecek, kapılardan uzaklaş ve bir yere tutun.'); }
  tr.detail.cars[carIdx].group.add(camera);
  camera.position.set(pl.lx, FLOOR + 1.62, pl.lz);
  save.taps = save.taps;
  toast('Trene bindin', `${STATIONS[tr.at].short || STATIONS[tr.at].n} → ${tr.dir > 0 ? 'Kestel' : 'Üniversite'}`);
  updateTrainDisplay(tr);
  announceNext(tr, true);
}
function exitTrain() {
  const tr = pl.tr, side = tr.dir > 0 ? 1 : -1;
  const cg = tr.detail.cars[pl.car].group;
  scene.add(camera);
  const v = new V(side * (CAR_W / 2 + 0.9), 0, pl.lz);
  cg.updateMatrixWorld(true);
  cg.localToWorld(v);
  pl.x = v.x; pl.z = v.z; pl.y = ST.PLAT_Y;
  // platforma yaklaştır: istasyon yerelinde z'yi platform içine çek
  const [lx, lz] = toLocal(tr.at, pl.x, pl.z);
  const [wx, wz] = toWorld(tr.at, lx, clamp(lz, -2.4, 2.4));
  pl.x = wx; pl.z = wz; pl.mode = 'ground';
  pl.yaw = pl.lyaw + cg.rotation.y;
  pl.hint = nearest(pl.x, pl.z, -1).i;
  playerTrain = null; pl.tr = null; pl.sit = null; pl.noBoard = performance.now() + 5000;
  visitStation(tr.at);
  toast(`🚉 ${STATIONS[tr.at].n}`, 'Trenden indin');
}
function forceExit() { if (pl.mode === 'train') { /* son durak: kapı açıkken çıkış */ pl.lx = (pl.tr.dir > 0 ? 1 : -1) * 3; exitTrain(); } }
function visitStation(i) { missionCheck(i); if (!save.visited.includes(i)) { save.visited.push(i); persist(); addScore(20, 'yeni istasyon'); toast(`📘 Pasaport: ${STATIONS[i].n}`, `${save.visited.length}/${NS} istasyon ziyaret edildi`); } }

// ---------- duyurular ----------
function onArrive(tr) {
  const st = STATIONS[tr.at];
  if (pl.mode === 'train' && pl.tr === tr) {
    const nm = st.short || st.n;
    const extra = st.n.includes('Acemler') || st.n.includes('Arabayatağı') ? ' Emek yönüne aktarma yapabilirsiniz.' : '';
    speak(`${nm} istasyonu.${extra} Kapılar ${tr.dir > 0 ? 'sol' : 'sağ'} taraftan açılacaktır.`);
    sfx.doors(); addScore(5, 'yolculuk');
  } else {
    const near = Math.abs(tr.s - stationNearPlayerS()) < 150;
    if (near && pl.mode === 'ground') { sfx.chime(); }
  }
}
function stationNearPlayerS() { const p = pl.mode === 'train' ? trainPos(pl.tr) : [pl.x, pl.z]; return nearest(p[0], p[1], pl.hint).s; }
function trainPos(tr) { line.frame(tr.s, P2, T2); return [P2.x, P2.z]; }
function onTrainDepart(tr) { speak('Kapılar kapanıyor, lütfen kapılara yaklaşmayınız.'); announceNext(tr, false); }
function announceNext(tr, first) {
  const n = tr.state === 'dwell' ? tr.at + tr.dir : tr.next;
  if (n < 0 || n >= NS) return;
  if (!first) setTimeout(() => { if (pl.mode === 'train' && pl.tr === tr) speak(`Sonraki durak: ${STATIONS[n].short || STATIONS[n].n}.`); }, 3500);
  updateTrainDisplay(tr);
}
function updateTrainDisplay(tr) {
  if (!tr.detail) return;
  const n = tr.state === 'dwell' && !tr.started ? Math.min(NS - 1, Math.max(0, tr.at + tr.dir)) : Math.min(NS - 1, Math.max(0, tr.next));
  const nm = STATIONS[n].short || STATIONS[n].n;
  tr.detail.drawInfo(tr.state === 'dwell' && tr.fin ? 'Son durak' : nm, dirLabel(tr.dir), tr.at, tr.dir);
  tr.shownNext = n;
}
function hiss(d, g) {
  if (save.mute || !audio() || !whiteBuf || g < 0.02) return;
  const t = actx.currentTime, s = actx.createBufferSource(); s.buffer = whiteBuf;
  const f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3500;
  const ga = actx.createGain(); ga.gain.setValueAtTime(0.0001, t); ga.gain.exponentialRampToValueAtTime(0.08 * g, t + 0.05); ga.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f); f.connect(ga); ga.connect(actx.destination); s.start(t, Math.random()); s.stop(t + d + 0.05);
}
function nearGain(tr) { if (pl.tr === tr) return 1; const d = Math.abs(tr.s - playerS); return clamp(1 - d / 260, 0, 1) * (pl.mode === 'train' ? 0.5 : 1); }
function trainSound(tr, kind) {
  const g = nearGain(tr); if (g < 0.05) return;
  const SN = { open: 'kapi_ac', close: 'kapi_kapa', arrive: 'varis', depart: 'kalkis' }[kind];
  if (SN && play(SN, g, 1, tr.type)) return;
  if (kind === 'open') { tone(988, 0.25, 'sine', 0.09 * g); tone(740, 0.35, 'sine', 0.09 * g, 0.2); hiss(0.5, g); }
  else if (kind === 'close') { for (let k = 0; k < 4; k++) tone(1200, 0.12, 'square', 0.05 * g, k * 0.22); hiss(0.6, g * 0.9); }
  else if (kind === 'arrive') { hiss(1.2, g); }
  else if (kind === 'depart') { sfx.bell(g); }
}

// ---------- detay model havuzu ----------
const pool = [];
function getDetail(type) {
  let m = pool.find((p) => p.type === type && !p.busy);
  if (!m) { if (pool.filter((p) => p.type === type).length >= 2) return null; m = createDetailTrain(type); addPassengers(m); scene.add(m.group); pool.push(m); }
  m.busy = true; m.group.visible = true; return m;
}
function passSpots(type, rr) {
  const N = 40, spots = [];
  const GC = GM(type), gcm = !!GC;
  const seats = gcm ? GC.seats : SEATS;
  for (let k = 0; k < N; k++) {
    let x, z, y;
    if (k < 18 && seats.length) { const s = seats[Math.floor(rr() * seats.length)]; x = s.x; z = s.z; y = FLOOR + (gcm ? 0.55 : 0.75); }
    else if (gcm) {
      x = 0; z = 0; y = FLOOR + 0.62;
      for (let t = 0; t < 60; t++) { x = (rr() - 0.5) * 1.8; z = (rr() - 0.5) * 26; if (GC.walk(x, z) && GC.doors.every((d) => Math.abs(z - d) > 1.5)) break; }
    } else { x = (rr() - 0.5) * 1.6; z = (rr() - 0.5) * 20; y = FLOOR + 0.62; if (Math.abs(x) < 0.15) x += 0.3; }
    spots.push([x, y, z]);
  }
  return spots;
}
function addPassengers(m) {
  const geo = new THREE.CapsuleGeometry(0.2, 0.7, 6, 12);
  const rr = rng(9);
  for (const c of m.cars) {
    const N = 40;
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    const mt = new THREE.Matrix4();
    const spots = passSpots(m.type, rr);
    for (let k = 0; k < N; k++) im.setColorAt(k, new THREE.Color().setHSL(rr(), 0.4, (GM(m.type) ? 0.12 : 0.3) + rr() * 0.15));
    c.pas = { im, spots, mt };
    c.group.add(im);
  }
}
function refreshPassengers(m) { const rr = rng(21); for (const c of m.cars) c.pas.spots = passSpots(m.type, rr); setPassengers(m, crowdLevel()); }
function setPassengers(m, level) {
  for (const c of m.cars) {
    const { im, spots, mt } = c.pas;
    spots.forEach(([x, y, z], k) => {
      const on = k < Math.round(40 * level * (0.7 + 0.3 * Math.sin(k * 7.3 + c.group.userData.index)));
      const s = on ? 1 : 0.0001;
      mt.compose(new V(x, y * (on ? 1 : 0), z), new THREE.Quaternion(), new V(s, s, s));
      im.setMatrixAt(k, mt);
    });
    im.instanceMatrix.needsUpdate = true;
  }
}
const crowdLevel = () => { const h = tod() / 3600; if (h < 5.5) return 0.1; if ((h > 7 && h < 9.3) || (h > 16.5 && h < 19.2)) return 0.95; if (h < 22) return 0.55; return 0.25; };

// ---------- yerleştirme ----------
const mt4 = new THREE.Matrix4();
function poseTrain(tr, simLOD) {
  const dir = tr.dir;
  const visCars = tr.detail ? tr.detail.cars.map((c) => c.group) : tr.far.cars;
  tr.far.group.visible = !tr.detail && farVis(tr);
  if (tr.detail) tr.detail.group.visible = true;
  const tm = 1;
  line.frame(tr.s, P, T);
  for (let j = 0; j < CAR_N; j++) {
    const sj = tr.s + (j - (CAR_N - 1) / 2) * CAR_STEP;
    line.frame(sj, P, T); Rr.set(-T.z, 0, T.x);
    const lat = tr.lat;
    visCars[j].position.set(P.x + Rr.x * lat, 0, P.z + Rr.z * lat);
    const g = visCars[j], yaw = Math.atan2(T.x, T.z);
    g.rotation.order = 'YXZ';
    let dy = yaw - (g.rotation.y || 0); if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
    g.rotation.y = yaw - Math.atan(tr.latSlope || 0);
    const k = Math.min(1, tr.v / 14);
    const rollT = clamp(dy * tr.v * 0.9, -0.03, 0.03) + Math.sin(tr.s * 0.31 + j * 1.7) * 0.0025 * k;
    const pitchT = clamp(-(tr.acc || 0) * 0.006, -0.012, 0.012) + Math.sin(tr.s * 0.23 + j) * 0.0015 * k;
    g.rotation.z += (rollT - g.rotation.z) * 0.1;
    g.rotation.x += (pitchT - g.rotation.x) * 0.1;
    g.position.y = Math.sin(tr.s * 0.9 + j * 2.1) * 0.012 * k;
  }
  if (tr.detail) {
    updateBellows(tr.detail, MODELS[tr.type] ? MODELS[tr.type].len / 2 : 12.4);
    const side = dir > 0 ? 1 : -1;
    tr.detail.setDoors(side, clamp(tr.door, 0, 1));
    tr.detail.setDoors(-side, 0);
    updateExternal(tr.detail, poseDt, tr.v, tr.door > 0.5, camWorld);
  }
}
let poseDt = 0.016;
const camWorld = new THREE.Vector3();
let farRange = 3400;
function farVis(tr) { return Math.abs(tr.s - playerS) < farRange; }
let playerS = 0;

// ---------- ışık / gökyüzü ----------
let night = 0;
const rainFx = createRain(scene), weather = createWeather();
const mblur = createMotionBlur(renderer, camera);
let rainI = 0, rainClock = 0, rainSrc = null, rainG = null;
// yer altında (tünel kutusu içinde) yağmur görünmez/duyulmaz
function inTunnelNow() { const s = playerS; return world.tunnels && world.tunnels.some(([a, b]) => s > a && s < b); }
function rainSound(k) {
  if (!actx) return;
  if (!rainSrc && k > 0.02) {
    const b = SBUF.yagmur || (() => { const n = actx.sampleRate * 2, buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = 0.65 * l + 0.35 * w; d[i] = l; } return buf; })();
    rainSrc = actx.createBufferSource(); rainSrc.buffer = b; rainSrc.loop = true;
    const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = SBUF.yagmur ? 4000 : 3200; f.Q.value = SBUF.yagmur ? 0.2 : 0.5;
    rainG = actx.createGain(); rainG.gain.value = 0;
    rainSrc.connect(f); f.connect(rainG); rainG.connect(actx.destination); rainSrc.start();
  }
  if (rainG) rainG.gain.setTargetAtTime(save.mute ? 0 : k * (SBUF.yagmur ? 0.7 : 0.55), actx.currentTime, 0.4);
}
function updateSky(focus) {
  const h = tod() / 3600;
  const ang = ((h - 6) / 24) * Math.PI * 2;
  const elev = Math.sin(ang);
  const sunDir = new V(Math.cos(ang) * 0.7, elev, 0.55).normalize();
  night = clamp(0.5 - elev * 3, 0, 1);
  const dusk = clamp(1 - Math.abs(elev) * 5, 0, 1);
  const dayAmt = clamp(elev * 4 + 0.3, 0, 1);
  tmpC.copy(pal.night.top).lerp(pal.day.top, dayAmt).lerp(pal.dusk.top, dusk * 0.8); skyMat.uniforms.top.value.copy(tmpC);
  tmpC.copy(pal.night.bot).lerp(pal.day.bot, dayAmt).lerp(pal.dusk.bot, dusk * 0.85); skyMat.uniforms.bot.value.copy(tmpC);
  scene.fog.color.copy(tmpC);
  sun.intensity = Math.max(0, elev) * 2.6;
  sun.color.setHSL(0.1, 0.6 * dusk + 0.2, 0.9 - dusk * 0.2);
  hemi.intensity = 0.2 + dayAmt * 0.85;
  hemi.color.copy(skyMat.uniforms.top.value).lerp(new THREE.Color(1, 1, 1), 0.85);
  renderer.toneMappingExposure = 0.9 + dayAmt * 0.2;
  if (!fogFarBase) fogFarBase = scene.fog.far;
  if (rainI > 0) { // yağmurda: gri/kapalı gökyüzü, kısa görüş, zayıf güneş
    const gray = tmpC.setRGB(0.5, 0.54, 0.58).multiplyScalar(0.35 + dayAmt * 0.65);
    skyMat.uniforms.top.value.lerp(gray, 0.75 * rainI); skyMat.uniforms.bot.value.lerp(gray, 0.8 * rainI);
    scene.fog.color.copy(skyMat.uniforms.bot.value);
    sun.intensity *= 1 - 0.65 * rainI; hemi.intensity *= 1 - 0.15 * rainI;
    renderer.toneMappingExposure *= 1 - 0.1 * rainI;
  }
  scene.fog.near = 250 * (1 - 0.7 * rainI); scene.fog.far = (fogFarBase || scene.fog.far) * (1 - 0.7 * rainI) + 0 * 0;
  const cp = camera.getWorldPosition(new V());
  sun.position.copy(focus).addScaledVector(sunDir, 300); sun.target.position.copy(focus);
  sky.position.copy(cp); stars.position.copy(cp);
  stars.material.opacity = clamp(night * 1.2, 0, 1);
  sunDisc.position.copy(cp).addScaledVector(sunDir, 4300); sunDisc.lookAt(cp); sunDisc.visible = elev > -0.12;
  moonDisc.position.copy(cp).addScaledVector(sunDir, -4300); moonDisc.lookAt(cp); moonDisc.visible = elev < 0.1;
  applyNight(world, night); districts.applyNight(night);
  stationMatsNight(night);
  pool.forEach((m) => m.setNight(night));
}
import { stationMats } from './station.js';
function stationMatsNight(n) { const m = stationMats(); m.glass.opacity = 0.35 + n * 0.1; }

// ---------- HUD ----------
const hud = { objective: '' };
function setObjective(t) { if (hud.objective !== t) { hud.objective = t; $('obj').textContent = t; } }
function updateCardUI() {
  $('bal').textContent = trf(save.bal);
  $('cash').textContent = trf(save.cash);
  $('cardType').textContent = save.card === 'tam' ? 'Tam' : 'Öğrenci';
}
function doTap(st) {
  const fare = FARES[save.card];
  if (!inService()) { sfx.err(); toast('Seferler sona erdi', 'İlk sefer 05:47 · Zamanı ayarlayabilirsin (⚙)'); gate.denied = clock + 6; return; }
  if (clock < gate.until && gate.st === st) { toast('Kapı zaten açık'); return; }
  if (save.bal < fare) { sfx.err(); toast('🔴 Yetersiz bakiye', `Gereken ${trf(fare)} · Bakiye ${trf(save.bal)} — dolum makinesine git`); gate.denied = clock + 6; return; }
  save.bal -= fare; save.taps++;
  gate.until = clock + 120; gate.st = st; sfx.ok(); tone(110, 0.12, 'square', 0.06, 0.25);
  updateCardUI(); persist();
  toast('🟢 Geçebilirsin', `${trf(fare)} düşüldü · Kalan ${trf(save.bal)}`);
  setTimeout(() => sfx.step(), 600);
}
function topUp(amount) {
  if (save.cash < amount) { sfx.err(); toast('Yeterli nakit yok'); return; }
  save.cash -= amount; save.bal += amount; sfx.ok(); updateCardUI(); persist();
  toast('💳 Bakiye yüklendi', `+${trf(amount)} · Bakiye ${trf(save.bal)}`);
}
let ctx = { kind: null };
function updateContext() {
  ctx = { kind: null };
  const b = $('act');
  let label = null;
  if (pl.mode === 'ground') {
    const { st } = stationZone();
    pl.st = st;
    if (st >= 0) {
      const [lx, lz] = toLocal(st, pl.x, pl.z);
      const az = Math.abs(lz);
      if (az > 27.1 && az < 30.5 && lx > -6 && lx < 2) { label = '💳 Kartı Okut'; ctx = { kind: 'tap', st }; }
      else if (az > 26 && az < 32 && Math.abs(lx) > 4.2 && pl.y < 0.5 && ((Math.abs(lx - 6.4) < 2.4) || Math.abs(lx + 6.4) < 2.4)) { label = '🏧 Bakiye Yükle'; ctx = { kind: 'topup' }; }
    }
  } else if (!pl.sit) {
    const tr = pl.tr;
    if (tr && tr.state === 'dwell' && tr.door > 0.6 && doorsOf(tr.type).some((d) => Math.abs(pl.lz - d) < 2.2)) { label = '🚪 Trenden in'; ctx = { kind: 'exit' }; }
    else for (let k = 0, ST_ = seatsOf(tr ? tr.type : ''); k < ST_.length; k++) {
      const s = ST_[k];
      if (Math.hypot(pl.lx - s.x * (tr && GM(tr.type) ? 1 : 0.9), pl.lz - s.z) < 0.85) { label = '💺 Otur'; ctx = { kind: 'sit', s }; break; }
    }
  } else { label = '🧍 Kalk'; ctx = { kind: 'stand' }; }
  b.style.display = label ? 'block' : 'none';
  if (label) b.textContent = label;
  // bekle düğmesi
  const wb = $('wait');
  wb.style.display = pl.mode === 'ground' && pl.y > 0.6 && pl.st >= 0 && Math.abs(pl.y - ST.PLAT_Y) < 0.1 ? 'block' : 'none';
}
function doAction() {
  audio();
  if (ctx.kind === 'tap') doTap(ctx.st);
  else if (ctx.kind === 'exit') exitTrain();
  else if (ctx.kind === 'topup') $('topup').classList.add('on');
  else if (ctx.kind === 'sit') { pl.sit = ctx.s; pl.lx = ctx.s.x * (pl.tr && GM(pl.tr.type) ? 1 : 0.92); pl.lz = ctx.s.z; pl.pitch = 0; }
  else if (ctx.kind === 'stand') {
    const wasX = pl.lx; pl.sit = null;
    if (pl.tr && GM(pl.tr.type)) {
      // en yakın yürünebilir noktaya (koridora doğru) çık
      const best = nearestWalk(GM(pl.tr.type), pl.lx, pl.lz);
      if (best) { pl.lx = best[0]; pl.lz = best[1]; } else pl.lx = wasX * 0.4;
    } else pl.lx = pl.lx * 0.55;
  }
}
$('act').addEventListener('pointerdown', (e) => { e.stopPropagation(); doAction(); });
$('act').addEventListener('click', (e) => e.stopPropagation());
let warp = 1, warping = false;
$('wait').addEventListener('pointerdown', (e) => { e.stopPropagation(); audio(); warping = true; $('wait').textContent = '⏩ Bekleniyor…'; });
$('runBtn').addEventListener('pointerdown', (e) => { e.stopPropagation(); pl.run = !pl.run; $('runBtn').classList.toggle('on', pl.run); });
for (const [id, cb] of [['topup50', () => topUp(50)], ['topup100', () => topUp(100)], ['topup20', () => topUp(20)]]) $(id).onclick = cb;
$('topupX').onclick = () => $('topup').classList.remove('on');

// harita
function openMap() {
  const el = $('mapBody');
  const W_ = 560, H_ = 300;
  let svg = `<svg viewBox="0 0 ${W_} ${H_}" width="100%" style="max-height:62vh">`;
  const px = (i) => 30 + (i / (NS - 1)) * (W_ - 60);
  const py = (i) => 150 + Math.sin(i * 0.5) * 70;
  let d = '';
  for (let i = 0; i < NS; i++) d += (i ? 'L' : 'M') + px(i) + ',' + py(i);
  svg += `<path d="${d}" stroke="#2a9d5b" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  for (let i = 0; i < NS; i++) {
    const vis = save.visited.includes(i);
    svg += `<circle cx="${px(i)}" cy="${py(i)}" r="${vis ? 6 : 5}" fill="${vis ? '#ffd24a' : '#fff'}" stroke="#0e3b63" stroke-width="2"/>`;
    svg += `<text x="${px(i)}" y="${py(i) + (i % 2 ? 18 : -10)}" font-size="9" fill="#cfe" text-anchor="middle" transform="rotate(${i % 2 ? 30 : -30} ${px(i)} ${py(i) + (i % 2 ? 18 : -10)})">${STATIONS[i].short || STATIONS[i].n.split(' / ')[0]}</text>`;
  }
  for (const tr of trains) { const f = tr.s / line.L * (NS - 1); const i0 = Math.floor(f), k = f - i0; const x = px(i0) + (px(Math.min(NS - 1, i0 + 1)) - px(i0)) * k, y = py(i0) + (py(Math.min(NS - 1, i0 + 1)) - py(i0)) * k; svg += `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" rx="2" fill="#c8202f"/>`; }
  const ns = pl.mode === 'train' ? trainPos(pl.tr) : [pl.x, pl.z];
  const ps = nearest(ns[0], ns[1], -1).s / line.L * (NS - 1);
  const i0 = Math.min(NS - 2, Math.floor(ps)), kk = ps - i0;
  const x = px(i0) + (px(i0 + 1) - px(i0)) * kk, y = py(i0) + (py(i0 + 1) - py(i0)) * kk;
  svg += `<circle cx="${x}" cy="${y}" r="8" fill="#00c2ff" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y - 12}" font-size="11" fill="#fff" text-anchor="middle" font-weight="bold">SEN</text>`;
  svg += '</svg><div style="font-size:12px;opacity:.8;margin-top:4px">🟡 ziyaret edildi · 🔴 tren · 🔵 sen</div>';
  el.innerHTML = svg;
  $('map').classList.add('on');
}
function openPassport() {
  const el = $('passBody');
  el.innerHTML = `<div style="margin-bottom:8px">⭐ ${save.score} puan · 🪙 ${save.coins} jeton · 🎯 ${save.missions} görev</div><h3 style="margin:6px 0">🏆 Başarımlar</h3>` + ACH.map(([id, t, d]) => `<div class="prow ${save.ach[id] ? 'v' : ''}"><b>${t}</b><i>${save.ach[id] ? '✔' : d}</i></div>`).join('') + `<h3 style="margin:10px 0 4px">📘 Pasaport</h3><div style="margin-bottom:8px">${save.visited.length} / ${NS} istasyon</div>` + STATIONS.map((s, i) => `<div class="prow ${save.visited.includes(i) ? 'v' : ''}"><span>${i + 1}</span><b>${s.n}</b><i>${save.visited.includes(i) ? '✔ Damga' : '—'}</i></div>`).join('');
  $('pass').classList.add('on');
}

// ---------- oyun içi ekran kaydı (sadece 3D görüntü + oyun sesi; HUD/yazılar kaydedilmez) ----------
let recorder = null, recChunks = [], recStart = 0, recTimer = 0;
function startRec() {
  if (recorder || !window.MediaRecorder || !canvas.captureStream) { toast('Bu cihazda kayıt desteklenmiyor'); return; }
  audio();
  try {
    const stream = canvas.captureStream(30);
    if (recDest) recDest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3000000 } : {});
    recChunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
    recorder.onstop = finishRec;
    recorder.start(1000);
    recStart = performance.now();
    $('bRec').classList.add('rec');
    recTimer = setInterval(() => {
      const s = Math.floor((performance.now() - recStart) / 1000);
      $('bRec').textContent = '⏹ ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      if (s >= 180) stopRec();
    }, 500);
    toast('⏺ Kayıt başladı', 'Sadece oyun görüntüsü kaydedilir');
  } catch (e) { recorder = null; toast('Kayıt başlatılamadı'); }
}
function stopRec() { if (recorder && recorder.state !== 'inactive') recorder.stop(); }
function finishRec() {
  clearInterval(recTimer);
  $('bRec').classList.remove('rec'); $('bRec').textContent = '⏺ Kayıt';
  const blob = new Blob(recChunks, { type: 'video/webm' });
  recorder = null; recChunks = [];
  const name = 'BursaRay_' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.webm';
  if (window.AndroidBridge) {
    toast('Kayıt kaydediliyor…');
    const fr = new FileReader();
    fr.onload = () => {
      const buf = new Uint8Array(fr.result);
      let ok = AndroidBridge.beginSave(name, 'video/webm');
      const CH = 3 * 256 * 1024; // 3'ün katı: base64 parçaları birleşir
      for (let i = 0; ok && i < buf.length; i += CH) {
        let bin = ''; const end = Math.min(buf.length, i + CH);
        for (let j = i; j < end; j += 8192) bin += String.fromCharCode.apply(null, buf.subarray(j, Math.min(end, j + 8192)));
        ok = AndroidBridge.appendSave(btoa(bin));
      }
      const path = ok ? AndroidBridge.endSave() : '';
      if (path) toast('✅ Kayıt kaydedildi', path); else toast('Kayıt kaydedilemedi');
    };
    fr.readAsArrayBuffer(blob);
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    toast('✅ Kayıt indirildi', name);
  }
}
$('bRec').onclick = () => { if (recorder) stopRec(); else startRec(); };
$('bModel').onclick = () => { $('minfoT').textContent = modelStatus + '\n\n' + modelInfo; $('minfo').classList.add('on'); };
$('minfoX').onclick = () => $('minfo').classList.remove('on');
$('mis').onclick = () => { newMission(); toast('Yeni görev'); };
$('bMap').onclick = openMap; $('mapX').onclick = () => $('map').classList.remove('on');
$('bPass').onclick = openPassport; $('passX').onclick = () => $('pass').classList.remove('on');
$('bSet').onclick = () => $('set').classList.add('on'); $('setX').onclick = $('setX2').onclick = () => $('set').classList.remove('on');
const rainLbl = () => ['Kapalı', 'Otomatik', 'Hep yağmur'][save.rain];
$('rainBtn').textContent = rainLbl();
$('rainBtn').onclick = () => { save.rain = (save.rain + 1) % 3; $('rainBtn').textContent = rainLbl(); persist(); toast('Yağmur: ' + rainLbl()); };
const mbLbl = () => (save.mb === 0 ? 'Kapalı' : save.mb === 1 ? 'Açık' : 'Otomatik (Yüksek grafikte)') + (mblur.supported ? '' : ' (desteklenmiyor)');
$('mbBtn').textContent = mbLbl();
$('mbBtn').onclick = () => { save.mb = save.mb === -1 ? 1 : save.mb === 1 ? 0 : -1; $('mbBtn').textContent = mbLbl(); persist(); toast('Hareket bulanıklığı: ' + mbLbl()); };
const cgLbl = () => ['Kapalı', 'Sinematik', 'Canlı'][save.cg === -1 ? (save.q >= 2 ? 1 : 0) : save.cg] + (save.cg === -1 ? ' (otomatik)' : '');
$('cgBtn').textContent = cgLbl();
$('cgBtn').onclick = () => { const cur = save.cg === -1 ? (save.q >= 2 ? 1 : 0) : save.cg; save.cg = (cur + 1) % 3; $('cgBtn').textContent = cgLbl(); persist(); toast('Renk tonu: ' + cgLbl()); };
$('qBtn').onclick = () => { save.q = (save.q + 1) % 3; applyQuality(); persist(); toast('Grafik: ' + ['Düşük', 'Orta', 'Yüksek'][save.q], 'Şehir yoğunluğu için oyunu yeniden aç'); };
$('ttsBtn').onclick = () => { save.tts = !save.tts; $('ttsBtn').textContent = save.tts ? 'Açık' : 'Kapalı'; persist(); };
$('musBtn').onclick = () => { save.music = !save.music; $('musBtn').textContent = save.music ? 'Açık' : 'Kapalı'; if (save.music) startMusic(); persist(); };
$('muteBtn').onclick = () => { save.mute = !save.mute; $('muteBtn').textContent = save.mute ? 'Kapalı' : 'Açık'; persist(); };
$('sensR').oninput = (e) => { save.sens = +e.target.value; persist(); };
for (const [id, h] of [['t8', 8.17], ['t12', 12], ['t18', 18.2], ['t23', 23.4], ['t3', 3]]) $(id).onclick = () => { setTime(h); $('set').classList.remove('on'); };
function setTime(h) { const base = Math.floor(clock / 86400) * 86400; let t = base + h * 3600; if (t < clock - 100) t += 86400; clock = t; initDeps(); trains.slice().forEach((tr, i) => { }); toast('Saat ayarlandı', hhmm()); }
$('cardTam').onclick = () => { save.card = 'tam'; updateCardUI(); persist(); toast('Kart: Tam', trf(FARES.tam)); };
$('cardOgr').onclick = () => { save.card = 'ogrenci'; updateCardUI(); persist(); toast('Kart: Öğrenci', trf(FARES.ogrenci)); };

// ---------- giriş (joystick/bakış) ----------
const input = { mx: 0, mz: 0, joy: null, look: null, keys: {}, drag: null };
const joy = $('joy'), stick = $('stick');
const JR = 56;
function joySet(dx, dy) {
  const m = Math.hypot(dx, dy), k = m > JR ? JR / m : 1;
  stick.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  input.mx = clamp(dx / JR, -1, 1); input.mz = clamp(-dy / JR, -1, 1);
  const mm = Math.hypot(input.mx, input.mz); if (mm > 1) { input.mx /= mm; input.mz /= mm; }
}
joy.addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); joy.setPointerCapture(e.pointerId); const r = joy.getBoundingClientRect(); input.joy = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; joySet(e.clientX - input.joy.cx, e.clientY - input.joy.cy); });
joy.addEventListener('pointermove', (e) => { if (input.joy && e.pointerId === input.joy.id) joySet(e.clientX - input.joy.cx, e.clientY - input.joy.cy); });
const joyEnd = (e) => { if (input.joy && e.pointerId === input.joy.id) { input.joy = null; stick.style.transform = ''; input.mx = input.mz = 0; } };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
const lookZone = $('lookZone');
lookZone.addEventListener('pointerdown', (e) => { audio(); lookZone.setPointerCapture(e.pointerId); input.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
lookZone.addEventListener('pointermove', (e) => {
  if (!input.look || e.pointerId !== input.look.id) return;
  const dx = e.clientX - input.look.x, dy = e.clientY - input.look.y;
  input.look.x = e.clientX; input.look.y = e.clientY;
  lookBy(dx, dy);
});
const lookEnd = (e) => { if (input.look && e.pointerId === input.look.id) input.look = null; };
lookZone.addEventListener('pointerup', lookEnd); lookZone.addEventListener('pointercancel', lookEnd);
function lookBy(dx, dy) {
  const k = 0.0042 * save.sens;
  if (pl.mode === 'ground') pl.yaw -= dx * k; else pl.lyaw -= dx * k;
  pl.pitch = clamp(pl.pitch - dy * k, -1.35, 1.35);
}
window.addEventListener('keydown', (e) => {
  input.keys[e.code] = true;
  if (e.code === 'KeyE' || e.code === 'KeyF') doAction();
  if (e.code === 'ShiftLeft') pl.run = true;
});
window.addEventListener('keyup', (e) => { input.keys[e.code] = false; if (e.code === 'ShiftLeft') pl.run = false; });
canvas.addEventListener('mousemove', (e) => { if (e.buttons & 1) lookBy(e.movementX, e.movementY); });

// ---------- ana döngü ----------
function resize() { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight, false); }
window.addEventListener('resize', resize);

let skyT = 1, last = performance.now(), boardT = 0, hudT = 0, running = false, footD = 0;
const lastRows = {};
function updateBoards() {
  for (let i = 0; i < NS; i++) {
    const near = Math.abs(line.stationS[i] - playerS) < 260;
    if (!near) continue;
    const rows = [];
    const e = nextTrain(i, 1), w = nextTrain(i, -1);
    if (i < NS - 1) rows.push({ dir: 'KESTEL YÖNÜ', sub: e ? ((e.tr.type === 'grencity' ? 'GreenCity' : e.tr.type === 'b80' ? 'Siemens B80' : 'Flexity Swift') + ' • ' + dirLabel(1)) : 'Sefer bekleniyor', t: e ? minLabel(e.eta) : '--', col: '#1f8a4c' });
    if (i > 0) rows.push({ dir: 'ÜNİVERSİTE YÖNÜ', sub: w ? ((w.tr.type === 'grencity' ? 'GreenCity' : w.tr.type === 'b80' ? 'Siemens B80' : 'Flexity Swift') + ' • ' + dirLabel(-1)) : 'Sefer bekleniyor', t: w ? minLabel(w.eta) : '--', col: '#2a6fb0' });
    drawBoard(sv[i].boardTex, STATIONS[i].n, rows, hhmm(), !inService());
  }
}
let ambT = 2, clackD = 0, lastRideS = 0;
function audioFrame(dt, moving) {
  if (!actx || !motorG) return;
  const mt = save.mute;
  // en yakın/ baskın tren
  let best = null, bg = 0;
  for (const tr of trains) { const g = nearGain(tr); if (g > bg) { bg = g; best = tr; } }
  const bt = best ? best.type : null;
  if (bt !== loopLast || loopSyncT === 0) { loopLast = bt; loopSyncT = 1; syncLoops(bt); }
  let motor = 0, brake = 0;
  if (best) {
    const g = bg * bg, sp = best.v;
    if (best.state === 'run') {
      motor = clamp(sp / 5, 0, 1) * g * (pl.tr === best ? 0.09 : 0.13);
      const tgt = line.stationS[best.next];
      const dist = (tgt - best.s) * best.dir;
      if (dist < 60 && sp > 2) brake = clamp(sp / 10, 0, 1) * g * 0.05;
      if (!best.horned && bg > 0.25 && dist < 220 && sp > 9) { best.horned = true; sfx.horn(bg, best.type); }
    }
    const f = 55 + sp * 11;
    motorO1.frequency.setTargetAtTime(f, actx.currentTime, 0.1);
    motorO2.frequency.setTargetAtTime(f * 1.5, actx.currentTime, 0.1);
    if (motorSrc) motorSrc.playbackRate.setTargetAtTime(0.7 + Math.min(sp, 22) / 22 * 0.8, actx.currentTime, 0.15);
  }
  motorG.gain.setTargetAtTime(mt ? 0 : motor, actx.currentTime, 0.12);
  brakeG[0].gain.setTargetAtTime(mt ? 0 : brake, actx.currentTime, 0.15);
  brakeG[1].frequency.setTargetAtTime(2800 + (best ? best.v * 90 : 0), actx.currentTime, 0.2);
  // yolculukta rüzgâr + ray tıkırtısı
  const riding = pl.mode === 'train' && pl.tr && pl.tr.state === 'run';
  windG[0].gain.setTargetAtTime(mt ? 0 : riding ? clamp(pl.tr.v / 22, 0, 1) * 0.05 : 0, actx.currentTime, 0.3);
  if (rideG && rideSrc) { rideG.gain.setTargetAtTime(mt ? 0 : riding ? clamp(pl.tr.v / 20, 0, 1) * 0.6 : 0, actx.currentTime, 0.3); rideSrc.playbackRate.setTargetAtTime(0.6 + (riding ? clamp(pl.tr.v / 22, 0, 1) : 0) * 0.8, actx.currentTime, 0.3); }
  if (riding) {
    clackD += pl.tr.v * dt;
    if (clackD > 12.5) { clackD = 0; const v = clamp(pl.tr.v / 20, 0.2, 1); if (!play('ray', 0.6 * v, 1, pl.tr.type)) { tone(75, 0.07, 'square', 0.05 * v); tone(120, 0.04, 'square', 0.03 * v, 0.1); } }
  }
  // şehir sesi / kuşlar / cırcır
  const outdoors = pl.mode === 'ground' && pl.y < 0.5;
  trafficG[0].gain.setTargetAtTime(mt ? 0 : outdoors ? 0.05 : pl.mode === 'ground' ? 0.015 : 0, actx.currentTime, 0.4);
  ambT -= dt;
  if (ambT < 0 && pl.mode === 'ground') {
    ambT = 2.5 + Math.random() * 5;
    if (night < 0.5) { const f0 = 2000 + Math.random() * 1200; tone(f0, 0.07, 'sine', 0.025, 0, f0 + 900); tone(f0 + 200, 0.09, 'sine', 0.025, 0.1, f0 + 1100); }
    else for (let k = 0; k < 3; k++) tone(4300, 0.03, 'square', 0.008, k * 0.07);
    if (outdoors && Math.random() < 0.35) tone(480 + Math.random() * 60, 0.35, 'sawtooth', 0.012, 0.2, 400); // uzaktan korna
  }
}
let work = 0;
let remoteBlocked = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (remoteBlocked) { last = now; return; }
  const w0 = performance.now();
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!running) { renderer.render(scene, camera); return; }
  // zaman atlama
  let steps = 1;
  if (warping) {
    const e1 = nextTrain(pl.st >= 0 ? pl.st : 0, 1), e2 = nextTrain(pl.st >= 0 ? pl.st : 0, -1);
    const side = Math.min(e1 ? e1.eta : 1e9, e2 ? e2.eta : 1e9);
    if (!inService() || side < 22 || pl.mode !== 'ground') { warping = false; $('wait').textContent = '⏩ Treni bekle'; }
    else steps = 8;
  }
  for (let k = 0; k < steps; k++) simStep(dt, k < steps - 1);
  // oyuncu
  const keyZ = (input.keys.KeyW || input.keys.ArrowUp ? 1 : 0) - (input.keys.KeyS || input.keys.ArrowDown ? 1 : 0);
  const keyX = (input.keys.KeyD || input.keys.ArrowRight ? 1 : 0) - (input.keys.KeyA || input.keys.ArrowLeft ? 1 : 0);
  const mx = clamp(input.mx + keyX, -1, 1), mz = clamp(input.mz + keyZ, -1, 1);
  let moving = false;
  if (pl.mode === 'ground') {
    moving = stepGround(dt, mx, mz);
    camera.position.set(pl.x, pl.y + 1.65 + (moving ? Math.sin(pl.bobT) * 0.04 : 0), pl.z);
    camera.rotation.set(pl.pitch, pl.yaw, 0);
  } else {
    const before = pl.lx + pl.lz;
    stepTrain(dt, mx, mz);
    moving = Math.abs(pl.lx + pl.lz - before) > 1e-5;
    const tr = pl.tr;
    const sway = tr.v > 1 ? Math.sin(now * 0.004) * 0.006 * Math.min(1, tr.v / 10) : 0;
    const eyeY = pl.sit ? FLOOR + 1.1 : FLOOR + 1.62;
    camera.position.set(pl.lx, eyeY + (moving ? Math.sin(pl.bobT) * 0.03 : 0), pl.lz);
    camera.rotation.set(pl.pitch, pl.lyaw + (pl.sit ? 0 : 0), sway);
  }
  cabin.intensity = pl.mode === 'train' ? 14 : 0;
  if (moving) { pl.bobT += dt * (pl.run ? 11 : 7); footD += dt * (pl.run ? 3.4 : 1.6); if (footD > 0.75) { footD = 0; sfx.step(); } }
  // oyuncunun hat konumu
  const wp = pl.mode === 'train' ? trainPos(pl.tr) : [pl.x, pl.z];
  playerS = nearest(wp[0], wp[1], pl.mode === 'ground' ? pl.hint : -1).s;
  coinsUpdate(dt, now);
  // trenler: detay model ata/serbest bırak
  camera.getWorldPosition(camWorld);
  for (const tr of trains) {
    const dist = Math.abs(tr.s - playerS);
    if (!tr.detail && dist < 650) { const d = getDetail(tr.type); if (d) { tr.detail = d; d.setRoles(tr.dir); setPassengers(d, crowdLevel()); updateTrainDisplay(tr); } }
    else if (tr.detail && dist > 900 && playerTrain !== tr) { tr.detail.group.visible = false; tr.detail.busy = false; tr.detail = null; }
    if (tr.state === 'exit' || (tr.entering && Math.abs(tr.s - line.stationS[tr.next]) > 60)) stubPose(tr); else { tr.latSlope = 0; tr.lat += (tr.dir * LANE - tr.lat) * Math.min(1, dt * 3); }
    poseDt = dt; if (tr.state === 'dwell') { tr.acc = 0; tr.vPrev = 0; }
    poseTrain(tr);
    if (tr.detail && tr.shownNext !== (tr.state === 'dwell' && !tr.started ? Math.min(NS - 1, Math.max(0, tr.at + tr.dir)) : Math.min(NS - 1, Math.max(0, tr.next)))) updateTrainDisplay(tr);
  }
  for (const m of pool) if (!m.busy) m.group.visible = false;
  // tren yaklaşma anonsu (peron)
  if (pl.mode === 'ground' && pl.y > 0.8 && pl.st >= 0) {
    for (const d of [1, -1]) {
      const r = nextTrain(pl.st, d);
      if (r && r.eta < 14 && r.eta > 4 && r.tr.state === 'run' && !r.tr.announced) { r.tr.announced = true; speak(`${d > 0 ? 'Kestel' : 'Üniversite'} yönüne giden tren perona yaklaşmaktadır. Lütfen sarı çizgiyi geçmeyiniz.`); sfx.chime(); }
    }
  }
  // yolculuk sırasında tren durunca oyuncu yeni durakta
  // peron: kapı yaklaşınca bin
  if (pl.mode === 'ground' && pl.y > 0.8 && performance.now() > (pl.noBoard || 0)) {
    for (const tr of trains) {
      if (tr.state !== 'dwell' || tr.door < 0.8 || !tr.detail || Math.abs(tr.s - playerS) > 90) continue;
      const side = tr.dir > 0 ? 1 : -1;
      for (let j = 0; j < CAR_N; j++) {
        const cg = tr.detail.cars[j].group;
        for (const dz of doorsOf(tr.type)) {
          const v = new V(side * (CAR_W / 2 + 0.4), FLOOR, dz);
          cg.updateMatrixWorld(true);
          cg.localToWorld(v);
          if (Math.hypot(v.x - pl.x, v.z - pl.z) < 1.0 && Math.abs(pl.y - ST.PLAT_Y) < 0.2) {
            const lv = new V(pl.x, 0, pl.z); cg.worldToLocal(lv);
            if (Math.abs(lv.z - dz) < (GM(tr.type) ? 0.6 : 0.9)) { if (!tr.fin || true) { board(tr, j, dz); } }
          }
        }
      }
    }
  }
  // istasyon görselleri: yakın olanları göster
  for (let i = 0; i < NS; i++) {
    const near = Math.abs(line.stationS[i] - playerS) < 900;
    sv[i].group.visible = near; districts.groups[i].visible = Math.abs(line.stationS[i] - playerS) < (save.q === 0 ? 560 : 800);
    if (near) {
      const open = clock < gate.until && gate.st === i;
      const denied = clock < gate.denied;
      for (const g of sv[i].dyn.gates) { g.flap.visible = !open; g.ledM.color.setHex(open ? 0x20ff70 : denied ? 0xff2020 : 0x1c8f50); }
    }
  }
  cars.update(dt);
  rainI = weather.step(dt, save.rain); rainClock += dt;
  rainFx.update(rainClock, camera.getWorldPosition(new V()), Math.min(1, rainI) * (inTunnelNow() ? 0 : 1));
  rainSound(rainI * (inTunnelNow() ? 0.25 : 1));
  skyT += dt; if (skyT > 0.25) { skyT = 0; updateSky(camera.getWorldPosition(new V())); }
  audioFrame(dt, moving);
  // ses: yakın tren gürültüsü
  if (rumbleG && !save.mute) {
    let lv = 0;
    for (const tr of trains) { const d = Math.abs(tr.s - playerS); const att = pl.mode === 'train' && pl.tr === tr ? 1 : clamp(1 - d / 220, 0, 1) * 0.5; lv = Math.max(lv, clamp(tr.v / 18, 0, 1) * att); }
    rumbleG.gain.value = lv * 0.22;
  }
  boardT += dt; hudT += dt;
  if (boardT > 1) { boardT = 0; updateBoards(); }
  if (hudT > 0.15) { hudT = 0; updateHud(); }
  work = Math.max(work, performance.now() - w0);
  const mbOn = mblur.supported && (save.mb === 1 || (save.mb === -1 && save.q === 2));
  const cgMode = !mblur.supported ? 0 : save.cg === -1 ? (save.q >= 2 ? 1 : 0) : save.cg;
  if (mbOn || cgMode) { const v = pl.mode === 'train' && pl.tr ? pl.tr.v : 0; mblur.render(scene, Math.min(1, v / 22), cgMode, mbOn); } else { mblur.resetPrev(); renderer.render(scene, camera); }
}
function updateHud() {
  $('clk').textContent = hhmm();
  const where = pl.mode === 'train' ? `🚆 ${STATIONS[pl.tr.state === 'dwell' ? pl.tr.at : Math.min(NS - 1, Math.max(0, pl.tr.next))].short || STATIONS[pl.tr.state === 'dwell' ? pl.tr.at : pl.tr.next].n}` : pl.st >= 0 ? '🚉 ' + (STATIONS[pl.st].short || STATIONS[pl.st].n) : '';
  $('where').textContent = where;
  updateContext(); updateMissionUI(); checkAch();
  if (pl.mode === 'ground' && pl.st >= 0 && Math.abs(pl.y - ST.PLAT_Y) < 0.15) visitStation(pl.st);
  // hedef metni
  if (pl.mode === 'train') {
    const tr = pl.tr;
    const n = tr.state === 'dwell' ? (tr.fin ? -1 : tr.at + tr.dir) : tr.next;
    if (tr.state === 'dwell') setObjective(tr.fin ? 'Son durak. Trenden in ve çıkışa yürü.' : `${STATIONS[tr.at].short || STATIONS[tr.at].n} · Kapılar açık — inmek için kapıya yürü`);
    else setObjective(`Sonraki durak: ${STATIONS[Math.min(NS - 1, Math.max(0, n))].short || STATIONS[n].n} · ${Math.round(tr.v * 3.6)} km/s`);
  } else if (pl.st >= 0) {
    const [lx, lz] = toLocal(pl.st, pl.x, pl.z);
    const az = Math.abs(lz);
    if (pl.y > 0.6 && Math.abs(pl.y - ST.PLAT_Y) < 0.15) setObjective('Peronda bekle · Trene kapılardan bin. Sarı çizgiyi geçme!');
    else if (pl.y > 1) setObjective('Üst geçitten peron merdivenine ilerle');
    else if (az > 31.5) setObjective('İstasyon holüne gir');
    else if (az > 27.4) setObjective(gate.until > clock ? 'Turnikeden geç' : 'Turnikede Bursakart’ı okut');
    else if (az > 13) setObjective('Merdivenden üst geçide çık');
    else setObjective('Dışarı çıkmak için çıkış şeridini kullan');
  } else setObjective('Hattın yanındaki istasyona yürü');
}

// ---------- başlat ----------
function boot() {
  applyQuality(); resize();
  $('qLabel').textContent = ['Düşük', 'Orta', 'Yüksek'][save.q];
  $('ttsBtn').textContent = save.tts ? 'Açık' : 'Kapalı';
  $('muteBtn').textContent = save.mute ? 'Kapalı' : 'Açık';
  $('musBtn').textContent = save.music ? 'Açık' : 'Kapalı';
  $('sensR').value = save.sens;
  clock = START_TOD + 86400 * 100 - 4200 * 1.0;
  initDeps();
  // ısınma: hat üzerinde trenler zaten yolda olsun
  nextDep[1] = clock - tod() + 5 * 3600 + 47 * 60 + 0; nextDep[-1] = nextDep[1] + 120;
  // gün başlangıcından ısıt
  clock = 86400 * 100 + 5 * 3600 + 20 * 60;
  initDeps();
  const target = 86400 * 100 + START_TOD;
  trains.length = 0;
  nextDep[1] = 86400 * 100 + 5 * 3600 + 47 * 60; nextDep[-1] = nextDep[1] + 120;
  let guard = 0;
  while (clock < target && guard++ < 40000) simStep(0.5, true);
  trains.forEach((t) => { t.announced = false; });
  spawnPlayer();
  crowd.set(crowdLevel());
  updateCardUI(); updateScoreUI();
  updateBoards();
  // hazırlık görünümü: kamerayı oyuncuya yerleştir
  camera.position.set(pl.x, 1.65, pl.z); camera.rotation.set(pl.pitch, pl.yaw, 0);
}
function prewarm() {
  for (const t of TYPES_UNIQUE) for (let k = 0; k < 2; k++) { const d = createDetailTrain(t); addPassengers(d); d.busy = false; d.group.visible = true; scene.add(d.group); pool.push(d); }
  const vis = [];
  sv.forEach((s) => { vis.push(s.group.visible); s.group.visible = true; });
  districts.groups.forEach((g) => { g.visible = true; });
  try { renderer.compile(scene, camera); renderer.render(scene, camera); } catch (e) {}
  sv.forEach((s, i) => { s.group.visible = vis[i]; });
  districts.groups.forEach((g) => { g.visible = false; });
  pool.forEach((p) => { p.group.visible = false; });
}
let modelStatus = (HAS.grencity || HAS.b80) ? 'Modeller yükleniyor…' : 'Modelsiz derleme (model dosyası bulunamadı)', modelInfo = '';
const MODEL_NAMES = { grencity: 'GreenCity', b80: 'Siemens B80' };
function b64ToU8(b64) { const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; }
function loadOne(type, M) {
  return new Promise((resolve) => {
    const fail = (m) => { modelStatus += `\n${MODEL_NAMES[type]}: ${m}`; console.warn(type, m); resolve(); };
    try {
      const u8 = b64ToU8(M.b64);
      if (M.kind === 'fbx') {
        const r = new FBXLoader().parse(u8.buffer, '');
        const holder = new THREE.Group(); holder.add(r); r.updateMatrixWorld(true);
        let box = new THREE.Box3().setFromObject(r), size = box.getSize(new V());
        if (size.x > size.z) { r.rotation.y = Math.PI / 2; r.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(r); size = box.getSize(new V()); }
        r.scale.multiplyScalar(28 / Math.max(size.z, 0.001)); r.updateMatrixWorld(true);
        box = new THREE.Box3().setFromObject(r); const c = box.getCenter(new V());
        r.position.x -= c.x; r.position.z -= c.z; r.position.y -= box.min.y;
        r.traverse((n) => { if (n.isMesh) (Array.isArray(n.material) ? n.material : [n.material]).forEach((mm) => { if (mm) mm.side = THREE.DoubleSide; }); });
        setExternalModel(holder, r.animations || []);
        pool.forEach((p) => p.applyExternal && p.applyExternal());
        modelInfo += `${MODEL_NAMES[type]}: FBX yüklendi\n`; resolve(); return;
      }
      const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
      gl.parse(u8.buffer, '', (g) => {
        try {
          const pack = processTrainModel(type, g.scene, { carStep: CAR_STEP - BELLOWS_GAP, floorY: FLOOR, refStep: CAR_STEP });
          setTrainPack(type, pack);
          pool.forEach((p) => { if (p.type === type && p.applyExternal) { p.applyExternal(); refreshPassengers(p); } });
          modelInfo += `── ${MODEL_NAMES[type]} ──\nBoyut (m): ${pack.size.map((x) => x.toFixed(1)).join(' x ')}\n${pack.st.info}\n\n`;
          modelStatus += `\n${MODEL_NAMES[type]} ✓ (${pack.doors.length} kapı, ${pack.seats.length} oturak)`;
          resolve();
        } catch (e) { fail('işlenemedi: ' + (e && e.message || e)); }
      }, (e) => fail('okunamadı: ' + (e && e.message || e)));
    } catch (e) { fail('yüklenemedi: ' + (e && e.message || e)); }
  });
}
async function loadExternalModel() {
  modelStatus = ''; 
  for (const type of ['grencity', 'b80']) if (HAS[type]) await loadOne(type, HAS[type]);
  if (!modelStatus) modelStatus = 'Model yok';
}
boot();
prewarm();
loadExternalModel();
requestAnimationFrame(frame);
$('play').onclick = () => {
  $('splash').classList.add('hide');
  $('cardPick').classList.add('on');
};
$('startGame').onclick = () => {
  save.started = true; audio(); setMusic();
  $('cardPick').classList.remove('on');
  $('hud').style.display = 'block';
  running = true; last = performance.now();
  updateCardUI(); updateScoreUI(); if (!save.mission) newMission();
  showSub('Uludağ Üniversitesi İstasyonu\'na hoş geldin. Turnikeden geçmek için Bursakart\'ını okut.');
  speak('BursaRay Uludağ Üniversitesi istasyonuna hoş geldiniz.');
  setTimeout(() => toast(modelStatus), 4500);
};
$('pickTam').onclick = () => { save.card = 'tam'; $('pickTam').classList.add('sel'); $('pickOgr').classList.remove('sel'); };
$('pickOgr').onclick = () => { save.card = 'ogrenci'; $('pickOgr').classList.add('sel'); $('pickTam').classList.remove('sel'); };
$('pickOgr').classList.add('sel');
window.__game = { MODELS, GM, get GC() { return MODELS.grencity; }, startRec, stopRec, get recSize() { return recChunks.reduce((a, b) => a + b.size, 0); }, get work() { const w = work; work = 0; return w; }, save, pl, trains, line, world, scene, camera, renderer, input, tryMove, doTap, board, sv, stFrames, toLocal, toWorld, stationZone, get clock() { return clock; }, set clock(v) { clock = v; }, nextTrain, floorAt, setTime, simStep };
document.addEventListener('pointerdown', (e) => { const t = e.target; if (t && t.closest && t.closest('.btn,.big,.card,#mis')) { audio(); sfx.click(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { persist(); if (actx) actx.suspend(); } else if (actx && !save.mute) actx.resume(); });

// ---- bagis butonu ----
// BAGIS_URL: Shopier / Papara / IBAN sayfanin linki. Bos birakirsan buton gizlenir.
// Oyunu guncellemeden degistirmek icin yonetim panelinden config/app icine "donateUrl" alani eklenebilir.
const BAGIS_URL = 'https://www.shopier.com/bursaray3d/54636321';
let donateUrl = BAGIS_URL, donated = false;
const donEl = $('donate');
function donShow() { donEl.style.display = donateUrl ? 'block' : 'none'; }
donShow();
donEl.addEventListener('click', () => {
  if (!donateUrl) return;
  donated = true;
  if (window.AndroidBridge && AndroidBridge.openInApp) AndroidBridge.openInApp(donateUrl); else if (window.AndroidBridge && AndroidBridge.openUrl) AndroidBridge.openUrl(donateUrl); else window.open(donateUrl, '_blank');
});
window.__inAppClosed = () => { donated = false; toast('Abi dokunduğun elmas olsun ♥️'); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && donated) { donated = false; toast('Abi dokunduğun elmas olsun ♥️'); } });
startRemote({ onConfig: (c) => { const u = c && c.donateUrl; if (typeof u === 'string' && u !== donateUrl) { donateUrl = u; donShow(); } }, onBlock: (b) => { remoteBlocked = b; if (actx) { if (b) actx.suspend(); else if (!save.mute) actx.resume(); } } });
