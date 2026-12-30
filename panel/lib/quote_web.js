// Infy Ajans Paneli — Markaya teklif linki (web sayfası, /s/<token>)
// Üstte marka logosu + adı, teklif başlığı, son geçerlilik, Infy logosu; her influencer için Instagram bağlantılı ad,
// takipçi, ort. Reels izlenme, etkileşim oranı, yaş/cinsiyet dağılımı ve KDV hariç satış fiyatı (toplu fiyatta gizli,
// altta toplu satış bütçesi); en altta koşullar. YALNIZCA müşteriye açık alanlar: alış, marj ve iç not sorgulanmaz.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const okImg = (u) => !!u && (/^\/uploads\//.test(u) || /^https:\/\//.test(u));
export const QW_MODES = { satir: 'Influencer başına fiyat', toplam: 'Yalnızca toplu bütçe' };
export const DEFAULT_TERMS = [
  'Fiyata KDV dahil değildir! KDV oranı %20’dir.',
  'Infy, uygun gördüğü taktirde ya da olası bir aksilikte markanın kurumsal kimliğine zarar gelmemesi adına aynı bütçede ve aynı etkileşim oranına sahip olma şartıyla içerik üreticileri arasında değişiklik yapabilir.',
  'Sunulan fiyat bilgisi içerisinde %20 hizmet bedeli dahildir.',
  'İletilen fiyatlar peşin ödeme fiyatlarıdır. Vadeli ödemede toplam fiyata +%20 uygulanır.',
  'Peşin Ödeme proje başlamadan temin edilmektedir.',
  'Vadeli Ödemede; ödemenin yarısı proje başlamadan, kalan kısmı ise proje ortasında.',
  'İçerikler yalnızca içerik üreticisinin Instagram hesabında paylaşılır, ek bütçe onaylanmadığı sürece sponsorlu reklam verilemez.',
  'Proje boyunca Infy istatistik takibi, müşteri analizi ve raporlamasını yapacaktır.',
];

