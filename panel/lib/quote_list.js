// Infy Ajans Paneli — Teklif sunum listesi (markaya giden 16:9 PDF ve özel bağlantı)
// Kapak (Infy + marka logosu, kampanya, konum) → influencer listesi (fotoğraf, hesap, takipçi, içerikler, fiyat) → koşullar/toplam.
// Fiyat görünümü: 'satir_toplam' (influencer başına + toplam), 'satir' (yalnızca influencer başına), 'toplam' (yalnızca toplam).
// KURAL: alış fiyatı (unit_cost), marj ve iç notlar sorguya bile alınmaz. Influencer başına fiyat = satış toplamı × (KDV hariç net ÷ ara toplam),
// yani hizmet bedeli ve indirim orantılı dağıtılır; satırların toplamı teklifin KDV hariç toplamına eşittir.
import { screenFit, fileName } from './shares.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const PRICE_MODES = { satir_toplam: 'Influencer başına fiyat + toplam', satir: 'Yalnızca influencer başına fiyat', toplam: 'Yalnızca toplam bütçe' };
const fmtN = (n) => n == null ? '—' : Number(n).toLocaleString('tr-TR');
const AGENCY = { email: process.env.AGENCY_EMAIL || 'esref@infy.com.tr', address: process.env.AGENCY_ADDRESS || 'Zühtüpaşa Mah. Şefikbey Sok. Archerson Köşkü No:3 Kadıköy / İstanbul', web: process.env.AGENCY_WEB || 'www.infy.com.tr' };

