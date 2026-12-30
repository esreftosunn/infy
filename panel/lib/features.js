// Infy Ajans Paneli — kampanya sonrası özellikler
// Kullanım hakkı takibi, influencer ödemeleri, sonuç raporu, influencer karnesi ve öneri,
// içerik takvimi, Meta Ads harcama eşitleme, brief/sözleşme üretimi.
// server.js yardımcılarını ctx üzerinden alır; ek bağımlılık yoktur.

import { PAY_METHODS, payBreakdown } from './payment_methods.js';

export const METRIC_KEYS = ['izlenme', 'erişim', 'beğeni', 'yorum', 'kaydetme', 'gönderme', 'tıklama', 'dönüşüm'];
const ENGAGEMENT_KEYS = ['beğeni', 'yorum', 'kaydetme', 'gönderme'];
const ITEMS_TR = { reels: 'Reels', story: 'Story', tiktok: 'TikTok', youtube: 'YouTube', etkinlik: 'Etkinlik katılımı', collab: 'Collab paylaşım', reklam_hakki: 'Reklam kullanım hakkı', munhasirlik: 'Sektörel münhasırlık' };
const DSTAT_TR = { taslak: 'Taslak', ic_kontrol: 'İç kontrol', marka_onayi: 'Marka onayı', revize: 'Revize', yayina_hazir: 'Yayına hazır', yayinda: 'Yayında' };
const NOT_DELIVERED = ['taslak', 'ic_kontrol', 'marka_onayi', 'revize'];
export const RIGHTS_WARN_DAYS = 15;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export function addMonths(dateStr, months) {
  if (!isDate(dateStr) || !Number.isFinite(+months)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  let dt = new Date(Date.UTC(y, m - 1 + +months, d));
  if (dt.getUTCDate() !== d) dt = new Date(Date.UTC(y, m + +months, 0)); // ay sonu taşmasını düzelt (31 Ocak + 1 ay = 28/29 Şubat)
  return dt.toISOString().slice(0, 10);
}
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const shiftDate = (dateStr, n) => new Date(Date.parse(dateStr + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export function parseMetrics(raw) {
  let m = raw; if (typeof m === 'string') { try { m = JSON.parse(m || '{}'); } catch { m = {}; } }
  const out = {};
  for (const k of METRIC_KEYS) { const v = m?.[k]; out[k] = v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); }
  return out;
}
export function engagementOf(m) {
  const vals = ENGAGEMENT_KEYS.map((k) => m[k]).filter((v) => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
}

export function registerFeatures(ctx) {
  const { R, all, one, run, now, today, r2, num, need, can, owned, audit, HttpErr, quoteTotals, campaignFinance, callAI, aiProvider, renderHtmlToPdf } = ctx;
  const money = (n, c = 'TRY') => n == null ? '—' : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: c, maximumFractionDigits: 2 }).format(n);
  const numf = (n) => n == null ? '—' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n);
  const campOf = (id, ws) => owned('campaigns', id, ws);
  const delivInWs = (id, ws) => {
    const d = one('SELECT d.*, c.ws, c.owner_id camp_owner FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE d.id=? AND c.ws=?', id, ws);
    if (!d) throw new HttpErr(404, 'Kayıt bulunamadı'); return d;
  };

  // ======================================================================
  // 1) Kullanım hakkı takibi + hatırlatma görevleri + geciken içerik görevleri
  // ======================================================================
  function rightsState(d, t = today()) {
    if (!d.usage_end) return { state: d.usage_months ? 'yayin_bekleniyor' : 'tanimsiz', days_left: null };
    const left = daysBetween(t, d.usage_end);
    return { state: left < 0 ? 'bitti' : left <= RIGHTS_WARN_DAYS ? 'bitiyor' : 'aktif', days_left: left };
  }
  function runReminders() {
    const t = today(); const limit = shiftDate(t, RIGHTS_WARN_DAYS);
    const ins = (ws, campaignId, delivId, title, assignee, due, key) =>
      run('INSERT OR IGNORE INTO tasks(ws,campaign_id,deliverable_id,title,assignee_id,due_date,status,done,source_key,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)', ws, campaignId, delivId, title, assignee, due, 'yapilacak', 0, key, now()).changes;
    let created = 0;
    // Kullanım hakkı bitişine 15 gün kala uzatma teklifi görevi (aynı bitiş tarihi için tek görev)
    for (const d of all(`SELECT d.*, c.ws, c.owner_id, c.name campaign, i.name influencer, b.name brand FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=d.influencer_id WHERE d.usage_end IS NOT NULL AND d.usage_end BETWEEN ? AND ?`, t, limit)) {
      const due = shiftDate(d.usage_end, -7) < t ? t : shiftDate(d.usage_end, -7);
      created += ins(d.ws, d.campaign_id, d.id, `Kullanım hakkı ${d.usage_end} tarihinde bitiyor: ${d.influencer || 'Üretici'} · ${ITEMS_TR[d.type] || d.type} (${d.brand}) — uzatma teklifi gönder`, d.owner_id, due, `rights:${d.id}:${d.usage_end}`);
    }
    // Teslim tarihi geçmiş, hâlâ teslim edilmemiş içerikler
    for (const d of all(`SELECT d.*, c.ws, c.owner_id, c.name campaign, i.name influencer FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id LEFT JOIN influencers i ON i.id=d.influencer_id WHERE d.due_date IS NOT NULL AND d.due_date < ? AND d.status IN (${NOT_DELIVERED.map(() => '?').join(',')})`, t, ...NOT_DELIVERED))
      created += ins(d.ws, d.campaign_id, d.id, `Geciken içerik: ${d.influencer || 'Üretici'} · ${ITEMS_TR[d.type] || d.type} (${d.campaign}) — teslim tarihi ${d.due_date}`, d.owner_id, t, `late:${d.id}:${d.due_date}`);
    // Yayın tarihi geçmiş ama yayına alınmamış içerikler
    for (const d of all(`SELECT d.*, c.ws, c.owner_id, c.name campaign, i.name influencer FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id LEFT JOIN influencers i ON i.id=d.influencer_id WHERE d.publish_date IS NOT NULL AND d.publish_date < ? AND d.status != 'yayinda'`, t))
      created += ins(d.ws, d.campaign_id, d.id, `Yayın gecikti: ${d.influencer || 'Üretici'} · ${ITEMS_TR[d.type] || d.type} (${d.campaign}) — planlanan yayın ${d.publish_date}`, d.owner_id, t, `latepub:${d.id}:${d.publish_date}`);
    return created;
  }
  runReminders();
  setInterval(runReminders, 3600_000).unref();

  R('GET', '/api/rights', ({ ws, query }) => {
    runReminders();
    const rows = all(`SELECT d.id, d.campaign_id, d.type, d.status, d.publish_date, d.paid_ad_permission, d.organic_usage, d.usage_months, d.usage_platform, d.usage_start, d.usage_end, c.name campaign, b.name brand, i.name influencer FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=d.influencer_id WHERE c.ws=? AND (d.usage_end IS NOT NULL OR d.usage_months IS NOT NULL OR d.paid_ad_permission=1) ORDER BY COALESCE(d.usage_end,'9999'), d.id`, ws)
      .map((d) => ({ ...d, ...rightsState(d) }));
    const list = query.state ? rows.filter((r) => r.state === query.state) : rows;
    const counts = {}; for (const r of rows) counts[r.state] = (counts[r.state] || 0) + 1;
    return { warn_days: RIGHTS_WARN_DAYS, counts, rows: list };
  });
  ctx.runReminders = runReminders;

  // ======================================================================
  // 2) Influencer'a ödenecekler (alış fiyatı içerir → inf.cost gerekir)
  // ======================================================================
  const PDOC = ['fatura', 'smm', 'gider_pusulasi', 'yok'];
  // Ödeme yönteminden varsayılan belge: istisnalı ödemede fatura yoktur (stopajı ajans beyan eder); gider pusulasını ajans düzenler.
  const docFor = (pm) => pm === 'istisna' || pm === 'elden' ? 'yok' : pm === 'gider_pusulasi' ? 'gider_pusulasi' : 'fatura';
  const pmOf = (v, infId) => v !== undefined && v !== null && v !== '' ? (PAY_METHODS[v] ? v : (() => { throw new HttpErr(400, 'Geçersiz ödeme yöntemi'); })()) : one('SELECT payment_method FROM influencers WHERE id=?', infId)?.payment_method || null;
  const payableRow = (id, ws) => { const r = one('SELECT * FROM influencer_payables WHERE id=? AND ws=?', id, ws); if (!r) throw new HttpErr(404, 'Kayıt bulunamadı'); return r; };
  function fxFor(c, currency, rate) {
    if (currency === c.currency) return 1;
    const v = num(rate); if (!v) throw new HttpErr(400, `Para birimi farklı (${currency}→${c.currency}): kur zorunlu`); return v;
  }
  R('GET', '/api/payables', ({ u, ws, query }) => {
    need(u, 'inf.cost');
    const t = today();
    let rows = all(`SELECT p.*, i.name influencer, c.name campaign, c.currency campaign_currency, b.name brand FROM influencer_payables p JOIN campaigns c ON c.id=p.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.ws=? ORDER BY CASE p.status WHEN 'bekliyor' THEN 0 WHEN 'odendi' THEN 1 ELSE 2 END, COALESCE(p.due_date,'9999'), p.id`, ws)
      .map((p) => ({ ...p, breakdown: payBreakdown(p.payment_method, p.amount), overdue: p.status === 'bekliyor' && p.due_date && p.due_date < t, doc_missing: p.status === 'bekliyor' && !p.doc_received && p.doc_type !== 'yok', pm_missing: p.status === 'bekliyor' && !p.payment_method }));
    if (query.status) rows = rows.filter((r) => r.status === query.status);
    if (query.campaign_id) rows = rows.filter((r) => r.campaign_id === +query.campaign_id);
    const totals = {};
    for (const r of rows.filter((x) => x.status !== 'iptal')) {
      const k = r.currency; totals[k] ??= { bekliyor: 0, odendi: 0, geciken: 0 };
      totals[k][r.status] = r2(totals[k][r.status] + r.amount);
      if (r.overdue) totals[k].geciken = r2(totals[k].geciken + r.amount);
      if (r.status === 'bekliyor') { totals[k].vergi_bekliyor = r2((totals[k].vergi_bekliyor || 0) + r.breakdown.to_state); totals[k].odenecek_bekliyor = r2((totals[k].odenecek_bekliyor || 0) + r.breakdown.bank_out); }
    }
    if (query.warn === 'belge') rows = rows.filter((r) => r.doc_missing);
    if (query.warn === 'yontem') rows = rows.filter((r) => r.pm_missing);
    return { rows, totals, doc_missing: rows.filter((r) => r.doc_missing).length, pm_missing: rows.filter((r) => r.pm_missing).length };
  });
  // Haftalık ödeme listesi: bekleyen ödemeler vadeye göre Gecikmiş / Bu hafta / Gelecek hafta / Daha sonra / Vadesiz; her satırda belge ve ödeme yöntemi uyarısı
  const trDay = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); // İstanbul (UTC+3) günü
  const weekStart = (d) => { const wd = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; return shiftDate(d, -wd); }; // pazartesi
  function weeklyPayables(ws) {
    const t = trDay(); const w0 = weekStart(t); const w1 = shiftDate(w0, 7); const w2 = shiftDate(w0, 14);
    const rows = all(`SELECT p.*, i.name influencer, c.name campaign, b.name brand FROM influencer_payables p JOIN campaigns c ON c.id=p.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.ws=? AND p.status='bekliyor' ORDER BY COALESCE(p.due_date,'9999'), p.id`, ws)
      .map((p) => ({ ...p, breakdown: payBreakdown(p.payment_method, p.amount), overdue: !!(p.due_date && p.due_date < t), doc_missing: !p.doc_received && p.doc_type !== 'yok', pm_missing: !p.payment_method }));
    const G = [['gecikmis', 'Gecikmiş', (d) => d && d < t], ['bu_hafta', 'Bu hafta', (d) => d && d >= t && d < w1], ['gelecek_hafta', 'Gelecek hafta', (d) => d && d >= w1 && d < w2], ['sonra', 'Daha sonra', (d) => d && d >= w2], ['vadesiz', 'Vadesi girilmemiş', (d) => !d]];
    const groups = G.map(([key, label, f]) => { const r = rows.filter((x) => f(x.due_date)); const tot = {}; for (const x of r) tot[x.currency] = r2((tot[x.currency] || 0) + (x.breakdown?.bank_out ?? x.amount)); return { key, label, rows: r, totals: tot, doc_missing: r.filter((x) => x.doc_missing).length, pm_missing: r.filter((x) => x.pm_missing).length }; });
    return { week: { start: w0, end: shiftDate(w1, -1), today: t }, groups, doc_missing: rows.filter((x) => x.doc_missing).length, pm_missing: rows.filter((x) => x.pm_missing).length, pending: rows.length };
  }
  R('GET', '/api/payables/weekly', ({ u, ws }) => { need(u, 'inf.cost'); return weeklyPayables(ws); });
  // Her pazartesi 09:00'dan sonra (İstanbul) bu haftanın ödeme listesi bildirimi — hafta başına bir kez, yalnızca alış yetkisi olanlara görünür
  function weeklyPayNotice(force) {
    const t = trDay(); const hr = new Date(Date.now() + 3 * 3600_000).getUTCHours();
    if (!force && (new Date(t + 'T00:00:00Z').getUTCDay() !== 1 || hr < 9)) return 0;
    const ref = +weekStart(t).replace(/-/g, ''); let n = 0;
    for (const { ws } of all("SELECT DISTINCT ws FROM influencer_payables WHERE status='bekliyor'")) {
      if (one("SELECT id FROM notifications WHERE ws=? AND kind='odeme_haftalik' AND ref_id=?", ws, ref)) continue;
      const w = weeklyPayables(ws); const due = [...w.groups[0].rows, ...w.groups[1].rows]; if (!due.length && !w.doc_missing && !w.pm_missing) continue;
      const tot = {}; for (const x of due) tot[x.currency] = r2((tot[x.currency] || 0) + (x.breakdown?.bank_out ?? x.amount));
      const parts = [`${due.length} ödeme (gecikmiş + bu hafta): ${Object.entries(tot).map(([c, v]) => money(v, c)).join(' + ') || '—'}`];
      if (w.doc_missing) parts.push(`${w.doc_missing} ödemede belge eksik`); if (w.pm_missing) parts.push(`${w.pm_missing} ödemede ödeme yöntemi yok`);
      ctx.notify?.(ws, 'odeme_haftalik', `Bu haftanın ödeme listesi (${w.week.start} – ${w.week.end})`, parts.join(' · '), '#/payables?view=hafta', ref); n++;
    }
    return n;
  }
  ctx.weeklyPayNotice = weeklyPayNotice;
  setTimeout(() => { try { weeklyPayNotice(); } catch { /* bildirim bir sonraki saatte denenir */ } }, 5000).unref?.();
  setInterval(() => { try { weeklyPayNotice(); } catch { /* sonraki saat */ } }, 3600_000).unref();
  R('POST', '/api/campaigns/:id/payables/generate', ({ u, ws, p, body }) => { need(u, 'finance.w'); need(u, 'inf.cost'); return genQuotePayables(u, ws, p.id, body || {}); });
  // Onaylı tekliften influencer ödemeleri (teklif onayında otomatik de çağrılır; UNIQUE ile tekrar etmez, alış yetkisi gerekmez çünkü tutar sunucuda hesaplanır)
  function genQuotePayables(u, ws, campaignId, body) {
    const c = campOf(campaignId, ws);
    const days = Number.isFinite(+body.due_days) ? +body.due_days : 30;
    const due = body.due_date && isDate(body.due_date) ? body.due_date : shiftDate(c.end_date && isDate(c.end_date) ? c.end_date : today(), days);
    const q = one('SELECT * FROM quotes WHERE id=?', c.quote_id);
    const per = all('SELECT influencer_id, SUM(qty*COALESCE(unit_cost,0)) amt FROM quote_lines WHERE quote_id=? AND influencer_id IS NOT NULL GROUP BY influencer_id', c.quote_id);
    let created = 0, skipped = 0, zero = 0;
    for (const x of per) {
      if (!(x.amt > 0)) { zero++; continue; }
      const pm = one('SELECT payment_method FROM influencers WHERE id=?', x.influencer_id)?.payment_method || null;
      const r = run("INSERT OR IGNORE INTO influencer_payables(ws,campaign_id,influencer_id,source,amount,currency,fx_rate,due_date,doc_type,status,payment_method,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", ws, c.id, x.influencer_id, 'teklif', r2(x.amt), q?.currency || c.currency, 1, due, docFor(pm), 'bekliyor', pm, u.id, now());
      if (r.changes) created++; else skipped++;
    }
    audit(u, ws, 'ödenecekleri oluştur', 'kampanya', c.id, { created, skipped });
    return { created, skipped, zero_cost: zero, due_date: due };
  }
  ctx.genQuotePayables = genQuotePayables;
  R('POST', '/api/payables', ({ u, ws, body }) => {
    need(u, 'finance.w'); need(u, 'inf.cost'); const c = campOf(body.campaign_id, ws); owned('influencers', body.influencer_id, ws);
    const amount = num(body.amount); if (!(amount > 0)) throw new HttpErr(400, 'Tutar zorunlu');
    const cur = body.currency || c.currency; const rate = fxFor(c, cur, body.fx_rate);
    const pm = pmOf(body.payment_method, +body.influencer_id);
    const docType = PDOC.includes(body.doc_type) ? body.doc_type : docFor(pm);
    const id = run('INSERT INTO influencer_payables(ws,campaign_id,influencer_id,source,amount,currency,fx_rate,due_date,doc_type,doc_received,doc_no,status,note,payment_method,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ws, c.id, +body.influencer_id, 'manuel', amount, cur, rate, isDate(body.due_date) ? body.due_date : null, docType, body.doc_received ? 1 : 0, body.doc_no || null, 'bekliyor', body.note || '', pm, u.id, now()).lastInsertRowid;
    audit(u, ws, 'ödenecek ekle', 'influencer ödemesi', id, { amount, currency: cur }); return { id };
  });
  R('PUT', '/api/payables/:id', ({ u, ws, p, body }) => {
    need(u, 'finance.w'); need(u, 'inf.cost'); const r = payableRow(p.id, ws);
    if (r.status === 'odendi' && (body.amount !== undefined || body.status === 'iptal')) throw new HttpErr(409, 'Ödenmiş kaydın tutarı değiştirilemez veya iptal edilemez');
    const m = { ...r, ...body };
    if (!PDOC.includes(m.doc_type)) throw new HttpErr(400, 'Geçersiz belge türü');
    if (!['bekliyor', 'iptal'].includes(m.status) && m.status !== r.status) throw new HttpErr(400, 'Ödendi durumu için ödeme işlemini kullanın');
    if (body.payment_method !== undefined) { if (r.status === 'odendi') throw new HttpErr(409, 'Ödenmiş kaydın ödeme yöntemi değiştirilemez'); run('UPDATE influencer_payables SET payment_method=? WHERE id=?', body.payment_method ? pmOf(body.payment_method, r.influencer_id) : null, r.id); }
    run('UPDATE influencer_payables SET amount=?, due_date=?, doc_type=?, doc_received=?, doc_no=?, status=?, note=? WHERE id=?',
      r.status === 'bekliyor' && body.amount !== undefined ? num(body.amount) : r.amount, isDate(m.due_date) ? m.due_date : null, m.doc_type, m.doc_received ? 1 : 0, m.doc_no || null, m.status, m.note || '', r.id);
    audit(u, ws, 'ödenecek güncelle', 'influencer ödemesi', r.id, { from: { status: r.status, doc_received: r.doc_received }, to: { status: m.status, doc_received: m.doc_received ? 1 : 0 } });
    return { ok: true };
  });
  // Banka hareketi eşleştirmesi (lib/parasut_cash.js) de aynı ödeme mantığını kullanır: ctx.payPayable
  // body.parasut = { account_id, description } verilirse ödeme Paraşüt'e "para çıkışı" olarak işlenir (ctx.parasutCashOut);
  // aynı hesapta aynı tutarda (±1 TL, ±7 gün) eşleşmemiş bir çıkış zaten varsa yeni kayıt açılmaz, ona bağlanır.
  ctx.payPayable = async (u, ws, id, body = {}) => {
    need(u, 'finance.w'); need(u, 'inf.cost'); const r = payableRow(id, ws);
    if (r.status !== 'bekliyor') throw new HttpErr(409, 'Bu kayıt ödenmeye uygun değil (' + r.status + ')');
    if (!r.doc_received && r.doc_type !== 'yok' && !body.confirm_no_doc) throw new HttpErr(409, 'Fatura/makbuz henüz gelmedi. Belgesiz ödemek için ayrıca onay verin.');
    const date = isDate(body.date) ? body.date : today();
    const bd = payBreakdown(r.payment_method, r.amount); const pmL = PAY_METHODS[r.payment_method]?.short;
    let px = null;
    if (body.parasut?.account_id) {
      if (r.parasut_tx_ext) throw new HttpErr(409, 'Bu ödeme Paraşüt’e zaten işlenmiş');
      if (!ctx.parasutCashOut) throw new HttpErr(400, 'Paraşüt bağlantısı hazır değil');
      px = await ctx.parasutCashOut(u, ws, { account_id: String(body.parasut.account_id), date, amount: bd.bank_out, description: String(body.parasut.description || '').slice(0, 200) || `Influencer ödemesi #${r.id}` });
      if (payableRow(id, ws).status !== 'bekliyor') throw new HttpErr(409, 'Bu kayıt bu sırada başka bir işlemle ödendi');
    }
    // Hesaptan çıkan tutar (bank_out) tek kayıt; ajansın ayrıca beyan edeceği tevkifat / gider pusulası stopajı ayrı kayıt.
    // İstisnada stopajı banka keser: ayrı vergi kaydı yoktur. Beklenen brüt kâr değişmez.
    const ins = (cat, amt, note) => run('INSERT INTO finance_entries(ws,campaign_id,kind,category,amount,currency,fx_rate,fx_date,date,status,influencer_id,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ws, r.campaign_id, 'payment', cat, amt, r.currency, r.fx_rate || 1, date, date, 'gerçekleşti', r.influencer_id, note, u.id, now()).lastInsertRowid;
    const fe = ins('Influencer', bd.bank_out, `Influencer ödemesi #${r.id}${pmL ? ' · ' + pmL : ''}${bd.bank_withholding ? ' · istisna hesabına brüt, stopajı banka keser' : ''}${r.doc_no ? ' · belge ' + r.doc_no : ''}`);
    const feTax = bd.to_state > 0 ? ins(bd.stopaj ? 'Stopaj (vergi dairesi)' : 'KDV tevkifatı (vergi dairesi)', bd.to_state, `Influencer ödemesi #${r.id} · ${pmL} · muhtasar/KDV beyannamesiyle ödenecek`) : null;
    run("UPDATE influencer_payables SET status='odendi', paid_at=?, finance_entry_id=?, parasut_tx_ext=COALESCE(?, parasut_tx_ext), parasut_account_ext=COALESCE(?, parasut_account_ext) WHERE id=?", date, fe, px?.external_id || null, px?.account_ext_id || null, r.id);
    if (px?.tx_id) run("UPDATE parasut_transactions SET match_kind='payable', match_id=?, match_status='eslesti', match_label=?, finance_entry_id=?, matched_by=?, matched_at=? WHERE id=?", String(r.id), `Influencer ödemesi · ${one('SELECT name FROM influencers WHERE id=?', r.influencer_id)?.name || ''}`, fe, u.id, now(), px.tx_id);
    audit(u, ws, 'influencer ödemesi yapıldı', 'influencer ödemesi', r.id, { amount: r.amount, paid: bd.bank_out, tax: bd.to_state, bank_withholding: bd.bank_withholding, method: r.payment_method, currency: r.currency, finance_entry: fe, tax_entry: feTax, parasut: px ? { linked: px.linked, tx: px.external_id } : null, without_doc: !r.doc_received && r.doc_type !== 'yok' });
    return { ok: true, finance_entry_id: fe, tax_entry_id: feTax, breakdown: bd, parasut: px };
  };
  R('POST', '/api/payables/:id/pay', async ({ u, ws, p, body }) => ctx.payPayable(u, ws, p.id, body));

  // ======================================================================
  // 3) Kampanya sonuç raporu (müşteri versiyonunda alış fiyatı/marj yok)
  // ======================================================================
  function campaignReport(c, { internal }) {
    const q = one('SELECT * FROM quotes WHERE id=?', c.quote_id);
    const lines = q ? all('SELECT * FROM quote_lines WHERE quote_id=?', q.id) : [];
    const t = q ? quoteTotals(q, lines) : { subtotal: 0, net: 0 };
    const factor = t.subtotal > 0 ? t.net / t.subtotal : 0; // hizmet bedeli + indirim satırlara orantılı dağıtılır
    const lineFor = (d) => lines.find((l) => l.influencer_id === d.influencer_id && l.item_type === d.type);
    const dels = all('SELECT d.*, i.name influencer FROM deliverables d LEFT JOIN influencers i ON i.id=d.influencer_id WHERE d.campaign_id=? ORDER BY i.name, d.type, d.id', c.id).map((d) => {
      const m = parseMetrics(d.metrics); const eng = engagementOf(m); const l = lineFor(d);
      const spend = l ? r2(l.unit_price * factor) : null;
      const base = m['erişim'] ?? m.izlenme;
      const row = {
        id: d.id, influencer: d.influencer, type: d.type, type_tr: ITEMS_TR[d.type] || d.type, status: d.status, publish_date: d.publish_date, link: d.link,
        metrics: m, engagement: eng, has_data: METRIC_KEYS.some((k) => m[k] !== null),
        er: eng !== null && base ? r2(eng / base * 100) : null,
        spend, cpm: spend !== null && m.izlenme ? r2(spend / m.izlenme * 1000) : null, cpe: spend !== null && eng ? r2(spend / eng) : null,
        cpc: spend !== null && m['tıklama'] ? r2(spend / m['tıklama']) : null,
      };
      if (internal) { row.cost = l ? r2(l.unit_cost || 0) : null; row.cost_cpe = row.cost !== null && eng ? r2(row.cost / eng) : null; }
      return row;
    });
    const withViews = dels.filter((d) => d.metrics.izlenme !== null && d.spend !== null);
    const withEng = dels.filter((d) => d.engagement !== null && d.spend !== null);
    const sum = (arr, f) => arr.reduce((a, x) => a + (f(x) || 0), 0);
    const views = dels.some((d) => d.metrics.izlenme !== null) ? sum(dels, (d) => d.metrics.izlenme) : null;
    const eng = dels.some((d) => d.engagement !== null) ? sum(dels, (d) => d.engagement) : null;
    const clicks = dels.some((d) => d.metrics['tıklama'] !== null) ? sum(dels, (d) => d.metrics['tıklama']) : null;
    const conv = dels.some((d) => d.metrics['dönüşüm'] !== null) ? sum(dels, (d) => d.metrics['dönüşüm']) : null;
    const ers = dels.filter((d) => d.er !== null).map((d) => d.er);
    const meta = one('SELECT billing, last_metrics, last_sync_at FROM meta_ad_links WHERE campaign_id=?', c.id);
    const totals = {
      contents: dels.length, contents_with_data: dels.filter((d) => d.has_data).length,
      investment: r2(t.net), views, engagement: eng, clicks, conversions: conv,
      avg_er: ers.length ? r2(ers.reduce((a, b) => a + b, 0) / ers.length) : null,
      cpm: withViews.length && sum(withViews, (d) => d.metrics.izlenme) ? r2(sum(withViews, (d) => d.spend) / sum(withViews, (d) => d.metrics.izlenme) * 1000) : null,
      cpe: withEng.length && sum(withEng, (d) => d.engagement) ? r2(sum(withEng, (d) => d.spend) / sum(withEng, (d) => d.engagement)) : null,
    };
    if (internal) totals.cost_cpe = (() => { const w = dels.filter((d) => d.cost_cpe !== null); const e = sum(w, (d) => d.engagement); return w.length && e ? r2(sum(w, (d) => d.cost) / e) : null; })();
    const brand = one('SELECT name FROM brands WHERE id=?', c.brand_id)?.name || '';
    return {
      campaign: { id: c.id, name: c.name, start_date: c.start_date, end_date: c.end_date, currency: c.currency }, brand, deliverables: dels, totals,
      meta_ads: meta?.last_metrics ? { ...JSON.parse(meta.last_metrics), synced_at: meta.last_sync_at } : null,
      notes: [
        'Erişim değerleri içerik bazındadır; aynı kişi birden fazla içeriği görebileceği için toplanıp "tekil kampanya erişimi" olarak gösterilmez.',
        'Maliyet metrikleri (CPM, etkileşim başı maliyet) markanın içerik başına yatırımına göre hesaplanır; hizmet bedeli ve indirim içeriklere orantılı dağıtılır.',
        'Boş alan = veri yok, 0 = ölçülmüş sıfır. Verisi olmayan içerikler ortalamalara katılmaz.',
      ],
    };
  }
  function reportHtml(rep) {
    const cur = rep.campaign.currency; const T = rep.totals;
    const kpi = (l, v) => `<div class="k"><span>${l}</span><b>${v}</b></div>`;
    return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(rep.brand)} · ${esc(rep.campaign.name)} · Sonuç raporu</title>
<style>@page{size:A4;margin:16mm}body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#23131d;margin:32px}h1{color:#db0175;margin:0}h2{font-size:16px;margin:22px 0 8px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.k{background:#fde8f3;border-radius:10px;padding:10px 12px}.k span{display:block;font-size:12px;color:#735768}.k b{font-size:18px}
table{width:100%;border-collapse:collapse;font-size:12px}td,th{padding:6px;border-bottom:1px solid #f1d4e4;text-align:left}td.n,th.n{text-align:right}.muted{color:#735768;font-size:11px}@media print{button{display:none}}</style></head><body>
<button onclick="print()">PDF olarak kaydet</button>
<div style="display:flex;align-items:center;gap:14px;margin:14px 0 4px"><img src="/infy-logo.png" alt="Infy" style="height:34px"><h1>Kampanya Sonuç Raporu</h1></div>
<p><b>${esc(rep.brand)}</b> · ${esc(rep.campaign.name)}${rep.campaign.start_date ? ' · ' + esc(rep.campaign.start_date) + (rep.campaign.end_date ? ' → ' + esc(rep.campaign.end_date) : '') : ''}</p>
<div class="kpis">${kpi('Toplam yatırım (KDV hariç)', money(T.investment, cur))}${kpi('Toplam izlenme', numf(T.views))}${kpi('Toplam etkileşim', numf(T.engagement))}${kpi('Ortalama etkileşim oranı', T.avg_er == null ? '—' : '%' + numf(T.avg_er))}
${kpi('CPM (1.000 izlenme)', money(T.cpm, cur))}${kpi('Etkileşim başı maliyet', money(T.cpe, cur))}${kpi('Tıklama', numf(T.clicks))}${kpi('Veri olan içerik', `${T.contents_with_data} / ${T.contents}`)}</div>
${rep.meta_ads ? `<h2>Meta reklam sonuçları</h2><div class="kpis">${kpi('Gösterim', numf(rep.meta_ads.impressions))}${kpi('Erişim', numf(rep.meta_ads.reach))}${kpi('Tıklama', numf(rep.meta_ads.clicks))}${kpi('Reklam harcaması', money(rep.meta_ads.spend, rep.meta_ads.currency || cur))}</div>` : ''}
<h2>İçerik bazında</h2><table><tr><th>Üretici</th><th>İçerik</th><th>Yayın</th><th class="n">İzlenme</th><th class="n">Erişim</th><th class="n">Etkileşim</th><th class="n">ER</th><th class="n">CPM</th><th class="n">Etkileşim başı</th></tr>
${rep.deliverables.map((d) => `<tr><td>${esc(d.influencer || '-')}</td><td>${esc(d.type_tr)}${d.link ? ` · <a href="${esc(d.link)}">link</a>` : ''}</td><td>${esc(d.publish_date || '—')}</td><td class="n">${numf(d.metrics.izlenme)}</td><td class="n">${numf(d.metrics['erişim'])}</td><td class="n">${numf(d.engagement)}</td><td class="n">${d.er == null ? '—' : '%' + numf(d.er)}</td><td class="n">${money(d.cpm, cur)}</td><td class="n">${money(d.cpe, cur)}</td></tr>`).join('')}</table>
${rep.notes.map((n) => `<p class="muted">${esc(n)}</p>`).join('')}</body></html>`;
  }
  const clientReport = (rep) => { const r = structuredClone(rep); for (const d of r.deliverables) { delete d.cost; delete d.cost_cpe; } delete r.totals.cost_cpe; return r; };
  R('GET', '/api/campaigns/:id/report', ({ u, ws, p }) => campaignReport(campOf(p.id, ws), { internal: can(u, 'inf.cost') }));
  R('GET', '/api/campaigns/:id/report/export', ({ u, ws, p }) => {
    const c = campOf(p.id, ws); audit(u, ws, 'sonuç raporu dışa aktar', 'kampanya', c.id, { format: 'html' });
    return { __html: reportHtml(clientReport(campaignReport(c, { internal: false }))) };
  });
  R('GET', '/api/campaigns/:id/report/pdf', async ({ u, ws, p }) => {
    const c = campOf(p.id, ws);
    const html = reportHtml(clientReport(campaignReport(c, { internal: false }))).replace('src="/infy-logo.png"', `src="file://${ctx.ROOT}/public/infy-logo.png"`).replace('<button onclick="print()">PDF olarak kaydet</button>', '');
    const pdf = await renderHtmlToPdf(html); audit(u, ws, 'sonuç raporu pdf indir', 'kampanya', c.id, { bytes: pdf.length });
    return { __pdf: pdf, filename: `${c.name}-sonuc-raporu.pdf`.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ._-]+/g, '_') };
  });
  // Müşteri portalı: aynı paylaşım bağlantısıyla rapor (maliyet alanları hiç hesaplanmaz)
  R('GET', '/api/client/:token/report', ({ p }) => {
    const s = one('SELECT * FROM share_links WHERE token=? AND revoked=0', p.token); if (!s) throw new HttpErr(404, 'Bağlantı geçersiz');
    return clientReport(campaignReport(one('SELECT * FROM campaigns WHERE id=?', s.campaign_id), { internal: false }));
  }, { pub: true });

  // Ekran görüntüsünden performans okuma (OpenAI görsel) — kaydetmez, öneri döner
  const METRICS_SCHEMA = { type: 'object', additionalProperties: false, required: [...METRIC_KEYS, 'notes'], properties: { ...Object.fromEntries(METRIC_KEYS.map((k) => [k, { type: ['number', 'null'] }])), notes: { type: 'string' } } };
  R('POST', '/api/deliverables/:id/metrics/read', async ({ u, ws, p, body }) => {
    need(u, 'deliv.w'); const d = delivInWs(p.id, ws);
    let img = String(body.image || '');
    if (!img) throw new HttpErr(400, 'Ekran görüntüsü gerekli');
    if (!img.startsWith('data:')) img = `data:${body.mime || 'image/png'};base64,${img}`;
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(img)) throw new HttpErr(400, 'Yalnızca PNG, JPG, WEBP veya GIF ekran görüntüsü okunabilir');
    if (img.length > 14e6) throw new HttpErr(413, 'Görsel çok büyük (en fazla ~10 MB)');
    if (!aiProvider()) throw new HttpErr(503, 'Ekran görüntüsü okuma için Claude API anahtarı gerekli (ajans sahibi Ayarlar › Entegrasyonlar › Infy Asistan kartından girer). Değerleri elle de girebilirsin.');
    const r = await callAI(
      'Sen bir sosyal medya istatistik okuyucususun. Görseldeki Instagram/TikTok/YouTube içerik istatistiklerini oku. Yalnızca görselde açıkça yazan sayıları döndür; görünmeyen veya emin olmadığın alanlar için null ver, tahmin etme. "1,2B" = 1200, "3,4 Mn" = 3400000 gibi Türkçe kısaltmaları sayıya çevir. Eşleme: Görüntüleme/Oynatma/Views=izlenme, Erişilen hesaplar/Reach=erişim, Beğeni=beğeni, Yorum=yorum, Kaydetme=kaydetme, Paylaşım/Gönderme=gönderme, Bağlantı tıklaması=tıklama. notes alanına okuma hakkında kısa Türkçe not yaz.',
      [{ role: 'user', content: [{ type: 'input_text', text: `İçerik türü: ${ITEMS_TR[d.type] || d.type}. İstatistikleri oku.` }, { type: 'input_image', image_url: img }] }],
      'content_metrics', METRICS_SCHEMA, { fast: true });
    audit(u, ws, 'ekran görüntüsünden metrik oku', 'içerik', d.id, { model: r.model, provider: r.provider });
    const metrics = parseMetrics(r.data);
    return { proposed: metrics, current: parseMetrics(d.metrics), notes: r.data.notes || '', model: r.model, provider: r.provider, saved: false };
  });

  // ======================================================================
  // 4) Influencer karnesi + bütçeye göre öneri
  // ======================================================================
  function scorecard(ws, infId, u) {
    const dels = all('SELECT d.*, c.quote_id FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE c.ws=? AND d.influencer_id=?', ws, infId);
    const campaigns = new Set(dels.map((d) => d.campaign_id)).size;
    // Ölçülen: teslim edilmiş ya da teslim tarihi geçtiği hâlde hâlâ teslim edilmemiş içerikler (ikincisi geç sayılır)
    const t0 = today();
    const withDue = dels.filter((d) => d.due_date && (d.delivered_at || (d.due_date < t0 && NOT_DELIVERED.includes(d.status))));
    const onTime = withDue.filter((d) => d.delivered_at && d.delivered_at.slice(0, 10) <= d.due_date).length;
    const revisions = dels.length ? one(`SELECT COUNT(*) n FROM approvals a JOIN deliverables d ON d.id=a.deliverable_id JOIN campaigns c ON c.id=d.campaign_id WHERE c.ws=? AND d.influencer_id=? AND a.decision='revize'`, ws, infId).n : 0;
    const showCost = can(u, 'inf.cost');
    const perf = dels.map((d) => {
      const m = parseMetrics(d.metrics); const eng = engagementOf(m); const base = m['erişim'] ?? m.izlenme;
      const l = one('SELECT l.*, q.service_fee_pct, q.discount, q.id qid FROM quote_lines l JOIN quotes q ON q.id=l.quote_id WHERE l.quote_id=? AND l.influencer_id=? AND l.item_type=? LIMIT 1', d.quote_id, infId, d.type);
      return { eng, er: eng !== null && base ? eng / base * 100 : null, price: l ? l.unit_price : null, cost: l ? l.unit_cost : null };
    });
    const ers = perf.filter((x) => x.er !== null).map((x) => x.er);
    const pe = perf.filter((x) => x.eng && x.price !== null); const engSum = pe.reduce((a, x) => a + x.eng, 0);
    const ce = perf.filter((x) => x.eng && x.cost !== null && x.cost > 0); const ceSum = ce.reduce((a, x) => a + x.eng, 0);
    const avgEr = ers.length ? ers.reduce((a, b) => a + b, 0) / ers.length : null;
    const onTimeRate = withDue.length ? onTime / withDue.length * 100 : null;
    const revPer = dels.length ? revisions / dels.length : null;
    // Puan: veri yoksa hesaplanmaz. Ağırlıklar: zamanında teslim %40, revizyon %20, etkileşim oranı %40 (%%5 ER = tam puan)
    const parts = [];
    if (onTimeRate !== null) parts.push([0.4, onTimeRate / 100]);
    if (revPer !== null && dels.length) parts.push([0.2, 1 / (1 + revPer)]);
    if (avgEr !== null) parts.push([0.4, Math.min(avgEr / 5, 1)]);
    const w = parts.reduce((a, [x]) => a + x, 0);
    const score = parts.length >= 2 ? Math.round(parts.reduce((a, [x, v]) => a + x * v, 0) / w * 100) : null;
    const out = {
      campaigns, deliverables: dels.length, published: dels.filter((d) => d.status === 'yayinda').length,
      on_time: { measured: withDue.length, on_time: onTime, rate: onTimeRate === null ? null : r2(onTimeRate) },
      revisions, revisions_per_content: revPer === null ? null : r2(revPer),
      avg_er: avgEr === null ? null : r2(avgEr), contents_with_metrics: ers.length,
      cpe_client: pe.length && engSum ? r2(pe.reduce((a, x) => a + x.price, 0) / engSum) : null,
      score, score_note: score === null ? 'Puan için en az iki ölçüt gerekli (teslim tarihi, revizyon, etkileşim verisi).' : 'Zamanında teslim %40 · revizyon %20 · etkileşim oranı %40 (ER %5 ve üzeri tam puan).',
    };
    if (showCost) out.cpe_cost = ce.length && ceSum ? r2(ce.reduce((a, x) => a + x.cost, 0) / ceSum) : null;
    return out;
  }
  R('GET', '/api/influencers/:id/scorecard', ({ u, ws, p }) => { owned('influencers', p.id, ws); return scorecard(ws, +p.id, u); });
  R('GET', '/api/recommend', ({ u, ws, query }) => {
    const budget = num(query.budget); const n = Math.max(1, Math.min(20, +query.n || 5)); const type = query.item_type || 'reels';
    const tn = ctx.trNorm;
    const cands = all('SELECT * FROM influencers WHERE ws=?', ws).filter((i) => (!query.city || tn(i.city).includes(tn(query.city))) && (!query.category || tn(i.categories).includes(tn(query.category))));
    const scored = [];
    for (const i of cands) {
      const price = one('SELECT sell_price, currency FROM prices WHERE influencer_id=? AND item_type=? AND sell_price IS NOT NULL ORDER BY id DESC LIMIT 1', i.id, type);
      if (!price?.sell_price) continue;
      if (query.currency && price.currency !== query.currency) continue;
      const acc = one('SELECT MAX(followers) f, MAX(er) er, MAX(avg_views) v FROM accounts WHERE influencer_id=?', i.id);
      const sc = scorecard(ws, i.id, u);
      // Verimlilik: geçmiş etkileşim başı maliyet varsa o; yoksa beklenen etkileşim / fiyat
      let expEng = null, basis;
      if (sc.cpe_client) { expEng = price.sell_price / sc.cpe_client; basis = `geçmiş kampanyalarda etkileşim başı ${money(sc.cpe_client, price.currency)}`; }
      else if (acc?.f && acc?.er) { expEng = acc.f * acc.er / 100; basis = `takipçi × ER tahmini (${numf(acc.f)} × %${numf(acc.er)})`; }
      else if (acc?.v) { expEng = acc.v * 0.03; basis = `ortalama izlenme × %3 tahmini`; }
      else if (acc?.f) { expEng = acc.f * 0.02; basis = `takipçi × varsayılan %2 ER (ER girilmemiş — düşük güven)`; }
      if (expEng === null) continue;
      const confidence = sc.cpe_client ? 'yüksek' : acc?.er ? 'orta' : 'düşük';
      scored.push({ id: i.id, name: i.name, city: i.city, categories: i.categories, followers: acc?.f ?? null, er: acc?.er ?? null, price: price.sell_price, currency: price.currency, expected_engagement: Math.round(expEng), engagement_per_1000: r2(expEng / price.sell_price * 1000), score: sc.score, basis, confidence });
    }
    const confRank = { 'yüksek': 0, orta: 1, 'düşük': 2 };
    // Önce veri güveni (gerçek kampanya verisi > girilmiş ER > varsayım), sonra 1.000 TL başına beklenen etkileşim
    scored.sort((a, b) => confRank[a.confidence] - confRank[b.confidence] || b.engagement_per_1000 - a.engagement_per_1000 || (b.score ?? -1) - (a.score ?? -1));
    const picked = []; let total = 0;
    for (const s of scored) { if (picked.length >= n) break; if (budget && total + s.price > budget) continue; picked.push(s); total += s.price; }
    return { item_type: type, budget: budget || null, total: r2(total), remaining: budget ? r2(budget - total) : null, picked, considered: scored.length, note: 'Sıralama 1.000 TL başına beklenen etkileşime göredir. Fiyatlar satış fiyatıdır; hizmet bedeli ve KDV hariçtir.' };
  });

  // ======================================================================
  // 5) İçerik takvimi (tüm kampanyalar)
  // ======================================================================
  R('GET', '/api/calendar', ({ ws, query }) => {
    runReminders();
    const month = /^\d{4}-\d{2}$/.test(query.month || '') ? query.month : today().slice(0, 7);
    const from = month + '-01'; const [y, m] = month.split('-').map(Number); const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const t = today();
    const flag = (d) => ({ ...d, late_delivery: !!(d.due_date && d.due_date < t && NOT_DELIVERED.includes(d.status)), late_publish: !!(d.publish_date && d.publish_date < t && d.status !== 'yayinda'), status_tr: DSTAT_TR[d.status] || d.status, type_tr: ITEMS_TR[d.type] || d.type });
    const base = 'SELECT d.id, d.campaign_id, c.brand_id, d.influencer_id, d.type, d.status, d.due_date, d.publish_date, d.version, c.name campaign, b.name brand, i.name influencer FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=d.influencer_id WHERE c.ws=?';
    const items = all(`${base} AND ((d.due_date BETWEEN ? AND ?) OR (d.publish_date BETWEEN ? AND ?)) ORDER BY COALESCE(d.publish_date, d.due_date)`, ws, from, to, from, to).map(flag);
    const late = all(`${base} AND ((d.due_date < ? AND d.status IN (${NOT_DELIVERED.map(() => '?').join(',')})) OR (d.publish_date < ? AND d.status != 'yayinda')) ORDER BY COALESCE(d.due_date, d.publish_date)`, ws, t, ...NOT_DELIVERED, t).map(flag);
    const unscheduled = one(`SELECT COUNT(*) n FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE c.ws=? AND d.due_date IS NULL AND d.publish_date IS NULL AND d.status != 'yayinda'`, ws).n;
    // Çekim ve paylaşım takviminden gelenler. Bir kampanya içeriğine bağlı paylaşım varsa o içeriğin yayın tarihi ayrıca gösterilmez.
    const flt = Object.fromEntries(['brand_id', 'campaign_id', 'influencer_id'].filter((k) => /^\d+$/.test(query[k] || '')).map((k) => [k, +query[k]]));
    const match = (x) => Object.entries(flt).every(([k, v]) => x[k] === v);
    const shootsIn = (a, b) => (ctx.listShoots ? ctx.listShoots(ws, { from: a, to: b }) : []).filter(match).map((x) => ({ id: x.id, date: x.date, start_time: x.start_time, end_time: x.end_time, status: x.status, influencer: x.influencer, handle: x.handle, title: x.title, brand: x.brand, campaign: x.campaign, campaign_id: x.campaign_id, location: x.location, address: x.address, maps_url: x.maps_url, assignee: x.assignee }));
    const postsIn = (a, b) => (ctx.listPosts ? ctx.listPosts(ws, { from: a, to: b, active: 1 }) : []).filter(match).map((x) => ({ id: x.id, date: x.date, time: x.time, status: x.status, status_tr: x.status_tr, influencer: x.influencer, handle: x.handle, title: x.title, brand: x.brand, campaign: x.campaign, campaign_id: x.campaign_id, deliverable_id: x.deliverable_id, platform: x.platform, platform_tr: x.platform_tr, type_tr: x.type_tr, link: x.link }));
    const covered = new Set(all("SELECT p.deliverable_id FROM posts p WHERE p.ws=? AND p.deliverable_id IS NOT NULL AND p.status!='iptal'", ws).map((r) => r.deliverable_id));
    const fItems = (list) => list.filter(match).map((d) => ({ ...d, publish_planned: covered.has(d.id) }));
    const shoots = shootsIn(from, to); const posts = postsIn(from, to);
    // Bugün + 7 gün gündemi (ay dışına taşabilir)
    const aEnd = new Date(Date.parse(t + 'T12:00:00Z') + 7 * 864e5).toISOString().slice(0, 10);
    const agItems = fItems(all(`${base} AND ((d.due_date BETWEEN ? AND ?) OR (d.publish_date BETWEEN ? AND ?)) AND d.status!='yayinda'`, ws, t, aEnd, t, aEnd).map(flag));
    const agenda = [
      ...shootsIn(t, aEnd).filter((x) => !['iptal', 'cekildi'].includes(x.status)).map((x) => ({ kind: 'shoot', date: x.date, time: x.start_time, ...x })),
      ...postsIn(t, aEnd).filter((x) => x.status !== 'paylasildi').map((x) => ({ kind: 'post', date: x.date, ...x })),
      ...agItems.filter((d) => d.publish_date >= t && d.publish_date <= aEnd && !d.publish_planned).map((d) => ({ kind: 'publish', date: d.publish_date, time: null, ...d })),
      ...agItems.filter((d) => d.due_date >= t && d.due_date <= aEnd && NOT_DELIVERED.includes(d.status)).map((d) => ({ kind: 'due', date: d.due_date, time: null, ...d })),
    ].sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
    return { month, from, to, today: t, items: fItems(items), late, unscheduled, shoots, posts, agenda, filters: flt };
  });

  // ======================================================================
  // 6) Meta Ads harcama eşitleme (Marketing API insights)
  // ======================================================================
  const metaCfg = () => ({ token: process.env.META_ACCESS_TOKEN || '', version: process.env.META_API_VERSION || 'v26.0', base: (process.env.META_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/$/, '') });
  // META_ACCESS_TOKEN yoksa panelin Meta bağlantısı (kullanıcı anahtarı) kullanılır; bunun için bağlantıda ads_read izni gerekir.
  const metaAdsWs = () => (ctx.metaDiscoveryWs ? ctx.metaDiscoveryWs() : null);
  ctx.metaStatus = () => ({ configured: !!metaCfg().token || !!metaAdsWs(), via_connection: !metaCfg().token && !!metaAdsWs(), api_version: metaCfg().version });
  R('GET', '/api/campaigns/:id/meta', ({ u, ws, p }) => {
    need(u, 'finance.r'); const c = campOf(p.id, ws);
    const l = one('SELECT * FROM meta_ad_links WHERE campaign_id=?', c.id);
    return { ...ctx.metaStatus(), link: l ? { ...l, last_metrics: l.last_metrics ? JSON.parse(l.last_metrics) : null } : null };
  });
  R('PUT', '/api/campaigns/:id/meta', ({ u, ws, p, body }) => {
    need(u, 'finance.w'); const c = campOf(p.id, ws);
    const ids = String(body.meta_campaign_ids || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!ids.length) { run('DELETE FROM meta_ad_links WHERE campaign_id=?', c.id); audit(u, ws, 'meta bağlantısı kaldır', 'kampanya', c.id); return { ok: true, removed: true }; }
    if (ids.some((x) => !/^\d{5,25}$/.test(x))) throw new HttpErr(400, 'Meta kampanya kimlikleri yalnızca rakamlardan oluşmalı (Reklam Yöneticisi › Kampanya kimliği)');
    const billing = body.billing === 'musteri' ? 'musteri' : 'ajans';
    run(`INSERT INTO meta_ad_links(campaign_id,ad_account_id,meta_campaign_ids,billing,fx_rate,updated_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(campaign_id) DO UPDATE SET ad_account_id=excluded.ad_account_id, meta_campaign_ids=excluded.meta_campaign_ids, billing=excluded.billing, fx_rate=excluded.fx_rate, updated_at=excluded.updated_at`,
      c.id, body.ad_account_id || null, ids.join(','), billing, num(body.fx_rate) || null, now());
    audit(u, ws, 'meta bağlantısı kaydet', 'kampanya', c.id, { ids, billing }); return { ok: true };
  });
  R('POST', '/api/campaigns/:id/meta/sync', async ({ u, ws, p }) => {
    need(u, 'finance.w'); const c = campOf(p.id, ws);
    const l = one('SELECT * FROM meta_ad_links WHERE campaign_id=?', c.id);
    if (!l) throw new HttpErr(400, 'Önce bu kampanyaya Meta kampanya kimliği bağlayın');
    const cfg = metaCfg(); const viaWs = !cfg.token ? metaAdsWs() : null;
    if (!cfg.token && !viaWs) throw new HttpErr(400, 'Meta Ads bağlı değil: Ayarlar › Meta bağlantısını kurun (ads_read izniyle) ya da sunucuya META_ACCESS_TOKEN ekleyin');
    const results = []; const tot = { spend: 0, impressions: 0, reach: 0, clicks: 0, currency: null };
    try {
      for (const mid of l.meta_campaign_ids.split(',')) {
        const url = `${cfg.base}/${cfg.version}/${mid}/insights?` + new URLSearchParams({ fields: 'campaign_name,spend,impressions,reach,clicks,account_currency,date_start,date_stop', date_preset: 'maximum' });
        let r, d;
        if (viaWs) {
          try { d = await ctx.metaGraph(viaWs, `/${mid}/insights`, { token: 'user', params: { fields: 'campaign_name,spend,impressions,reach,clicks,account_currency,date_start,date_stop', date_preset: 'maximum' } }); }
          catch (e) {
            if (e instanceof HttpErr) throw e;
            const m = e.meta || {}; const perm = m.code === 10 || m.code === 200 || m.code === 100 && /permission|ads_read|ads_management/i.test(m.message || '');
            throw new HttpErr(m.code === 190 ? 401 : 502, perm ? `Meta bağlantısında reklam okuma izni (ads_read) yok. Meta uygulamasına ads_read ekleyip Ayarlar › Meta bağlantısını yeniden bağlayın. (${mid})` : `Meta API hatası (${mid}): ${e.message}${m.code === 190 ? ' — Meta bağlantısını yenileyin' : ''}`);
          }
        } else {
          try { r = await fetch(url, { headers: { Authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(20_000) }); }
          catch { throw new HttpErr(502, 'Meta API’ye ulaşılamadı. İnternet bağlantısını kontrol edip tekrar deneyin.'); }
          d = await r.json().catch(() => ({}));
          if (!r.ok) { const e = d.error || {}; throw new HttpErr(e.code === 190 ? 401 : 502, `Meta API hatası (${mid}): ${e.message || r.status}${e.code === 190 ? ' — erişim belirtecini yenileyin' : ''}`); }
        }
        const row = d.data?.[0] || {};
        const m = { id: mid, name: row.campaign_name || null, spend: r2(+row.spend || 0), impressions: +row.impressions || 0, reach: +row.reach || 0, clicks: +row.clicks || 0, currency: row.account_currency || c.currency, from: row.date_start || null, to: row.date_stop || null };
        if (tot.currency && tot.currency !== m.currency) throw new HttpErr(400, 'Bağlı Meta kampanyaları farklı para birimlerinde; ayrı kampanyalara bağlayın');
        tot.currency = m.currency; tot.spend = r2(tot.spend + m.spend); tot.impressions += m.impressions; tot.reach += m.reach; tot.clicks += m.clicks;
        results.push(m);
      }
      let rate = 1;
      if (tot.currency !== c.currency) { rate = num(l.fx_rate); if (!rate) throw new HttpErr(400, `Meta hesabı ${tot.currency}, kampanya ${c.currency}: Meta bağlantısına kur girin`); }
      let entries = 0;
      if (l.billing === 'ajans') {
        for (const m of results) {
          const ext = `${c.id}:${m.id}`;
          const ex = one("SELECT id FROM finance_entries WHERE external_source='meta' AND external_id=?", ext);
          const note = `Meta kampanya ${m.id}${m.name ? ' (' + m.name + ')' : ''}: ${m.impressions.toLocaleString('tr-TR')} gösterim, ${m.clicks.toLocaleString('tr-TR')} tıklama`;
          if (ex) run("UPDATE finance_entries SET amount=?, currency=?, fx_rate=?, fx_date=?, date=?, note=?, status='gerçekleşti', synced_at=? WHERE id=?", m.spend, m.currency, rate, today(), m.to || today(), note, now(), ex.id);
          else run('INSERT INTO finance_entries(ws,campaign_id,kind,category,amount,currency,fx_rate,fx_date,date,status,note,external_id,external_source,synced_at,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            ws, c.id, 'cost', 'Meta reklam', m.spend, m.currency, rate, today(), m.to || today(), 'gerçekleşti', note, ext, 'meta', now(), u.id, now());
          entries++;
        }
      } else {
        // Reklam bütçesini müşteri doğrudan ödüyor: ajans maliyeti değildir, önceki eşitleme kayıtları iptal edilir (silinmez)
        entries = -run("UPDATE finance_entries SET status='iptal', synced_at=? WHERE external_source='meta' AND campaign_id=? AND status!='iptal'", now(), c.id).changes;
      }
      run('UPDATE meta_ad_links SET last_metrics=?, last_sync_at=?, last_error=NULL WHERE campaign_id=?', JSON.stringify(tot), now(), c.id);
      audit(u, ws, 'meta eşitle', 'kampanya', c.id, { spend: tot.spend, currency: tot.currency, billing: l.billing });
      return { ok: true, totals: tot, campaigns: results, finance_entries: entries, billing: l.billing, finance: campaignFinance(c).gross_profit };
    } catch (e) {
      run('UPDATE meta_ad_links SET last_error=? WHERE campaign_id=?', e.message, c.id); throw e;
    }
  });

  // ======================================================================
  // 7) Influencer brief ve sözleşme (sürümlü; müşteri fiyatı/marj asla girmez)
  // ======================================================================
  function buildDocContent(c, inf, kind, body, u) {
    const brand = one('SELECT name FROM brands WHERE id=?', c.brand_id)?.name || '';
    const q = one('SELECT payment_term, ad_usage_months FROM quotes WHERE id=?', c.quote_id);
    const dels = all('SELECT type, due_date, publish_date, usage_months, usage_platform, paid_ad_permission, organic_usage FROM deliverables WHERE campaign_id=? AND influencer_id=? ORDER BY type, id', c.id, inf.id);
    if (!dels.length) throw new HttpErr(400, 'Bu kampanyada bu üreticiye ait içerik yok');
    const handle = one("SELECT handle, platform FROM accounts WHERE influencer_id=? ORDER BY followers DESC LIMIT 1", inf.id);
    const content = {
      kind, brand, campaign: c.name, campaign_dates: { start: c.start_date, end: c.end_date },
      influencer: { name: inf.name, handle: handle?.handle || null, platform: handle?.platform || null, manager: inf.manager || null, email: inf.contact_email || null },
      deliverables: dels.map((d) => ({ type: d.type, type_tr: ITEMS_TR[d.type] || d.type, due_date: d.due_date, publish_date: d.publish_date })),
      brief: String(body.brief ?? c.brief ?? ''), key_messages: String(body.key_messages || ''), dos: String(body.dos || ''), donts: String(body.donts || ''), hashtags: String(body.hashtags || ''),
      usage: {
        organic: dels.some((d) => d.organic_usage), paid_ads: dels.some((d) => d.paid_ad_permission),
        months: Math.max(0, ...dels.map((d) => d.usage_months || 0), q?.ad_usage_months || 0) || null,
        platform: dels.find((d) => d.usage_platform)?.usage_platform || (dels.some((d) => d.paid_ad_permission) ? 'Meta (Instagram/Facebook)' : null),
      },
    };
    if (kind === 'sozlesme') {
      // Ücret = influencer'a ödenecek tutar (alış). Müşteriye satış fiyatı, hizmet bedeli ve marj bu belgeye girmez.
      const pay = one("SELECT amount, currency, due_date FROM influencer_payables WHERE campaign_id=? AND influencer_id=? AND status!='iptal' ORDER BY id LIMIT 1", c.id, inf.id);
      const line = one('SELECT SUM(qty*COALESCE(unit_cost,0)) amt FROM quote_lines WHERE quote_id=? AND influencer_id=?', c.quote_id, inf.id);
      const qc = one('SELECT currency FROM quotes WHERE id=?', c.quote_id)?.currency || c.currency;
      const fee = body.fee !== undefined && body.fee !== '' ? num(body.fee) : pay?.amount ?? line?.amt ?? null;
      if (!(fee > 0)) throw new HttpErr(400, 'Sözleşme için influencer ücreti bulunamadı; ücret girin');
      content.fee = { amount: r2(fee), currency: body.fee_currency || pay?.currency || qc, vat_note: String(body.vat_note || 'Ücrete KDV dahil değildir; yasal kesintiler mevzuata göre uygulanır.') };
      content.payment = { days: Number.isFinite(+body.payment_days) && body.payment_days !== '' ? +body.payment_days : 30, doc: String(body.payment_doc || 'fatura veya serbest meslek makbuzu'), due_date: pay?.due_date || null };
      content.parties = { agency: String(body.agency_name || 'Infy'), influencer_legal_name: String(body.influencer_legal_name || inf.name) };
      content.extra_terms = String(body.extra_terms || '');
      content.exclusivity = String(body.exclusivity || '');
    }
    return content;
  }
  function docHtml(doc) {
    const c = doc.content; const isC = doc.kind === 'sozlesme';
    const li = (s) => String(s || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join('');
    const delivRows = c.deliverables.map((d) => `<tr><td>${esc(d.type_tr)}</td><td>${esc(d.due_date || 'Planlanacak')}</td><td>${esc(d.publish_date || 'Planlanacak')}</td></tr>`).join('');
    const usage = `${c.usage.organic ? 'Organik paylaşım' : ''}${c.usage.paid_ads ? `${c.usage.organic ? ' + ' : ''}ücretli reklamda kullanım${c.usage.months ? ` (${c.usage.months} ay, yayın tarihinden itibaren)` : ''}${c.usage.platform ? ` · ${esc(c.usage.platform)}` : ''}` : ''}` || 'Belirtilmedi';
    return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${isC ? 'Sözleşme' : 'Brief'} · ${esc(c.influencer.name)} · ${esc(c.campaign)}</title>
<style>@page{size:A4;margin:18mm}body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#23131d;margin:32px;line-height:1.5}h1{color:#db0175;margin:0;font-size:22px}h2{font-size:15px;margin:20px 0 6px;color:#b40160}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:6px;border-bottom:1px solid #f1d4e4;text-align:left}.muted{color:#735768;font-size:11px}.sig{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:40px}.sig div{border-top:1px solid #23131d;padding-top:6px}@media print{button{display:none}}</style></head><body>
<button onclick="print()">PDF olarak kaydet</button>
<div style="display:flex;align-items:center;gap:14px;margin:14px 0 4px"><img src="/infy-logo.png" alt="Infy" style="height:32px"><h1>${isC ? 'Influencer İş Birliği Sözleşmesi' : 'İçerik Brief’i'}</h1></div>
<p><b>${esc(c.brand)}</b> · ${esc(c.campaign)} · Sürüm ${doc.version} · ${esc(doc.created_at.slice(0, 10))}</p>
<p>${isC ? 'Taraflar' : 'Üretici'}: ${isC ? `<b>${esc(c.parties.agency)}</b> (“Ajans”) ile <b>${esc(c.parties.influencer_legal_name)}</b>${c.influencer.handle ? ' (@' + esc(c.influencer.handle) + ')' : ''} (“İçerik Üreticisi”)` : `<b>${esc(c.influencer.name)}</b>${c.influencer.handle ? ' · @' + esc(c.influencer.handle) : ''}`}</p>
<h2>${isC ? '1. Konu ve teslimler' : 'Teslimler'}</h2><table><tr><th>İçerik</th><th>Taslak teslim</th><th>Yayın</th></tr>${delivRows}</table>
${!isC ? `<h2>Brief</h2><p>${esc(c.brief || '—').replace(/\n/g, '<br>')}</p>${c.key_messages ? `<h2>Ana mesajlar</h2><ul>${li(c.key_messages)}</ul>` : ''}${c.dos ? `<h2>Yapılacaklar</h2><ul>${li(c.dos)}</ul>` : ''}${c.donts ? `<h2>Kaçınılacaklar</h2><ul>${li(c.donts)}</ul>` : ''}${c.hashtags ? `<h2>Etiketler ve hashtag’ler</h2><p>${esc(c.hashtags)}</p>` : ''}
<h2>Onay süreci</h2><p>Taslak, yayından önce Ajans’a iletilir; marka onayı alınmadan yayınlanmaz. Revizyon talepleri panelde sürüm numarasıyla takip edilir.</p><h2>Kullanım hakkı</h2><p>${usage}</p><p>İş birliği içeriklerinde yasal reklam işaretlemesi (#reklam / “Ücretli ortaklık” etiketi) zorunludur.</p>`
  : `<h2>2. Ücret ve ödeme</h2><p>İçerik Üreticisi’ne yukarıdaki teslimlerin tamamı için toplam <b>${money(c.fee.amount, c.fee.currency)}</b> ödenir. ${esc(c.fee.vat_note)}</p>
<p>Ödeme, tüm içeriklerin yayınlanması ve ${esc(c.payment.doc)} ibraz edilmesinden itibaren <b>${c.payment.days} gün</b> içinde yapılır.${c.payment.due_date ? ` Planlanan ödeme tarihi: ${esc(c.payment.due_date)}.` : ''}</p>
<h2>3. Kullanım hakkı</h2><p>${usage}. Süre bitiminde içerik ücretli reklamda kullanılmaz; uzatma ayrıca yazılı olarak anlaşılır.</p>
<h2>4. Onay ve revizyon</h2><p>Taslaklar yayından önce Ajans’a iletilir. Marka onayı alınmadan yayın yapılmaz. Brief dışına çıkmayan makul revizyon talepleri ücrete dahildir.</p>
<h2>5. Yasal işaretleme ve içerik kuralları</h2><p>İçerik Üreticisi ilgili mevzuata uygun reklam işaretlemesi yapar; yanıltıcı beyan, üçüncü kişi haklarını ihlal eden müzik/görsel ve markayı kötüleyen içerik kullanmaz.</p>
${c.exclusivity ? `<h2>6. Münhasırlık</h2><p>${esc(c.exclusivity)}</p>` : ''}${c.extra_terms ? `<h2>${c.exclusivity ? '7' : '6'}. Ek hükümler</h2><p>${esc(c.extra_terms).replace(/\n/g, '<br>')}</p>` : ''}
<h2>Gizlilik</h2><p>Taraflar kampanya bilgilerini ve bu sözleşmenin ticari koşullarını üçüncü kişilerle paylaşmaz.</p>
<div class="sig"><div>Ajans<br>${esc(c.parties.agency)}<br><br>İmza / Tarih</div><div>İçerik Üreticisi<br>${esc(c.parties.influencer_legal_name)}<br><br>İmza / Tarih</div></div>
<p class="muted" style="margin-top:28px">Bu metin panelden üretilmiş bir taslaktır; imzadan önce hukuki inceleme önerilir.</p>`}
</body></html>`;
  }
  const docRow = (id, ws) => { const r = one('SELECT * FROM influencer_docs WHERE id=? AND ws=?', id, ws); if (!r) throw new HttpErr(404, 'Kayıt bulunamadı'); return { ...r, content: JSON.parse(r.content) }; };
  const docPerm = (u, kind) => { if (kind === 'sozlesme') need(u, 'inf.cost'); else if (!can(u, 'campaign.w') && !can(u, 'deliv.w')) need(u, 'campaign.w'); };
  R('GET', '/api/campaigns/:id/docs', ({ u, ws, p }) => {
    const c = campOf(p.id, ws);
    return all('SELECT d.id, d.kind, d.version, d.influencer_id, d.created_at, i.name influencer, us.name created_by FROM influencer_docs d LEFT JOIN influencers i ON i.id=d.influencer_id LEFT JOIN users us ON us.id=d.created_by WHERE d.campaign_id=? ORDER BY i.name, d.kind, d.version DESC', c.id)
      .filter((d) => d.kind !== 'sozlesme' || can(u, 'inf.cost'));
  });
  R('POST', '/api/campaigns/:id/docs', ({ u, ws, p, body }) => {
    const kind = body.kind === 'sozlesme' ? 'sozlesme' : 'brief'; docPerm(u, kind);
    const c = campOf(p.id, ws); const inf = owned('influencers', body.influencer_id, ws);
    const content = buildDocContent(c, inf, kind, body, u);
    const version = (one('SELECT MAX(version) v FROM influencer_docs WHERE campaign_id=? AND influencer_id=? AND kind=?', c.id, inf.id, kind)?.v || 0) + 1;
    const id = run('INSERT INTO influencer_docs(ws,campaign_id,influencer_id,kind,version,content,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)', ws, c.id, inf.id, kind, version, JSON.stringify(content), u.id, now()).lastInsertRowid;
    audit(u, ws, kind === 'sozlesme' ? 'sözleşme oluştur' : 'brief oluştur', 'kampanya', c.id, { influencer: inf.id, version });
    return { id, version };
  });
  R('GET', '/api/docs/:id', ({ u, ws, p }) => { const d = docRow(p.id, ws); docPerm(u, d.kind); return d; });
  R('GET', '/api/docs/:id/html', ({ u, ws, p }) => { const d = docRow(p.id, ws); docPerm(u, d.kind); return { __html: docHtml(d) }; });
  R('GET', '/api/docs/:id/pdf', async ({ u, ws, p }) => {
    const d = docRow(p.id, ws); docPerm(u, d.kind);
    const html = docHtml(d).replace('src="/infy-logo.png"', `src="file://${ctx.ROOT}/public/infy-logo.png"`).replace('<button onclick="print()">PDF olarak kaydet</button>', '');
    const pdf = await renderHtmlToPdf(html); audit(u, ws, 'belge pdf indir', d.kind, d.id, { version: d.version });
    return { __pdf: pdf, filename: `${d.kind}-${d.content.influencer.name}-${d.content.campaign}.pdf`.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ._-]+/g, '_') };
  });

  // Bugün ekranı için ek özetler
  ctx.todayExtras = (u, ws) => {
    const t = today(); const in7 = shiftDate(t, 7);
    return {
      late_deliverables: all(`SELECT d.*, c.name campaign, i.name influencer FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id LEFT JOIN influencers i ON i.id=d.influencer_id WHERE c.ws=? AND ((d.due_date < ? AND d.status IN (${NOT_DELIVERED.map(() => '?').join(',')})) OR (d.publish_date < ? AND d.status != 'yayinda')) ORDER BY COALESCE(d.due_date, d.publish_date)`, ws, t, ...NOT_DELIVERED, t),
      payables_due: can(u, 'inf.cost') ? all(`SELECT p.*, i.name influencer, c.name campaign FROM influencer_payables p JOIN campaigns c ON c.id=p.campaign_id LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.ws=? AND p.status='bekliyor' AND p.due_date <= ? ORDER BY p.due_date`, ws, in7) : null,
    };
  };
}
