// Uzaktan kontrol: Firebase (Firestore REST). Kilit, ban, güncelleme, duyuru.
// İnternet yoksa oyun normal çalışır (yalnızca daha önce alınmış ban hatırlanır).
export const BUILD = 5; // her yeni APK'da arttır (android/app/build.gradle versionCode ile aynı tut)
const PROJECT = 'bursa-ray-3d';
const KEY = 'AIzaSyApWLlUgtVcs_2rZ7BCDqhz645Da1Olde8';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
let did = ls.get('br_did');
if (!did) { did = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); ls.set('br_did', did); }
export const deviceId = did;

// Cihaz bilgisi (yalnızca APK içinde): kalıcı donanım kimliği + emülatör/klon belirtileri
let dev = { hwid: '', emu: '', clone: '' };
try { if (window.AndroidBridge && typeof window.AndroidBridge.deviceInfo === 'function') dev = Object.assign(dev, JSON.parse(window.AndroidBridge.deviceInfo() || '{}')); } catch (e) {}
const hwBan = dev.hwid ? 'h' + dev.hwid : '';
const emuList = dev.emu ? dev.emu.split(';').filter(Boolean) : [];
const isEmu = emuList.length >= 2 || emuList.includes('file'); // tek belirti yanlış alarm olabilir
const isClone = !!dev.clone;
const flagStr = (isEmu ? 'emu:' + dev.emu : '') + (isClone ? ' clone:' + dev.clone : '');
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 80;
let email = ls.get('br_email') || '';

let nid = 0; const cbs = {};
window.__nat = (id, code, body) => { const f = cbs[id]; delete cbs[id]; if (f) f(code, body); };
function req(method, path, body) {
  return new Promise((res) => {
    const url = BASE + path + (path.includes('?') ? '&' : '?') + 'key=' + KEY;
    const parse = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };
    if (window.AndroidBridge && typeof window.AndroidBridge.http === 'function') {
      const id = ++nid; let done = false;
      const fin = (c, b) => { if (done) return; done = true; res({ code: c, json: parse(b) }); };
      cbs[id] = fin; setTimeout(() => fin(0, ''), 15000);
      window.AndroidBridge.http(id, method, url, body ? JSON.stringify(body) : '', '');
    } else {
      fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
        .then((r) => r.text().then((t) => res({ code: r.status, json: parse(t) }))).catch(() => res({ code: 0, json: null }));
    }
  });
}
const val = (f) => {
  if (!f) return undefined;
  if ('stringValue' in f) return f.stringValue;
  if ('booleanValue' in f) return f.booleanValue;
  if ('integerValue' in f) return Number(f.integerValue);
  if ('doubleValue' in f) return f.doubleValue;
  if ('timestampValue' in f) return Date.parse(f.timestampValue);
  return undefined;
};
const fields = (doc) => { const o = {}; if (doc && doc.fields) for (const k in doc.fields) o[k] = val(doc.fields[k]); return o; };

let ui = null, hbCount = 0, started = false, dismissedUpdate = false;
const openUrl = (u) => { if (!u) return; if (window.AndroidBridge && typeof window.AndroidBridge.openUrl === 'function') window.AndroidBridge.openUrl(u); else window.open(u, '_blank'); };

function overlay() {
  let o = document.getElementById('remote');
  if (o) return o;
  o = document.createElement('div'); o.id = 'remote';
  o.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000d;display:none;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#fff;padding:16px';
  o.innerHTML = '<div style="max-width:440px;width:100%;background:#10232d;border:1px solid #2c4a5a;border-radius:16px;padding:20px;text-align:center"><div id="rIc" style="font-size:42px"></div><h2 id="rT" style="margin:8px 0;font-size:20px"></h2><div id="rX" style="font-size:15px;line-height:1.45;opacity:.92;white-space:pre-wrap"></div><div id="rB" style="margin-top:16px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"></div><div id="rId" style="margin-top:12px;font-size:11px;opacity:.45"></div></div>';
  document.body.appendChild(o);
  return o;
}
function show(ic, title, text, buttons, block) {
  const o = overlay();
  o.querySelector('#rIc').textContent = ic; o.querySelector('#rT').textContent = title; o.querySelector('#rX').textContent = text;
  o.querySelector('#rId').textContent = block ? 'Cihaz kimliği: ' + did : '';
  const b = o.querySelector('#rB'); b.innerHTML = '';
  for (const [label, fn, main] of buttons) {
    const e = document.createElement('button'); e.textContent = label;
    e.style.cssText = 'border:0;border-radius:12px;padding:12px 20px;font-size:15px;font-weight:700;color:#fff;background:' + (main ? '#12a050' : '#33505f');
    e.onclick = fn; b.appendChild(e);
  }
  o.style.display = 'flex';
  if (ui && ui.onBlock) ui.onBlock(!!block);
}
function hide() { const o = document.getElementById('remote'); if (o) o.style.display = 'none'; if (ui && ui.onBlock) ui.onBlock(false); }

