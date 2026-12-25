// Bölüm bazında Excel / CSV indir-yükle: Influencer havuzu, Çekim planları, Raporlar, Teklifler, Finans.
// Dışa aktarma doğrudan sorgulardan; içe aktarma mevcut kayıt uçlarını içeriden çağırır (aynı doğrulama + yetki):
//   çekim → POST /api/shoots/bulk, rapor → POST /api/reports (taslak, veri çekmeden), teklif → POST /api/quotes/compose, finans → POST /api/finance.
// Alış (buy_price / unit_cost / influencer ödemesi) yalnızca inf.cost rolüne yazılır ve okunur.
import { tableFile, mapTable, hNorm } from './tabular.js';

const KIND_TR = { invoice: 'Fatura', collection: 'Tahsilat', cost: 'Maliyet', payment: 'Ödeme', refund: 'İade', overhead: 'Genel gider' };
const SHOOT_ST = { planlandi: 'Planlandı', onaylandi: 'Onaylandı', cekildi: 'Çekildi', ertelendi: 'Ertelendi', iptal: 'İptal' };
const Q_ST = (s) => (s === 'onaylandı' ? 'Onaylandı' : s === 'reddedildi' ? 'Reddedildi' : 'Bekliyor');
const PM_TR = { fatura: 'Fatura', tevkifatli: 'Tevkifatlı', istisna: 'İstisna', gider_pusulasi: 'Gider pusulası', elden: 'Elden' };

