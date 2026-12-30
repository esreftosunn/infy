// Infy Ajans Paneli — Infy Asistan (Claude/OpenAI) özellikleri
// Sabah özeti, panelde soru sorma, içerik fikirleri, haftalık marka özeti, Gmail ayıklama.
// Kurallar: yapay zekâya müşteriye gidecek metinlerde alış fiyatı/marj/iç not gönderilmez; rol yetkisi olmayan veri hiç toplanmaz.
import { parseMetrics } from './features.js';

const NOT_DELIVERED = ['taslak', 'ic_kontrol', 'marka_onayi', 'revize'];
const ITEMS_TR = { reels: 'Reels', story: 'Story', tiktok: 'TikTok', youtube: 'YouTube', etkinlik: 'Etkinlik katılımı', collab: 'Collab paylaşım', reklam_hakki: 'Reklam kullanım hakkı', munhasirlik: 'Sektörel münhasırlık' };
const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const AI_ERR = 'Bu özellik için Claude API anahtarı gerekli (ajans sahibi Ayarlar › Entegrasyonlar › Infy Asistan kartından girer).';

export function registerAssistant(ctx) {
  const { R, all, one, run, now, today, r2, need, can, owned, audit, HttpErr, callAI, aiProvider, quoteTotals, REPORTS, fetchGmailThreadText, campaignFinance } = ctx;
  const needAI = () => { if (!aiProvider()) throw new HttpErr(503, AI_ERR); };

  // ======================================================================
  // 1) Sabah özeti (veri + yapay zekâ notu, kullanıcı başına günde bir)
  // ======================================================================
  function briefing(u, ws) {
    const t = today();
    const dq = (where, ...p) => all(`SELECT d.id, d.type, d.status, d.due_date, d.publish_date, d.usage_end, d.campaign_id, c.name campaign, b.name brand, i.name influencer
      FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=d.influencer_id WHERE c.ws=? AND ${where} ORDER BY 1 LIMIT 40`, ws, ...p)
      .map((d) => ({ ...d, type_tr: ITEMS_TR[d.type] || d.type }));
    const nd = `d.status IN (${NOT_DELIVERED.map(() => '?').join(',')})`;
    const out = {
      date: t,
      geciken_icerikler: dq(`d.due_date < ? AND ${nd}`, t, ...NOT_DELIVERED),
      yaklasan_teslimler: dq(`d.due_date BETWEEN ? AND ? AND ${nd}`, t, shift(t, 2), ...NOT_DELIVERED),
      bugun_yayin: dq(`d.publish_date = ? AND d.status <> 'yayinda'`, t),
      biten_kullanim_haklari: dq('d.usage_end BETWEEN ? AND ?', t, shift(t, 15)),
      takip_edilecek_markalar: all('SELECT id, name, next_step, follow_up FROM brands WHERE ws=? AND follow_up IS NOT NULL AND follow_up <> \'\' AND follow_up <= ? ORDER BY follow_up LIMIT 30', ws, t),
      gorevlerim: all(`SELECT t.id, t.title, t.due_date, t.status, c.name campaign FROM tasks t LEFT JOIN campaigns c ON c.id=t.campaign_id WHERE t.ws=? AND t.assignee_id=? AND t.archived_at IS NULL AND COALESCE(t.status,'yapilacak') <> 'yapildi' AND t.due_date IS NOT NULL AND t.due_date <= ? ORDER BY t.due_date LIMIT 30`, ws, u.id, t),
      cevap_bekleyen_teklifler: all(`SELECT q.id, q.package_name, q.version, q.sent_at, b.name brand FROM quotes q JOIN brands b ON b.id=q.brand_id WHERE q.ws=? AND q.status='gönderildi' AND q.sent_at IS NOT NULL AND q.sent_at <= ? ORDER BY q.sent_at LIMIT 20`, ws, shift(t, -4) + 'T23:59:59'),
      eksik_verili_raporlar: all(`SELECT r.id, r.title, b.name brand, SUM(CASE WHEN p.saves IS NULL OR p.shares IS NULL THEN 1 ELSE 0 END) eksik FROM reports r JOIN brands b ON b.id=r.brand_id JOIN report_posts p ON p.report_id=r.id WHERE r.ws=? AND r.updated_at >= ? GROUP BY r.id HAVING eksik > 0 LIMIT 10`, ws, shift(t, -30)),
    };
    if (can(u, 'inf.cost')) out.influencer_odemeleri = all(`SELECT p.id, p.amount, p.currency, p.due_date, p.doc_received, i.name influencer, c.name campaign FROM influencer_payables p JOIN influencers i ON i.id=p.influencer_id JOIN campaigns c ON c.id=p.campaign_id WHERE p.ws=? AND p.status='bekliyor' AND p.due_date IS NOT NULL AND p.due_date <= ? ORDER BY p.due_date LIMIT 20`, ws, shift(t, 7));
    if (can(u, 'finance.r')) out.geciken_tahsilatlar = all(`SELECT f.id, f.amount, f.currency, f.due_date, c.name campaign FROM finance_entries f LEFT JOIN campaigns c ON c.id=f.campaign_id WHERE f.ws=? AND f.kind='invoice' AND f.status='bekliyor' AND f.due_date IS NOT NULL AND f.due_date < ? ORDER BY f.due_date LIMIT 20`, ws, t);
    out.sayilar = Object.fromEntries(Object.entries(out).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
    return out;
  }
  const BRIEF_SCHEMA = { type: 'object', additionalProperties: false, required: ['baslik', 'oncelikler', 'notlar'],
    properties: { baslik: { type: 'string' }, oncelikler: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['is', 'neden'], properties: { is: { type: 'string' }, neden: { type: 'string' } } } }, notlar: { type: 'array', items: { type: 'string' } } } };
  R('GET', '/api/briefing', ({ u, ws }) => {
    const data = briefing(u, ws);
    const b = one('SELECT * FROM briefings WHERE ws=? AND user_id=? AND date=?', ws, u.id, data.date);
    return { ...data, ai_available: !!aiProvider(), ai: b ? { ...J(b.text, {}), engine: b.engine, model: b.model, at: b.created_at } : null };
  });
  R('POST', '/api/briefing/ai', async ({ u, ws, body }) => {
    needAI();
    const data = briefing(u, ws);
    const ex = one('SELECT * FROM briefings WHERE ws=? AND user_id=? AND date=?', ws, u.id, data.date);
    if (ex && !body.force) return { ...J(ex.text, {}), engine: ex.engine, model: ex.model, at: ex.created_at };
    const res = await callAI(`Sen Infy ajansının (İstanbul; kafe/restoran ağırlıklı influencer ve sosyal medya ajansı) operasyon asistanısın. ${u.name} için bugünün kısa sabah notunu yaz: en fazla 5 öncelik (en acilden başla, her biri için tek cümle neden), sonra en fazla 3 kısa not. Yalnızca verilen kayıtlara dayan; kayıt yoksa uydurma, "bugün sakin" de. Kişi, marka ve kampanya adlarını kullan. Türkçe, samimi ama net.`,
      JSON.stringify(data), 'morning_brief', BRIEF_SCHEMA, { fast: true });
    run('INSERT OR REPLACE INTO briefings(ws,user_id,date,text,engine,model,created_at) VALUES(?,?,?,?,?,?,?)', ws, u.id, data.date, JSON.stringify(res.data), res.engine, res.model, now());
    return { ...res.data, engine: res.engine, model: res.model, at: now() };
  });

  // ======================================================================
  // 2) Panelde sor: rol yetkisine göre hazırlanmış özet veriyle cevap
  // ======================================================================
  function snapshot(u, ws) {
    const cost = can(u, 'inf.cost');
    const latestPrices = (id) => all(`SELECT item_type, sell_price${cost ? ', buy_price' : ''}, currency FROM prices WHERE influencer_id=? AND id IN (SELECT MAX(id) FROM prices WHERE influencer_id=? GROUP BY item_type)`, id, id);
    const s = {
      bugun: today(), kullanici: { ad: u.name, rol: u.role },
      markalar: all('SELECT id, name, sector, est_budget, currency, next_step, follow_up FROM brands WHERE ws=? ORDER BY name LIMIT 150', ws),
      influencerlar: all('SELECT id, name, city, categories, availability FROM influencers WHERE ws=? ORDER BY name LIMIT 250', ws).map((i) => ({ ...i,
        hesaplar: all('SELECT platform, handle, followers, er, avg_views FROM accounts WHERE influencer_id=?', i.id), fiyatlar: latestPrices(i.id) })),
      kampanyalar: all('SELECT c.id, c.name, c.status, c.start_date, c.end_date, c.currency, b.name brand FROM campaigns c JOIN brands b ON b.id=c.brand_id WHERE c.ws=? ORDER BY c.id DESC LIMIT 60', ws).map((c) => {
        const ds = all('SELECT d.type, d.status, d.due_date, d.publish_date, d.metrics, i.name influencer FROM deliverables d LEFT JOIN influencers i ON i.id=d.influencer_id WHERE d.campaign_id=?', c.id);
        const m = ds.map((d) => parseMetrics(d.metrics));
        const sum = (k) => { const v = m.map((x) => x[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
        const row = { ...c, icerik_sayisi: ds.length, yayinda: ds.filter((d) => d.status === 'yayinda').length, geciken: ds.filter((d) => d.due_date && d.due_date < today() && NOT_DELIVERED.includes(d.status)).length,
          ureticiler: [...new Set(ds.map((d) => d.influencer).filter(Boolean))], izlenme: sum('izlenme'), begeni: sum('beğeni'), yorum: sum('yorum') };
        if (can(u, 'finance.r') && campaignFinance) { try { const f = campaignFinance(one('SELECT * FROM campaigns WHERE id=?', c.id)); row.finans = { onayli_gelir: f.approved, tahsil_edilen: f.collected, brut_kar: f.gross_profit, marj_yuzde: f.gross_margin }; } catch { /* finans özeti alınamadı */ } }
        return row;
      }),
      teklifler: all('SELECT q.*, b.name brand FROM quotes q JOIN brands b ON b.id=q.brand_id WHERE q.ws=? ORDER BY q.id DESC LIMIT 80', ws).map((q) => {
        const t = quoteTotals(q, all('SELECT qty, unit_price, unit_cost FROM quote_lines WHERE quote_id=?', q.id));
        return { id: q.id, marka: q.brand, paket: q.package_name, surum: q.version, durum: q.status, gonderim: q.sent_at, onay: q.approved_at, kdv_haric: t.net, para: q.currency, ...(cost ? { maliyet: t.cost } : {}) };
      }),
      raporlar: all('SELECT r.id, r.title, r.period_start, r.period_end, b.name brand, (SELECT COUNT(*) FROM report_posts p WHERE p.report_id=r.id) video, (SELECT SUM(views) FROM report_posts p WHERE p.report_id=r.id) izlenme FROM reports r JOIN brands b ON b.id=r.brand_id WHERE r.ws=? ORDER BY r.id DESC LIMIT 40', ws),
      gorevler: all(`SELECT t.id, t.title, t.due_date, t.status, us.name assignee FROM tasks t LEFT JOIN users us ON us.id=t.assignee_id WHERE t.ws=? AND t.archived_at IS NULL AND COALESCE(t.status,'yapilacak') <> 'yapildi' ${can(u, 'team.view') ? '' : 'AND t.assignee_id=' + (+u.id)} ORDER BY t.due_date LIMIT 80`, ws),
    };
    if (REPORTS) { const o = REPORTS.overview(ws); s.uretici_gecmis_performansi = o.influencers.slice(0, 60).map((x) => ({ ad: x.name, is: x.works, marka: x.brands, video: x.posts, ort_izlenme: x.avg_views, etkilesim_orani: x.er, egilim: x.trend })); s.marka_sonuclari = o.brands.slice(0, 40).map((b) => ({ ad: b.name, is: b.works, video: b.posts, toplam_izlenme: b.views, ort_izlenme: b.avg_views, etkilesim_orani: b.er })); }
    if (cost) s.influencer_odemeleri = all("SELECT p.amount, p.currency, p.due_date, p.status, i.name influencer, c.name campaign FROM influencer_payables p JOIN influencers i ON i.id=p.influencer_id JOIN campaigns c ON c.id=p.campaign_id WHERE p.ws=? AND p.status='bekliyor' ORDER BY p.due_date LIMIT 60", ws);
    let txt = JSON.stringify(s);
    if (txt.length > 150_000) { s.influencerlar = s.influencerlar.slice(0, 120); txt = JSON.stringify(s); }
    return txt;
  }
  const ASK_SCHEMA = { type: 'object', additionalProperties: false, required: ['cevap', 'baglantilar'],
    properties: { cevap: { type: 'string' }, baglantilar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['tur', 'id', 'ad'], properties: { tur: { type: 'string', enum: ['marka', 'influencer', 'kampanya', 'teklif', 'rapor'] }, id: { type: 'integer' }, ad: { type: 'string' } } } } } };
  R('POST', '/api/ask', async ({ u, ws, body }) => {
    needAI();
    const q = String(body.soru || '').trim().slice(0, 2000); if (!q) throw new HttpErr(400, 'Soru yazın');
    const hist = (Array.isArray(body.gecmis) ? body.gecmis : []).slice(-6).map((m) => `${m.rol === 'asistan' ? 'Asistan' : 'Kullanıcı'}: ${String(m.metin || '').slice(0, 1500)}`).join('\n');
    const res = await callAI(`Sen Infy Ajans Paneli'nin asistanısın (İstanbul; kafe/restoran ağırlıklı influencer ve sosyal medya ajansı). Kullanıcının sorusunu YALNIZCA verilen panel verisine dayanarak Türkçe cevapla. Veride olmayan bir şeyi uydurma; yoksa "panelde bu bilgi yok" de ve nereye girilebileceğini söyle. Sayıları veriden aynen al. Kısa tut: önce doğrudan cevap, gerekiyorsa en fazla 6 madde (satır başında "- "). Alış fiyatı ve marj iç bilgidir; kullanıcı müşteriye gidecek bir metin isterse bunları ekleme. "baglantilar" alanına cevapta adı geçen kayıtları (tür, id, ad) yaz.`,
      `PANEL VERİSİ:\n${snapshot(u, ws)}\n\n${hist ? 'ÖNCEKİ KONUŞMA:\n' + hist + '\n\n' : ''}SORU: ${q}`, 'panel_answer', ASK_SCHEMA);
    audit(u, ws, 'panelde sor', 'asistan', null, { chars: q.length, model: res.model });
    return { ...res.data, engine: res.engine, model: res.model };
  });

  // ======================================================================
  // 3) İçerik fikirleri (kampanya bazında, her üretici için)
  // ======================================================================
  const IDEA_SCHEMA = { type: 'object', additionalProperties: false, required: ['genel_tema', 'fikirler'],
    properties: { genel_tema: { type: 'string' }, fikirler: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['uretici', 'icerik_turu', 'baslik', 'kanca', 'akis', 'cekim_listesi', 'cta'],
      properties: { uretici: { type: 'string' }, icerik_turu: { type: 'string' }, baslik: { type: 'string' }, kanca: { type: 'string' }, akis: { type: 'array', items: { type: 'string' } }, cekim_listesi: { type: 'array', items: { type: 'string' } }, cta: { type: 'string' }, hashtagler: { type: 'array', items: { type: 'string' } } } } } } };
  R('GET', '/api/campaigns/:id/ideas', ({ ws, p }) => {
    owned('campaigns', p.id, ws);
    return all('SELECT id, data, note, engine, model, created_at FROM campaign_ideas WHERE campaign_id=? ORDER BY id DESC LIMIT 5', p.id).map((r) => ({ ...r, data: J(r.data, {}) }));
  });
  R('POST', '/api/campaigns/:id/ideas', async ({ u, ws, p, body }) => {
    need(u, 'deliv.w'); const c = owned('campaigns', p.id, ws); needAI();
    const b = one('SELECT name, sector FROM brands WHERE id=?', c.brand_id);
    const dels = all('SELECT d.type, d.influencer_id, i.name, i.city, i.categories, i.audience FROM deliverables d JOIN influencers i ON i.id=d.influencer_id WHERE d.campaign_id=?', c.id);
    if (!dels.length) throw new HttpErr(400, 'Kampanyada üreticiye bağlı içerik yok');
    const byInf = new Map();
    for (const d of dels) { if (!byInf.has(d.influencer_id)) byInf.set(d.influencer_id, { ad: d.name, sehir: d.city, kategori: d.categories, kitle: d.audience, hesap: one("SELECT handle, followers FROM accounts WHERE influencer_id=? AND platform='instagram' LIMIT 1", d.influencer_id), icerikler: [] }); byInf.get(d.influencer_id).icerikler.push(ITEMS_TR[d.type] || d.type); }
    const note = String(body.not || '').slice(0, 1500);
    const res = await callAI(`Sen Infy ajansının kreatif ekibisin (kafe ve restoran odaklı). Kampanya brief'ine göre her üretici ve her içerik için uygulanabilir bir fikir yaz: başlık, ilk 2 saniyedeki kanca cümlesi, 4-6 adımlık akış, çekim listesi (mekânda çekilecek planlar), harekete geçirici kapanış (CTA) ve 3-6 hashtag. Üreticinin tarzına ve şehrine uygun, birbirini tekrar etmeyen fikirler olsun. Markanın vaat etmediği indirim/kampanya uydurma. Türkçe.`,
      JSON.stringify({ marka: b?.name, sektor: b?.sector, kampanya: c.name, brief: c.brief || '', tarih: [c.start_date, c.end_date].filter(Boolean).join(' → '), ek_not: note || undefined, ureticiler: [...byInf.values()] }), 'content_ideas', IDEA_SCHEMA);
    const id = run('INSERT INTO campaign_ideas(campaign_id, data, note, engine, model, created_by, created_at) VALUES(?,?,?,?,?,?,?)', c.id, JSON.stringify(res.data), note, res.engine, res.model, u.id, now()).lastInsertRowid;
    audit(u, ws, 'içerik fikirleri üret', 'kampanya', c.id, { model: res.model });
    return { id, data: res.data, engine: res.engine, model: res.model, created_at: now() };
  });

  // ======================================================================
  // 4) Haftalık marka özeti (müşteriye gönderilebilir taslak; maliyet yok)
  // ======================================================================
  function weekStart(d = today()) { const dt = new Date(d + 'T00:00:00Z'); const wd = (dt.getUTCDay() + 6) % 7; return shift(d, -wd); }
  function brandWeek(ws, brandId) {
    const t = today(); const from = shift(t, -7); const to = shift(t, 7);
    const camps = all("SELECT id, name, status, start_date, end_date FROM campaigns WHERE ws=? AND brand_id=? AND COALESCE(status,'') NOT IN ('kapandı','iptal')", ws, brandId);
    const published = [], upcoming = [];
    for (const c of camps) {
      for (const d of all('SELECT d.type, d.status, d.publish_date, d.link, d.metrics, i.name influencer FROM deliverables d LEFT JOIN influencers i ON i.id=d.influencer_id WHERE d.campaign_id=?', c.id)) {
        const m = parseMetrics(d.metrics);
        if (d.publish_date && d.publish_date >= from && d.publish_date <= t) published.push({ kampanya: c.name, uretici: d.influencer, icerik: ITEMS_TR[d.type] || d.type, yayin: d.publish_date, izlenme: m.izlenme, begeni: m['beğeni'], yorum: m.yorum, kaydetme: m.kaydetme, gonderme: m['gönderme'] });
        if (d.publish_date && d.publish_date > t && d.publish_date <= to) upcoming.push({ kampanya: c.name, uretici: d.influencer, icerik: ITEMS_TR[d.type] || d.type, yayin: d.publish_date });
      }
    }
    const reports = all('SELECT id, title, period_start, period_end FROM reports WHERE ws=? AND brand_id=? AND updated_at >= ?', ws, brandId, from).map((r) => {
      const ps = all('SELECT views, likes, comments, saves, shares FROM report_posts WHERE report_id=?', r.id);
      const s = (k) => { const v = ps.map((x) => x[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
      return { rapor: r.title, video: ps.length, izlenme: s('views'), begeni: s('likes'), yorum: s('comments'), kaydetme: s('saves'), gonderme: s('shares') };
    });
    return { donem: `${from} – ${t}`, aktif_kampanyalar: camps.map((c) => ({ ad: c.name, durum: c.status })), yayinlanan: published, gelecek_hafta: upcoming, raporlar: reports, active: published.length + upcoming.length + reports.length > 0 };
  }
  const DIGEST_SCHEMA = { type: 'object', additionalProperties: false, required: ['konu', 'metin'], properties: { konu: { type: 'string' }, metin: { type: 'string' } } };
  async function makeDigest(u, ws, brandId) {
    const b = one('SELECT id, name FROM brands WHERE id=?', brandId); const data = brandWeek(ws, brandId);
    if (!data.active) throw new HttpErr(400, 'Bu marka için son 7 günde yayın, rapor ya da önümüzdeki 7 günde planlı yayın yok');
    const res = await callAI(`Sen Infy ajansında müşteri ilişkileri yöneticisisin. ${b.name} markasına gönderilecek kısa, kibar ve net bir haftalık özet e-postası yaz: bu hafta yayınlanan içerikler ve öne çıkan sonuçlar, rapor özetleri, önümüzdeki hafta planlananlar, gerekiyorsa markadan beklenen onay/bilgi. Yalnızca verilen sayıları kullan; boş alan "veri yok" demektir, sıfır yazma. Fiyat, maliyet, marj ya da diğer markalardan bahsetme. "Merhaba," ile başla, "Infy Ekibi" ile bitir. Türkçe.`,
      JSON.stringify({ marka: b.name, ...data, active: undefined }), 'brand_digest', DIGEST_SCHEMA);
    const ws0 = weekStart();
    const id = run('INSERT INTO brand_digests(ws, brand_id, week_start, subject, body, data, engine, model, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)', ws, b.id, ws0, res.data.konu, res.data.metin, JSON.stringify(data), res.engine, res.model, u?.id || null, now()).lastInsertRowid;
    return { id, week_start: ws0, subject: res.data.konu, body: res.data.metin, engine: res.engine, model: res.model, created_at: now() };
  }
  R('GET', '/api/brands/:id/digests', ({ ws, p }) => { owned('brands', p.id, ws); return all('SELECT id, week_start, subject, body, engine, model, created_at FROM brand_digests WHERE brand_id=? ORDER BY id DESC LIMIT 6', p.id); });
  R('POST', '/api/brands/:id/digests', async ({ u, ws, p }) => {
    need(u, 'brand.w'); owned('brands', p.id, ws); needAI();
    const d = await makeDigest(u, ws, +p.id); audit(u, ws, 'haftalık özet taslağı', 'marka', +p.id, { model: d.model }); return d;
  });
  // Pazartesi otomatik: son 7 günde hareketi olan markalar için taslak + görev (yapay zekâ tanımlıysa)
  let digestRunning = false;
  async function autoDigests() {
    if (digestRunning || !aiProvider() || process.env.AUTO_DIGEST === '0') return;
    const t = today(); if (new Date(t + 'T00:00:00Z').getUTCDay() !== 1) return;
    digestRunning = true;
    try {
      const ws0 = weekStart(t);
      for (const b of all("SELECT DISTINCT b.id, b.ws, b.name, b.owner_id FROM brands b JOIN campaigns c ON c.brand_id=b.id WHERE COALESCE(c.status,'') NOT IN ('kapandı','iptal')")) {
        if (one('SELECT id FROM brand_digests WHERE brand_id=? AND week_start=?', b.id, ws0)) continue;
        if (!brandWeek(b.ws, b.id).active) continue;
        try {
          const d = await makeDigest(null, b.ws, b.id);
          run('INSERT OR IGNORE INTO tasks(ws,title,assignee_id,due_date,status,done,source_key,created_at) VALUES(?,?,?,?,?,?,?,?)', b.ws, `Haftalık özet taslağı hazır: ${b.name} — kontrol edip gönder`, b.owner_id, t, 'yapilacak', 0, `digest:${b.id}:${ws0}`, now());
          void d;
        } catch (e) { if (ctx.logError) ctx.logError('haftalık marka özeti', e, { path: b.name }); else console.error('Haftalık özet üretilemedi:', b.name, e.message); }
      }
    } finally { digestRunning = false; }
  }
  setTimeout(() => autoDigests().catch(() => {}), 20_000).unref?.();
  setInterval(() => autoDigests().catch(() => {}), 3600_000).unref();

  // ======================================================================
  // 5) Gmail ayıklama: son maillerin türü, özeti ve önerilen görev
  // ======================================================================
  const TRIAGE_SCHEMA = { type: 'object', additionalProperties: false, required: ['mailler'], properties: { mailler: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['thread_id', 'tur', 'ozet', 'aciliyet', 'onerilen_gorev'],
    properties: { thread_id: { type: 'string' }, tur: { type: 'string', enum: ['teklif talebi', 'revize / geri bildirim', 'onay', 'ödeme / fatura', 'üretici / menajer', 'toplantı', 'diğer'] }, marka: { type: 'string' }, ozet: { type: 'string' }, aciliyet: { type: 'string', enum: ['yüksek', 'orta', 'düşük'] }, onerilen_gorev: { type: 'string' }, son_tarih: { type: 'string' } } } } } };
  R('GET', '/api/gmail/triage', ({ u, ws }) => Object.fromEntries(all('SELECT thread_id, data, created_at FROM mail_triage WHERE ws=? AND user_id=?', ws, u.id).map((r) => [r.thread_id, { ...J(r.data, {}), at: r.created_at }])));
  R('POST', '/api/gmail/triage', async ({ u, ws, body }) => {
    needAI(); if (!fetchGmailThreadText) throw new HttpErr(503, 'Gmail bağlantısı yok');
    if (ctx.getGmailAccessToken) await ctx.getGmailAccessToken(u.id); // bağlı değilse anlaşılır hata
    const ids = (Array.isArray(body.thread_ids) ? body.thread_ids : []).map(String).filter((x) => /^[\w-]{6,40}$/.test(x)).slice(0, 10);
    const todo = body.force ? ids : ids.filter((tid) => !one('SELECT 1 FROM mail_triage WHERE ws=? AND user_id=? AND thread_id=?', ws, u.id, tid));
    if (!todo.length) return { processed: 0 };
    const texts = [];
    for (const tid of todo) { try { const t = await fetchGmailThreadText(u.id, tid); texts.push({ thread_id: tid, konu: t.subject, gonderen: t.from, metin: t.text.slice(0, 3500) }); } catch { /* okunamayan zincir atlanır */ } }
    if (!texts.length) return { processed: 0 };
    const brands = all('SELECT name FROM brands WHERE ws=? ORDER BY name LIMIT 150', ws).map((b) => b.name);
    const res = await callAI(`Sen Infy ajansının (influencer/sosyal medya ajansı) gelen kutusu asistanısın. Her mail zincirini sınıflandır, tek cümleyle özetle, aciliyetini belirle ve panelde açılacak kısa bir görev başlığı öner (ör. "Kahve Durağı'na 5 Reels teklifi hazırla"). Maildeki marka panelde kayıtlıysa adını aynen yaz. Tarih geçiyorsa son_tarih alanına YYYY-AA-GG yaz, yoksa boş bırak. Bugün: ${today()}. Türkçe.`,
      JSON.stringify({ kayitli_markalar: brands, mailler: texts }), 'mail_triage', TRIAGE_SCHEMA, { fast: true });
    let n = 0;
    for (const m of res.data.mailler || []) {
      if (!todo.includes(m.thread_id)) continue;
      if (m.son_tarih && !/^\d{4}-\d{2}-\d{2}$/.test(m.son_tarih)) delete m.son_tarih;
      const bid = m.marka ? one('SELECT id FROM brands WHERE ws=? AND lower(name)=lower(?)', ws, m.marka)?.id : null;
      run('INSERT OR REPLACE INTO mail_triage(ws, user_id, thread_id, data, created_at) VALUES(?,?,?,?,?)', ws, u.id, m.thread_id, JSON.stringify({ ...m, brand_id: bid || null, engine: res.engine }), now()); n++;
    }
    audit(u, ws, 'mail ayıkla', 'mail', null, { processed: n, model: res.model });
    return { processed: n };
  });

  return { briefing, autoDigests, brandWeek };
}
