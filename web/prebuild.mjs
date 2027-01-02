// models/ klasöründeki greencity.glb|fbx ve b80.glb dosyalarını oyuna gömer.
// GLB'ler önce oyun için hazırlanır (dokular JPEG, gövde sadeleştirilir, meshopt).
import fs from 'fs';
const out = {};
for (const [type, base] of [['grencity', 'greencity'], ['b80', 'b80']]) {
  for (const ext of ['glb', 'fbx']) {
    const p = `models/${base}.${ext}`;
    if (!fs.existsSync(p)) continue;
    let use = p;
    if (ext === 'glb') {
      try {
        fs.mkdirSync('.cache', { recursive: true });
        const { fixGlb } = await import('./tools/fixmodel.mjs');
        const r = await fixGlb(p, `.cache/${base}_game.glb`);
        use = `.cache/${base}_game.glb`;
        console.log(`${base}: hazırlandı ${(fs.statSync(p).size / 1048576).toFixed(1)} MB -> ${(r.size / 1048576).toFixed(1)} MB`);
      } catch (e) { console.warn(`${base}: hazırlanamadı, olduğu gibi gömülüyor:`, (e && e.message) || e); }
    }
    out[type] = { kind: ext, b64: fs.readFileSync(use).toString('base64') };
    console.log(`${base}: gömüldü (${(fs.statSync(use).size / 1048576).toFixed(1)} MB)`);
    break;
  }
}
fs.writeFileSync('src/model_data.js', Object.keys(out).length ? `export default ${JSON.stringify(out)};\n` : 'export default null;\n');

// sounds/ klasorundeki ses dosyalarini gom
{
  const snd = {};
  if (fs.existsSync('sounds')) for (const f of fs.readdirSync('sounds')) {
    const m = f.match(/^(.+)\.(mp3|ogg|wav|m4a)$/i); if (!m) continue;
    snd[m[1].toLowerCase()] = fs.readFileSync('sounds/' + f).toString('base64');
    console.log('ses: ' + f + ' gomuldu');
  }
  fs.writeFileSync('src/sound_data.js', `export default ${JSON.stringify(snd)};\n`);
}