function askEmail() {
  const o = overlay(); o.dataset.sticky = '1';
  show('✉️', 'E-posta adresin', 'Hesabını korumak, ban/destek işlemleri ve önemli duyurular için e-posta adresini gir.', [], true);
  o.querySelector('#rId').innerHTML = '';
  const b = o.querySelector('#rB'); b.style.flexDirection = 'column';
  const inp = document.createElement('input'); inp.type = 'email'; inp.placeholder = 'ornek@gmail.com'; inp.autocomplete = 'email';
  inp.style.cssText = 'width:100%;padding:12px;border-radius:12px;border:1px solid #2c4a5a;background:#0b141a;color:#fff;font-size:16px';
  const err = document.createElement('div'); err.style.cssText = 'font-size:12px;color:#ff8f87;min-height:14px';
  const ok = document.createElement('button'); ok.textContent = 'Kaydet ve devam et';
  ok.style.cssText = 'border:0;border-radius:12px;padding:12px 20px;font-size:15px;font-weight:700;color:#fff;background:#12a050';
  ok.onclick = () => { const v = inp.value.trim().toLowerCase(); if (!validEmail(v)) { err.textContent = 'Geçerli bir e-posta yaz.'; return; } email = v; ls.set('br_email', v); delete o.dataset.sticky; b.style.flexDirection = ''; hide(); heartbeat(); };
  const pv = document.createElement('div'); pv.style.cssText = 'font-size:11px;opacity:.5'; pv.textContent = 'Adresin yalnızca oyun yönetimi tarafından görülür, üçüncü kişilerle paylaşılmaz.';
  b.append(inp, err, ok, pv);
}

function decide(cfg, ban) {
  if (ui && ui.onConfig) { try { ui.onConfig(cfg); } catch (e) {} }
  if (isEmu && (!cfg || cfg.blockEmulator !== false)) return show('📵', 'Desteklenmeyen cihaz', 'Oyun emülatör / sanal makinede oynanamaz. Gerçek bir Android telefonda oyna.', [], true);
  if (isClone && (!cfg || cfg.blockClone !== false)) return show('📵', 'Klon uygulama', 'Oyun klonlanmış / çift uygulamalarda oynanamaz. Orijinal uygulamayı kullan.', [], true);
  if (ban) {
    const until = ban.until ? new Date(ban.until).toLocaleString('tr-TR') : null;
    return show('🚫', 'Hesabın engellendi', (ban.reason ? ban.reason + '\n' : '') + (until ? 'Bitiş: ' + until : 'Kalıcı engel.'), [], true);
  }
  if (cfg && cfg.locked) return show('🔒', 'Oyun şu an kapalı', cfg.lockMessage || 'Bakım çalışması var, birazdan tekrar dene.', [['Tekrar dene', () => check(), true]], true);
  if (cfg && ((cfg.minVersion && BUILD < cfg.minVersion) || (cfg.forceUpdate && cfg.latestVersion && BUILD < cfg.latestVersion)))
    return show('⬇️', 'Güncelleme gerekli', cfg.updateMessage || 'Yeni sürüm var. Devam etmek için güncelle.', [['İndir', () => openUrl(cfg.updateUrl), true]], true);
  if (cfg && cfg.latestVersion && BUILD < cfg.latestVersion && !dismissedUpdate)
    return show('⬇️', 'Yeni sürüm var', cfg.updateMessage || 'Yeni bir güncelleme yayınlandı.', [['İndir', () => openUrl(cfg.updateUrl), true], ['Sonra', () => { dismissedUpdate = true; hide(); }]], false);
  if (cfg && cfg.annText && cfg.annId && ls.get('br_ann') !== String(cfg.annId))
    return show('📣', 'Duyuru', cfg.annText, [['Tamam', () => { ls.set('br_ann', String(cfg.annId)); hide(); }, true]], false);
  if ((!cfg || cfg.requireEmail !== false) && !email) { const o2 = document.getElementById('remote'); if (!(o2 && o2.dataset.sticky === '1' && o2.style.display !== 'none')) askEmail(); return; }
  const o = document.getElementById('remote');
  if (o && o.style.display !== 'none' && o.dataset.sticky !== '1') hide();
}

function heartbeat() {
  const ua = navigator.userAgent || ''; const m = /Android [\d.]+; ([^)]+)\)/.exec(ua);
  const f = { lastSeen: { timestampValue: new Date().toISOString() }, version: { integerValue: String(BUILD) }, device: { stringValue: (m ? m[1] : ua).slice(0, 60) },
    hwid: { stringValue: dev.hwid.slice(0, 40) }, email: { stringValue: email }, flags: { stringValue: flagStr.slice(0, 80) } };
  req('PATCH', '/players/' + encodeURIComponent(did) + '?' + Object.keys(f).map((k) => 'updateMask.fieldPaths=' + k).join('&'), { fields: f });
}

export async function check() {
  const [c, b0, bh] = await Promise.all([req('GET', '/config/app'), req('GET', '/bans/' + encodeURIComponent(did)), hwBan ? req('GET', '/bans/' + encodeURIComponent(hwBan)) : Promise.resolve({ code: 404, json: null })]);
  const b = b0.code === 200 ? b0 : bh.code === 200 ? bh : b0; // cihaz kimliği VEYA donanım kimliği banlıysa
  let ban = null;
  if (b.code === 200 && b.json) { const f = fields(b.json); if (!f.until || f.until > Date.now()) { ban = { reason: f.reason || '', until: f.until || 0 }; ls.set('br_ban', JSON.stringify(ban)); } else ls.del('br_ban'); }
  else if (b.code === 404) ls.del('br_ban');
  else { try { const x = JSON.parse(ls.get('br_ban') || 'null'); if (x && (!x.until || x.until > Date.now())) ban = x; } catch (e) {} } // çevrimdışıyken eski ban hatırlanır
  const cfg = c.code === 200 && c.json ? fields(c.json) : null;
  decide(cfg, ban);
  if (c.code === 200 && (hbCount++ % 5 === 0)) heartbeat();
}

export function startRemote(opts) {
  if (started) return; started = true; ui = opts || {};
  const go = () => { try { check(); } catch (e) {} };
  go(); setInterval(go, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
}