// Excel tarih/saat hücreleri: seri sayı, 2026-12-01, 01.12.2026, 1/12/2026
export function cellDate(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const s = String(v).trim(); let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (/^\d{5}$/.test(s)) return cellDate(+s);
  return 'HATA:' + s;
}
export function cellTime(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && v >= 0 && v < 1) { const mins = Math.round(v * 1440); return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`; }
  const m = /^(\d{1,2})[:.](\d{2})/.exec(String(v).trim()); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : 'HATA:' + v;
}
const numCell = (v) => { if (v == null || v === '') return null; if (typeof v === 'number') return v; const s = String(v).replace(/[^\d,.-]/g, ''); if (!s) return null; const t = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s.replace(/,/g, ''); const n = Number(t); return Number.isFinite(n) ? n : null; };

export function registerDataIO(ctx) {
  const { R, all, one, need, can, audit, HttpErr, callRoute, parseXlsxSheets, parseCsv, ITEM_TR, today } = ctx;
  const handleOf = (s) => String(s || '').trim().replace(/^https?:\/\/(www\.)?(instagram|tiktok)\.com\/@?/i, '').replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase();
  // Ad/kullanıcı adıyla bul (çalışma alanında)
  const brandBy = (ws, name) => { const k = hNorm(name); if (!k) return null; return all('SELECT id, name, legal_name FROM brands WHERE ws=?', ws).find((b) => hNorm(b.name) === k || (b.legal_name && hNorm(b.legal_name) === k)) || null; };
  const infBy = (ws, handle, name) => {
    const h = handleOf(handle);
    if (h) { const r = one("SELECT a.influencer_id id FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND lower(replace(a.handle,'@',''))=? LIMIT 1", ws, h); if (r) return r.id; }
    const k = hNorm(name); if (k) { const r = all('SELECT id, name FROM influencers WHERE ws=?', ws).filter((i) => hNorm(i.name) === k); if (r.length === 1) return r[0].id; }
    return null;
  };
  const campBy = (ws, brandId, name) => { const k = hNorm(name); if (!k) return null; return all('SELECT id, name, brand_id FROM campaigns WHERE ws=?', ws).find((c) => hNorm(c.name) === k && (!brandId || c.brand_id === brandId))?.id || null; };
  const ITEM_BY = () => { const m = {}; for (const [k, v] of Object.entries(ITEM_TR)) { m[hNorm(k)] = k; m[hNorm(v)] = k; } return m; };
  const mainHandle = (infId) => one("SELECT handle FROM accounts WHERE influencer_id=? ORDER BY CASE platform WHEN 'instagram' THEN 0 ELSE 1 END, followers DESC LIMIT 1", infId)?.handle || '';

  // ---------- Dışa aktarma ----------
  const EXPORT = {
    influencers(u, ws, q) {
      const cost = can(u, 'inf.cost');
      let infs = all('SELECT * FROM influencers WHERE ws=? ORDER BY name COLLATE NOCASE', ws);
      if (q.bl === 'sadece') infs = infs.filter((i) => i.blacklisted); else if (q.bl === 'gizle') infs = infs.filter((i) => !i.blacklisted);
      const types = ['reels', 'story', 'tiktok', 'youtube'];
      const header = ['Ad', 'Platform', 'Kullanıcı adı', 'Profil', 'Takipçi', 'Ort. izlenme', 'Etkileşim %', 'Şehir', 'Kategoriler', 'Cinsiyet', 'Ajans', 'E-posta', 'Telefon', 'Bütçe satış',
        ...(cost ? ['Bütçe alış', 'Barter'] : []), ...types.map((t) => `${ITEM_TR[t] || t} satış`), ...(cost ? types.map((t) => `${ITEM_TR[t] || t} alış`) : []), 'Ödeme yöntemi', 'Kara liste', 'Kara liste sebebi'];
      const rows = [];
      for (const i of infs) {
        const pr = Object.fromEntries(types.map((t) => [t, { buy_price: one('SELECT buy_price v FROM prices WHERE influencer_id=? AND item_type=? AND buy_price IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1', i.id, t)?.v ?? null, sell_price: one('SELECT sell_price v FROM prices WHERE influencer_id=? AND item_type=? AND sell_price IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1', i.id, t)?.v ?? null }]));
        const accs = all('SELECT * FROM accounts WHERE influencer_id=? ORDER BY followers DESC', i.id); const list = accs.length ? accs : [{}];
        for (const a of list) rows.push([i.name, a.platform || '', a.handle ? '@' + String(a.handle).replace(/^@/, '') : '', a.url || '', a.followers ?? null, a.avg_views ?? null, a.er ?? null, i.city || '', i.categories || '', i.gender || '', i.agency || '', i.contact_email || '', i.contact_phone || '', i.list_budget_sell ?? null,
          ...(cost ? [i.list_budget ?? null, i.barter ? 'Evet' : ''] : []), ...types.map((t) => pr[t].sell_price ?? null), ...(cost ? types.map((t) => pr[t].buy_price ?? null) : []), PM_TR[i.payment_method] || '', i.blacklisted ? 'Evet' : '', i.blacklist_reason || '']);
      }
      return { name: q.bl === 'sadece' ? 'kara-liste' : 'influencer-havuzu', sheets: [{ name: q.bl === 'sadece' ? 'Kara liste' : 'Influencerlar', header, rows }], count: infs.length };
    },
    shoots(u, ws, q) {
      const where = ['s.ws=?']; const args = [ws];
      if (q.plan_id) { where.push('s.plan_id=?'); args.push(+q.plan_id); }
      if (q.brand_id) { where.push('s.brand_id=?'); args.push(+q.brand_id); }
      const rows = all(`SELECT s.*, p.title plan, b.name brand, c.name campaign, i.name influencer, us.name assignee FROM shoots s LEFT JOIN shoot_plans p ON p.id=s.plan_id LEFT JOIN brands b ON b.id=s.brand_id
        LEFT JOIN campaigns c ON c.id=s.campaign_id LEFT JOIN influencers i ON i.id=s.influencer_id LEFT JOIN users us ON us.id=s.assignee_id WHERE ${where.join(' AND ')} ORDER BY s.date IS NULL, s.date, s.start_time, s.id`, ...args);
      const header = ['Plan', 'Marka', 'Kampanya', 'Tarih', 'Başlangıç', 'Bitiş', 'Influencer', 'Kullanıcı adı', 'Başlık', 'Mekan', 'Adres', 'Harita', 'Sorumlu', 'Durum', 'Not'];
      const plan = q.plan_id ? rows[0]?.plan : null;
      return { name: plan || 'cekim-planlari', sheets: [{ name: 'Çekimler', header, rows: rows.map((s) => [s.plan || '', s.brand || '', s.campaign || '', s.date || '', s.start_time || '', s.end_time || '', s.influencer || '', s.influencer_id ? '@' + String(mainHandle(s.influencer_id)).replace(/^@/, '') : '', s.title || '', s.location || '', s.address || '', s.maps_url || '', s.assignee || '', SHOOT_ST[s.status] || s.status || '', s.notes || '']) }], count: rows.length };
    },
    reports(u, ws, q) {
      const reps = all(`SELECT r.*, b.name brand, c.name campaign FROM reports r JOIN brands b ON b.id=r.brand_id LEFT JOIN campaigns c ON c.id=r.campaign_id WHERE r.ws=? ${q.report_id ? 'AND r.id=?' : ''} ${q.brand_id ? 'AND r.brand_id=?' : ''} ORDER BY r.id DESC`, ...[ws, ...(q.report_id ? [+q.report_id] : []), ...(q.brand_id ? [+q.brand_id] : [])]);
      const vh = ['Rapor', 'Marka', 'Kampanya', 'Üretici', 'Kullanıcı adı', 'Video', 'Yayın', 'İzlenme', 'Beğeni', 'Yorum', 'Kaydetme', 'Gönderme', 'Hikâye görüntülenme', 'Takipçi'];
      const vrows = []; const sum = [];
      for (const r of reps) {
        const ps = all('SELECT p.*, i.name inf FROM report_posts p LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.report_id=? ORDER BY p.sort, p.id', r.id);
        sum.push([r.title, r.brand, r.campaign || '', r.status === 'gonderildi' ? 'Gönderildi' : 'Taslak', r.period_start || '', r.period_end || '', ps.length, new Set(ps.map((p) => p.influencer_id || p.handle)).size, ps.reduce((a, p) => a + (p.views || 0), 0)]);
        for (const p of ps) vrows.push([r.title, r.brand, r.campaign || '', p.inf || '', p.handle ? '@' + p.handle : '', p.url || '', p.posted_at || '', p.views ?? null, p.likes ?? null, p.comments ?? null, p.saves ?? null, p.shares ?? null, p.story_views ?? null, p.followers ?? null]);
      }
      return { name: q.report_id ? (reps[0]?.title || 'rapor') : 'raporlar', sheets: [{ name: 'Videolar', header: vh, rows: vrows }, { name: 'Raporlar', header: ['Rapor', 'Marka', 'Kampanya', 'Durum', 'Dönem başlangıcı', 'Dönem bitişi', 'Video', 'Üretici', 'Toplam izlenme'], rows: sum }], count: reps.length };
    },
    quotes(u, ws, q) {
      const cost = can(u, 'inf.cost');
      const qs = all(`SELECT q.*, b.name brand FROM quotes q JOIN brands b ON b.id=q.brand_id WHERE q.ws=? ${q.quote_id ? 'AND q.id=?' : ''} ORDER BY q.id DESC`, ...[ws, ...(q.quote_id ? [+q.quote_id] : [])]);
      const sumH = ['Teklif no', 'Marka', 'Paket', 'Sürüm', 'Durum', 'Tarih', 'Para birimi', 'Ara toplam', 'Hizmet bedeli %', 'İndirim', 'KDV hariç toplam', 'KDV %', 'KDV dahil toplam', ...(cost ? ['Alış toplamı'] : [])];
      const lineH = ['Teklif no', 'Marka', 'Paket', 'Sürüm', 'Durum', 'Influencer', 'Kullanıcı adı', 'İçerik', 'Adet', 'Birim satış', 'Satış toplamı', ...(cost ? ['Birim alış', 'Alış toplamı'] : []), 'Not'];
      const sums = [], lines = [];
      for (const x of qs) {
        const ls = all(`SELECT l.influencer_id, l.item_type, l.qty, l.unit_price, ${cost ? 'l.unit_cost,' : ''} l.client_note, i.name inf FROM quote_lines l LEFT JOIN influencers i ON i.id=l.influencer_id WHERE l.quote_id=? ORDER BY l.id`, x.id);
        const t = ctx.quoteTotals(x, ls.map((l) => ({ ...l, unit_cost: cost ? l.unit_cost : 0 })));
        sums.push([x.id, x.brand, x.package_name, x.version, Q_ST(x.status), String(x.created_at || '').slice(0, 10), x.currency, t.subtotal ?? null, x.service_fee_pct ?? null, x.discount ?? null, t.net ?? null, x.vat_pct ?? null, t.total ?? null, ...(cost ? [t.cost ?? null] : [])]);
        for (const l of ls) lines.push([x.id, x.brand, x.package_name, x.version, Q_ST(x.status), l.inf || '', l.influencer_id ? '@' + String(mainHandle(l.influencer_id)).replace(/^@/, '') : '', ITEM_TR[l.item_type] || l.item_type, l.qty, l.unit_price, l.qty * l.unit_price, ...(cost ? [l.unit_cost ?? null, l.qty * (l.unit_cost || 0)] : []), l.client_note || '']);
      }
      return { name: q.quote_id ? `teklif-${q.quote_id}` : 'teklifler', sheets: [{ name: 'Satırlar', header: lineH, rows: lines }, { name: 'Teklifler', header: sumH, rows: sums }], count: qs.length };
    },
    finance(u, ws, q) {
      need(u, 'finance.r'); const cost = can(u, 'inf.cost');
      const from = q.from || '0000', to = q.to || '9999';
      let rows = all(`SELECT f.*, c.name campaign, b.name brand, i.name inf FROM finance_entries f LEFT JOIN campaigns c ON c.id=f.campaign_id LEFT JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=f.influencer_id
        WHERE f.ws=? AND COALESCE(f.date,'') BETWEEN ? AND ? ORDER BY f.date DESC, f.id DESC`, ws, from, to);
      if (!cost) rows = rows.filter((f) => !f.influencer_id && !/influencer/i.test(f.category || '')); // influencer ödemesi/maliyeti alış niteliğinde
      const header = ['Tarih', 'Vade', 'Tür', 'Kategori', 'Kampanya', 'Marka', ...(cost ? ['Influencer'] : []), 'Tutar', 'Para birimi', 'Kur', 'Durum', 'Barter', 'Not', 'Kaynak'];
      return { name: 'finans', sheets: [{ name: 'Finans kayıtları', header, rows: rows.map((f) => [f.date || '', f.due_date || '', KIND_TR[f.kind] || f.kind, f.category || '', f.campaign || '', f.brand || '', ...(cost ? [f.inf || ''] : []), f.amount, f.currency, f.fx_rate, f.status || '', f.is_barter ? 'Evet' : '', f.note || '', f.external_source || 'panel']) }], count: rows.length };
    },
  };

  // Örnek şablonlar (yükleme için başlıklar + bir örnek satır)
  const TEMPLATE = {
    shoots: (u) => ({ header: ['Marka', 'Plan', 'Kampanya', 'Tarih', 'Başlangıç', 'Bitiş', 'Kullanıcı adı', 'Influencer', 'Mekan', 'Adres', 'Harita', 'Durum', 'Not'], rows: [['Örnek Marka', 'Örnek Marka Çekim Planı', '', '2026-12-20', '12:00', '13:00', '@ornekhesap', '', 'Kadıköy şube', 'Moda Cd. No:1 Kadıköy', 'https://maps.google.com/...', 'Planlandı', '']] }),
    reports: () => ({ header: ['Marka', 'Rapor', 'Kampanya', 'Video', 'Kullanıcı adı', 'İzlenme', 'Beğeni', 'Yorum', 'Kaydetme', 'Gönderme', 'Hikâye görüntülenme'], rows: [['Örnek Marka', 'Aralık sonuçları', '', 'https://www.instagram.com/reel/XXXXXXXXXXX/', '', '', '', '', '', '', '']] }),
    quotes: (u) => ({ header: ['Marka', 'Paket', 'Kullanıcı adı', 'Influencer', 'İçerik', 'Adet', 'Birim satış', ...(can(u, 'inf.cost') ? ['Birim alış'] : []), 'Hizmet bedeli %', 'İndirim', 'KDV %', 'Not'], rows: [['Örnek Marka', 'Paket A', '@ornekhesap', '', 'Reels', 1, 25000, ...(can(u, 'inf.cost') ? [18000] : []), 0, 0, 20, '']] }),
    finance: () => ({ header: ['Tarih', 'Tür', 'Kategori', 'Kampanya', 'Tutar', 'Para birimi', 'Kur', 'Durum', 'Vade', 'Not'], rows: [[today(), 'Genel gider', 'Ofis', '', 1500, 'TRY', 1, 'gerçekleşti', '', 'Örnek satır']] }),
  };

  R('GET', '/api/io/:section/export', ({ u, ws, p, query }) => {
    const fn = EXPORT[p.section]; if (!fn) throw new HttpErr(404, 'Bilinmeyen bölüm');
    const out = fn(u, ws, query || {});
    audit(u, ws, 'dışa aktar', p.section, null, { format: query?.format === 'csv' ? 'csv' : 'xlsx', count: out.count });
    return tableFile(query?.format === 'csv' ? 'csv' : 'xlsx', `${out.name}-${today()}`, out.sheets);
  });
  R('GET', '/api/io/:section/template', ({ u, p, query }) => {
    const fn = TEMPLATE[p.section]; if (!fn) throw new HttpErr(404, 'Bu bölüm için yükleme şablonu yok');
    return tableFile(query?.format === 'csv' ? 'csv' : 'xlsx', `infy-${p.section}-sablon`, [{ name: 'Şablon', ...fn(u) }]);
  });

  // ---------- İçe aktarma ----------
  function readRows(body) {
    const name = String(body?.filename || ''); if (!body?.data) throw new HttpErr(400, 'Dosya seçilmedi');
    const buf = Buffer.from(String(body.data), 'base64'); if (buf.length > 8 * 1024 * 1024) throw new HttpErr(400, 'Dosya en fazla 8 MB olabilir');
    let rows;
    if (/\.xlsx$/i.test(name)) { let sheets; try { sheets = parseXlsxSheets(buf); } catch { throw new HttpErr(400, 'Excel dosyası okunamadı'); } rows = (sheets.find((s) => s.rows.length > 1) || sheets[0])?.rows || []; }
    else if (/\.(csv|txt)$/i.test(name)) rows = parseCsv(buf.toString('utf8').replace(/^﻿/, ''));
    else throw new HttpErr(400, 'Yalnızca .xlsx ya da .csv dosyası yüklenebilir');
    rows = rows.filter((r) => r.some((c) => String(c ?? '').trim()));
    if (rows.length < 2) throw new HttpErr(400, 'Dosyada başlık satırından sonra veri yok');
    if (rows.length > 1001) throw new HttpErr(400, 'Tek seferde en fazla 1000 satır yüklenebilir');
    return rows;
  }
  const ALIAS = {
    shoots: { brand: ['marka'], plan: ['plan', 'cekim plani', 'plan adi'], campaign: ['kampanya', 'calisma'], date: ['tarih', 'cekim tarihi'], start: ['baslangic', 'saat', 'baslangic saati'], end: ['bitis', 'bitis saati'], handle: ['kullanici adi', 'kullanici', 'hesap', 'instagram'], name: ['influencer', 'ad', 'uretici'], title: ['baslik'], location: ['mekan', 'sube'], address: ['adres'], maps: ['harita', 'konum', 'harita baglantisi'], status: ['durum'], notes: ['not', 'notlar', 'aciklama'] },
    reports: { brand: ['marka'], title: ['rapor', 'rapor adi'], campaign: ['kampanya', 'calisma'], url: ['video', 'link', 'baglanti', 'video linki', 'url'], handle: ['kullanici adi', 'kullanici', 'hesap'], name: ['uretici', 'influencer'], views: ['izlenme'], likes: ['begeni'], comments: ['yorum'], saves: ['kaydetme', 'kayit'], shares: ['gonderme', 'paylasim'], story_views: ['hikaye goruntulenme', 'hikaye'], followers: ['takipci'] },
    quotes: { brand: ['marka'], pkg: ['paket', 'paket adi', 'teklif'], handle: ['kullanici adi', 'kullanici', 'hesap'], name: ['influencer', 'uretici', 'ad'], item: ['icerik', 'icerik turu', 'tur'], qty: ['adet'], price: ['birim satis', 'satis', 'fiyat'], cost: ['birim alis', 'alis'], fee: ['hizmet bedeli', 'hizmet bedeli %'], disc: ['indirim'], vat: ['kdv', 'kdv %'], note: ['not', 'aciklama'] },
    finance: { date: ['tarih'], kind: ['tur', 'hareket turu'], category: ['kategori'], campaign: ['kampanya'], amount: ['tutar'], currency: ['para birimi', 'doviz'], fx: ['kur'], status: ['durum'], due: ['vade', 'vade tarihi'], note: ['not', 'aciklama'] },
  };
  const ST_BY = Object.fromEntries(Object.entries(SHOOT_ST).map(([k, v]) => [hNorm(v), k]));
  const KIND_BY = Object.fromEntries([...Object.entries(KIND_TR).map(([k, v]) => [hNorm(v), k]), ...Object.keys(KIND_TR).map((k) => [k, k]), ['gider', 'overhead'], ['gelir', 'invoice']]);

  // Satırları gruplara çevir (kuru çalıştırma da aynı planı kullanır); her grup ayrı bir kayıt ucuna gider
  const PLAN = {
    shoots(ws, items) {
      const errors = []; const groups = new Map();
      for (const x of items) {
        const b = brandBy(ws, x.brand); if (x.brand && !b) { errors.push(`${x._row}. satır: “${x.brand}” markası bulunamadı`); continue; }
        const inf = infBy(ws, x.handle, x.name); if (!inf && !x.title) { errors.push(`${x._row}. satır: influencer bulunamadı (${x.handle || x.name || 'boş'})`); continue; }
        const date = cellDate(x.date), st = cellTime(x.start), en = cellTime(x.end);
        if ([date, st, en].some((v) => String(v || '').startsWith('HATA:'))) { errors.push(`${x._row}. satır: tarih/saat okunamadı`); continue; }
        const key = `${b?.id || 0}|${hNorm(x.plan)}`;
        if (!groups.has(key)) groups.set(key, { brand: b, plan: x.plan || '', campaign_id: b ? campBy(ws, b.id, x.campaign) : null, location: x.location || '', address: x.address || '', maps_url: x.maps || '', items: [] });
        groups.get(key).items.push({ _row: x._row, influencer_id: inf, title: x.title || '', date, start_time: st, end_time: en, status: ST_BY[hNorm(x.status)] || undefined, notes: x.notes || '', location: x.location || undefined, address: x.address || undefined, maps_url: x.maps || undefined });
      }
      return { errors, groups: [...groups.values()], summary: [...groups.values()].map((g) => `${g.brand?.name || 'Markasız'} · ${g.plan || 'yeni plan'}: ${g.items.length} çekim`) };
    },
    reports(ws, items) {
      const errors = []; const groups = new Map();
      for (const x of items) {
        const b = brandBy(ws, x.brand); if (!b) { errors.push(`${x._row}. satır: marka ${x.brand ? `“${x.brand}” bulunamadı` : 'boş'}`); continue; }
        if (!x.url && !x.handle && !x.name) { errors.push(`${x._row}. satır: video bağlantısı ya da kullanıcı adı yok`); continue; }
        const key = `${b.id}|${hNorm(x.title)}`;
        if (!groups.has(key)) groups.set(key, { brand: b, title: x.title || '', campaign_id: campBy(ws, b.id, x.campaign), posts: [] });
        const inf = infBy(ws, x.handle, x.name);
        groups.get(key).posts.push({ url: x.url || '', handle: handleOf(x.handle) || '', influencer_id: inf, ...Object.fromEntries(['views', 'likes', 'comments', 'saves', 'shares', 'story_views', 'followers'].map((k) => [k, numCell(x[k])])) });
      }
      return { errors, groups: [...groups.values()], summary: [...groups.values()].map((g) => `${g.brand.name} · ${g.title || 'sonuç raporu'}: ${g.posts.length} video`) };
    },
    quotes(ws, items, u) {
      const errors = []; const groups = new Map(); const IB = ITEM_BY();
      for (const x of items) {
        const b = brandBy(ws, x.brand); if (!b) { errors.push(`${x._row}. satır: marka ${x.brand ? `“${x.brand}” bulunamadı` : 'boş'}`); continue; }
        const inf = infBy(ws, x.handle, x.name); if (!inf) { errors.push(`${x._row}. satır: influencer bulunamadı (${x.handle || x.name || 'boş'})`); continue; }
        const it = IB[hNorm(x.item || 'reels')]; if (!it) { errors.push(`${x._row}. satır: içerik türü “${x.item}” tanınmadı`); continue; }
        const key = `${b.id}|${hNorm(x.pkg) || 'paket a'}`;
        if (!groups.has(key)) groups.set(key, { brand: b, pkg: x.pkg || 'Paket A', fee: numCell(x.fee), disc: numCell(x.disc), vat: numCell(x.vat), lines: [] });
        const line = { influencer_id: inf, item_type: it, qty: numCell(x.qty) || 1, unit_price: numCell(x.price) ?? 0, client_note: x.note || '' };
        if (can(u, 'inf.cost') && numCell(x.cost) != null) line.unit_cost = numCell(x.cost);
        groups.get(key).lines.push(line);
      }
      return { errors, groups: [...groups.values()], summary: [...groups.values()].map((g) => `${g.brand.name} · ${g.pkg}: ${g.lines.length} satır`) };
    },
    finance(ws, items) {
      const errors = []; const list = [];
      for (const x of items) {
        const kind = KIND_BY[hNorm(x.kind)]; if (!kind) { errors.push(`${x._row}. satır: tür “${x.kind || ''}” tanınmadı (Fatura, Tahsilat, Maliyet, Ödeme, İade, Genel gider)`); continue; }
        const amount = numCell(x.amount); if (!(amount > 0)) { errors.push(`${x._row}. satır: tutar yok`); continue; }
        const date = cellDate(x.date) || today(); if (String(date).startsWith('HATA:')) { errors.push(`${x._row}. satır: tarih okunamadı`); continue; }
        const due = cellDate(x.due); const camp = x.campaign ? campBy(ws, null, x.campaign) : null;
        if (x.campaign && !camp) { errors.push(`${x._row}. satır: “${x.campaign}” kampanyası bulunamadı`); continue; }
        list.push({ _row: x._row, kind, category: x.category || '', campaign_id: camp, amount, currency: String(x.currency || 'TRY').toUpperCase().replace('TL', 'TRY'), fx_rate: numCell(x.fx) || undefined, date, due_date: due && !String(due).startsWith('HATA:') ? due : null, status: x.status || undefined, note: x.note || '' });
      }
      return { errors, groups: list, summary: [`${list.length} finans kaydı`] };
    },
  };
  async function commit(section, u, ws, g) {
    if (section === 'shoots') {
      const body = { brand_id: g.brand?.id || null, campaign_id: g.campaign_id, location: g.location, address: g.address, maps_url: g.maps_url, items: g.items.map(({ _row, ...it }) => it) };
      const pl = g.brand && g.plan ? one('SELECT id FROM shoot_plans WHERE ws=? AND brand_id=? AND title=? ORDER BY id DESC', ws, g.brand.id, g.plan) : null;
      if (pl) body.plan_id = pl.id; else body.plan_title = g.plan;
      const r = await callRoute('POST', '/api/shoots/bulk', { u, ws, body }); return `${r.created} çekim`;
    }
    if (section === 'reports') { const r = await callRoute('POST', '/api/reports', { u, ws, body: { brand_id: g.brand.id, campaign_id: g.campaign_id, title: g.title, posts: g.posts, fetch: false } }); return { id: r.id, label: `rapor #${r.id}` }; }
    if (section === 'quotes') {
      const r = await callRoute('POST', '/api/quotes/compose', { u, ws, body: { brand_id: g.brand.id, package_name: g.pkg, influencer_ids: [...new Set(g.lines.map((l) => l.influencer_id))], lines: g.lines, service_fee_pct: g.fee ?? 0, discount: g.disc ?? 0, vat_pct: g.vat ?? 20 } });
      return { id: r.id, label: `teklif #${r.id}` };
    }
    if (section === 'finance') { const { _row, ...b } = g; await callRoute('POST', '/api/finance', { u, ws, body: b }); return 'kayıt'; }
  }
  R('POST', '/api/io/:section/import', async ({ u, ws, p, body }) => {
    const sec = p.section; if (!PLAN[sec]) throw new HttpErr(404, 'Bu bölüm için yükleme yok');
    const NEED = { shoots: () => { if (!can(u, 'campaign.w') && !can(u, 'deliv.w')) throw new HttpErr(403, 'Bu işlem için yetkiniz yok'); }, reports: () => need(u, 'deliv.w'), quotes: () => need(u, 'quote.w'), finance: () => need(u, 'finance.w') };
    NEED[sec]();
    const { items, missing } = mapTable(readRows(body), ALIAS[sec]);
    const req = { shoots: ['date'], reports: ['brand'], quotes: ['brand', 'price'], finance: ['kind', 'amount'] }[sec].filter((k) => missing.includes(k) && !(sec === 'shoots' && k === 'date'));
    if (req.length) throw new HttpErr(400, `Dosyada gerekli sütun yok: ${req.join(', ')}. Örnek şablonu indirip başlıkları ona göre düzenleyin.`);
    const plan = PLAN[sec](ws, items, u);
    if (body.dry) return { dry: true, rows: items.length, groups: plan.groups.length, summary: plan.summary.slice(0, 30), errors: plan.errors.slice(0, 50) };
    if (plan.errors.length && !body.skip_errors) throw new HttpErr(400, `${plan.errors.length} satırda sorun var; önce düzeltin ya da “hatalı satırları atla” ile yükleyin. İlk: ${plan.errors[0]}`);
    const done = [], failed = [];
    for (const g of plan.groups) {
      try { done.push(await commit(sec, u, ws, g)); } catch (e) { failed.push(`${g.brand?.name || ''} ${g.plan || g.title || g.pkg || (g._row ? g._row + '. satır' : '')}: ${e.message}`.trim()); }
    }
    audit(u, ws, 'içe aktar', sec, null, { rows: items.length, done: done.length, failed: failed.length });
    return { ok: true, rows: items.length, done: done.length, created: done.filter((d) => d && d.id).map((d) => d.id), failed, skipped: plan.errors };
  });
  return { EXPORT };
}
