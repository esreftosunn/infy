// Infy Ajans Paneli — Çekim takvimi
// Kim (influencer + ekipten sorumlu), hangi gün, saat kaçta, nerede çekim yapacak; Infy "Çekim Planı" sunumu (16:9 PDF)
// ve isteğe bağlı olarak bu sunumun Canva'ya düzenlenebilir tasarım olarak aktarılması.
// Kural: sunuma/Canva'ya fiyat, alış, marj veya iç not girmez.

const STATUS = { planlandi: 'Planlandı', onaylandi: 'Onaylandı', cekildi: 'Çekildi', ertelendi: 'Ertelendi', iptal: 'İptal' };
const AGENCY = {
  email: process.env.AGENCY_EMAIL || 'esref@infy.com.tr',
  address: process.env.AGENCY_ADDRESS || 'Zühtüpaşa Mah. Şefikbey Sok. Archerson Köşkü No:3 Kadıköy / İstanbul',
  web: process.env.AGENCY_WEB || 'www.infy.com.tr',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const trDay = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', weekday: 'long', timeZone: 'UTC' }).replace(/^(\d+ \S+) (\S+)$/, '$1 $2');
const fmtN = (n) => n == null ? '—' : Number(n).toLocaleString('tr-TR');

export function registerShoots(ctx) {
  const { R, all, one, run, now, can, owned, audit, HttpErr, renderHtmlToPdf, CANVA } = ctx;
  const needW = (u) => { if (!(can(u, 'campaign.w') || can(u, 'deliv.w'))) throw new HttpErr(403, 'Bu işlem için yetkiniz yok'); };

  const SELECT = `SELECT s.*, i.name influencer, b.name brand, b.logo_url brand_logo, c.name campaign, us.name assignee,
      (SELECT a.handle FROM accounts a WHERE a.influencer_id=s.influencer_id ORDER BY (a.platform='instagram') DESC, a.followers DESC LIMIT 1) handle,
      (SELECT a.platform FROM accounts a WHERE a.influencer_id=s.influencer_id ORDER BY (a.platform='instagram') DESC, a.followers DESC LIMIT 1) platform,
      (SELECT a.followers FROM accounts a WHERE a.influencer_id=s.influencer_id ORDER BY (a.platform='instagram') DESC, a.followers DESC LIMIT 1) followers
    FROM shoots s LEFT JOIN influencers i ON i.id=s.influencer_id LEFT JOIN brands b ON b.id=s.brand_id LEFT JOIN campaigns c ON c.id=s.campaign_id LEFT JOIN users us ON us.id=s.assignee_id`;
  function query(ws, q = {}) {
    const where = ['s.ws=?']; const args = [ws];
    if (isDate(q.from)) { where.push('s.date>=?'); args.push(q.from); }
    if (isDate(q.to)) { where.push('s.date<=?'); args.push(q.to); }
    for (const [k, col] of [['brand_id', 's.brand_id'], ['campaign_id', 's.campaign_id'], ['influencer_id', 's.influencer_id'], ['assignee_id', 's.assignee_id']]) if (q[k]) { where.push(col + '=?'); args.push(+q[k]); }
    if (q.status && STATUS[q.status]) { where.push('s.status=?'); args.push(q.status); }
    if (q.active) where.push("s.status NOT IN ('iptal')");
    return all(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY s.date, COALESCE(s.start_time,'99:99'), s.id LIMIT 2000`, ...args);
  }
  ctx.upcomingShoots = (ws, from, to) => query(ws, { from, to, active: 1 });

  function clean(ws, b, cur = {}) {
    const v = (k) => (b[k] !== undefined ? b[k] : cur[k]);
    const date = v('date'); if (!isDate(date)) throw new HttpErr(400, 'Çekim tarihi gerekli');
    const start = v('start_time') || null; const end = v('end_time') || null;
    if (start && !isTime(start)) throw new HttpErr(400, 'Başlangıç saati SS:DD biçiminde olmalı');
    if (end && !isTime(end)) throw new HttpErr(400, 'Bitiş saati SS:DD biçiminde olmalı');
    if (start && end && end < start) throw new HttpErr(400, 'Bitiş saati başlangıçtan önce olamaz');
    const ref = (k, table) => { const id = v(k) ? +v(k) : null; if (id) owned(table, id, ws); return id; };
    const influencer_id = ref('influencer_id', 'influencers');
    const campaign_id = ref('campaign_id', 'campaigns');
    let brand_id = ref('brand_id', 'brands');
    if (!brand_id && campaign_id) brand_id = one('SELECT brand_id FROM campaigns WHERE id=?', campaign_id)?.brand_id || null;
    const assignee_id = v('assignee_id') ? +v('assignee_id') : null;
    if (assignee_id && !one('SELECT id FROM users WHERE id=?', assignee_id)) throw new HttpErr(400, 'Sorumlu kişi bulunamadı');
    const t = (k, n) => String(v(k) ?? '').trim().slice(0, n);
    const status = STATUS[v('status')] ? v('status') : 'planlandi';
    if (!influencer_id && !t('title', 160)) throw new HttpErr(400, 'Influencer seçin ya da çekime bir başlık yazın');
    const maps = t('maps_url', 500); if (maps && !/^https:\/\//i.test(maps)) throw new HttpErr(400, 'Harita bağlantısı https:// ile başlamalı');
    return { date, start_time: start, end_time: end, influencer_id, campaign_id, brand_id, assignee_id, status, title: t('title', 160), location: t('location', 200), address: t('address', 400), maps_url: maps, contact: t('contact', 200), notes: t('notes', 2000) };
  }
  const COLS = ['date', 'start_time', 'end_time', 'influencer_id', 'campaign_id', 'brand_id', 'assignee_id', 'status', 'title', 'location', 'address', 'maps_url', 'contact', 'notes'];

  R('GET', '/api/shoots', ({ ws, query: q }) => ({ rows: query(ws, q), statuses: STATUS }));
  R('GET', '/api/team', ({ ws }) => all('SELECT id, name FROM users WHERE COALESCE(disabled,0)=0 ORDER BY name'));
  R('POST', '/api/shoots', ({ u, ws, body }) => {
    needW(u); const d = clean(ws, body);
    const id = run(`INSERT INTO shoots(ws,${COLS.join(',')},created_by,created_at,updated_at) VALUES(?,${COLS.map(() => '?').join(',')},?,?,?)`, ws, ...COLS.map((k) => d[k]), u.id, now(), now()).lastInsertRowid;
    audit(u, ws, 'oluştur', 'çekim', id, { date: d.date, influencer_id: d.influencer_id, campaign_id: d.campaign_id });
    return { id };
  });
  R('PUT', '/api/shoots/:id', ({ u, ws, p, body }) => {
    needW(u); const cur = owned('shoots', p.id, ws); const d = clean(ws, body, cur);
    run(`UPDATE shoots SET ${COLS.map((k) => k + '=?').join(',')}, updated_at=? WHERE id=?`, ...COLS.map((k) => d[k]), now(), cur.id);
    if (d.date !== cur.date || d.start_time !== cur.start_time || d.status !== cur.status) audit(u, ws, 'güncelle', 'çekim', cur.id, { date: d.date !== cur.date ? { from: cur.date, to: d.date } : undefined, status: d.status !== cur.status ? { from: cur.status, to: d.status } : undefined });
    return { ok: true };
  });
  R('DELETE', '/api/shoots/:id', ({ u, ws, p }) => {
    needW(u); const cur = owned('shoots', p.id, ws);
    run('DELETE FROM shoots WHERE id=?', cur.id); audit(u, ws, 'sil', 'çekim', cur.id, { date: cur.date });
    return { ok: true };
  });

  // ---- Infy "Çekim Planı" sunumu (Canva'daki şablonla aynı düzen: kapak, ara sayfa, tablo, teşekkürler) ----
  function planRows(ws, q) {
    if (!q.brand_id && !q.campaign_id) throw new HttpErr(400, 'Çekim planı için marka ya da kampanya seçin');
    const rows = query(ws, { ...q, active: 1 });
    if (!rows.length) throw new HttpErr(400, 'Seçilen marka/kampanya ve tarihlerde çekim yok');
    return rows;
  }
  function planHtml(ws, q) {
    const rows = planRows(ws, q);
    const brand = q.brand_id ? one('SELECT name, logo_url FROM brands WHERE id=? AND ws=?', +q.brand_id, ws) : one('SELECT b.name, b.logo_url FROM campaigns c JOIN brands b ON b.id=c.brand_id WHERE c.id=? AND c.ws=?', +q.campaign_id, ws);
    const showLoc = new Set(rows.map((r) => r.location || '')).size > 1;
    const perPage = 7;
    const pages = Array.from({ length: Math.ceil(rows.length / perPage) }, (_, i) => rows.slice(i * perPage, i * perPage + perPage));
    const logo = brand?.logo_url && (/^\/uploads\//.test(brand.logo_url) || /^https:\/\//.test(brand.logo_url)) ? `<img class="blogo" src="${esc(brand.logo_url)}" alt="">` : `<div class="bname">${esc(brand?.name || '')}</div>`;
    const handleCell = (r) => {
      if (!r.handle) return esc(r.influencer || r.title || '—');
      const base = r.platform === 'tiktok' ? 'https://www.tiktok.com/@' : r.platform === 'youtube' ? 'https://www.youtube.com/@' : 'https://www.instagram.com/';
      return `<a href="${esc(base + encodeURIComponent(r.handle) + (r.platform === 'instagram' || !r.platform ? '/' : ''))}">${esc(r.handle)}</a>`;
    };
    const time = (r) => r.start_time ? esc(r.start_time + (r.end_time ? '–' + r.end_time : '')) : '—';
    const title = `${brand?.name || ''} Çekim Planı`;
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title)}</title>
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
.cover .right{position:absolute;left:640px;right:60px;top:0;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px}
.blogo{max-width:420px;max-height:230px;object-fit:contain}
.bname{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:72px;text-align:center;line-height:1.05}
.tag{background:#db0175;color:#fff;font-size:64px;padding:6px 22px 10px;line-height:1}
.period{font-size:26px;color:#5b4a56;font-weight:600}
.corner{position:absolute;right:-60px;top:-60px;width:180px;height:180px;background:#db0175;transform:rotate(45deg)}
.divider{display:flex;align-items:center;justify-content:center;background:#f7f7f7}
.divider img{position:absolute;width:880px;opacity:.55;left:50%;top:50%;transform:translate(-50%,-50%)}
.divider h1{position:relative;color:#db0175;font-size:104px;margin:0}
.ring{position:absolute;right:-70px;top:-70px;width:240px;height:240px;border:34px solid #db0175;border-radius:50%}
.table{background:#fff;padding:120px 90px 80px}
table{width:100%;border-collapse:collapse;font-size:25px}
th{background:#db0175;color:#fff;font-weight:700;letter-spacing:.06em;font-size:21px;padding:18px 16px;border:2px solid #26101f;text-transform:uppercase}
td{padding:15px 16px;border:2px solid #26101f;text-align:center;font-weight:600}
td a{color:#26101f;text-decoration:underline;text-underline-offset:4px}
.foot{position:absolute;left:90px;bottom:34px;font-size:20px;color:#db0175}
.foot2{position:absolute;right:70px;bottom:26px;height:46px}
.thanks{background:#db0175;color:#fff}
.thanks img{position:absolute;right:90px;top:70px;width:190px}
.thanks h1{position:absolute;left:90px;bottom:200px;font-size:120px;margin:0;color:#fff}
.thanks p{position:absolute;left:90px;font-size:22px;margin:0}
</style></head><body>
<section class="pg cover"><div class="corner"></div><div class="blob"><img src="/infy-logo-white.png" alt=""></div>
<div class="right">${logo}<div class="tag disp">ÇEKİM PLANI</div>${q.from || q.to ? `<div class="period">${esc([q.from && trDay(q.from), q.to && trDay(q.to)].filter(Boolean).join(' – '))}</div>` : ''}</div></section>
<section class="pg divider"><div class="ring"></div><img src="/infy-logo-yellow.png" alt=""><h1 class="disp">ÇEKİM TARİHLERİ</h1></section>
${pages.map((pg) => `<section class="pg table"><table><tr><th>Takipçi sayısı</th><th>Kullanıcı adı</th><th>Tarih</th><th>Saat</th>${showLoc ? '<th>Mekan</th>' : ''}</tr>
${pg.map((r) => `<tr><td>${fmtN(r.followers)}</td><td>${handleCell(r)}</td><td>${esc(trDay(r.date))}</td><td>${time(r)}</td>${showLoc ? `<td>${esc(r.location || '—')}</td>` : ''}</tr>`).join('')}</table>
<div class="foot">${esc(AGENCY.web)}</div><img class="foot2" src="/infy-logo.png" alt=""></section>`).join('')}
<section class="pg thanks"><img src="/infy-logo-white.png" alt=""><h1 class="disp">Teşekkürler!</h1><p style="bottom:140px">${esc(AGENCY.email)}</p><p style="bottom:90px">${esc(AGENCY.address)}</p></section>
</body></html>`;
    return { html, title, rows: rows.length };
  }
  R('GET', '/api/shoots/plan', ({ ws, query: q }) => ({ __html: planHtml(ws, q).html }));
  R('GET', '/api/shoots/plan/pdf', async ({ u, ws, query: q }) => {
    const { html, title, rows } = planHtml(ws, q);
    const pdf = await renderHtmlToPdf(html);
    audit(u, ws, 'çekim planı pdf indir', 'çekim', null, { rows, brand_id: q.brand_id || null, campaign_id: q.campaign_id || null });
    return { __pdf: pdf, filename: `${title.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_ -]+/g, '').trim().replace(/\s+/g, '_') || 'Cekim_Plani'}.pdf` };
  });
  R('POST', '/api/shoots/plan/canva', async ({ u, ws, body }) => {
    needW(u);
    if (!CANVA?.canvaConnected?.(ws)) throw new HttpErr(400, 'Canva bağlı değil. Ayarlar › Entegrasyonlar’dan Canva’ya bağlanınca çekim planı Canva’da düzenlenebilir tasarım olarak açılır. Şimdilik PDF’i indirip Canva’ya sürükleyebilirsiniz.');
    const { html, title, rows } = planHtml(ws, body);
    const pdf = await renderHtmlToPdf(html);
    const des = await CANVA.canvaImport(ws, pdf, title);
    run(`INSERT INTO canva_designs(ws,campaign_id,status,design_id,title,edit_url,view_url,part,parts,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      ws, body.campaign_id ? +body.campaign_id : null, 'success', des.id, des.title || title, des.edit_url, des.view_url, 1, 1, u.id, now(), now());
    audit(u, ws, 'çekim planını canva’ya aktar', 'çekim', null, { rows, design: des.id });
    return { ok: true, ...des };
  });
}