export function registerQuoteList(ctx) {
  const { R, one, all, run, now, need, can, owned, audit, HttpErr, quoteTotals, renderHtmlToPdf, ITEM_TR } = ctx;
  const ITEMS = { ...ITEM_TR, post: 'Gönderi', carousel: 'Kaydırmalı gönderi', shorts: 'Shorts' };
  const modeOf = (m, q) => PRICE_MODES[m] ? m : PRICE_MODES[q?.pres_price_mode] ? q.pres_price_mode : 'satir_toplam';

  function quoteData(ws, id) {
    const q = one(`SELECT q.id, q.brand_id, q.opportunity_id, q.package_name, q.version, q.currency, q.service_fee_pct, q.discount, q.vat_pct, q.payment_term, q.valid_until, q.ad_usage_months, q.client_notes,
        q.pres_campaign, q.pres_location, q.pres_maps_url, q.pres_price_mode, q.created_at, b.name brand, b.logo_url brand_logo, o.title opp_title
      FROM quotes q JOIN brands b ON b.id=q.brand_id LEFT JOIN opportunities o ON o.id=q.opportunity_id WHERE q.id=? AND q.ws=?`, +id, ws);
    if (!q) throw new HttpErr(404, 'Teklif bulunamadı');
    // YALNIZCA müşteriye açık alanlar
    const lines = all('SELECT influencer_id, item_type, qty, unit_price FROM quote_lines WHERE quote_id=? ORDER BY id', q.id);
    if (!lines.length) throw new HttpErr(400, 'Teklifte satır yok');
    const t = quoteTotals(q, lines.map((l) => ({ ...l, unit_cost: 0 })));
    const k = t.subtotal > 0 ? t.net / t.subtotal : 1;
    const groups = new Map();
    for (const l of lines) {
      const key = l.influencer_id ? 'i' + l.influencer_id : 't' + l.item_type;
      if (!groups.has(key)) groups.set(key, { influencer_id: l.influencer_id, item_type: l.item_type, items: {}, sell: 0 });
      const g = groups.get(key); g.items[l.item_type] = (g.items[l.item_type] || 0) + (+l.qty || 0); g.sell += (+l.qty || 0) * (+l.unit_price || 0);
    }
    const rows = [...groups.values()].map((g) => {
      const inf = g.influencer_id ? one('SELECT id, name, photo_url, categories, city FROM influencers WHERE id=?', g.influencer_id) : null;
      const acc = g.influencer_id ? one("SELECT platform, handle, url, followers FROM accounts WHERE influencer_id=? ORDER BY (platform='instagram') DESC, followers DESC LIMIT 1", g.influencer_id) : null;
      return { ...g, inf, acc, price: Math.round(g.sell * k * 100) / 100 };
    });
    return { q, t, rows };
  }

  function listHtml(ws, id, opts = {}) {
    const { q, t, rows } = quoteData(ws, id);
    const mode = modeOf(opts.mode, q); const showRow = mode !== 'toplam'; const showTot = mode !== 'satir';
    const cur = q.currency || 'TRY';
    const money = (n, d = 0) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur, minimumFractionDigits: 0, maximumFractionDigits: d }).format(n || 0);
    const campaign = q.pres_campaign || q.opp_title || q.package_name || '';
    const mapsOk = /^https:\/\//i.test(q.pres_maps_url || '');
    const loc = q.pres_location ? (mapsOk ? `<a href="${esc(q.pres_maps_url)}">${esc(q.pres_location)}</a>` : esc(q.pres_location)) : mapsOk ? `<a href="${esc(q.pres_maps_url)}">Konumu haritada aç</a>` : '';
    const brandImg = !!(q.brand_logo && (/^\/uploads\//.test(q.brand_logo) || /^https:\/\//.test(q.brand_logo)));
    const logo = brandImg ? `<img class="blogo" src="${esc(q.brand_logo)}" alt="">` : `<div class="bname disp">${esc(q.brand)}</div>`;
    const content = (g) => Object.entries(g.items).map(([k, n]) => `${n} ${ITEMS[k] || k}`).join(' · ');
    const prof = (g) => {
      if (!g.acc?.handle) return '';
      const base = g.acc.platform === 'tiktok' ? 'https://www.tiktok.com/@' : g.acc.platform === 'youtube' ? 'https://www.youtube.com/@' : 'https://www.instagram.com/';
      return `<a href="${esc(base + encodeURIComponent(g.acc.handle) + (g.acc.platform === 'instagram' || !g.acc.platform ? '/' : ''))}">@${esc(g.acc.handle)}</a>`;
    };
    const photo = (g) => g.inf?.photo_url && (/^\/uploads\//.test(g.inf.photo_url) || /^https:\/\//.test(g.inf.photo_url)) ? `<img class="ph" src="${esc(g.inf.photo_url)}" alt="">` : `<span class="ph ini">${esc((g.inf?.name || ITEMS[g.item_type] || '?').slice(0, 1).toUpperCase())}</span>`;
    const perPage = 6;
    const pages = Array.from({ length: Math.ceil(rows.length / perPage) }, (_, i) => rows.slice(i * perPage, i * perPage + perPage));
    const nInf = rows.filter((r) => r.influencer_id).length;
    const sumItems = {}; for (const r of rows) if (r.influencer_id) for (const [k, n] of Object.entries(r.items)) sumItems[k] = (sumItems[k] || 0) + n;
    const scope = `Toplam ${nInf} influencer${Object.keys(sumItems).length ? ' · ' + Object.entries(sumItems).map(([k, n]) => `${n} ${ITEMS[k] || k}`).join(', ') : ''}`;
    const validUntil = q.valid_until ? new Date(q.valid_until + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
    const title = `${q.brand} Teklif${campaign && campaign !== q.brand ? ' · ' + campaign : ''}`;
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=Figtree:wght@400;600;700&display=swap" rel="stylesheet">
<style>
@page{size:1440px 810px;margin:0}
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{font-family:Figtree,Helvetica,Arial,sans-serif;color:#26101f;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pg{width:1440px;height:810px;position:relative;overflow:hidden;page-break-after:always;break-after:page;background:#f4f2f4}
.pg:last-child{page-break-after:auto;break-after:auto}
.disp{font-family:'Bricolage Grotesque',Figtree,sans-serif;font-weight:800;letter-spacing:-.01em}
.cover .blob{position:absolute;left:-140px;bottom:-200px;width:760px;height:760px;border-radius:46% 54% 42% 58%/55% 45% 55% 45%;background:#e85bb1}
.cover .blob img{position:absolute;left:300px;top:300px;width:230px;filter:drop-shadow(0 8px 20px rgba(0,0,0,.18))}
.cover .right{position:absolute;left:640px;right:60px;top:0;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;text-align:center}
.blogo{width:540px;height:280px;object-fit:contain}.tlogo{position:absolute;right:80px;top:40px;width:240px;height:76px;object-fit:contain;object-position:right center}.bname{font-size:72px;line-height:1.05}
.tag{background:#db0175;color:#fff;font-size:60px;padding:6px 22px 10px;line-height:1}
.camp{font-size:32px;font-weight:700;max-width:660px}.scope{font-size:24px;color:#5b4a56;font-weight:600}
.loc{font-size:23px;color:#5b4a56;max-width:660px}.loc a{color:#db0175}
.corner{position:absolute;right:-60px;top:-60px;width:180px;height:180px;background:#db0175;transform:rotate(45deg)}
.list{background:#fff;padding:70px 80px 80px}
.list h2{margin:0 0 26px;color:#db0175;font-size:44px}
table{width:100%;border-collapse:collapse;font-size:23px}
th{background:#db0175;color:#fff;font-weight:700;letter-spacing:.05em;font-size:18px;padding:14px 14px;border:2px solid #26101f;text-transform:uppercase;text-align:left}
td{padding:10px 14px;border:2px solid #26101f;font-weight:600;vertical-align:middle}
td.n,th.n{text-align:right}td a{color:#26101f;text-decoration:underline;text-underline-offset:4px}
.who{display:flex;align-items:center;gap:14px}.who small{display:block;font-weight:400;color:#6b5a66;font-size:18px}
.ph{width:58px;height:58px;border-radius:50%;object-fit:cover;flex:none;border:3px solid #db0175}
.ini{display:inline-flex;align-items:center;justify-content:center;background:#fde8f3;color:#db0175;font-weight:800;font-size:26px}
.foot{position:absolute;left:80px;bottom:30px;font-size:20px;color:#db0175}.foot2{position:absolute;right:70px;bottom:22px;height:46px}
.terms{background:#fde8f3;padding:80px 90px}
.terms h2{color:#db0175;font-size:64px;margin:0 0 30px}
.tot{display:flex;gap:22px;margin:0 0 34px}.tot div{background:#fff;border:3px solid #26101f;border-radius:18px;padding:20px 26px;flex:1}
.tot small{display:block;font-size:18px;color:#6b5a66;text-transform:uppercase;letter-spacing:.05em;font-weight:700}.tot b{font-size:40px}
.tot .big{background:#db0175;color:#fff;border-color:#db0175}.tot .big small{color:#fde8f3}
.terms ul{margin:0;padding-left:30px;font-size:26px;line-height:1.55}.terms .note{font-size:22px;color:#5b4a56;margin-top:22px;max-width:1150px;white-space:pre-line}
.thanks{background:#db0175;color:#fff}.thanks img{position:absolute;right:90px;top:70px;width:190px}
.thanks h1{position:absolute;left:90px;bottom:200px;font-size:120px;margin:0;color:#fff}.thanks p{position:absolute;left:90px;font-size:22px;margin:0}
${opts.viewer ? screenFit(1440) : ''}
</style></head><body>
<section class="pg cover"><div class="corner"></div><div class="blob"><img src="/infy-logo-white.png" alt=""></div>
<div class="right">${logo}<div class="tag disp">TEKLİF</div>${campaign ? `<div class="camp">${esc(campaign)}</div>` : ''}<div class="scope">${esc(scope)}</div>${loc ? `<div class="loc">📍 ${loc}</div>` : ''}</div></section>
${pages.map((pg, i) => `<section class="pg list">${brandImg ? `<img class="tlogo" src="${esc(q.brand_logo)}" alt="">` : ''}<h2 class="disp">Influencer listesi${pages.length > 1 ? ` <span style="font-size:.55em;color:#6b5a66">${i + 1}/${pages.length}</span>` : ''}</h2>
<table><tr><th>Influencer</th><th class="n">Takipçi</th><th>Kategori</th><th>İçerik</th>${showRow ? '<th class="n">Fiyat (KDV hariç)</th>' : ''}</tr>
${pg.map((g) => `<tr><td><div class="who">${photo(g)}<div>${esc(g.inf?.name || ITEMS[g.item_type] || g.item_type)}<small>${prof(g)}${g.inf?.city ? ` · ${esc(g.inf.city)}` : ''}</small></div></div></td>
<td class="n">${g.acc ? fmtN(g.acc.followers) : '—'}</td><td>${esc(g.inf?.categories || '—')}</td><td>${esc(content(g))}</td>${showRow ? `<td class="n">${esc(money(g.price))}</td>` : ''}</tr>`).join('')}</table>
<div class="foot">${esc(AGENCY.web)}</div><img class="foot2" src="/infy-logo.png" alt=""></section>`).join('')}
<section class="pg terms">${brandImg ? `<img class="tlogo" src="${esc(q.brand_logo)}" alt="">` : ''}<h2 class="disp">${showTot ? 'Bütçe ve koşullar' : 'Koşullar'}</h2>
${showTot ? `<div class="tot"><div><small>Toplam (KDV hariç)</small><b>${esc(money(t.net, 2))}</b></div><div><small>KDV (%${esc(q.vat_pct ?? 0)})</small><b>${esc(money(t.vat, 2))}</b></div><div class="big"><small>Genel toplam</small><b>${esc(money(t.total, 2))}</b></div></div>` : ''}
<ul>${[showRow || showTot ? `Fiyatlar KDV hariçtir${t.fee > 0 ? '; ajans hizmet bedeli fiyatlara dahildir' : ''}.` : '',
  validUntil ? `Teklif geçerlilik tarihi: ${validUntil}` : '', q.payment_term ? `Ödeme vadesi: ${q.payment_term}` : '',
  q.ad_usage_months ? `Reklam kullanım süresi: ${q.ad_usage_months} ay` : '', scope].filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
${q.client_notes ? `<div class="note">${esc(q.client_notes)}</div>` : ''}
<img class="foot2" src="/infy-logo.png" alt=""></section>
<section class="pg thanks"><img src="/infy-logo-white.png" alt=""><h1 class="disp">Teşekkürler!</h1><p style="bottom:140px">${esc(AGENCY.email)}</p><p style="bottom:90px">${esc(AGENCY.address)}</p></section>
</body></html>`;
    return { html, title, mode };
  }
  ctx.quoteListHtml = listHtml;

  R('PUT', '/api/quotes/:id/presentation', ({ u, ws, p, body }) => {
    need(u, 'quote.w'); const q = owned('quotes', p.id, ws);
    const t = (k, n) => String(body?.[k] ?? q[k] ?? '').trim().slice(0, n);
    const maps = t('pres_maps_url', 500); if (maps && !/^https:\/\//i.test(maps)) throw new HttpErr(400, 'Harita bağlantısı https:// ile başlamalı');
    const mode = body?.pres_price_mode !== undefined ? (PRICE_MODES[body.pres_price_mode] ? body.pres_price_mode : 'satir_toplam') : q.pres_price_mode;
    run('UPDATE quotes SET pres_campaign=?, pres_location=?, pres_maps_url=?, pres_price_mode=? WHERE id=?', t('pres_campaign', 160), t('pres_location', 300), maps, mode, q.id);
    return { ok: true };
  });
  R('GET', '/api/quotes/:id/list/preview', ({ ws, p, query }) => ({ __html: listHtml(ws, p.id, { mode: query.mode }).html }));
  R('GET', '/api/quotes/:id/list/pdf', async ({ u, ws, p, query }) => {
    const { html, title, mode } = listHtml(ws, p.id, { mode: query.mode });
    const pdf = await renderHtmlToPdf(html); audit(u, ws, 'teklif sunumu pdf indir', 'teklif', +p.id, { mode });
    ctx.canvaAuto?.(u, ws, { kind: 'quote_list', refId: +p.id, title, html, pdf });
    return { __pdf: pdf, filename: fileName(title) };
  });
  ctx.shareKind?.('quote_list', {
    label: 'teklif', link: (id) => '#/quote/' + id, opts: (o) => ({ mode: PRICE_MODES[o?.mode] ? o.mode : 'satir_toplam' }),
    check: (u, ws, id, read) => { if (!read) need(u, 'quote.w'); owned('quotes', id, ws); },
    render: (ws, id, o) => listHtml(ws, id, o),
  });
  return { quoteData, listHtml };
}
