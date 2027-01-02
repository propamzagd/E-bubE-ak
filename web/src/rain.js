import * as THREE from 'three';

// Yağmur: kamerayı çevreleyen kutuda, GPU'da hareket eden çizgi parçacıkları.
// Tüm hareket vertex shader'da (CPU yükü yok). Kamera hareket etse de yağmur dünyaya sabit düşer.
const N = 6500;
export function createRain(scene) {
  const base = new Float32Array(N * 2 * 3), end = new Float32Array(N * 2), rnd = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = Math.random(), y = Math.random(), z = Math.random(), r = 0.6 + Math.random() * 0.8;
    for (let k = 0; k < 2; k++) {
      const o = (i * 2 + k) * 3;
      base[o] = x; base[o + 1] = y; base[o + 2] = z;
      end[i * 2 + k] = k; rnd[i * 2 + k] = r;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(base, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uInt: { value: 0 }, uBox: { value: new THREE.Vector3(70, 36, 70) }, uColor: { value: new THREE.Color(0xcfd8e6) } },
    vertexShader: `
      attribute float aEnd; attribute float aRnd;
      uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; uniform float uInt;
      varying float vA;
      void main(){
        float speed = 24.0 * aRnd;
        vec3 wind = vec3(3.0, 0.0, 1.2);
        vec3 p = position * uBox;
        p -= wind * uTime * 0.5; p.y -= speed * uTime;
        vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 w = uCam + rel;
        w += aEnd * vec3(wind.x * 0.04, 1.0, wind.z * 0.04) * (0.7 + 0.6 * aRnd);
        float d = length(rel);
        vA = (1.0 - aEnd * 0.8) * smoothstep(38.0, 6.0, d) * uInt * (0.45 + 0.4 * aRnd);
        // yakınsa kameranın önünde değilken gizle: çok yakın çizgiler rahatsız edici
        vA *= smoothstep(0.8, 2.5, d);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA); }`,
  });
  const lines = new THREE.LineSegments(g, mat);
  lines.frustumCulled = false; lines.renderOrder = 5; lines.visible = false;
  scene.add(lines);
  return {
    mesh: lines,
    update(t, cam, intensity) {
      lines.visible = intensity > 0.02;
      mat.uniforms.uTime.value = t; mat.uniforms.uCam.value.copy(cam); mat.uniforms.uInt.value = intensity;
    },
  };
}

// Otomatik hava: rastgele yağmur dönemleri. mode: 0 kapalı, 1 otomatik, 2 hep
export function createWeather() {
  let target = 0, cur = 0, nextChange = 40 + Math.random() * 90, t = 0;
  return {
    get intensity() { return cur; },
    step(dt, mode) {
      t += dt;
      if (mode === 0) target = 0;
      else if (mode === 2) target = 1;
      else if (t > nextChange) { // otomatik: ~%35 yağmur, 1.5-4 dk sürer
        if (target > 0) { target = 0; nextChange = t + 90 + Math.random() * 240; }
        else if (Math.random() < 0.5) { target = 0.5 + Math.random() * 0.5; nextChange = t + 80 + Math.random() * 160; }
        else nextChange = t + 60 + Math.random() * 120;
      }
      cur += (target - cur) * Math.min(1, dt * 0.35);
      if (Math.abs(target - cur) < 0.004) cur = target;
      return cur;
    },
  };
}
