// Infy Ajans Paneli — Canva Connect API bağlantısı
// OAuth 2.0 + PKCE ile bağlanır, marka şablonunu (brand template) panel verileriyle doldurur (Autofill API),
// influencer fotoğraflarını Canva'ya yükler ve bitmiş tasarımı PDF/PPTX olarak panele geri alır.
// Kural: Canva'ya giden hiçbir veride alış fiyatı (unit_cost/buy_price), marj veya iç not bulunmaz.

import crypto from 'node:crypto';
import { safeFetchImage } from './security.js';
import { padLogoPng } from './proposal_renderer.js';
import fs from 'node:fs';
import path from 'node:path';

export const CANVA_SCOPES = ['profile:read', 'brandtemplate:meta:read', 'brandtemplate:content:read', 'design:meta:read', 'design:content:read', 'design:content:write', 'asset:read', 'asset:write'];

// Şablondaki veri alanı adlarının eşleştiği panel değerleri. Adlar Türkçe karakter, boşluk ve alt çizgiden bağımsız eşlenir.
const GENERAL_KEYS = {
  marka: ['marka', 'brand', 'markaadi'],
  kampanya: ['kampanya', 'kampanyaadi', 'baslik', 'campaign', 'title'],
  tarih: ['tarih', 'date'],
  brief: ['brief', 'kampanyaozeti', 'ozet'],
  kapsam: ['kapsam', 'scope', 'icerikler'],
  uretici_sayisi: ['ureticisayisi', 'influencersayisi', 'kisisayisi'],
  toplam: ['toplam', 'toplamkdvharic', 'yatirim', 'butce', 'total'],
  toplam_kdv_dahil: ['toplamkdvdahil', 'geneltoplam'],
  odeme_vadesi: ['odemevadesi', 'vade'],
  reklam_suresi: ['reklamsuresi', 'kullanimsuresi', 'reklamkullanimsuresi'],
  logo: ['logo', 'markalogo', 'markalogosu', 'brandlogo', 'musterilogo'],
  // Toplu bütçe teklifi: kapsam özeti, "60.000 TL + KDV" ve teklif koşulları paragrafı
  kapsam_ozet: ['kapsamozet', 'ozetkapsam', 'teklifozet'],
  toplam_metin: ['toplammetin', 'toplamteklif', 'teklifbedeli', 'toplambutce'],
  kosullar: ['kosullar', 'teklifkosullari', 'bilgilendirme'],
};
const SLOT_KEYS = {
  ad: ['ad', 'isim', 'name', 'adsoyad'],
  hesap: ['hesap', 'kullaniciadi', 'handle', 'username'],
  platform: ['platform'],
  takipci: ['takipci', 'followers', 'takipcisayisi'],
  er: ['er', 'etkilesim', 'etkilesimorani', 'engagement'],
  sehir: ['sehir', 'city', 'konum'],
  kategori: ['kategori', 'kategoriler', 'category'],
  tanitim: ['tanitim', 'bio', 'kisatanitim', 'hakkinda'],
  uygunluk: ['uygunluk', 'markayauygunluk', 'neden', 'fit'],
  fikir: ['fikir', 'icerikfikri', 'idea'],
  icerik: ['icerik', 'teslimler', 'kapsam'],
  fiyat: ['fiyat', 'ucret', 'price', 'tutar'],
  foto: ['foto', 'fotograf', 'gorsel', 'resim', 'photo', 'image', 'profil'],
  takipci_kisa: ['takipcikisa', 'takipcik'],
  izlenme: ['izlenme', 'ortalamaizlenme', 'views', 'izlenmekisa'],
  etiket: ['etiket', 'uzmanlik', 'rozet'],
  // Tekli bütçe teklifi: kişi başı satış bedeli (hizmet bedeli ve indirim orantılı dahil, KDV hariç) — "25.000₺"
  fiyat_kisa: ['fiyatkisa', 'fiyattl', 'fiyatk', 'kisifiyat', 'bedel'],
};
export const PANEL_KEY_LABELS = {
  marka: 'Marka adı', kampanya: 'Kampanya / liste adı', tarih: 'Tarih', brief: 'Brief', kapsam: 'Kapsam (içerik adetleri)', uretici_sayisi: 'Üretici sayısı',
  toplam: 'Toplam (KDV hariç)', toplam_kdv_dahil: 'Genel toplam (KDV dahil)', odeme_vadesi: 'Ödeme vadesi', reklam_suresi: 'Reklam kullanım süresi', logo: 'Marka logosu',
  ad: 'Ad', hesap: '@kullanıcı adı', platform: 'Platform', takipci: 'Takipçi', er: 'Etkileşim oranı', sehir: 'Şehir', kategori: 'Kategori',
  tanitim: 'Kısa tanıtım', uygunluk: 'Markaya uygunluk', fikir: 'İçerik fikri', icerik: 'Teslimler', fiyat: 'Fiyat (KDV hariç, satış)', foto: 'Fotoğraf',
  kapsam_ozet: 'Kapsam özeti (Toplam n Influencer, içerikler)', toplam_metin: 'Toplam bütçe (60.000 TL + KDV)', kosullar: 'Teklif koşulları paragrafı',
  takipci_kisa: 'Takipçi (93 K)', izlenme: 'Ortalama izlenme (87 K)', etiket: '► Kategori İçerik Üreticisi',
  fiyat_kisa: 'Kişi başı bedel (25.000₺, hizmet bedeli dahil)',
};
const norm = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]/g, '');

