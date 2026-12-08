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
const isDate = (v) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false; const t = new Date(v + 'T12:00:00Z'); return !isNaN(t) && t.toISOString().slice(0, 10) === v; };
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const trDay = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', weekday: 'long', timeZone: 'UTC' }).replace(/^(\d+ \S+) (\S+)$/, '$1 $2');
const fmtN = (n) => n == null ? '—' : Number(n).toLocaleString('tr-TR');

// Canva marka şablonuyla çekim planı: şablondaki veri alanları panel değerlerine eşlenir (ör. marka, logo, donem,
// cekim1_kullanici, cekim1_takipci, cekim1_tarih, cekim1_saat, cekim1_mekan, cekim1_foto). Şablonda kaç çekim satırı
// varsa çekimler o sayıda gruplanıp her grup için ayrı tasarım üretilir. Fiyat, alış ve iç not hiçbir alana girmez.
const SHOOT_GENERAL = {
  marka: ['marka', 'markaadi', 'brand'], logo: ['logo', 'markalogo', 'markalogosu', 'brandlogo'],
  donem: ['donem', 'tarihler', 'tarih', 'tariharaligi', 'period', 'cekimtarihleri'], baslik: ['baslik', 'title', 'planadi', 'kampanya'],
  cekim_sayisi: ['cekimsayisi', 'kisisayisi', 'influencersayisi'], eposta: ['eposta', 'email', 'mail', 'iletisim'], web: ['web', 'website', 'site'], ajans_adres: ['ajansadresi', 'ajansadres'],
};
const SHOOT_SLOT = {
  kullanici: ['kullaniciadi', 'kullanici', 'hesap', 'handle', 'username', 'instagram'], ad: ['ad', 'isim', 'name', 'adsoyad'],
  takipci: ['takipci', 'takipcisayisi', 'followers'], tarih: ['tarih', 'date', 'gun', 'cekimtarihi'], saat: ['saat', 'time', 'cekimsaati'],
  mekan: ['mekan', 'yer', 'konum', 'lokasyon', 'location', 'sube'], adres: ['adres', 'address'], platform: ['platform'],
  foto: ['foto', 'fotograf', 'gorsel', 'resim', 'photo', 'image', 'profil', 'pp'],
};
export const SHOOT_KEY_LABELS = {
  marka: 'Marka adı', logo: 'Marka logosu', donem: 'Tarih aralığı', baslik: 'Başlık (Marka Çekim Planı)', cekim_sayisi: 'Çekim sayısı', eposta: 'Ajans e-postası', web: 'Ajans web adresi', ajans_adres: 'Ajans adresi',
  kullanici: '@kullanıcı adı', ad: 'Influencer adı', takipci: 'Takipçi', tarih: 'Tarih (gün adıyla)', saat: 'Saat', mekan: 'Mekan', adres: 'Adres', platform: 'Platform', foto: 'Influencer fotoğrafı',
};
const nrm = (x) => String(x || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]/g, '');
const SLOT_PREFIX = /^(cekim|satir|row|influencer|inf|kisi|c)/;
export function suggestShootKey(field) {
  const n = nrm(field);
  const m = /^(?:cekim|satir|row|influencer|inf|kisi|c)?(\d{1,2})(.+)$/.exec(n) || /^(.+?)(\d{1,2})$/.exec(n);
  if (m) {
    const [num, rest] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1].replace(SLOT_PREFIX, '')];
    for (const [k, al] of Object.entries(SHOOT_SLOT)) if (al.includes(rest)) return `cekim${+num}.${k}`;
  }
  for (const [k, al] of Object.entries(SHOOT_GENERAL)) if (al.includes(n)) return k;
  return null;
}
const shootImgKey = (k) => k === 'logo' || String(k).endsWith('.foto');
export function shootAutoMapping(dataset) {
  return Object.fromEntries(Object.entries(dataset || {}).map(([f, def]) => {
    const k = suggestShootKey(f);
    return [f, k && (def.type === 'image') === shootImgKey(k) ? k : null];
  }));
}
const shootSlots = (mapping) => Math.max(0, ...Object.values(mapping || {}).filter(Boolean).map((k) => +(/^cekim(\d+)\./.exec(k)?.[1] || 0)));

