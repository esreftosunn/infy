// Meta verisinden iş birliği değerlendirmesi: kural tabanlı sinyaller (her zaman) + yapay zekâ yorumu (anahtar varsa)
// Meta "bot" ya da "satın alınmış takipçi" verisi vermez; buradaki her şey ölçülebilir sinyallere dayalı TAHMİNDİR.
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const f = (v) => (v == null ? '—' : Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 })); // metinlerde Türkçe ondalık
const sumObj = (o) => Object.values(o || {}).reduce((a, b) => a + (+b || 0), 0);
const pick = (o, re) => Object.entries(o || {}).filter(([k]) => re.test(k)).reduce((a, [, v]) => a + (+v || 0), 0);
const FOL = /^(follower|follower_count)$/i, NONFOL = /^(non_follower|non_follower_count)$/i;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

// Reklam etiketi: açıklamasında #reklam, #işbirliği (ve yazım çeşitleri), #sponsor, #tanıtım, #ad, #paidpartnership … geçen içerik reklamdır.
// (Ticari Reklam Yönetmeliği md. 23/A “Reklam/Tanıtım” etiketi; Türkçe büyük/küçük harf ve i/ı/ş/ğ yazımı önemsiz)
const AD_TAG = /(^|[\s(\[,.;:!?])#(reklam|reklamd[ıi]r|isbirligi|i[sş]birli[gğ]i|i[sş]_?birli[gğ]i|ortakl[ıi]k|sponsor|sponsorlu|sponsored|tanitim|tan[ıi]t[ıi]m|ad|ads|advert|advertisement|paidpartnership|partnership|collab|urunyerlestirme|[uü]r[uü]nyerle[sş]tirme)(?![\wçğıöşü])/i;
const AD_WORD = /(^|[\s(\[])(reklam|i[sş]\s?birli[gğ]i|sponsorlu i[cç]erik|paid partnership)\s*[)\]]/i; // “(reklam)”, “[işbirliği]”
const adNorm = (c) => String(c).replace(/[İı]/g, 'i').toLowerCase();
export const isAdCaption = (c) => !!c && (AD_TAG.test(adNorm(c)) || AD_WORD.test(adNorm(c)));

// Eşikler sektörde yaygın kullanılan kaba ölçülere göre seçildi; panelde “tahmin” olarak gösterilir.
export function metaSignals(md, todayIso = new Date().toISOString().slice(0, 10)) {
  // Pazar yerinde görünmeyen hesap (Business Discovery verisi): erişim/izlenme/kitle yok, puan hesaplanmaz
  if (md?.limited) return { score: null, verdict: null, signals: [], metrics: {}, limited: true };
  const S = []; const add = (level, code, title, text) => S.push({ level, code, title, text });
  const F = num(md.followers); const P = md.periods || {}; const B = md.breakdowns || {};
  const dom = +todayIso.slice(8, 10) || 1; // ayın kaçıncı günü: “bu ay” verileri ay başında düşük kalır
  const m = {};
  // 1) Takipçilere ulaşma: bu ay erişilen takipçi ÷ takipçi
  const reachFol = pick(B.reach_follow, FOL), reachTot = sumObj(B.reach_follow);
  if (F && reachFol) m.follower_reach_pct = r1((reachFol / F) * 100);
  if (m.follower_reach_pct != null && dom >= 7) {
    if (m.follower_reach_pct < 5) add('risk', 'follower_reach', 'Takipçilerin çok azına ulaşıyor', `Bu ay takipçilerinin yalnızca %${f(m.follower_reach_pct)}’ine ulaştı. Takipçi kitlesinin büyük kısmı pasif olabilir; satın alınmış ya da eski/terk edilmiş takipçi olasılığı yüksek.`);
    else if (m.follower_reach_pct < 12) add('dikkat', 'follower_reach', 'Takipçi erişimi düşük', `Bu ay takipçilerinin %${f(m.follower_reach_pct)}’ine ulaştı (sağlıklı hesaplarda genellikle %12 üstü).`);
    else add('iyi', 'follower_reach', 'Takipçilerine ulaşıyor', `Bu ay takipçilerinin %${f(m.follower_reach_pct)}’ine ulaştı.`);
  }
  // 2) Etkileşen hesap ÷ takipçi
  const eng = num(P.month?.engaged);
  if (F && eng != null) m.engaged_pct = r1((eng / F) * 100);
  if (m.engaged_pct != null && dom >= 7) {
    if (m.engaged_pct < 2) add('risk', 'engaged', 'Etkileşen kitle çok küçük', `Bu ay yalnızca ${eng.toLocaleString('tr-TR')} hesap etkileşime girdi (takipçinin %${f(m.engaged_pct)}’i).`);
    else if (m.engaged_pct < 5) add('dikkat', 'engaged', 'Etkileşen kitle sınırlı', `Bu ay etkileşen hesap takipçinin %${f(m.engaged_pct)}’i.`);
    else add('iyi', 'engaged', 'Etkileşen kitle sağlıklı', `Bu ay etkileşen hesap takipçinin %${f(m.engaged_pct)}’i.`);
  }
  // 3) Reels etkileşim oranı (Meta, 90 gün) ve hook
  const ir = num(md.interaction_rate); m.interaction_rate = ir;
  if (ir != null) {
    if (ir < 1) add('risk', 'ir', 'Reels etkileşimi çok düşük', `Reels etkileşim oranı %${f(ir)}: izlenmeye göre beğeni/yorum/paylaşım çok az. Satın alınmış ya da reklamla şişirilmiş izlenme sinyali olabilir.`);
    else if (ir < 2) add('dikkat', 'ir', 'Reels etkileşimi ortalamanın altında', `Reels etkileşim oranı %${f(ir)}.`);
    else add('iyi', 'ir', 'Reels etkileşimi iyi', `Reels etkileşim oranı %${f(ir)} (son 90 gün).`);
  }
  const hook = num(md.hook_rate); m.hook_rate = hook;
  if (hook != null) { if (hook >= 50) add('iyi', 'hook', 'Güçlü açılış', `İzleyicilerin %${f(hook)}’i Reels’in ilk saniyelerinden sonra da izliyor.`); else if (hook < 30) add('dikkat', 'hook', 'Zayıf açılış', `Hook oranı %${f(hook)}: izleyicilerin çoğu ilk saniyelerde geçiyor.`); }
  // 4) Ortalama Reels izlenmesi ÷ takipçi
  const av = num(md.avg_views); if (F && av) m.views_per_follower = r1((av / F) * 100);
  if (m.views_per_follower != null) { if (m.views_per_follower < 5) add('dikkat', 'vpf', 'Reels izlenmesi takipçiye göre düşük', `Ortalama Reels izlenmesi takipçinin %${f(m.views_per_follower)}’i.`); else if (m.views_per_follower >= 20) add('iyi', 'vpf', 'Reels’ler takipçi sayısının üstünde izleniyor', `Ortalama Reels izlenmesi takipçinin %${f(m.views_per_follower)}’i.`); }
  // 5) Takipçi dışı erişim payı (reklam/öne çıkarma ya da keşfet)
  const reachNon = pick(B.reach_follow, NONFOL); if (reachTot) m.nonfollower_reach_pct = r1((reachNon / reachTot) * 100);
  const vNon = pick(B.views_follow, NONFOL), vTot = sumObj(B.views_follow); if (vTot) m.nonfollower_views_pct = r1((vNon / vTot) * 100);
  if (m.nonfollower_reach_pct >= 90 && (m.follower_reach_pct ?? 100) < 12) add('dikkat', 'nonfol', 'Erişimin neredeyse tamamı takipçi dışından', `Erişimin %${f(m.nonfollower_reach_pct)}’i takipçi olmayanlardan. Keşfet/viral içerik ya da reklamla öne çıkarma (boost) olabilir; kendi takipçisi az görüyor.`);
  // 6) Günlük izlenmede ani sıçrama
  const dv = (md.daily?.views || []).map((x) => num(x.value)).filter((x) => x != null);
  if (dv.length >= 7) {
    const mx = Math.max(...dv), md0 = median(dv) || 0; m.daily_spike = md0 ? r1(mx / md0) : null;
    const day = (md.daily.views.find((x) => x.value === mx) || {}).date;
    if (m.daily_spike >= 6 && mx >= 20000) add('dikkat', 'spike', 'Tek günde ani izlenme sıçraması', `${day ? day.split('-').reverse().join('.') + ' günü ' : ''}${mx.toLocaleString('tr-TR')} izlenme (günlük ortancanın ${f(m.daily_spike)} katı). Viral içerik ya da reklam/boost olabilir; tek seferlik sıçramalar ortalamayı şişirir.`);
  }
  // 7) Reklam / iş birliği yoğunluğu
  const now = new Date(todayIso), d90 = (d) => d && (now - new Date(d)) / 864e5 <= 90;
  // Reklam = Meta’nın markalı içerik (ücretli ortaklık) listesi ∪ açıklamasında #reklam/#işbirliği … etiketi olan paylaşımlar
  const rm = (md.media || []).filter((x) => d90(x.date)); const recent = rm.length;
  const key = (x) => x.id || x.permalink; const brandedKeys = new Set((md.branded || []).map(key).filter(Boolean));
  const brandedRecent = (md.branded || []).filter((x) => d90(x.date));
  const tagAds = rm.filter((x) => x.ad || isAdCaption(x.caption));
  const bKeys = new Set(brandedRecent.map(key).filter(Boolean)); const tagOnly = tagAds.filter((x) => !key(x) || !bKeys.has(key(x)));
  const adsRecent = brandedRecent.length + tagOnly.length; const capKnown = rm.filter((x) => x.caption != null).length;
  m.branded_90d = brandedRecent.length; m.hashtag_ads_90d = tagOnly.length; m.ads_90d = adsRecent; m.posts_90d = recent; m.captions_known = capKnown; m.partnership_ads = (md.partnership_ads || []).length;
  if (recent >= 5) { const sh = Math.min(1, adsRecent / recent); m.ad_share = r1(sh * 100); m.branded_share = m.ad_share;
    const why = `${adsRecent} reklam (${brandedRecent.length} Meta markalı içerik${tagOnly.length ? `, ${tagOnly.length} #reklam/#işbirliği etiketli` : ''})`;
    if (sh >= 0.4) add('risk', 'adload', 'Çok sık reklam/iş birliği', `Son 90 günde ${recent} paylaşımın ${why}: %${f(m.ad_share)}. Kitlede reklam yorgunluğu ve düşük güven olasılığı.`);
    else if (sh >= 0.2) add('dikkat', 'adload', 'Reklam sıklığı yüksek', `Son 90 günde ${recent} paylaşımın ${why}: %${f(m.ad_share)}.`);
    else add('iyi', 'adload', 'Reklam yoğunluğu düşük', `Son 90 günde ${recent} paylaşımdan ${why}.`); }
  // Reklam içerikleri organik içeriklere göre nasıl izleniyor
  const allM = (md.media || []); const isAdM = (x) => x.ad || isAdCaption(x.caption) || brandedKeys.has(key(x));
  const avgV = (a) => { const v = a.map((x) => num(x.views)).filter((x) => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const adV = avgV(allM.filter(isAdM)), orgV = avgV(allM.filter((x) => !isAdM(x)));
  if (adV != null && orgV) { m.ad_vs_organic_views_pct = r1((adV / orgV) * 100);
    if (m.ad_vs_organic_views_pct < 50) add('dikkat', 'adperf', 'Reklam içerikleri az izleniyor', `Reklam içerikleri ortalama ${Math.round(adV).toLocaleString('tr-TR')} izlenme alıyor; organik içeriklerin %${f(m.ad_vs_organic_views_pct)}’i kadar. Kitle reklamlara ilgisiz kalıyor olabilir.`);
    else if (m.ad_vs_organic_views_pct >= 90) add('iyi', 'adperf', 'Reklam içerikleri organik kadar izleniyor', `Reklam içerikleri organik içeriklerin %${f(m.ad_vs_organic_views_pct)}’i kadar izleniyor (ort. ${Math.round(adV).toLocaleString('tr-TR')}).`); }
  if (m.partnership_ads >= 10) add('bilgi', 'pads', 'Çok sayıda iş birliği reklamı', `Geçmişte ${m.partnership_ads} içeriği markalar tarafından reklam (partnership ads) olarak kullanılmış: reklam performansı kanıtlanmış olabilir.`);
  // 8) Kitle ülkesi
  const tr = (md.countries || []).find((c) => /^(türkiye|turkey|tr)$/i.test(String(c.name).trim()));
  if (md.countries?.length) { m.tr_pct = tr ? tr.pct : 0;
    if (m.tr_pct < 60) add('dikkat', 'geo', 'Kitlenin önemli kısmı yurt dışında', `Etkileşen kitlenin yalnızca %${f(m.tr_pct)}’i Türkiye’den; yerel markalar için verim düşebilir. Beklenmedik ülkeler bot/satın alma sinyali olabilir.`);
    else add('iyi', 'geo', 'Kitle Türkiye’de', `Etkileşen kitlenin %${f(m.tr_pct)}’i Türkiye’den.`); }
  // 9) Takipçi artışında sıçrama (güncelleme geçmişi)
  const H = (md.history || []).filter((x) => num(x.followers)); if (H.length >= 2) { const a = H.at(-2), b = H.at(-1); const days = Math.max(1, (new Date(b.date) - new Date(a.date)) / 864e5); const g = ((b.followers - a.followers) / a.followers) * 100; m.follower_growth_pct = r1(g); m.follower_growth_days = Math.round(days);
    if (g >= 15 && days <= 31) add('dikkat', 'growth', 'Takipçide hızlı artış', `${Math.round(days)} günde takipçi %${f(r1(g))} arttı (${a.followers.toLocaleString('tr-TR')} → ${b.followers.toLocaleString('tr-TR')}). Viral içerik yoksa satın alınmış takipçi olabilir.`); }
  // 10) Beğeniler gizli
  const reels = (md.media || []).filter((x) => x.views != null); if (reels.length && reels.every((x) => x.likes == null)) add('bilgi', 'likes', 'Beğeni sayıları gizli', 'Reels beğenileri Meta’dan gelmedi (hesap beğenileri gizliyor olabilir); paylaşım bazlı etkileşim oranı yalnızca yorum ve paylaşımla hesaplandı.');
  if (dom < 7) add('bilgi', 'early', 'Ay başı', '“Bu ay” verileri ayın ilk günlerinde düşük kalır; takipçi erişimi ve etkileşen kitle sinyalleri ayın 7’sinden sonra değerlendirilir.');
  // Puan: 60’tan başlar; risk −15, dikkat −7, iyi +8 (0–100)
  let score = 60; for (const s of S) score += s.level === 'risk' ? -15 : s.level === 'dikkat' ? -7 : s.level === 'iyi' ? 8 : 0;
  score = Math.max(0, Math.min(100, score));
  const verdict = score >= 70 ? 'verimli' : score >= 45 ? 'dikkat' : 'riskli';
  return { score, verdict, signals: S.sort((a, b) => ['risk', 'dikkat', 'iyi', 'bilgi'].indexOf(a.level) - ['risk', 'dikkat', 'iyi', 'bilgi'].indexOf(b.level)), metrics: m };
}

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['karar', 'baslik', 'bot_riski', 'bot_gerekce', 'reklam_yogunlugu', 'reklam_gerekce', 'reklam_yorumu', 'is_birligi', 'guclu', 'riskler', 'oneri'],
  properties: {
    karar: { type: 'string', enum: ['verimli', 'dikkat', 'riskli'] },
    baslik: { type: 'string' },
    bot_riski: { type: 'string', enum: ['dusuk', 'orta', 'yuksek'] },
    bot_gerekce: { type: 'string' },
    reklam_yogunlugu: { type: 'string', enum: ['dusuk', 'orta', 'yuksek'] },
    reklam_gerekce: { type: 'string' },
    reklam_yorumu: { type: 'string' },
    is_birligi: { type: 'string' },
    guclu: { type: 'array', items: { type: 'string' } },
    riskler: { type: 'array', items: { type: 'string' } },
    oneri: { type: 'string' },
  },
};

export function registerMetaInsight(ctx) {
  const { R, all, one, run, now, need, owned, audit, HttpErr, callAI, aiProvider } = ctx;
  const LIM = new Map(); const limited = (key, max) => { const t = Date.now(), w = 10 * 60 * 1000; const a = (LIM.get(key) || []).filter((x) => t - x < w); if (a.length >= max) return true; a.push(t); LIM.set(key, a); return false; };
  const accountsOf = (ws, infId) => all("SELECT a.* FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.id=? AND i.ws=? AND a.platform='instagram' AND a.meta_data IS NOT NULL ORDER BY a.id", infId, ws);
  const parse = (a) => { try { return JSON.parse(a.meta_data || 'null'); } catch { return null; } };
  const latest = (accId) => { const c = one('SELECT * FROM meta_insights WHERE account_id=? ORDER BY id DESC LIMIT 1', accId); if (!c) return null; try { return { ...JSON.parse(c.content), engine: c.engine, model: c.model, created_at: c.created_at, meta_at: c.meta_at }; } catch { return null; } };
  // Yapay zekâya giden özet: fiyat/alış/iç not yok; yalnızca Meta’dan gelen sayılar ve hesaplanmış sinyaller
  const aiInput = (inf, md, sig) => ({
    hesap: `@${md.username || md.handle}`, kategori: md.category, ulke: md.country, dogrulanmis: !!md.verified, rozetler: md.badges || [],
    takipci: md.followers, reels_etkilesim_orani_90g_pct: md.interaction_rate, reels_hook_orani_90g_pct: md.hook_rate,
    ort_reels_izlenme: md.avg_views, medyan_reels_izlenme: md.median_views, reels_sayisi_son_paylasimlarda: md.reels_count,
    donemler: md.periods, gunluk_izlenme_son14: (md.daily?.views || []).map((x) => x.value),
    kirilimlar: md.breakdowns, kitle: { cinsiyet: md.gender, yas: md.age, ulke: md.countries, sehir: md.cities },
    son_paylasimlar: (md.media || []).slice(0, 20).map((x) => ({ tur: x.type, tarih: String(x.date || '').slice(0, 10), izlenme: x.views, begeni: x.likes, yorum: x.comments, paylasim: x.shares,
      reklam: !!(x.ad || isAdCaption(x.caption) || (md.branded || []).some((b) => (b.id && b.id === x.id) || (b.permalink && b.permalink === x.permalink))), aciklama: x.caption ? String(x.caption).slice(0, 160) : undefined })),
    reklam_icerikleri: [...(md.branded || []).map((x) => ({ kaynak: 'meta_markali', marka: x.brand, tur: x.type, tarih: String(x.date || '').slice(0, 10), izlenme: x.views, begeni: x.likes, yorum: x.comments, paylasim: x.shares })),
      ...(md.media || []).filter((x) => (x.ad || isAdCaption(x.caption)) && !(md.branded || []).some((b) => (b.id && b.id === x.id) || (b.permalink && b.permalink === x.permalink))).map((x) => ({ kaynak: 'hashtag', tur: x.type, tarih: String(x.date || '').slice(0, 10), izlenme: x.views, begeni: x.likes, yorum: x.comments, paylasim: x.shares, aciklama: String(x.caption || '').slice(0, 120) }))],
    markali_icerik_sayisi: (md.branded || []).length, markali_icerik_tarihleri: (md.branded || []).map((x) => String(x.date || '').slice(0, 10)),
    is_birligi_reklam_sayisi: (md.partnership_ads || []).length, is_birligi_yaptigi_markalar: md.partners || [],
    takipci_gecmisi: (md.history || []).map((x) => ({ tarih: x.date, takipci: x.followers })),
    hesaplanmis: sig,
  });
  async function generate(u, ws, inf, acc) {
    const md = parse(acc); if (!md) throw new HttpErr(400, 'Önce “Meta’dan güncelle” ile veri çekin');
    const sig = metaSignals(md);
    const res = await callAI(`Sen Infy ajansının (İstanbul; kafe/restoran ağırlıklı influencer ajansı) influencer analistisin. Bir içerik üreticisinin Meta (Instagram üretici pazar yeri) verilerini değerlendirip ajans sahibine iş birliği kararı için kısa, net Türkçe yorum yaz.
Kurallar: Yalnızca verilen sayıları kullan, yeni sayı uydurma. Meta bot/satın alma verisi VERMEZ: bot ve satın alınmış takipçi/izlenme konusunda kesin hüküm verme, “sinyal/olasılık” dili kullan ve hangi sayıya dayandığını söyle. "hesaplanmis" kodla bulunmuş sinyallerdir (puan ve karar dahil); onları tekrar sıralama, birlikte yorumla ve gerekirse kararı gerekçesiyle değiştir.
Bot/satın alma sinyalleri: takipçiye göre çok düşük takipçi erişimi ve etkileşen hesap, yüksek izlenmeye rağmen çok düşük etkileşim/yorum, beklenmedik ülke dağılımı, ani takipçi/izlenme sıçramaları. Reklam/boost sinyalleri: erişimin çok büyük kısmının takipçi dışından gelmesi + tek günlük sıçramalar + iş birliği reklamı geçmişi. REKLAM TANIMI: Meta’nın markalı içerik (ücretli ortaklık) listesindeki her paylaşım VE açıklamasında #reklam, #işbirliği (#isbirligi, #iş_birliği), #sponsor, #tanıtım, #ad, #paidpartnership gibi bir etiket ya da “(reklam)” ibaresi geçen her paylaşım reklamdır (son_paylasimlar[].reklam=true ve reklam_icerikleri). Reklam yoğunluğu: reklamların son paylaşımlara oranı ve sıklığı. reklam_yorumu: reklam içeriklerini ayrıca değerlendir — kaç reklam, hangi markalar/sektörler, organik içeriklere göre izlenme/etkileşim farkı, reklamların doğal mı yoksa zorlama mı göründüğü, markaya bu kişiyle reklam yaptırmanın verimi — 2-4 cümle; açıklaması bilinmeyen paylaşımlar olduğunu (yalnız son ~15 paylaşımın açıklaması gelir) gerektiğinde belirt.
karar: verimli | dikkat | riskli. baslik: tek cümle sonuç. bot_gerekce ve reklam_gerekce: 1-2 cümle, sayıya dayanarak. is_birligi: bu kişiyle iş birliği şu an verimli mi, hangi içerik türüyle (Reels/Story/gönderi) ve hangi hedefle (erişim/etkileşim/satış) — 2-3 cümle. guclu ve riskler: en fazla 4’er kısa madde. oneri: teklif/brief için tek somut öneri (ör. performans garantisi, story ağırlığı, izlenme raporu isteme). Fiyat konuşma.`, aiInput(inf, md, sig), 'influencer_meta_yorumu', SCHEMA);
    const content = JSON.stringify(res.data);
    run('INSERT INTO meta_insights(ws, influencer_id, account_id, meta_at, content, engine, model, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?)', ws, inf.id, acc.id, md.fetched_at || null, content, res.engine, res.model || null, u.id, now());
    audit(u, ws, 'meta yorumu', 'influencer', inf.id, { account: acc.handle, engine: res.engine });
    return { ...res.data, engine: res.engine, model: res.model || null, created_at: now(), meta_at: md.fetched_at || null };
  }
  R('GET', '/api/influencers/:id/meta-insight', ({ u, ws, p }) => {
    const inf = owned('influencers', p.id, ws); // profil okuyabilen herkes
    return { ai: !!aiProvider(), accounts: accountsOf(ws, inf.id).map((a) => { const md = parse(a); const ai = latest(a.id); return { account_id: a.id, handle: a.handle, ...(md ? metaSignals(md) : {}), ai: ai ? { ...ai, stale: !!(md?.fetched_at && ai.meta_at && md.fetched_at !== ai.meta_at) } : null }; }) };
  });
  R('POST', '/api/influencers/:id/meta-insight', async ({ u, ws, p, body }) => {
    need(u, 'inf.w'); const inf = owned('influencers', p.id, ws);
    if (!aiProvider()) throw new HttpErr(503, 'Yapay zekâ yorumu için Claude API anahtarı gerekli (Ayarlar › Entegrasyonlar › Infy Asistan). Kural tabanlı sinyaller anahtarsız da görünür.');
    if (limited('mi:' + u.id, 30)) throw new HttpErr(429, 'Çok fazla yorum isteği; birkaç dakika sonra tekrar deneyin');
    const accs = accountsOf(ws, inf.id).filter((a) => !body?.account_id || a.id === +body.account_id);
    if (!accs.length) throw new HttpErr(400, 'Önce “Meta’dan güncelle” ile veri çekin');
    const usable = accs.filter((a) => { try { const m = JSON.parse(a.meta_data || 'null'); return m && !m.limited; } catch { return false; } });
    if (!usable.length) throw new HttpErr(400, 'Bu hesap için Meta üretici pazar yeri verisi yok (hesap pazar yerinde Infy’e görünmüyor); yapay zekâ yorumu için izlenme/erişim verisi gerekli.');
    const out = []; for (const a of usable) out.push({ account_id: a.id, handle: a.handle, ai: await generate(u, ws, inf, a) });
    return { accounts: out };
  });
  return { metaSignals };
}