export function registerQuoteWeb(ctx) {
  const { R, one, need, owned, HttpErr, addDays, ITEM_TR } = ctx;
  const ITEMS = { ...ITEM_TR, post: 'Gönderi', carousel: 'Kaydırmalı gönderi', shorts: 'Shorts' };
  const AGENCY = { email: process.env.AGENCY_EMAIL || 'esref@infy.com.tr', web: process.env.AGENCY_WEB || 'www.infy.com.tr' };

  const cleanOpts = (o = {}) => ({
    mode: QW_MODES[o.mode] ? o.mode : 'satir',
    title: String(o.title || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    valid_until: /^\d{4}-\d{2}-\d{2}$/.test(o.valid_until || '') ? o.valid_until : '',
    terms: (Array.isArray(o.terms) ? o.terms : String(o.terms ?? '').split('\n')).map((x) => String(x).replace(/^[\s*•-]+/, '').trim().slice(0, 400)).filter(Boolean).slice(0, 20),
  });
  // Yeni link için varsayılanlar (teklifte toplu bütçe varsa “toplu”)
  function defaults(ws, id) {
    const q = one('SELECT q.target_budget, q.valid_until, q.pres_campaign, q.package_name, b.name brand, o.title opp FROM quotes q JOIN brands b ON b.id=q.brand_id LEFT JOIN opportunities o ON o.id=q.opportunity_id WHERE q.id=? AND q.ws=?', +id, ws);
    if (!q) throw new HttpErr(404, 'Teklif bulunamadı');
    return { mode: q.target_budget > 0 ? 'toplam' : 'satir', title: q.pres_campaign || `${q.brand} Influencer İş Birliği Teklifi`, valid_until: q.valid_until || addDays(14), terms: DEFAULT_TERMS };
  }

  function render(ws, id, raw = {}) {
    const { q, t, rows } = ctx.quoteData(ws, id); // satış fiyatları; hizmet bedeli ve indirim orantılı dahil (price)
    const d = defaults(ws, id); const o = cleanOpts(raw);
    const mode = raw.mode ? o.mode : d.mode;
    const title = o.title || d.title; const terms = o.terms.length ? o.terms : d.terms;
    const validUntil = o.valid_until || d.valid_until;
    const tb = one('SELECT target_budget FROM quotes WHERE id=?', q.id)?.target_budget;
    const cur = q.currency || 'TRY';
    const money = (n) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n || 0);
    const nf = (n) => (n == null || n === '' ? '—' : new Intl.NumberFormat('tr-TR').format(Math.round(n)));
    const date = (s) => { try { return new Date(s + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return s; } };
    const people = rows.filter((g) => g.inf).map((g) => {
      const acc = one("SELECT platform, handle, followers, avg_views, er FROM accounts WHERE influencer_id=? ORDER BY (platform='instagram') DESC, followers DESC LIMIT 1", g.inf.id) || {};
      let demo = null; try { demo = JSON.parse(one('SELECT demographics FROM influencers WHERE id=?', g.inf.id)?.demographics || 'null'); } catch { demo = null; }
      return { ...g, acc, demo };
    });
    const extras = rows.filter((g) => !g.inf); // influencera bağlı olmayan satırlar (ör. reklam hakkı)
    const total = mode === 'toplam' && tb > 0 ? tb : t.net;
    const counts = {}; for (const g of rows) for (const [k, n] of Object.entries(g.items)) counts[k] = (counts[k] || 0) + n;
    const scope = Object.entries(counts).map(([k, n]) => `${n} ${ITEMS[k] || k}`).join(', ');
    const sumFollowers = people.reduce((s, p) => s + (+p.acc.followers || 0), 0);
    const profUrl = (a) => !a?.handle ? null : a.platform === 'tiktok' ? `https://www.tiktok.com/@${encodeURIComponent(a.handle)}` : a.platform === 'youtube' ? `https://www.youtube.com/@${encodeURIComponent(a.handle)}` : `https://www.instagram.com/${encodeURIComponent(a.handle)}/`;
    const gender = (dm) => {
      const f = +dm?.gender?.female || 0, m = +dm?.gender?.male || 0; if (f + m <= 0) return '<p class="nodata">Cinsiyet verisi yok</p>';
      const fp = Math.round(f / (f + m) * 100);
      return `<div class="gbar" role="img" aria-label="Kadın %${fp}, Erkek %${100 - fp}"><span class="gf" style="width:${fp}%"></span><span class="gm" style="width:${100 - fp}%"></span></div><div class="glbl"><span>Kadın %${fp}</span><span>Erkek %${100 - fp}</span></div>`;
    };
    const AGES = [['u18', '<18'], ['18_24', '18-24'], ['25_34', '25-34'], ['35_44', '35-44'], ['45p', '45+']];
    const age = (dm) => {
      const v = AGES.map(([k]) => +dm?.age?.[k] || 0); const mx = Math.max(...v); if (mx <= 0) return '<p class="nodata">Yaş verisi yok</p>';
      return `<div class="ages" role="img" aria-label="Yaş dağılımı: ${AGES.map(([, l], i) => `${l} %${Math.round(v[i])}`).join(', ')}">${AGES.map(([, l], i) => `<div class="ag"><span class="agv">%${Math.round(v[i])}</span><span class="agb"><i style="height:${Math.max(4, v[i] / mx * 100)}%"></i></span><span class="agl">${l}</span></div>`).join('')}</div>`;
    };
    const card = (p) => {
      const url = profUrl(p.acc); const nm = esc(p.inf.name);
      const photo = okImg(p.inf.photo_url) ? `<img class="ph" src="${esc(p.inf.photo_url)}" alt="">` : `<span class="ph ini">${esc(p.inf.name.slice(0, 1))}</span>`;
      return `<article class="inf">
  <header>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="phl">${photo}</a>` : photo}<div class="who">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="nm">${nm}</a>` : `<span class="nm">${nm}</span>`}${p.acc.handle ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="hd">@${esc(p.acc.handle)} ↗</a>` : ''}${p.inf.categories ? `<span class="cat">${esc(String(p.inf.categories).split(',').slice(0, 3).join(' · '))}</span>` : ''}</div>
  ${mode === 'satir' ? `<div class="price"><b>${money(p.price)}</b><small>KDV hariç</small></div>` : ''}</header>
  <dl class="stats"><div><dt>Takipçi</dt><dd>${nf(p.acc.followers)}</dd></div><div><dt>Ort. Reels izlenme</dt><dd>${nf(p.acc.avg_views)}</dd></div><div><dt>Etkileşim oranı</dt><dd>${p.acc.er != null ? '%' + Number(p.acc.er).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '—'}</dd></div></dl>
  <div class="demo"><div><h4>Cinsiyet</h4>${gender(p.demo)}</div><div><h4>Yaş</h4>${age(p.demo)}</div></div>
  <p class="items">${Object.entries(p.items).map(([k, n]) => `<span>${n} ${esc(ITEMS[k] || k)}</span>`).join('')}</p>
</article>`;
    };
    const brandLogo = okImg(q.brand_logo) ? `<img class="blogo" src="${esc(q.brand_logo)}" alt="${esc(q.brand)}">` : '';
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · ${esc(q.brand)}</title><meta name="robots" content="noindex">
<style>
:root{--p:#db0175;--l:#fde8f3;--ink:#26101f;--m:#6f5a68;--line:#eadfe6}
*{box-sizing:border-box}html{background:#f7f2f5}body{margin:0;font:15px/1.5 Figtree,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);padding-top:58px}
a{color:inherit}.wrap{max-width:1080px;margin:0 auto;padding:22px 20px 40px}
.top{display:flex;align-items:center;gap:16px;background:#fff;border-radius:20px;padding:18px 22px;border:1px solid var(--line)}
.blogo{height:64px;max-width:180px;object-fit:contain}.bn{font-weight:700;font-size:18px}.grow{flex:1;min-width:0}.ilogo{height:34px}
.hero{margin:22px 4px 18px}.hero h1{font-size:34px;line-height:1.15;margin:0 0 8px;letter-spacing:-.01em}.meta{color:var(--m);display:flex;flex-wrap:wrap;gap:6px 18px}
.meta b{color:var(--ink)}.valid{background:var(--l);color:#9d0055;border-radius:99px;padding:2px 12px;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px}
.inf{background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:12px;break-inside:avoid}
.inf header{display:flex;gap:12px;align-items:flex-start}.phl{flex:none;text-decoration:none}.ph{width:58px;height:58px;border-radius:50%;object-fit:cover;flex:none;display:grid;place-items:center;background:var(--l);color:var(--p);font-weight:700;font-size:22px}
.who{flex:1;min-width:0;display:flex;flex-direction:column}.nm{font-weight:700;font-size:17px;text-decoration:none}.nm:hover{color:var(--p)}.hd{color:var(--p);text-decoration:none;font-size:14px}.cat{color:var(--m);font-size:13px}
.price{text-align:right}.price b{display:block;font-size:18px}.price small{color:var(--m);font-size:12px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0}.stats div{background:#faf6f8;border-radius:12px;padding:8px 10px}.stats dt{font-size:12px;color:var(--m)}.stats dd{margin:0;font-weight:700;font-size:16px}
.demo{display:grid;grid-template-columns:1fr;gap:12px}.demo h4{margin:0 0 6px;font-size:12px;color:var(--m);font-weight:600}
.gbar{display:flex;height:12px;border-radius:99px;overflow:hidden;background:#eee}.gf{background:var(--p)}.gm{background:#3b2a35}.glbl{display:flex;justify-content:space-between;font-size:12px;margin-top:4px}
.ages{display:flex;gap:6px;align-items:flex-end;height:78px}.ag{flex:1;display:flex;flex-direction:column;align-items:center;height:100%}.agv{font-size:10px;color:var(--m)}.agb{flex:1;width:100%;display:flex;align-items:flex-end}.agb i{display:block;width:100%;background:#f4a8cf;border-radius:4px 4px 0 0}.agl{font-size:11px;color:var(--m);white-space:nowrap}
.nodata{color:#a3909c;font-size:12px;margin:0}
.items{display:flex;flex-wrap:wrap;gap:6px;margin:0}.items span{background:var(--l);color:#9d0055;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:600}
.sum{margin:18px 0;background:var(--ink);color:#fff;border-radius:20px;padding:20px 24px;display:flex;flex-wrap:wrap;gap:12px 28px;align-items:center}
.sum .big{font-size:28px;font-weight:700}.sum small{display:block;color:#d9c3d1;font-size:13px}.sum .grow{min-width:220px}
.ex{background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px 14px;margin-top:12px}.ex span{margin-right:14px}
.terms{background:#fff;border:1px solid var(--line);border-radius:20px;padding:18px 22px}.terms h2{margin:0 0 8px;font-size:18px}.terms ul{margin:0;padding-left:20px}.terms li{margin:5px 0}
.foot{display:flex;align-items:center;gap:14px;justify-content:space-between;color:var(--m);margin-top:22px;font-size:14px}.foot img{height:26px}
@media (max-width:640px){.top{flex-wrap:wrap}.blogo{height:48px}.hero h1{font-size:26px}.grid{grid-template-columns:1fr}.demo{grid-template-columns:1fr}}
@media print{html{background:#fff}body{padding:0}.inf,.terms,.top{border-color:#ddd}.sum{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><div class="wrap">
<div class="top">${brandLogo}<div class="grow"><div class="bn">${esc(q.brand)}</div></div><img class="ilogo" src="/infy-logo.png" alt="Infy"></div>
<section class="hero"><h1>${esc(title)}</h1><div class="meta"><span>${people.length} içerik üreticisi${scope ? ' · ' + esc(scope) : ''}</span>${sumFollowers ? `<span>Toplam takipçi <b>${nf(sumFollowers)}</b></span>` : ''}<span class="valid">Son geçerlilik: ${esc(date(validUntil))}</span></div></section>
<div class="grid">${people.map(card).join('')}</div>
${extras.length ? `<div class="ex"><b>Ek kalemler:</b> ${extras.map((g) => `<span>${Object.entries(g.items).map(([k, n]) => `${n} ${esc(ITEMS[k] || k)}`).join(', ')}${mode === 'satir' ? ' — ' + money(g.price) : ''}</span>`).join('')}</div>` : ''}
<div class="sum"><div class="grow"><small>${mode === 'toplam' ? 'Toplu satış bütçesi' : 'Toplam'} (KDV hariç)</small><span class="big">${money(total)}</span></div><div><small>${people.length} içerik üreticisi</small>${esc(scope)}</div></div>
${terms.length ? `<section class="terms"><h2>Koşullar</h2><ul>${terms.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
<div class="foot"><span>${esc(AGENCY.email)} · ${esc(AGENCY.web)}</span><img src="/infy-logo.png" alt="Infy"></div>
</div></body></html>`;
    return { html, title: `${q.brand} – ${title}` };
  }

  ctx.shareKind?.('quote_web', {
    label: 'teklif linki', link: (id) => '#/quote/' + id, opts: cleanOpts, canva: false, // web sayfası; Canva kopyası açılmaz
    check: (u, ws, id, read) => { if (!read) need(u, 'quote.w'); owned('quotes', id, ws); },
    render,
  });
  R('GET', '/api/quotes/:id/web/defaults', ({ u, ws, p }) => { need(u, 'quote.w'); return { ...defaults(ws, p.id), modes: QW_MODES }; });
  R('POST', '/api/quotes/:id/web/preview', ({ u, ws, p, body }) => { need(u, 'quote.w'); owned('quotes', p.id, ws); return { html: render(ws, p.id, { ...cleanOpts(body), mode: body.mode }).html }; });
}