export function registerShoots(ctx) {
  const { R, all, one, run, now, can, owned, audit, HttpErr, renderHtmlToPdf, CANVA } = ctx;
  const needW = (u) => { if (!(can(u, 'campaign.w') || can(u, 'deliv.w'))) throw new HttpErr(403, 'Bu işlem için yetkiniz yok'); };

  const SELECT = `SELECT s.*, i.name influencer, i.photo_url influencer_photo, b.name brand, b.logo_url brand_logo, c.name campaign, us.name assignee,
      (SELECT a.handle FROM accounts a WHERE a.influencer_id=s.influencer_id ORDER BY (a.platform='instagram') DESC, a.followers DESC LIMIT 1) handle,
      (SELECT a.platform FROM accounts a WHERE a.influencer_id=s.influencer_id ORDER BY (a.platform='instagram') DESC, a.followers DESC LIMIT 1) platform,
      (SELECT a.followers FROM accounts a WHERE a.influencer_id=s.influencer_id ORDER BY (a.platform='instagram') DESC, a.followers DESC LIMIT 1) followers,
      (SELECT COUNT(*) FROM posts po WHERE po.ws=s.ws AND po.shoot_id=s.id AND po.status<>'iptal') post_count
    FROM shoots s LEFT JOIN influencers i ON i.id=s.influencer_id LEFT JOIN brands b ON b.id=s.brand_id LEFT JOIN campaigns c ON c.id=s.campaign_id LEFT JOIN users us ON us.id=s.assignee_id`;
  function query(ws, q = {}) {
    const where = ['s.ws=?']; const args = [ws];
    if (isDate(q.from)) { where.push('s.date>=?'); args.push(q.from); }
    if (isDate(q.to)) { where.push('s.date<=?'); args.push(q.to); }
    for (const [k, col] of [['brand_id', 's.brand_id'], ['campaign_id', 's.campaign_id'], ['influencer_id', 's.influencer_id'], ['assignee_id', 's.assignee_id']]) if (q[k]) { where.push(col + '=?'); args.push(+q[k]); }
    if (q.status && STATUS[q.status]) { where.push('s.status=?'); args.push(q.status); }
    if (q.active) where.push("s.status NOT IN ('iptal')");
    // tarihi henüz belirlenmemiş çekimler ayrı listelenir; takvim/plan/sunum yalnızca tarihli çekimleri alır
    where.push(q.undated ? 's.date IS NULL' : 's.date IS NOT NULL');
    return all(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY s.date, COALESCE(s.start_time,'99:99'), s.id LIMIT 2000`, ...args);
  }
  ctx.upcomingShoots = (ws, from, to) => query(ws, { from, to, active: 1 });
  // Çekim silinince ondan açılmış ve henüz paylaşılmamış paylaşımlar silinir; paylaşılmış olanlar kalır (bağ koparılır)
  ctx.dropShootPosts = (ws, shootId) => {
    const n = Number(run(`DELETE FROM posts WHERE ws=? AND shoot_id=? AND status<>'paylasildi'`, ws, shootId).changes);
    run('UPDATE posts SET shoot_id=NULL WHERE ws=? AND shoot_id=?', ws, shootId); return n;
  };

  function clean(ws, b, cur = {}) {
    const v = (k) => (b[k] !== undefined ? b[k] : cur[k]);
    const rawDate = v('date'); const date = rawDate ? String(rawDate) : null; if (date && !isDate(date)) throw new HttpErr(400, 'Çekim tarihi YYYY-AA-GG biçiminde olmalı');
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

  R('GET', '/api/shoots', ({ ws, query: q }) => ({ rows: query(ws, q), undated: q.undated ? undefined : query(ws, { ...q, from: null, to: null, undated: 1 }), statuses: STATUS }));
  R('GET', '/api/team', ({ ws }) => all('SELECT id, name FROM users WHERE COALESCE(disabled,0)=0 ORDER BY name'));
  const insertShoot = (u, ws, d) => run(`INSERT INTO shoots(ws,${COLS.join(',')},created_by,created_at,updated_at) VALUES(?,${COLS.map(() => '?').join(',')},?,?,?)`, ws, ...COLS.map((k) => d[k]), u.id, now(), now()).lastInsertRowid;
  const addDays = (iso, n) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  // Çekimden paylaşım takvimine: aynı influencer + marka/kampanya, paylaşım tarihi = verilen tarih ya da çekim + N gün
  function postDraft(ws, d, p = {}) {
    if (!ctx.validatePost) throw new HttpErr(500, 'Paylaşım takvimi hazır değil');
    if (!d.date) return null; // çekim tarihi yoksa paylaşım, tarih girilince açılır
    const off = Number.isFinite(+p.offset_days) ? Math.max(0, Math.min(90, Math.round(+p.offset_days))) : 3;
    const date = isDate(p.date) ? p.date : addDays(d.date, off);
    if (date < d.date) throw new HttpErr(400, 'Paylaşım tarihi çekim tarihinden önce olamaz');
    return ctx.validatePost(ws, { date, time: p.time || null, influencer_id: d.influencer_id, brand_id: d.brand_id, campaign_id: d.campaign_id, content_type: p.content_type || 'reels', platform: p.platform, assignee_id: d.assignee_id, status: 'planlandi', title: d.influencer_id ? '' : d.title });
  }
  R('POST', '/api/shoots', ({ u, ws, body }) => {
    needW(u); const d = clean(ws, body);
    const pd = body?.post ? postDraft(ws, d, body.post) : null; // önce doğrula, sonra yaz
    const id = insertShoot(u, ws, d);
    const post_id = pd ? ctx.insertPost(u, ws, { ...pd, shoot_id: id }) : null;
    audit(u, ws, 'oluştur', 'çekim', id, { date: d.date, influencer_id: d.influencer_id, campaign_id: d.campaign_id, post: pd?.date });
    return { id, post_id, post_pending: !!(body?.post && !d.date) };
  });
  // Toplu çekim planı: satır satır influencer + tarih + saat; ortak marka/kampanya/mekan/sorumlu. İsteğe bağlı paylaşım takvimine de ekler.
  R('POST', '/api/shoots/bulk', ({ u, ws, body }) => {
    needW(u);
    const items = Array.isArray(body?.items) ? body.items : [];
    if (!items.length) throw new HttpErr(400, 'En az bir influencer seçin');
    if (items.length > 200) throw new HttpErr(400, 'Tek seferde en fazla 200 çekim planlanabilir');
    const common = ['brand_id', 'campaign_id', 'assignee_id', 'status', 'location', 'address', 'maps_url', 'contact', 'notes', 'start_time', 'end_time'];
    const P = body.posts && body.posts.enabled !== false ? body.posts : null;
    const rows = items.map((it, i) => {
      try {
        const b = { ...Object.fromEntries(common.map((k) => [k, body[k]])), ...Object.fromEntries(Object.entries(it || {}).filter(([, v]) => v !== '' && v != null)) };
        const d = clean(ws, b);
        const pd = P && it?.post !== false ? postDraft(ws, d, { ...P, date: it?.post_date, time: it?.post_time }) : null;
        return { d, pd };
      } catch (e) { throw new HttpErr(e.status || 400, `${i + 1}. satır: ${e.message}`); }
    });
    const ids = []; const postIds = [];
    for (const r of rows) { const id = insertShoot(u, ws, r.d); ids.push(id); if (r.pd) postIds.push(ctx.insertPost(u, ws, { ...r.pd, shoot_id: id })); }
    const undated = rows.filter((r) => !r.d.date).length;
    audit(u, ws, 'toplu planla', 'çekim', null, { count: ids.length, undated, posts: postIds.length, brand_id: rows[0].d.brand_id, campaign_id: rows[0].d.campaign_id });
    return { ok: true, created: ids.length, ids, posts: postIds.length, undated };
  });
  R('PUT', '/api/shoots/:id', ({ u, ws, p, body }) => {
    needW(u); const cur = owned('shoots', p.id, ws); const d = clean(ws, body, cur);
    run(`UPDATE shoots SET ${COLS.map((k) => k + '=?').join(',')}, updated_at=? WHERE id=?`, ...COLS.map((k) => d[k]), now(), cur.id);
    // Bağlı paylaşımlar (çekimden otomatik açılanlar): çekim kayınca aynı gün sayısı kadar kayar, iptal olunca iptal olur. Paylaşılmış olanlara dokunulmaz.
    let posts_moved = 0, posts_cancelled = 0, post_id = null;
    if (d.date && cur.date && d.date !== cur.date) {
      const delta = Math.round((Date.parse(d.date + 'T12:00:00Z') - Date.parse(cur.date + 'T12:00:00Z')) / 864e5);
      posts_moved = Number(run(`UPDATE posts SET date=date(date, ?), updated_at=? WHERE ws=? AND shoot_id=? AND status NOT IN ('paylasildi','iptal')`, `${delta >= 0 ? '+' : ''}${delta} days`, now(), ws, cur.id).changes);
    }
    // tarih sonradan girildiyse (ya da düzenlemede istendiyse) ve bağlı paylaşım yoksa paylaşım takvimine eklenir
    if (body?.post && d.date && d.status !== 'iptal' && !one(`SELECT id FROM posts WHERE ws=? AND shoot_id=? AND status<>'iptal'`, ws, cur.id)) { const pd = postDraft(ws, d, body.post); if (pd) post_id = ctx.insertPost(u, ws, { ...pd, shoot_id: cur.id }); }
    if (d.status === 'iptal' && cur.status !== 'iptal') posts_cancelled = Number(run(`UPDATE posts SET status='iptal', updated_at=? WHERE ws=? AND shoot_id=? AND status NOT IN ('paylasildi','iptal')`, now(), ws, cur.id).changes);
    if (d.date !== cur.date || d.start_time !== cur.start_time || d.status !== cur.status) audit(u, ws, 'güncelle', 'çekim', cur.id, { date: d.date !== cur.date ? { from: cur.date, to: d.date } : undefined, status: d.status !== cur.status ? { from: cur.status, to: d.status } : undefined, posts_moved, posts_cancelled });
    return { ok: true, posts_moved, posts_cancelled, post_id };
  });
  R('DELETE', '/api/shoots/:id', ({ u, ws, p }) => {
    needW(u); const cur = owned('shoots', p.id, ws);
    const posts_removed = ctx.dropShootPosts(ws, cur.id);
    run('DELETE FROM shoots WHERE id=?', cur.id); audit(u, ws, 'sil', 'çekim', cur.id, { date: cur.date, posts_removed });
    return { ok: true, posts_removed };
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
    run(`INSERT INTO canva_designs(ws,campaign_id,status,design_id,title,edit_url,view_url,part,parts,source,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ws, body.campaign_id ? +body.campaign_id : null, 'success', des.id, des.title || title, des.edit_url, des.view_url, 1, 1, 'cekim', u.id, now(), now());
    audit(u, ws, 'çekim planını canva’ya aktar', 'çekim', null, { rows, design: des.id });
    return { ok: true, ...des };
  });

  // ---- Canva marka şablonuyla çekim planı (Autofill) ----
  const tplRow = (ws) => one("SELECT * FROM canva_autofill_templates WHERE ws=? AND purpose='cekim'", ws);
  R('GET', '/api/shoots/canva/template', ({ ws }) => {
    const t = tplRow(ws); const map = t ? JSON.parse(t.mapping || '{}') : null;
    return { connected: !!CANVA?.canvaConnected?.(ws), template: t ? { id: t.brand_template_id, title: t.template_title, mapped: Object.values(map).filter(Boolean).length, slots: shootSlots(map) } : null };
  });
  R('GET', '/api/shoots/canva/templates/:id/dataset', async ({ ws, p }) => {
    const d = await CANVA.canvaApi(ws, `/v1/brand-templates/${encodeURIComponent(p.id)}/dataset`);
    const dataset = d.dataset || {};
    if (!Object.keys(dataset).length) throw new HttpErr(400, 'Bu şablonda doldurulabilir veri alanı yok. Canva’da şablondaki metin ve görselleri veri alanı olarak işaretleyin (ör. marka, logo, cekim1_kullanici, cekim1_tarih, cekim1_saat).');
    const t = tplRow(ws);
    const mapping = t?.brand_template_id === p.id ? JSON.parse(t.mapping || '{}') : shootAutoMapping(dataset);
    return { dataset, mapping, suggested: shootAutoMapping(dataset), labels: SHOOT_KEY_LABELS, general_keys: Object.keys(SHOOT_GENERAL), slot_keys: Object.keys(SHOOT_SLOT) };
  });
  R('PUT', '/api/shoots/canva/template', ({ u, ws, body }) => {
    needW(u);
    if (!body?.brand_template_id) throw new HttpErr(400, 'Şablon seçin');
    const valid = (k) => !k || Object.keys(SHOOT_GENERAL).includes(k) || (/^cekim([1-9]|1\d|2\d|30)\.(\w+)$/.test(k) && Object.keys(SHOOT_SLOT).includes(k.split('.')[1]));
    const mapping = body.mapping || {};
    for (const [f, k] of Object.entries(mapping)) if (!valid(k)) throw new HttpErr(400, `Geçersiz eşleme: ${f} → ${k}`);
    if (!Object.values(mapping).some(Boolean)) throw new HttpErr(400, 'En az bir alanı panel verisiyle eşleyin');
    run(`INSERT INTO canva_autofill_templates(ws,purpose,brand_template_id,template_title,mapping,updated_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(ws,purpose) DO UPDATE SET brand_template_id=excluded.brand_template_id, template_title=excluded.template_title, mapping=excluded.mapping, updated_at=excluded.updated_at`,
      ws, 'cekim', String(body.brand_template_id), String(body.template_title || '').slice(0, 200), JSON.stringify(Object.fromEntries(Object.entries(mapping).map(([f, k]) => [f, k || null]))), now());
    audit(u, ws, 'çekim planı canva şablonu ayarla', 'ayarlar', null, { template: body.brand_template_id, slots: shootSlots(mapping) });
    return { ok: true, slots: shootSlots(mapping) };
  });
  R('POST', '/api/shoots/plan/canva-template', async ({ u, ws, body }) => {
    needW(u);
    if (!CANVA?.canvaConnected?.(ws)) throw new HttpErr(400, 'Canva bağlı değil. Ayarlar › Entegrasyonlar’dan Canva’ya bağlanın.');
    const t = tplRow(ws); if (!t) throw new HttpErr(400, 'Önce çekim planı için bir Canva marka şablonu seçip alanları eşleyin.');
    const mapping = JSON.parse(t.mapping || '{}');
    const rows = planRows(ws, body);
    const brand = body.brand_id ? one('SELECT name, logo_url FROM brands WHERE id=? AND ws=?', +body.brand_id, ws) : one('SELECT b.name, b.logo_url FROM campaigns c JOIN brands b ON b.id=c.brand_id WHERE c.id=? AND c.ws=?', +body.campaign_id, ws);
    const dates = rows.map((r) => r.date).sort();
    const from = isDate(body.from) && body.from > dates[0] ? body.from : dates[0]; const to = isDate(body.to) && body.to < dates.at(-1) ? body.to : dates.at(-1);
    const general = {
      marka: brand?.name || '—', baslik: `${brand?.name || ''} Çekim Planı`.trim(), donem: from === to ? trDay(from) : `${trDay(from)} – ${trDay(to)}`,
      cekim_sayisi: String(rows.length), eposta: AGENCY.email, web: AGENCY.web, ajans_adres: AGENCY.address,
    };
    const PLAT = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };
    const vals = (r) => ({
      kullanici: r.handle ? '@' + r.handle : r.influencer || r.title || '—', ad: r.influencer || r.title || '—', takipci: fmtN(r.followers), tarih: trDay(r.date),
      saat: r.start_time ? r.start_time + (r.end_time ? '–' + r.end_time : '') : '—', mekan: r.location || '—', adres: r.address || '—', platform: PLAT[r.platform] || r.platform || '—',
    });
    const slots = shootSlots(mapping);
    const groups = slots ? Array.from({ length: Math.ceil(rows.length / slots) }, (_, g) => rows.slice(g * slots, g * slots + slots)) : [rows];
    const out = [];
    for (let g = 0; g < groups.length; g++) {
      const data = {};
      for (const [field, key] of Object.entries(mapping)) {
        if (!key) continue;
        if (key === 'logo') { // marka logosu yoksa şablondaki örnek logo kalmasın diye Infy logosu konur
          const app = (process.env.APP_URL || '').replace(/\/$/, ''); const src = brand?.logo_url || (/^https:\/\//.test(app) ? `${app}/infy-logo.png` : null);
          const aid = src ? await CANVA.canvaImageAsset(ws, src, `${brand?.name || 'marka'} logo`) : null; if (aid) data[field] = { type: 'image', asset_id: aid }; continue; }
        const m = /^cekim(\d+)\.(\w+)$/.exec(key);
        if (!m) { data[field] = { type: 'text', text: String(general[key] ?? '—') }; continue; }
        const r = groups[g][+m[1] - 1];
        if (m[2] === 'foto') { const aid = r?.influencer_photo ? await CANVA.canvaImageAsset(ws, r.influencer_photo, r.influencer || 'influencer') : null; if (aid) data[field] = { type: 'image', asset_id: aid }; continue; }
        data[field] = { type: 'text', text: r ? String(vals(r)[m[2]] ?? '—') : ' ' };
      }
      const title = `${general.baslik}${groups.length > 1 ? ` (${g + 1}/${groups.length})` : ''}`.slice(0, 255);
      const d = await CANVA.canvaApi(ws, '/v1/autofills', { method: 'POST', json: { brand_template_id: t.brand_template_id, title, data } });
      let job = d.job || {};
      if (job.status === 'in_progress') job = await CANVA.canvaPoll(ws, `/v1/autofills/${encodeURIComponent(job.id)}`);
      const des = job.result?.design || {};
      const id = run(`INSERT INTO canva_designs(ws,campaign_id,brand_template_id,job_id,status,design_id,title,edit_url,view_url,part,parts,error,source,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ws, body.campaign_id ? +body.campaign_id : null, t.brand_template_id, job.id || null, job.status || 'failed', des.id || null, des.title || title, des.urls?.edit_url || null, des.urls?.view_url || null,
        g + 1, groups.length, job.error ? `${job.error.code}: ${job.error.message}` : null, 'cekim', u.id, now(), now()).lastInsertRowid;
      out.push({ id, status: job.status || 'failed', title: des.title || title, edit_url: des.urls?.edit_url || null, error: job.error?.message || null });
    }
    audit(u, ws, 'çekim planı canva şablonundan oluştur', 'çekim', null, { rows: rows.length, designs: out.length, brand_id: body.brand_id || null, campaign_id: body.campaign_id || null });
    return { designs: out, rows: rows.length };
  });
  R('GET', '/api/shoots/canva/designs', async ({ ws }) => {
    const q = () => all("SELECT d.id, d.status, d.title, d.edit_url, d.view_url, d.part, d.parts, d.error, d.created_at, d.job_id, us.name created_by_name FROM canva_designs d LEFT JOIN users us ON us.id=d.created_by WHERE d.ws=? AND d.source='cekim' ORDER BY d.id DESC LIMIT 20", ws);
    let rows = q();
    if (rows.some((r) => r.status === 'in_progress' && r.job_id) && CANVA?.canvaConnected?.(ws)) { await CANVA.canvaRefreshPending(ws, rows); rows = q(); }
    return rows.map(({ job_id, ...r }) => r);
  });
}
