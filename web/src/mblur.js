import * as THREE from 'three';

// Hareket bulanıklığı (kamera hareketi): sahne bir hedefe çizilir, sonra kamera dönüşü + ileri hız
// yönünde 8 örnekle bulanıklaştırılarak ekrana basılır. Hareket yoksa ekstra maliyet yok (doğrudan çizim).
export function createMotionBlur(renderer, camera) {
  const gl = renderer.getContext();
  const okHalf = renderer.capabilities.isWebGL2 && (gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));
  let rt = null;
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tex: { value: null }, dir: { value: new THREE.Vector2() }, zoom: { value: 0 }, cg: { value: new THREE.Vector4(1, 1, 0, 0) }, shadowT: { value: new THREE.Vector3() }, highT: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tex; uniform vec2 dir; uniform float zoom; uniform vec4 cg; uniform vec3 shadowT; uniform vec3 highT; varying vec2 vUv;
      void main(){
        vec4 c = vec4(0.0);
        vec2 toC = vUv - vec2(0.5, 0.58); // merkeze (bakış noktası) doğru
        for (int i = 0; i < 8; i++) {
          float t = (float(i) / 7.0 - 0.5);
          vec2 uv = vUv + dir * t - toC * zoom * t;
          c += texture2D(tex, clamp(uv, vec2(0.001), vec2(0.999)));
        }
        gl_FragColor = c / 8.0;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // ---- renk tonlaması (görüntü uzayı): kontrast, doygunluk, gölge/ışık renklendirme, vinyet ----
        vec3 col = gl_FragColor.rgb;
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l), col, cg.y);                       // doygunluk
        col = (col - 0.5) * cg.x + 0.5;                       // kontrast
        col += shadowT * (1.0 - smoothstep(0.0, 0.55, l)) + highT * smoothstep(0.45, 1.0, l); // split toning
        vec2 q = vUv - 0.5; float vg = 1.0 - cg.z * smoothstep(0.25, 0.85, dot(q, q) * 2.2);  // vinyet
        gl_FragColor = vec4(clamp(col * vg, 0.0, 1.0), 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad);
  const qc = new THREE.Camera();
  const prevF = new THREE.Vector3(), curF = new THREE.Vector3(), dF = new THREE.Vector3(), rgt = new THREE.Vector3(), upv = new THREE.Vector3();
  let havePrev = false, sx = 0, sy = 0, sz = 0;
  return {
    supported: !!okHalf,
    resetPrev() { havePrev = false; },
    // speed01: 0..1 ileri hız oranı (ışınsal bulanıklık)
    // mode: 0 kapalı, 1 sinematik, 2 canlı
    render(scene, speed01, mode = 0, blur = true) {
      if (mode === 1) { mat.uniforms.cg.value.set(1.08, 1.1, 0.3, 0); mat.uniforms.shadowT.value.set(-0.012, 0.012, 0.03); mat.uniforms.highT.value.set(0.035, 0.016, -0.025); }
      else if (mode === 2) { mat.uniforms.cg.value.set(1.12, 1.32, 0.18, 0); mat.uniforms.shadowT.value.set(0, 0.004, 0.012); mat.uniforms.highT.value.set(0.02, 0.01, 0); }
      else { mat.uniforms.cg.value.set(1, 1, 0, 0); mat.uniforms.shadowT.value.set(0, 0, 0); mat.uniforms.highT.value.set(0, 0, 0); }
      camera.getWorldDirection(curF);
      camera.matrixWorld.extractBasis(rgt, upv, dF); // dF burada geçici (z ekseni)
      let dx = 0, dy = 0;
      if (havePrev) {
        dF.copy(curF).sub(prevF);
        const vf = THREE.MathUtils.degToRad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
        dx = dF.dot(rgt) / hf; dy = dF.dot(upv) / vf;
      }
      prevF.copy(curF); havePrev = true;
      const k = 0.65; // deklanşör oranı
      sx += (dx * k - sx) * 0.6; sy += (dy * k - sy) * 0.6; sz += (speed01 * 0.05 - sz) * 0.15;
      const mx = Math.max(-0.045, Math.min(0.045, sx)), my = Math.max(-0.045, Math.min(0.045, sy));
      const still = !blur || (Math.abs(mx) < 0.0006 && Math.abs(my) < 0.0006 && sz < 0.004);
      if (still && mode === 0) { renderer.render(scene, camera); return; }
      const bx = still ? 0 : mx, by = still ? 0 : my, bz = still ? 0 : sz;
      renderer.getDrawingBufferSize(sz2);
      if (!rt || rt.width !== sz2.x || rt.height !== sz2.y) {
        if (rt) rt.dispose();
        rt = new THREE.WebGLRenderTarget(sz2.x, sz2.y, { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      }
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      mat.uniforms.tex.value = rt.texture; mat.uniforms.dir.value.set(bx, by); mat.uniforms.zoom.value = bz;
      renderer.render(qs, qc);
    },
  };
}
const sz2 = new THREE.Vector2();