// Bir veri alanı adını panel anahtarına eşler: "inf2_takipçi" → "inf2.takipci", "Marka" → "marka"
export function suggestKey(fieldName) {
  const n = norm(fieldName);
  const m = /^(?:inf|influencer|uretici|kisi|profil|creator)?(\d{1,2})(.*)$/.exec(n) || /^(.*?)(\d{1,2})$/.exec(n);
  if (m) {
    const [num, rest] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1].replace(/^(inf|influencer|uretici|kisi|profil|creator)/, '')];
    for (const [k, al] of Object.entries(SLOT_KEYS)) if (al.includes(rest)) return `inf${+num}.${k}`;
  }
  for (const [k, al] of Object.entries(GENERAL_KEYS)) if (al.includes(n)) return k;
  return null;
}
export function autoMapping(dataset) {
  return Object.fromEntries(Object.entries(dataset || {}).map(([f, def]) => {
    const k = suggestKey(f);
    if (!k) return [f, null];
    const isImg = isImageKey(k);
    if ((def.type === 'image') !== isImg) return [f, null]; // tip uyuşmazlığı: elle eşlenmeli
    return [f, k];
  }));
}
export const isImageKey = (k) => k === 'logo' || String(k).endsWith('.foto');
export const slotCount = (mapping) => Math.max(0, ...Object.values(mapping || {}).filter(Boolean).map((k) => +(/^inf(\d+)\./.exec(k)?.[1] || 0)));

