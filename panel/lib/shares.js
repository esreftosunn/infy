// Infy Ajans Paneli — Markaya özel paylaşım bağlantıları (/s/<token>)
// Çekim planı, teklif sunum listesi ve çekim bilgisi gibi belgeler için tek tip bağlantı: bağlantı yalnızca o belgeyi gösterir
// (başka marka, alış fiyatı, iç not yok), "PDF indir" ile aynı belge PDF olarak iner. Bağlantı canlıdır: plan/teklif
// değişince güncel hali görünür. Süre SHARE_LINK_DAYS (varsayılan 90 gün); iptal edilebilir.
import crypto from 'node:crypto';

const SHARE_DAYS = +process.env.SHARE_LINK_DAYS || 90;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

// Ekranda sabit ölçülü sayfaları (1440×810 yatay, 1080×1920 dikey) pencereye sığdırır; baskı/PDF'te etkisizdir
export function screenFit(pageW) {
  const zs = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42, 0.36, 0.3, 0.26, 0.22, 0.19];
  return `@media screen{html{background:#2b1a25}body{padding:72px 0 28px}.pg{margin:0 auto 18px;box-shadow:0 8px 34px rgba(0,0,0,.4)}}
${zs.slice(1).map((z, i) => `@media screen and (max-width:${Math.ceil(pageW * zs[i] + 32)}px){.pg{zoom:${z}}}`).join('\n')}`;
}
// Görüntüleme sayfasının üst çubuğu (yalnızca ekranda)
export function shareBar(title, pdfHref) {
  return `<style>.sbar{position:fixed;left:0;right:0;top:0;z-index:10;display:flex;align-items:center;gap:14px;padding:12px 18px;background:#fff;box-shadow:0 2px 14px rgba(0,0,0,.25);font:600 16px Figtree,system-ui,sans-serif;color:#26101f}
.sbar img{height:28px}.sbar b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sbar a{background:#db0175;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;white-space:nowrap}
@media print{.sbar{display:none}}</style><div class="sbar"><img src="/infy-logo.png" alt="Infy"><b>${esc(title)}</b><a href="${esc(pdfHref)}">PDF indir</a></div>`;
}

