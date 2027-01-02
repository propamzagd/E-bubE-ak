// GreenCity GLB'sini oyun için hazırlar:
//  1) KTX2 (basisu) dokuları JPEG'e çevirir (oyun wasm/ek dosya gerektirmesin)
//  2) çok yüksek poligonlu dış gövdeyi sadeleştirir (telefon kaldırsın)
//  3) meshopt ile tekrar sıkıştırır (oyun içinde MeshoptDecoder açar)
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

async function getBasis() {
  const p = require.resolve('three/examples/jsm/libs/basis/basis_transcoder.js');
  const wasm = fs.readFileSync(p.replace('.js', '.wasm'));
  const src = fs.readFileSync(p, 'utf8');
  const fn = new Function('module', 'exports', 'require', '__dirname', '__filename', src + '\n;return typeof BASIS!=="undefined"?BASIS:module.exports;');
  const mod = { exports: {} };
  const BASIS = fn(mod, mod.exports, require, '', '');
  const B = await BASIS({ wasmBinary: wasm });
  B.initializeBasis();
  return B;
}

export async function fixGlb(inPath, outPath, opt = {}) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { dequantize, simplify, weld, prune, meshopt } = await import('@gltf-transform/functions');
  const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await import('meshoptimizer');
  const jpeg = require('jpeg-js');
  await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.readBinary(new Uint8Array(fs.readFileSync(inPath)));
  const root = doc.getRoot();
  // 1) KTX2 -> JPEG
  let B = null;
  for (const t of root.listTextures()) {
    if (t.getMimeType() !== 'image/ktx2') continue;
    B = B || (await getBasis());
    const k = new B.KTX2File(new Uint8Array(t.getImage()));
    if (!k.isValid()) throw new Error('KTX2 geçersiz');
    const w = k.getWidth(), h = k.getHeight();
    k.startTranscoding();
    const out = new Uint8Array(k.getImageTranscodedSizeInBytes(0, 0, 0, 13));
    if (!k.transcodeImage(out, 0, 0, 0, 13, 0, -1, -1)) throw new Error('KTX2 açılamadı');
    k.close(); k.delete();
    const jp = jpeg.encode({ data: Buffer.from(out), width: w, height: h }, 90).data;
    t.setImage(new Uint8Array(jp)).setMimeType('image/jpeg');
    console.log(`KTX2 -> JPEG ${w}x${h}: ${(jp.length / 1024) | 0} KB`);
  }
  // 2) sadeleştir
  const count = () => root.listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices() ? p.getIndices().getCount() / 3 : 0), 0), 0);
  const before = count();
  if (before > (opt.maxTris || 400000)) {
    await doc.transform(dequantize(), weld({ tolerance: 0.0001 }), simplify({ simplifier: MeshoptSimplifier, ratio: opt.ratio || 0.1, error: opt.error || 0.001, lockBorder: true }), prune());
    console.log(`üçgen: ${before} -> ${count()}`);
  }
  // 3) sıkıştır
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const bin = await io.writeBinary(doc);
  fs.writeFileSync(outPath, Buffer.from(bin));
  return { size: bin.length };
}

if (process.argv[1] && process.argv[1].endsWith('fixmodel.mjs')) {
  fixGlb(process.argv[2], process.argv[3]).then((r) => console.log('bitti', r)).catch((e) => { console.error(e); process.exit(1); });
}