export function registerCanva(ctx) {
  const { R, all, one, run, now, need, owned, audit, HttpErr, encryptToken, decryptToken, buildCanvaProfiles, quoteTotals, ITEM_TR, UPLOADS_DIR, PORT } = ctx;
  const cfg = () => {
    const app = (process.env.APP_URL || '').replace(/\/$/, '');
    // Canva yerel geliştirmede localhost kabul etmez; 127.0.0.1 kullanılır
    const redirectUri = process.env.CANVA_REDIRECT_URI || (app.startsWith('https://') ? `${app}/api/integrations/canva/callback` : `http://127.0.0.1:${PORT}/api/integrations/canva/callback`);
    return {
      clientId: (process.env.CANVA_CLIENT_ID || '').trim(), clientSecret: (process.env.CANVA_CLIENT_SECRET || '').trim(), redirectUri,
      authUrl: process.env.CANVA_AUTH_URL || 'https://www.canva.com/api/oauth/authorize',
      apiBase: (process.env.CANVA_API_BASE || 'https://api.canva.com/rest').replace(/\/$/, ''),
      appUrl: app || `http://localhost:${PORT}`,
    };
  };
  const basic = (c) => 'Basic ' + Buffer.from(`${c.clientId}:${c.clientSecret}`).toString('base64');
  const conn = (ws) => one('SELECT * FROM canva_connections WHERE ws=?', ws);

  // ---- Token yönetimi (yenileme tokenı tek kullanımlık; eşzamanlı yenilemeyi kilitle) ----
  const refreshing = new Map();
  async function refreshToken(ws) {
    if (refreshing.has(ws)) return refreshing.get(ws);
    const p = (async () => {
      const c = cfg(); const cn = conn(ws);
      if (!cn?.refresh_token_enc) throw new HttpErr(401, 'Canva oturumu sona erdi. Entegrasyonlar ekranından Canva’ya yeniden bağlanın.', { canva_reconnect: true });
      const r = await fetch(`${c.apiBase}/v1/oauth/token`, { method: 'POST', headers: { Authorization: basic(c), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: decryptToken(cn.refresh_token_enc) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.access_token) {
        run('UPDATE canva_connections SET last_error=?, updated_at=? WHERE ws=?', 'Token yenilenemedi: ' + (d.error_description || d.error || r.status), now(), ws);
        throw new HttpErr(401, 'Canva bağlantısı yenilenemedi. Entegrasyonlar ekranından Canva’ya yeniden bağlanın.', { canva_reconnect: true });
      }
      run('UPDATE canva_connections SET access_token_enc=?, refresh_token_enc=?, expires_at=?, last_error=NULL, updated_at=? WHERE ws=?',
        encryptToken(d.access_token), d.refresh_token ? encryptToken(d.refresh_token) : cn.refresh_token_enc, Date.now() + (d.expires_in || 14400) * 1000, now(), ws);
      return d.access_token;
    })();
    refreshing.set(ws, p);
    try { return await p; } finally { refreshing.delete(ws); }
  }
  async function token(ws) {
    const cn = conn(ws);
    if (!cn) throw new HttpErr(400, 'Canva bağlı değil. Ayarlar › Entegrasyonlar ekranından “Canva’ya bağlan”a tıklayın.');
    if (!cn.expires_at || cn.expires_at - 60_000 < Date.now()) return refreshToken(ws);
    return decryptToken(cn.access_token_enc);
  }
  const ERR = {
    401: 'Canva oturumu geçersiz. Yeniden bağlanın.',
    403: 'Canva bu işleme izin vermedi. Hesabın Canva Pro/Teams olduğundan ve entegrasyonda gerekli yetkilerin (scope) seçili olduğundan emin olun.',
    404: 'Canva’da kayıt bulunamadı (şablon veya tasarım silinmiş olabilir).',
    429: 'Canva istek sınırına ulaşıldı. Bir dakika bekleyip tekrar deneyin.',
  };
  async function api(ws, pathname, { method = 'GET', json, raw, headers = {}, retried = false } = {}) {
    const c = cfg(); const t = await token(ws);
    let r;
    try {
      r = await fetch(c.apiBase + pathname, {
        method, headers: { Authorization: 'Bearer ' + t, ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: json ? JSON.stringify(json) : raw, signal: AbortSignal.timeout(60_000),
      });
    } catch { throw new HttpErr(503, 'Canva’ya bağlanılamadı. İnternet bağlantısını kontrol edip tekrar deneyin.'); }
    if (r.status === 401 && !retried) { await refreshToken(ws); return api(ws, pathname, { method, json, raw, headers, retried: true }); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = d.message || d.error?.message || d.code || '';
      run('UPDATE canva_connections SET last_error=?, updated_at=? WHERE ws=?', `${r.status} ${msg}`.slice(0, 300), now(), ws);
      throw new HttpErr(r.status === 401 ? 401 : r.status === 429 ? 429 : r.status === 404 ? 404 : 502, (ERR[r.status] || 'Canva isteği başarısız oldu') + (msg && !ERR[r.status] ? `: ${msg}` : ''), r.status === 401 ? { canva_reconnect: true } : undefined);
    }
    return d;
  }
  // Canva işleri asenkron: başarı/başarısızlık gelene kadar bekle
  async function poll(ws, pathname, { timeoutMs = 45_000 } = {}) {
    const t0 = Date.now(); let wait = 700;
    for (;;) {
      const d = await api(ws, pathname);
      const job = d.job || {};
      if (job.status === 'success' || job.status === 'failed') return job;
      if (Date.now() - t0 > timeoutMs) return job;
      await new Promise((r) => setTimeout(r, wait)); wait = Math.min(wait * 1.6, 3000);
    }
  }

  // ---- OAuth ----
  R('POST', '/api/integrations/canva/connect', ({ u, ws }) => {
    need(u, 'integration.w'); const c = cfg();
    if (!c.clientId || !c.clientSecret) throw new HttpErr(400, 'Sunucuda CANVA_CLIENT_ID ve CANVA_CLIENT_SECRET tanımlı değil (.env.local dosyasını kontrol edin)');
    run('DELETE FROM oauth_states WHERE created_at<?', Date.now() - 600_000);
    const state = crypto.randomBytes(32).toString('base64url');
    const verifier = crypto.randomBytes(64).toString('base64url'); // 86 karakter (43–128 arası)
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    run('INSERT INTO oauth_states(state,provider,user_id,ws,code_verifier,created_at) VALUES(?,?,?,?,?,?)', state, 'canva', u.id, ws, verifier, Date.now());
    const qs = new URLSearchParams({ code_challenge: challenge, code_challenge_method: 's256', scope: CANVA_SCOPES.join(' '), response_type: 'code', client_id: c.clientId, state, redirect_uri: c.redirectUri });
    return { url: `${c.authUrl}?${qs.toString().replace(/\+/g, '%20')}`, redirect_uri: c.redirectUri };
  });
  R('GET', '/api/integrations/canva/callback', async ({ query }) => {
    const c = cfg();
    const back = (q) => ({ __redirect: `${c.appUrl}/#/integrations?${q}` }); // 127.0.0.1'den panelin asıl adresine dön
    const fail = (m) => back('canva=error&msg=' + encodeURIComponent(m));
    if (query.error) return fail('Canva yetkilendirmesi iptal edildi: ' + (query.error_description || query.error));
    if (!query.code || !query.state) return fail('Eksik OAuth parametresi');
    const st = one("SELECT * FROM oauth_states WHERE state=? AND provider='canva'", query.state);
    run('DELETE FROM oauth_states WHERE state=?', query.state);
    if (!st || Date.now() - st.created_at > 600_000) return fail('Yetkilendirme süresi doldu, tekrar deneyin');
    let td;
    try {
      const tr = await fetch(`${c.apiBase}/v1/oauth/token`, { method: 'POST', headers: { Authorization: basic(c), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: query.code, code_verifier: st.code_verifier, redirect_uri: c.redirectUri }) });
      td = await tr.json().catch(() => ({}));
      if (!tr.ok || !td.access_token) return fail('Canva token alınamadı: ' + (td.error_description || td.error || tr.status));
    } catch { return fail('Canva’ya bağlanılamadı'); }
    let name = null;
    try { const pr = await fetch(`${c.apiBase}/v1/users/me/profile`, { headers: { Authorization: 'Bearer ' + td.access_token } }); name = (await pr.json()).profile?.display_name || null; } catch { /* ad zorunlu değil */ }
    const ts = now();
    run(`INSERT INTO canva_connections(ws,display_name,access_token_enc,refresh_token_enc,expires_at,scope,connected_by,connected_at,last_error,updated_at) VALUES(?,?,?,?,?,?,?,?,NULL,?)
      ON CONFLICT(ws) DO UPDATE SET display_name=excluded.display_name, access_token_enc=excluded.access_token_enc, refresh_token_enc=excluded.refresh_token_enc, expires_at=excluded.expires_at, scope=excluded.scope, connected_by=excluded.connected_by, connected_at=excluded.connected_at, last_error=NULL, updated_at=excluded.updated_at`,
      st.ws, name, encryptToken(td.access_token), td.refresh_token ? encryptToken(td.refresh_token) : null, Date.now() + (td.expires_in || 14400) * 1000, td.scope || CANVA_SCOPES.join(' '), st.user_id, ts, ts);
    audit({ id: st.user_id }, st.ws, 'canva bağla', 'entegrasyon', null, { display_name: name });
    return back('canva=connected');
  }, { pub: true });
  R('POST', '/api/integrations/canva/disconnect', ({ u, ws }) => {
    need(u, 'integration.w'); const cn = conn(ws);
    run('DELETE FROM canva_connections WHERE ws=?', ws); run('DELETE FROM canva_assets WHERE ws=?', ws);
    if (cn) audit(u, ws, 'canva bağlantısını kes', 'entegrasyon', null, { display_name: cn.display_name });
    return { ok: true };
  });
  // Teklif şablonları: toplu bütçe = canva_settings (varsayılan), tekli bütçe = canva_autofill_templates(purpose='teklif_tekli')
  const tplKind = (k) => (k === 'tekli' ? 'tekli' : 'toplu');
  const tplRow = (ws, kind) => (tplKind(kind) === 'tekli'
    ? one("SELECT brand_template_id, template_title, mapping, updated_at FROM canva_autofill_templates WHERE ws=? AND purpose='teklif_tekli'", ws)
    : one('SELECT brand_template_id, template_title, mapping, updated_at FROM canva_settings WHERE ws=?', ws));
  const tplInfo = (s) => (s?.brand_template_id ? { id: s.brand_template_id, title: s.template_title, slots: slotCount(JSON.parse(s.mapping || '{}')), mapped: Object.values(JSON.parse(s.mapping || '{}')).filter(Boolean).length } : null);
  ctx.canvaStatus = (ws) => {
    const c = cfg(); const cn = conn(ws); const s = tplRow(ws, 'toplu');
    return {
      configured: !!(c.clientId && c.clientSecret), connected: !!cn, display_name: cn?.display_name || null, connected_at: cn?.connected_at || null, last_error: cn?.last_error || null,
      redirect_uri: c.redirectUri, scopes: CANVA_SCOPES,
      template: tplInfo(s), template_tekli: tplInfo(tplRow(ws, 'tekli')),
      status: cn ? `bağlı${cn.display_name ? ' (' + cn.display_name + ')' : ''}` : c.clientId ? 'yapılandırıldı — bağlanmaya hazır' : 'bağlı değil (ortam değişkeni eksik)',
      need: 'CANVA_CLIENT_ID, CANVA_CLIENT_SECRET (Canva Developer Portal › Your integrations). Yönlendirme adresi: ' + c.redirectUri,
    };
  };
  R('GET', '/api/integrations/canva', ({ ws }) => ctx.canvaStatus(ws));

  // ---- PDF/PPTX dosyasını Canva'ya düzenlenebilir tasarım olarak aktar (Design Import API; marka şablonu gerekmez) ----
  ctx.canvaConnected = (ws) => !!conn(ws);
  ctx.canvaImport = async (ws, buf, title, mime = 'application/pdf') => {
    const meta = { title_base64: Buffer.from(String(title || 'Infy').slice(0, 255)).toString('base64'), mime_type: mime };
    const d = await api(ws, '/v1/imports', { method: 'POST', raw: buf, headers: { 'Content-Type': 'application/octet-stream', 'Import-Metadata': JSON.stringify(meta) } });
    let job = d.job || {};
    if (job.status === 'in_progress') job = await poll(ws, `/v1/imports/${encodeURIComponent(job.id)}`, { timeoutMs: 90_000 });
    if (job.status === 'in_progress') throw new HttpErr(504, 'Canva aktarımı uzun sürdü; birkaç dakika sonra Canva’da “Son tasarımlar”a bakın.');
    const des = job.result?.designs?.[0];
    if (job.status !== 'success' || !des) throw new HttpErr(502, 'Canva dosyayı içe aktaramadı' + (job.error?.message ? ': ' + job.error.message : ''));
    return { id: des.id, title: des.title, edit_url: des.urls?.edit_url || null, view_url: des.urls?.view_url || null };
  };

  // ---- Marka şablonları ve alan eşleme ----
  R('GET', '/api/canva/brand-templates', async ({ ws, query }) => {
    const qs = new URLSearchParams({ dataset: 'non_empty', limit: '50', sort_by: 'modified_descending' });
    if (query.query) qs.set('query', String(query.query));
    if (query.continuation) qs.set('continuation', String(query.continuation));
    const d = await api(ws, '/v1/brand-templates?' + qs);
    return { items: (d.items || []).map((t) => ({ id: t.id, title: t.title, view_url: t.view_url, thumbnail: t.thumbnail?.url || null, updated_at: t.updated_at })), continuation: d.continuation || null };
  });
  R('GET', '/api/canva/brand-templates/:id/dataset', async ({ ws, p, query }) => {
    const d = await api(ws, `/v1/brand-templates/${encodeURIComponent(p.id)}/dataset`);
    const dataset = d.dataset || {};
    if (!Object.keys(dataset).length) throw new HttpErr(400, 'Bu şablonda doldurulabilir veri alanı yok. Canva’da şablondaki metin ve görselleri veri alanı olarak işaretleyin.');
    const saved = tplRow(ws, query.kind);
    const current = saved?.brand_template_id === p.id ? JSON.parse(saved.mapping || '{}') : autoMapping(dataset);
    return { dataset, mapping: current, suggested: autoMapping(dataset), labels: PANEL_KEY_LABELS, general_keys: Object.keys(GENERAL_KEYS), slot_keys: Object.keys(SLOT_KEYS) };
  });
  R('PUT', '/api/canva/settings', ({ u, ws, body }) => {
    need(u, 'integration.w');
    const valid = (k) => k === null || k === '' || Object.keys(GENERAL_KEYS).includes(k) || (/^inf([1-9]|1\d|20)\.(\w+)$/.test(k) && Object.keys(SLOT_KEYS).includes(k.split('.')[1]));
    const mapping = body.mapping || {};
    for (const [f, k] of Object.entries(mapping)) if (!valid(k)) throw new HttpErr(400, `Geçersiz eşleme: ${f} → ${k}`);
    if (!body.brand_template_id) throw new HttpErr(400, 'Şablon seçin');
    const kind = tplKind(body.kind);
    const mapJson = JSON.stringify(Object.fromEntries(Object.entries(mapping).map(([f, k]) => [f, k || null])));
    if (kind === 'tekli') run(`INSERT INTO canva_autofill_templates(ws,purpose,brand_template_id,template_title,mapping,updated_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(ws,purpose) DO UPDATE SET brand_template_id=excluded.brand_template_id, template_title=excluded.template_title, mapping=excluded.mapping, updated_at=excluded.updated_at`,
      ws, 'teklif_tekli', String(body.brand_template_id), String(body.template_title || ''), mapJson, now());
    else run(`INSERT INTO canva_settings(ws,brand_template_id,template_title,mapping,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(ws) DO UPDATE SET brand_template_id=excluded.brand_template_id, template_title=excluded.template_title, mapping=excluded.mapping, updated_at=excluded.updated_at`,
      ws, String(body.brand_template_id), String(body.template_title || ''), mapJson, now());
    audit(u, ws, 'canva şablonu ayarla', 'ayarlar', null, { template: body.brand_template_id, kind, slots: slotCount(mapping) });
    return { ok: true, kind, slots: slotCount(mapping) };
  });

  // ---- Fotoğrafı Canva'ya yükle (aynı görsel bir kez yüklenir) ----
  const photoAsset = (ws, inf) => imageAsset(ws, inf.photo_url, inf.name || 'influencer');
  async function imageAsset(ws, srcIn, label, opts = {}) {
    const src = String(srcIn || '');
    if (!src) return null;
    let buf, type = '';
    try {
      if (src.startsWith('/uploads/')) {
        const f = path.join(UPLOADS_DIR, path.basename(src));
        if (!f.startsWith(UPLOADS_DIR) || !fs.existsSync(f)) return null;
        buf = fs.readFileSync(f); type = path.extname(f).slice(1);
      } else if (/^https:\/\//i.test(src)) {
        ({ buf, type } = await safeFetchImage(src)); // iç ağ / yerel adreslere istek atılmaz
      } else return null;
    } catch { return null; }
    if (!buf?.length || buf.length > 25 * 1024 * 1024) return null;
    let key = 'photo:' + crypto.createHash('sha256').update(buf).digest('hex');
    if (opts.pad) { // logo: çerçeve oranına şeffaf boşlukla ortala (kırpılmasın)
      key = 'logo-pad:' + key.slice(6);
      const hit = one('SELECT asset_id FROM canva_assets WHERE ws=? AND source_key=?', ws, key); if (hit) return hit.asset_id;
      const padded = await padLogoPng(buf, type).catch(() => null); if (padded) buf = padded;
    }
    const cached = one('SELECT asset_id FROM canva_assets WHERE ws=? AND source_key=?', ws, key);
    if (cached) return cached.asset_id;
    const name = String(label || 'gorsel').slice(0, 50);
    const d = await api(ws, '/v1/asset-uploads', { method: 'POST', raw: buf, headers: { 'Content-Type': 'application/octet-stream', 'Asset-Upload-Metadata': JSON.stringify({ name_base64: Buffer.from(name).toString('base64') }) } });
    let job = d.job || {};
    if (job.status === 'in_progress') job = await poll(ws, `/v1/asset-uploads/${encodeURIComponent(job.id)}`, { timeoutMs: 30_000 });
    if (job.status !== 'success' || !job.asset?.id) return null;
    run('INSERT OR REPLACE INTO canva_assets(ws,source_key,asset_id,created_at) VALUES(?,?,?,?)', ws, key, job.asset.id, now());
    return job.asset.id;
  }

  // ---- Panel verisini topla (yalnızca müşteriye açık alanlar) ----
  const fmtN = (n) => n == null ? '—' : Number(n).toLocaleString('tr-TR');
  const fmtMoney = (n, cur) => n == null ? '—' : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur || 'TRY', maximumFractionDigits: 2 }).format(n);
  // 93.400 → "93 K", 1.240.000 → "1,2 M" (Infy sunumlarındaki kısa gösterim)
  const compactN = (n) => { n = Number(n); if (!Number.isFinite(n) || n <= 0) return '—'; if (n >= 1e6) return `${(n / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} M`; if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString('tr-TR')} K`; return String(Math.round(n)); };
  // Toplu bütçe teklifinin "Fiyat teklifi bilgilendirme" paragrafı: geçerlilik, KDV, hizmet bedeli ve reklam hakkı tekliften gelir
  function offerTerms(q) {
    const d = q?.valid_until && /^\d{4}-\d{2}-\d{2}$/.test(q.valid_until) ? q.valid_until : new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    const [y, m, g] = d.split('-');
    const lines = [
      `Fiyat teklifi ${g}.${m}.${y} tarihine kadar geçerlidir.`,
      `Fiyata KDV dahil değildir! KDV oranı %${Number(q?.vat_pct ?? 20).toLocaleString('tr-TR')}’dir.`,
      'Infy, uygun gördüğü taktirde ya da olası bir aksilikte markanın kurumsal kimliğine zarar gelmemesi adına aynı bütçede ve aynı etkileşim oranına sahip olma şartıyla içerik üreticileri arasında değişiklik yapabilir.',
      ...(q?.service_fee_pct ? [`Sunulan fiyat bilgisi içerisinde %${Number(q.service_fee_pct).toLocaleString('tr-TR')} hizmet bedeli dahildir.`] : []),
      'İletilen fiyatlar peşin ödeme fiyatlarıdır. Vadeli ödemede toplam fiyata +%20 uygulanır.',
      'Peşin Ödeme proje başlamadan temin edilmektedir.',
      'Vadeli Ödemede; ödemenin yarısı proje başlamadan, kalan kısmı ise proje ortasında.',
      q?.ad_usage_months ? `İçeriklerin markanın hesabında ${q.ad_usage_months} ay sponsorlu reklam olarak kullanım hakkı fiyata dahildir.` : 'İçerikler yalnızca içerik üreticisinin Instagram hesabında paylaşılır, ek bütçe onaylanmadığı sürece sponsorlu reklam verilemez.',
      'Proje boyunca Infy istatistik takibi, müşteri analizi ve raporlamasını yapacaktır.',
    ];
    return lines.join('\n');
  }
  async function collect(ws, { kind, id }) {
    let brand, title, brief, infs, lines = [], q = null, currency = 'TRY';
    if (kind === 'quote') {
      q = owned('quotes', id, ws);
      brand = one('SELECT id, name, sector, logo_url FROM brands WHERE id=?', q.brand_id); title = q.package_name; brief = q.client_notes || ''; currency = q.currency || 'TRY';
      // unit_cost bilinçli olarak SEÇİLMEZ
      lines = all('SELECT influencer_id, item_type, qty, unit_price FROM quote_lines WHERE quote_id=? ORDER BY id', q.id);
      const ids = [...new Set(lines.map((l) => l.influencer_id).filter(Boolean))];
      infs = ids.map((i) => one('SELECT id, name, city, categories, language, audience, photo_url FROM influencers WHERE id=?', i)).filter(Boolean);
    } else if (kind === 'campaign') {
      const c = owned('campaigns', id, ws);
      brand = one('SELECT id, name, sector, logo_url FROM brands WHERE id=?', c.brand_id); title = c.name; brief = c.brief || ''; currency = c.currency || 'TRY';
      q = c.quote_id ? one('SELECT id, currency, service_fee_pct, discount, vat_pct, payment_term, ad_usage_months, valid_until FROM quotes WHERE id=?', c.quote_id) : null;
      // unit_cost bilinçli olarak SEÇİLMEZ
      lines = q ? all('SELECT influencer_id, item_type, qty, unit_price FROM quote_lines WHERE quote_id=? ORDER BY id', q.id) : [];
      const ids = [...new Set([...lines.map((l) => l.influencer_id), ...all('SELECT DISTINCT influencer_id FROM deliverables WHERE campaign_id=?', c.id).map((d) => d.influencer_id)].filter(Boolean))];
      infs = ids.map((i) => one('SELECT id, name, city, categories, language, audience, photo_url FROM influencers WHERE id=?', i)).filter(Boolean);
    } else {
      const s = owned('shortlists', id, ws);
      brand = one('SELECT id, name, sector, logo_url FROM brands WHERE id=?', s.brand_id); title = s.name; brief = '';
      infs = all('SELECT i.id, i.name, i.city, i.categories, i.language, i.audience, i.photo_url FROM shortlist_items si JOIN influencers i ON i.id=si.influencer_id WHERE si.shortlist_id=? ORDER BY i.name', s.id);
    }
    const prof = await buildCanvaProfiles({ brand, title, brief, influencers: infs });
    const scope = {}; for (const l of lines) scope[l.item_type] = (scope[l.item_type] || 0) + (l.qty || 0);
    const t = q ? quoteTotals(q, lines.map((l) => ({ qty: l.qty, unit_price: l.unit_price, unit_cost: 0 }))) : null;
    const general = {
      marka: brand?.name || '—', kampanya: title || '—', tarih: new Date().toLocaleDateString('tr-TR'), brief: brief || '—',
      kapsam: Object.entries(scope).map(([k, v]) => `${v} ${ITEM_TR[k] || k}`).join(', ') || '—', uretici_sayisi: String(infs.length),
      toplam: t ? fmtMoney(t.net, q.currency || currency) : '—', toplam_kdv_dahil: t ? fmtMoney(t.total, q.currency || currency) : '—',
      odeme_vadesi: q?.payment_term || '—', reklam_suresi: q?.ad_usage_months ? `${q.ad_usage_months} ay` : '—',
    };
    const kapsamTxt = Object.entries(scope).map(([k, v]) => `${v} ${ITEM_TR[k] || k}`).join(', ');
    general.kapsam_ozet = `Toplam ${infs.length} Influencer,${kapsamTxt ? `\n${kapsamTxt} paylaşımı` : ''}`;
    const cur = q?.currency || currency;
    general.toplam_metin = t ? `${Number(t.net).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${cur === 'TRY' ? 'TL' : cur} + KDV` : '—';
    general.kosullar = offerTerms(q);
    const people = prof.profiles.map((pf) => {
      const acc = all('SELECT platform, handle, followers, er, avg_views FROM accounts WHERE influencer_id=? ORDER BY followers DESC', pf.id);
      const top = acc[0] || {};
      const my = lines.filter((l) => l.influencer_id === pf.id);
      const mySub = my.reduce((a, l) => a + l.qty * l.unit_price, 0);
      // Kişi başı bedel: satış toplamına hizmet bedeli ve indirim orantılı dağıtılır (KDV hariç); alış hiç kullanılmaz
      const myNet = my.length ? Math.round(t && t.subtotal ? mySub * t.net / t.subtotal : mySub) : null;
      return {
        id: pf.id, photo_url: infs.find((x) => x.id === pf.id)?.photo_url || null,
        values: {
          ad: pf.name, hesap: top.handle ? '@' + top.handle : '—', platform: top.platform || '—', takipci: fmtN(top.followers), er: top.er != null ? '%' + Number(top.er).toLocaleString('tr-TR') : '—',
          sehir: pf.city || '—', kategori: pf.categories || '—', tanitim: pf.bio, uygunluk: pf.fit, fikir: pf.idea,
          icerik: my.map((l) => `${l.qty} ${ITEM_TR[l.item_type] || l.item_type}`).join(', ') || '—',
          fiyat: my.length ? fmtMoney(my.reduce((a, l) => a + l.qty * l.unit_price, 0), q?.currency || currency) : '—',
          takipci_kisa: compactN(top.followers), izlenme: compactN(top.avg_views),
          fiyat_kisa: myNet == null ? '—' : cur === 'TRY' ? `${myNet.toLocaleString('tr-TR')}₺` : `${myNet.toLocaleString('tr-TR')} ${cur}`,
          etiket: `► ${pf.categories ? String(pf.categories).replace(/\s*[,;]\s*/g, ', ') + ' ' : ''}İçerik Üreticisi`,
        },
      };
    });
    return { general, people, engine: prof.engine, title, brand };
  }

  // ---- Şablonu doldur ve tasarım oluştur ----
  async function createDesigns(u, ws, target) {
    const tk = tplKind(target.tpl);
    const s = tplRow(ws, tk);
    if (!s?.brand_template_id) throw new HttpErr(400, tk === 'tekli' ? 'Önce Ayarlar › Entegrasyonlar’da tekli bütçe şablonunu seçip alanları eşleyin.' : 'Önce Ayarlar › Entegrasyonlar’da bir Canva marka şablonu seçip alanları eşleyin.');
    const mapping = JSON.parse(s.mapping || '{}');
    if (!Object.values(mapping).some(Boolean)) throw new HttpErr(400, 'Şablon alanlarından hiçbiri panel verisiyle eşlenmemiş.');
    const data = await collect(ws, target);
    const slots = slotCount(mapping);
    const groups = slots ? Array.from({ length: Math.max(1, Math.ceil(data.people.length / slots)) }, (_, g) => data.people.slice(g * slots, g * slots + slots)) : [[]];
    const out = []; const warn = new Set();
    for (let g = 0; g < groups.length; g++) {
      const payload = {};
      for (const [field, key] of Object.entries(mapping)) {
        if (!key) continue;
        const m = /^inf(\d+)\.(\w+)$/.exec(key);
        if (key === 'logo') {
          if (!data.brand?.logo_url) { warn.add(`${data.brand?.name || 'Marka'} için panelde logo yok; kapaktaki logo alanı şablondaki örnek görselle kalır. Markalar › ${data.brand?.name || 'marka'} › logoya tıklayıp yükleyin.`); continue; }
          const aid = await imageAsset(ws, data.brand.logo_url, `${data.brand.name || 'marka'} logo`, { pad: true });
          if (aid) payload[field] = { type: 'image', asset_id: aid }; else warn.add(`${data.brand.name} logosu Canva’ya yüklenemedi (dosya bulunamadı ya da desteklenmeyen biçim). Logoyu PNG/JPG olarak yeniden yükleyin.`);
          continue;
        }
        if (!m) { payload[field] = { type: 'text', text: String(data.general[key] ?? '—') }; continue; }
        const person = groups[g][+m[1] - 1];
        if (m[2] === 'foto') { if (person) { const aid = await photoAsset(ws, person); if (aid) payload[field] = { type: 'image', asset_id: aid }; } continue; }
        payload[field] = { type: 'text', text: person ? String(person.values[m[2]] ?? '—') : ' ' };
      }
      const title = `${[data.brand?.name, data.title].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ')}${groups.length > 1 ? ` (${g + 1}/${groups.length})` : ''}`.slice(0, 255);
      const d = await api(ws, '/v1/autofills', { method: 'POST', json: { brand_template_id: s.brand_template_id, title, data: payload } });
      let job = d.job || {};
      if (job.status === 'in_progress') job = await poll(ws, `/v1/autofills/${encodeURIComponent(job.id)}`);
      const des = job.result?.design || {};
      const id = run(`INSERT INTO canva_designs(ws,campaign_id,shortlist_id,quote_id,brand_template_id,job_id,status,design_id,title,edit_url,view_url,part,parts,error,created_by,created_at,updated_at,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ws, target.kind === 'campaign' ? +target.id : null, target.kind === 'shortlist' ? +target.id : null, target.kind === 'quote' ? +target.id : null, s.brand_template_id, job.id || null, job.status || 'failed',
        des.id || null, des.title || title, des.urls?.edit_url || null, des.urls?.view_url || null, g + 1, groups.length, job.error ? `${job.error.code}: ${job.error.message}` : null, u.id, now(), now(), tk === 'tekli' ? 'tekli' : null).lastInsertRowid;
      out.push({ id, status: job.status, edit_url: des.urls?.edit_url || null, error: job.error?.message || null });
    }
    audit(u, ws, 'canva sunumu oluştur', { campaign: 'kampanya', shortlist: 'kısa liste', quote: 'teklif' }[target.kind], +target.id, { designs: out.length, tpl: tk, engine: data.engine, people: data.people.length });
    return { designs: out, tpl: tk, engine: data.engine, people: data.people.length, warnings: [...warn] };
  }
  R('POST', '/api/campaigns/:id/canva/autofill', async ({ u, ws, p, body }) => { need(u, 'campaign.w'); return createDesigns(u, ws, { kind: 'campaign', id: p.id, tpl: body?.tpl }); });
  R('POST', '/api/shortlists/:id/canva/autofill', async ({ u, ws, p, body }) => { need(u, 'shortlist.w'); owned('shortlists', p.id, ws); return createDesigns(u, ws, { kind: 'shortlist', id: p.id, tpl: body?.tpl }); });
  R('POST', '/api/quotes/:id/canva/autofill', async ({ u, ws, p, body }) => { need(u, 'quote.w'); owned('quotes', p.id, ws); return createDesigns(u, ws, { kind: 'quote', id: p.id, tpl: body?.tpl }); });

  // Bekleyen işleri tamamla ve listele
  async function refreshPending(ws, rows) {
    for (const r of rows.filter((x) => x.status === 'in_progress' && x.job_id)) {
      try {
        const job = (await api(ws, `/v1/autofills/${encodeURIComponent(r.job_id)}`)).job || {};
        if (job.status === 'success' || job.status === 'failed') {
          const des = job.result?.design || {};
          run('UPDATE canva_designs SET status=?, design_id=?, title=COALESCE(?,title), edit_url=?, view_url=?, error=?, updated_at=? WHERE id=?', job.status, des.id || null, des.title || null, des.urls?.edit_url || null, des.urls?.view_url || null, job.error ? `${job.error.code}: ${job.error.message}` : null, now(), r.id);
        }
      } catch { /* sonraki listelemede tekrar denenir */ }
    }
  }
  // Başka modüller (çekim planı) için: aynı token/hata yönetimiyle Canva çağrıları
  ctx.canvaApi = api; ctx.canvaPoll = poll; ctx.canvaImageAsset = imageAsset; ctx.canvaRefreshPending = refreshPending;
  async function listDesigns(ws, col, id) {
    let rows = all(`SELECT d.*, us.name created_by_name FROM canva_designs d LEFT JOIN users us ON us.id=d.created_by WHERE d.ws=? AND d.${col}=? ORDER BY d.id DESC`, ws, id);
    if (rows.some((r) => r.status === 'in_progress') && conn(ws)) { await refreshPending(ws, rows); rows = all(`SELECT d.*, us.name created_by_name FROM canva_designs d LEFT JOIN users us ON us.id=d.created_by WHERE d.ws=? AND d.${col}=? ORDER BY d.id DESC`, ws, id); }
    return rows.map(({ job_id, ...r }) => r);
  }
  R('GET', '/api/campaigns/:id/canva/designs', async ({ ws, p }) => { owned('campaigns', p.id, ws); return listDesigns(ws, 'campaign_id', +p.id); });
  R('GET', '/api/shortlists/:id/canva/designs', async ({ ws, p }) => { owned('shortlists', p.id, ws); return listDesigns(ws, 'shortlist_id', +p.id); });
  R('GET', '/api/quotes/:id/canva/designs', async ({ ws, p }) => { owned('quotes', p.id, ws); return listDesigns(ws, 'quote_id', +p.id); });

  // ---- Tasarımı PDF/PPTX olarak panele al ----
  R('POST', '/api/canva/designs/:id/export', async ({ u, ws, p, body }) => {
    const d = one('SELECT * FROM canva_designs WHERE id=? AND ws=?', p.id, ws);
    if (!d) throw new HttpErr(404, 'Tasarım bulunamadı');
    if (d.campaign_id) need(u, 'campaign.w');
    if (d.status !== 'success' || !d.design_id) throw new HttpErr(409, 'Tasarım henüz hazır değil');
    const fmt = body.format === 'pptx' ? 'pptx' : 'pdf';
    const res = await api(ws, '/v1/exports', { method: 'POST', json: { design_id: d.design_id, format: fmt === 'pdf' ? { type: 'pdf', size: body.size || 'a4' } : { type: 'pptx' } } });
    let job = res.job || {};
    if (job.status === 'in_progress') job = await poll(ws, `/v1/exports/${encodeURIComponent(job.id)}`, { timeoutMs: 90_000 });
    if (job.status === 'in_progress') throw new HttpErr(504, 'Canva dışa aktarma uzun sürdü. Birkaç saniye sonra tekrar deneyin.');
    if (job.status !== 'success' || !job.urls?.length) {
      const code = job.error?.code;
      throw new HttpErr(502, code === 'license_required' ? 'Tasarımda lisans gerektiren (premium) öğe var; Canva’da değiştirip tekrar deneyin.' : code === 'approval_required' ? 'Tasarım Canva’da onay bekliyor.' : 'Canva dışa aktarma başarısız oldu' + (job.error?.message ? ': ' + job.error.message : ''));
    }
    const saved = [];
    for (let i = 0; i < job.urls.length; i++) {
      const r = await fetch(job.urls[i], { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new HttpErr(502, 'Dışa aktarılan dosya indirilemedi');
      const fname = `canva-${crypto.randomBytes(12).toString('hex')}.${fmt}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, fname), Buffer.from(await r.arrayBuffer()));
      const name = `${d.title || 'Canva tasarımı'}${job.urls.length > 1 ? ` (${i + 1})` : ''}.${fmt}`;
      if (d.campaign_id) run('INSERT INTO files(campaign_id,name,url,created_at) VALUES(?,?,?,?)', d.campaign_id, name, '/uploads/' + fname, now());
      saved.push({ name, url: '/uploads/' + fname });
    }
    audit(u, ws, 'canva tasarımını dışa aktar', d.campaign_id ? 'kampanya' : d.quote_id ? 'teklif' : 'kısa liste', d.campaign_id || d.quote_id || d.shortlist_id, { format: fmt, files: saved.length });
    return { files: saved, attached_to_campaign: !!d.campaign_id };
  });
}