export function registerShares(ctx) {
  const { R, one, all, run, now, audit, HttpErr, renderHtmlToPdf, CSP_SHARE } = ctx;
  const KINDS = {}; const out = ctx.shareTo || ctx;
  // def: { label, check(u, ws, refId) — yetki + sahiplik, render(ws, refId, opts) → { html, title }, opts(raw) → temiz seçenekler }
  out.shareKind = (kind, def) => { KINDS[kind] = def; };
  // Markaya giden bağlantı: SHARE_URL tanımlıysa ayrı alan adı (panel adresi bağlantıda görünmez), yoksa APP_URL
  const appUrl = (req) => { for (const k of ['SHARE_URL', 'APP_URL']) { const a = (process.env[k] || '').trim().replace(/\/$/, ''); if (/^https?:\/\//.test(a)) return a; } const h = req?.headers?.host; return h ? `http://${h}` : ''; };
  const pub = (s, req) => ({ token: s.token, url: `${appUrl(req)}/s/${s.token}`, created_at: s.created_at, expires_at: s.expires_at, views: s.views || 0, last_viewed_at: s.last_viewed_at, opts: JSON.parse(s.opts || '{}') });
  const kindOf = (k) => { const d = KINDS[k]; if (!d) throw new HttpErr(400, 'Bilinmeyen belge türü'); return d; };
  const active = (ws, kind, refId) => all("SELECT * FROM doc_shares WHERE ws=? AND kind=? AND ref_id=? AND revoked=0 AND expires_at>? ORDER BY created_at DESC", ws, kind, refId, now());

  // Bağlantı oluştur ya da aynı seçeneklerle var olanı döndür
  R('POST', '/api/shares', ({ u, ws, body, req }) => {
    const def = kindOf(body?.kind); const refId = +body?.ref_id; if (!refId) throw new HttpErr(400, 'Belge seçilmedi');
    def.check(u, ws, refId);
    const opts = def.opts ? def.opts(body.opts || {}) : {};
    const doc = def.render(ws, refId, opts); // belge üretilemiyorsa (ör. plan boş) bağlantı açılmaz
    if (def.canva !== false) out.canvaAuto?.(u, ws, { kind: body.kind, refId, title: doc.title, html: doc.html }); // Canva bağlıysa arka planda düzenlenebilir kopya (def.canva=false olan türlerde yok)
    const key = JSON.stringify(opts);
    const ex = active(ws, body.kind, refId).find((s) => (s.opts || '{}') === key);
    def.onShare?.(u, ws, refId);
    if (ex) return { ...pub(ex, req), reused: true };
    const token = crypto.randomBytes(24).toString('base64url');
    run('INSERT INTO doc_shares(token,ws,kind,ref_id,opts,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)', token, ws, body.kind, refId, key, u.id, now(), new Date(Date.now() + SHARE_DAYS * 864e5).toISOString());
    audit(u, ws, 'özel bağlantı oluştur', def.label, refId, { opts });
    return pub(one('SELECT * FROM doc_shares WHERE token=?', token), req);
  });
  R('GET', '/api/shares', ({ u, ws, query: q, req }) => {
    const def = kindOf(q.kind); def.check(u, ws, +q.ref_id, true);
    return active(ws, q.kind, +q.ref_id).map((s) => pub(s, req));
  });
  // Belgenin Canva kopyaları: GET listeler, POST hemen yeni kopya oluşturur ("Canva'da aç")
  R('GET', '/api/shares/canva', ({ u, ws, query: q }) => {
    const def = kindOf(q.kind); def.check(u, ws, +q.ref_id, true);
    let html = null; try { html = def.render(ws, +q.ref_id, def.opts ? def.opts({ mode: q.mode }) : {}).html; } catch { /* belge şu an üretilemiyor */ }
    return { connected: !!out.canvaConnected?.(ws), designs: out.canvaDocs ? out.canvaDocs(ws, q.kind, +q.ref_id, html) : [] };
  });
  R('POST', '/api/shares/canva', async ({ u, ws, body }) => {
    const def = kindOf(body?.kind); const refId = +body?.ref_id; def.check(u, ws, refId);
    if (!out.canvaConnected?.(ws)) throw new HttpErr(400, 'Canva bağlı değil. Ayarlar › Entegrasyonlar’dan Canva’ya bağlanınca belgeler Canva’ya düzenlenebilir tasarım olarak kaydedilir.');
    const doc = def.render(ws, refId, def.opts ? def.opts(body.opts || {}) : {});
    const r = await out.canvaAuto(u, ws, { kind: body.kind, refId, title: doc.title, html: doc.html }, { wait: true });
    audit(u, ws, 'canva’ya kaydet', def.label, refId); return r.same ? { ok: true, same: true, edit_url: r.design.edit_url } : { ok: true, edit_url: r.edit_url, id: r.id };
  });
  R('DELETE', '/api/shares/:token', ({ u, ws, p }) => {
    const s = one('SELECT * FROM doc_shares WHERE token=? AND ws=?', p.token, ws); if (!s) throw new HttpErr(404, 'Bağlantı bulunamadı');
    kindOf(s.kind).check(u, ws, s.ref_id);
    run('UPDATE doc_shares SET revoked=1 WHERE token=?', s.token); audit(u, ws, 'özel bağlantıyı iptal et', kindOf(s.kind).label, s.ref_id);
    return { ok: true };
  });

  // ---- Herkese açık görüntüleme (oturum yok; yalnızca belirteçle) ----
  const shareOf = (t) => {
    const s = TOKEN_RE.test(String(t)) ? one('SELECT * FROM doc_shares WHERE token=? AND revoked=0', t) : null;
    if (!s || !(s.expires_at > now()) || !KINDS[s.kind]) throw new HttpErr(404, 'Bağlantı geçersiz ya da süresi dolmuş; ajanstan yeni bağlantı isteyin');
    return s;
  };
  const docOf = (s, viewer) => { try { return KINDS[s.kind].render(s.ws, s.ref_id, { ...JSON.parse(s.opts || '{}'), viewer }); } catch (e) { if (e.code === 404 || e.code === 400) throw new HttpErr(404, 'Bu belge artık paylaşılmıyor'); throw e; } };
  R('GET', '/api/s/:token', ({ p }) => {
    const s = shareOf(p.token); const d = docOf(s, true);
    run('UPDATE doc_shares SET views=COALESCE(views,0)+1, last_viewed_at=? WHERE token=?', now(), s.token);
    const html = d.html.replace(/<body([^>]*)>/i, (m) => m + shareBar(d.title, `/s/${s.token}/pdf`));
    return { __html: html, csp: CSP_SHARE };
  }, { pub: true });
  const cache = new Map(); // belirteç → { hash, pdf } (aynı içerik için Chromium'u tekrar çalıştırmaz)
  R('GET', '/api/s/:token/pdf', async ({ p }) => {
    const s = shareOf(p.token); const d = docOf(s, false);
    const hash = crypto.createHash('sha1').update(d.html).digest('hex');
    let c = cache.get(s.token);
    if (!c || c.hash !== hash) { c = { hash, pdf: await renderHtmlToPdf(d.html) }; cache.set(s.token, c); if (cache.size > 40) cache.delete(cache.keys().next().value); }
    return { __pdf: c.pdf, filename: fileName(d.title) };
  }, { pub: true });
  out.shareRevokeAll = (ws, kind, refId) => run('UPDATE doc_shares SET revoked=1 WHERE ws=? AND kind=? AND ref_id=? AND revoked=0', ws, kind, refId);
}
export const fileName = (title) => `${String(title || 'Infy').replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_ -]+/g, '').trim().replace(/\s+/g, '_') || 'Infy'}.pdf`;
