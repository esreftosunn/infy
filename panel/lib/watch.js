// Satış › Marka / profil inceleme: rakip ya da potansiyel müşteri markaların (ve herhangi bir profilin) Instagram verisini çekip
// kural tabanlı puan + yapay zekâ ile sosyal medya, reklam, etkileşim ve etiketlenen influencer değerlendirmesi.
// Veri: Meta üretici pazar yeri (görünürse) ya da Instagram Business Discovery (işletme hesapları çoğunlukla bu yoldan gelir).
// Meta Reklam Kütüphanesi API’si Türkiye’de gösterilen ticari reklamları vermez (yalnız AB/BK’ye ulaşan ve siyasi reklamlar);
// reklam stratejisi bu yüzden #reklam/#işbirliği etiketli içerikler, markalı içerikler ve iş birliği reklamlarından yorumlanır.
import { isAdCaption } from './meta_insight.js';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const f = (v) => (v == null ? '—' : Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 }));
const isReel = (m) => /reel|clips/i.test(String(m.product_type || m.type || '')) || (m.media_type === 'VIDEO' && !/feed/i.test(String(m.product_type || '')));
const fmtOf = (m) => (isReel(m) ? 'Reels' : /carousel/i.test(String(m.media_type || m.type || '')) ? 'Carousel' : /video/i.test(String(m.media_type || m.type || '')) ? 'Video' : 'Gönderi');
const engOf = (m) => (m.likes == null && m.comments == null ? null : (m.likes || 0) + (m.comments || 0) + (m.shares || 0));
const avg = (a) => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : null);

// Marka/profil sinyalleri: paylaşım sıklığı, Reels payı, takipçiye göre etkileşim, trend, en iyi format, influencer iş birlikleri
export function watchSignals(md, todayIso = new Date().toISOString().slice(0, 10)) {
  if (!md) return { score: null, verdict: null, signals: [], metrics: {} };
  const S = []; const add = (level, code, title, text) => S.push({ level, code, title, text });
  const m = {}; const F = num(md.followers); const now = new Date(todayIso);
  const media = (md.media || []).filter((x) => x.date).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const within = (d, days) => (now - new Date(d)) / 864e5 <= days;
  // 1) Paylaşım sıklığı (son 30 gün)
  m.posts_30d = media.filter((x) => within(x.date, 30)).length;
  if (media.length) {
    if (m.posts_30d >= 12) add('iyi', 'freq', 'Düzenli ve sık paylaşım', `Son 30 günde ${m.posts_30d} paylaşım.`);
    else if (m.posts_30d >= 6) add('iyi', 'freq', 'Düzenli paylaşım', `Son 30 günde ${m.posts_30d} paylaşım.`);
    else if (m.posts_30d >= 2) add('dikkat', 'freq', 'Paylaşım sıklığı düşük', `Son 30 günde yalnızca ${m.posts_30d} paylaşım; algoritma görünürlüğü için haftada en az 3 paylaşım önerilir.`);
    else add('risk', 'freq', 'Hesap neredeyse pasif', `Son 30 günde ${m.posts_30d} paylaşım${media[0] ? ` (son paylaşım ${String(media[0].date).slice(0, 10).split('-').reverse().join('.')})` : ''}.`);
  }
  // 2) Format dağılımı ve Reels payı
  const recent = media.slice(0, 30); const fm = {};
  for (const x of recent) { const k = fmtOf(x); (fm[k] ||= { n: 0, eng: [], views: [] }).n++; const e = engOf(x); if (e != null) fm[k].eng.push(e); if (num(x.views) != null) fm[k].views.push(x.views); }
  m.formats = Object.fromEntries(Object.entries(fm).map(([k, v]) => [k, { n: v.n, avg_eng: v.eng.length ? Math.round(avg(v.eng)) : null, avg_views: v.views.length ? Math.round(avg(v.views)) : null }]));
  if (recent.length >= 6) { m.reels_share = r1(((fm.Reels?.n || 0) / recent.length) * 100);
    if (m.reels_share >= 40) add('iyi', 'reels', 'Reels ağırlıklı içerik', `Son ${recent.length} paylaşımın %${f(m.reels_share)}’i Reels.`);
    else if (m.reels_share < 20) add('dikkat', 'reels', 'Reels az kullanılıyor', `Son ${recent.length} paylaşımın yalnızca %${f(m.reels_share)}’i Reels; erişimin büyük kısmı Reels’ten gelir.`); }
  const best = Object.entries(m.formats).filter(([, v]) => v.n >= 2 && v.avg_eng != null).sort((a, b) => b[1].avg_eng - a[1].avg_eng)[0];
  if (best && Object.keys(m.formats).length > 1) { m.best_format = best[0]; add('bilgi', 'best', `En çok etkileşim: ${best[0]}`, `${best[0]} paylaşımları ortalama ${best[1].avg_eng.toLocaleString('tr-TR')} etkileşim alıyor (${best[1].n} paylaşım).`); }
  // 3) Takipçiye göre etkileşim (paylaşım başına beğeni + yorum ÷ takipçi)
  const eng = recent.map(engOf).filter((x) => x != null);
  if (F && eng.length) { m.er_follower = Math.round((avg(eng) / F) * 10000) / 100; m.avg_engagement = Math.round(avg(eng));
    if (m.er_follower >= 1.5) add('iyi', 'er', 'Takipçiye göre etkileşim iyi', `Paylaşım başına ortalama ${m.avg_engagement.toLocaleString('tr-TR')} etkileşim: takipçinin %${f(m.er_follower)}’i.`);
    else if (m.er_follower < 0.3) add('risk', 'er', 'Etkileşim çok düşük', `Paylaşım başına etkileşim takipçinin yalnızca %${f(m.er_follower)}’i; takipçi kitlesi pasif ya da içerik ilgi çekmiyor olabilir.`);
    else if (m.er_follower < 0.7) add('dikkat', 'er', 'Etkileşim ortalamanın altında', `Paylaşım başına etkileşim takipçinin %${f(m.er_follower)}’i (markalarda %0,7–1,5 ortalama kabul edilir).`);
    else add('bilgi', 'er', 'Etkileşim ortalama', `Paylaşım başına etkileşim takipçinin %${f(m.er_follower)}’i.`); }
  // 4) Etkileşim trendi: son 10 paylaşım ↔ önceki 20
  const e10 = recent.slice(0, 10).map(engOf).filter((x) => x != null), e20 = recent.slice(10, 30).map(engOf).filter((x) => x != null);
  if (e10.length >= 5 && e20.length >= 5 && avg(e20) > 0) { m.trend_pct = r1(((avg(e10) - avg(e20)) / avg(e20)) * 100);
    if (m.trend_pct >= 25) add('iyi', 'trend', 'Etkileşim artıyor', `Son 10 paylaşımın etkileşimi önceki paylaşımlardan %${f(m.trend_pct)} yüksek.`);
    else if (m.trend_pct <= -30) add('dikkat', 'trend', 'Etkileşim düşüyor', `Son 10 paylaşımın etkileşimi önceki paylaşımlardan %${f(Math.abs(m.trend_pct))} düşük.`); }
  // 5) İzlenme (yalnız üretici pazar yeri verisinde)
  const vids = recent.filter((x) => isReel(x) && num(x.views) != null);
  if (F && vids.length >= 3) { m.views_per_follower = r1((avg(vids.map((x) => x.views)) / F) * 100);
    if (m.views_per_follower >= 20) add('iyi', 'vpf', 'Reels’ler takipçinin üstünde izleniyor', `Ortalama Reels izlenmesi takipçinin %${f(m.views_per_follower)}’i.`);
    else if (m.views_per_follower < 5) add('dikkat', 'vpf', 'Reels izlenmesi düşük', `Ortalama Reels izlenmesi takipçinin %${f(m.views_per_follower)}’i.`); }
  // 6) Reklam / iş birliği etiketli paylaşımlar (markanın kendi hesabında)
  m.ad_posts = recent.filter((x) => x.ad || isAdCaption(x.caption)).length;
  m.mentions = recent.reduce((a, x) => a + ((String(x.caption || '').match(/@[\w.]{2,30}/g) || []).length), 0);
  // 7) Etiketlenen influencerlar
  const T = md.tagged; const tinf = (T?.influencers || []).filter((x) => x.posts?.length);
  if (T) { m.tagged_influencers = tinf.length; m.tagged_posts = tinf.reduce((a, x) => a + x.posts.length, 0);
    if (tinf.length >= 3) add('iyi', 'collab', 'Influencer iş birliklerini aktif kullanıyor', `${tinf.length} influencerın ${m.tagged_posts} paylaşımında markaya etiket/bahsetme bulundu.`);
    else if (tinf.length) add('bilgi', 'collab', 'Sınırlı influencer iş birliği', `${tinf.length} influencerın ${m.tagged_posts} paylaşımında markaya etiket/bahsetme bulundu; influencer iş birlikleri düzenli değil.`);
    else if (!tinf.length) add('bilgi', 'collab', 'Influencer iş birliği izi bulunamadı', `Markanın paylaşımlarında bahsedilen hesaplarda ve havuzdaki influencerlarda markayı etiketleyen yakın tarihli içerik bulunamadı${T.candidates ? ` (${T.candidates} hesap tarandı)` : ''}.`);
    const vp = tinf.map((x) => x.views_per_follower).filter((x) => x != null);
    if (vp.length) { m.tagged_vpf = r1(avg(vp));
      if (m.tagged_vpf >= 20) add('iyi', 'tagged_eff', 'Etiketli influencer içerikleri verimli', `Markayı etiketleyen Reels’ler ortalama takipçinin %${f(m.tagged_vpf)}’i kadar izlenmiş.`);
      else if (m.tagged_vpf < 5) add('dikkat', 'tagged_eff', 'Etiketli influencer içerikleri az izlenmiş', `Markayı etiketleyen Reels’ler ortalama takipçinin yalnızca %${f(m.tagged_vpf)}’i kadar izlenmiş; influencer seçimi verimsiz olabilir.`); } }
  if (md.limited) add('bilgi', 'limited', 'İzlenme ve kitle verisi yok', 'Hesap Meta üretici pazar yerinde görünmediği için veri Business Discovery’den geldi: beğeni, yorum ve paylaşım bilgisi var; izlenme, erişim ve kitle yok.');
  let score = 60; for (const s of S) score += s.level === 'risk' ? -15 : s.level === 'dikkat' ? -7 : s.level === 'iyi' ? 8 : 0;
  score = Math.max(0, Math.min(100, score));
  const verdict = score >= 70 ? 'guclu' : score >= 45 ? 'gelistirilmeli' : 'zayif';
  const ord = ['risk', 'dikkat', 'iyi', 'bilgi'];
  return { score, verdict, signals: S.sort((a, b) => ord.indexOf(a.level) - ord.indexOf(b.level)), metrics: m };
}

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['karar', 'baslik', 'icerik_yorumu', 'tasarim_yorumu', 'reklam_stratejisi', 'takipci_etkilesim', 'etiketlenenler_yorumu', 'influencerlar', 'guclu', 'riskler', 'oneriler'],
  properties: {
    karar: { type: 'string', enum: ['guclu', 'gelistirilmeli', 'zayif'] },
    baslik: { type: 'string' },
    icerik_yorumu: { type: 'string' },
    tasarim_yorumu: { type: 'string' },
    reklam_stratejisi: { type: 'string' },
    takipci_etkilesim: { type: 'string' },
    etiketlenenler_yorumu: { type: 'string' },
    influencerlar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['hesap', 'verim', 'yorum'], properties: { hesap: { type: 'string' }, verim: { type: 'string', enum: ['yuksek', 'orta', 'dusuk', 'belirsiz'] }, yorum: { type: 'string' } } } },
    guclu: { type: 'array', items: { type: 'string' } },
    riskler: { type: 'array', items: { type: 'string' } },
    oneriler: { type: 'array', items: { type: 'string' } },
  },
};

export function registerWatch(ctx) {
  const { R, all, one, run, now, can, audit, HttpErr, callAI, aiProvider, parseProfileLink, safeFetchImage, METACM } = ctx;
  const canW = (u) => { if (!(can(u, 'brand.w') || can(u, 'inf.w'))) throw new HttpErr(403, 'Bu işlem için yetkiniz yok'); };
  const LIM = new Map(); const limited = (key, max) => { const t = Date.now(), w = 10 * 60 * 1000; const a = (LIM.get(key) || []).filter((x) => t - x < w); if (a.length >= max) return true; a.push(t); LIM.set(key, a); return false; };
  const JOBS = new Map(); // `${ws}:${id}` → { state, step, started_at, error, warnings }
  const get = (ws, id) => { const p = one('SELECT * FROM watch_profiles WHERE id=? AND ws=?', +id, ws); if (!p) throw new HttpErr(404, 'Profil bulunamadı'); return p; };
  const parse = (s) => { try { return JSON.parse(s || 'null'); } catch { return null; } };
  const latestAi = (pid) => { const c = one('SELECT * FROM watch_insights WHERE profile_id=? ORDER BY id DESC LIMIT 1', pid); if (!c) return null; const d = parse(c.content); return d ? { ...d, engine: c.engine, model: c.model, created_at: c.created_at, meta_at: c.meta_at } : null; };
  const job = (ws, id) => JOBS.get(`${ws}:${id}`) || null;
  const KIND = { marka: 'Marka', profil: 'Profil' };

  // Markayı etiketleyen influencer içerikleri: markanın paylaşımlarında @bahsedilen hesaplar + havuzda kayıtlı Meta verisinde markayı etiketleyenler
  const mentions = (txt) => (String(txt || '').match(/@([A-Za-z0-9._]{2,30})/g) || []).map((x) => x.slice(1).replace(/\.+$/, '').toLowerCase());
  function matchPosts(d, brand) {
    const re = new RegExp(`@${brand.replace(/[.]/g, '\\.')}(?![\\w.])`, 'i');
    const seen = new Set(); const out = [];
    for (const x of [...(d.branded || []).filter((b) => String(b.brand || '').toLowerCase() === brand), ...(d.media || []).filter((m) => re.test(String(m.caption || '')))]) {
      const k = x.id || x.permalink; if (k && seen.has(k)) continue; if (k) seen.add(k);
      const full = (d.media || []).find((m) => (m.id && m.id === x.id) || (m.permalink && m.permalink === x.permalink)) || x;
      out.push({ permalink: full.permalink || x.permalink, type: fmtOf(full), date: full.date || x.date, views: full.views ?? x.views ?? null, likes: full.likes ?? x.likes ?? null, comments: full.comments ?? x.comments ?? null, shares: full.shares ?? x.shares ?? null,
        er: full.er ?? null, thumb: full.thumb || x.thumb || null, ad: !!(full.ad || isAdCaption(full.caption) || (d.branded || []).some((b) => b.permalink && b.permalink === full.permalink)), caption: full.caption ? String(full.caption).slice(0, 200) : null });
    }
    return out.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }
  const infSummary = (handle, d, posts, src) => {
    const F = num(d.followers); const v = posts.map((x) => num(x.views)).filter((x) => x != null); const e = posts.map(engOf).filter((x) => x != null);
    return { handle, name: d.name || null, followers: F, limited: !!d.limited, source: src, posts,
      avg_views: v.length ? Math.round(avg(v)) : null, views_per_follower: F && v.length ? r1((avg(v) / F) * 100) : null,
      avg_engagement: e.length ? Math.round(avg(e)) : null, er_follower: F && e.length ? Math.round((avg(e) / F) * 10000) / 100 : null,
      er_views: v.length && e.length ? r1((avg(e) / avg(v)) * 100) : null, normal_avg_views: num(d.avg_views) };
  };
  async function scanTagged(ws, brand, md, setStep) {
    const out = { scanned_at: now(), influencers: [], candidates: 0, errors: [] };
    // 1) havuzdaki influencerların kayıtlı Meta verisi (ek istek yok)
    const stored = all("SELECT a.handle, a.meta_data, i.id influencer_id, i.name FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram' AND a.meta_data IS NOT NULL AND lower(a.meta_data) LIKE ?", ws, `%${brand}%`);
    const done = new Set([brand]);
    for (const s of stored) { const d = parse(s.meta_data); const h = String(s.handle || '').replace(/^@/, '').toLowerCase(); if (!d || done.has(h)) continue; const posts = matchPosts(d, brand); if (!posts.length) continue; done.add(h); out.influencers.push({ ...infSummary(h, { ...d, name: s.name }, posts, 'havuz'), influencer_id: s.influencer_id }); }
    // 2) markanın paylaşımlarında bahsedilen hesaplar (en sık bahsedilen 8)
    const cnt = new Map(); for (const x of md.media || []) for (const h of mentions(x.caption)) if (!done.has(h)) cnt.set(h, (cnt.get(h) || 0) + 1);
    const cands = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, +process.env.WATCH_TAG_MAX || 8).map(([h]) => h);
    out.candidates = stored.length + cands.length;
    const inPool = (h) => one("SELECT i.id FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram' AND lower(a.handle)=? LIMIT 1", ws, h)?.id || null;
    let k = 0;
    const work = cands.map((h) => async () => {
      setStep(`Etiketlenen influencerlar taranıyor (${++k}/${cands.length}): @${h}`);
      try {
        const d = await METACM.creatorData(ws, h, { lite: true });
        const posts = matchPosts(d, brand);
        const brandPosts = (md.media || []).filter((x) => mentions(x.caption).includes(h)).map((x) => ({ permalink: x.permalink, type: fmtOf(x), date: x.date, likes: x.likes, comments: x.comments, views: x.views ?? null }));
        out.influencers.push({ ...infSummary(h, d, posts, 'bahsedilen'), influencer_id: inPool(h), brand_posts: brandPosts });
      } catch (e) { if ((e.code ?? e.status) === 429 || (e.code ?? e.status) === 401) throw e; out.errors.push(`@${h}: ${String(e.message || e).slice(0, 140)}`); }
    });
    for (let i = 0; i < work.length; i += 2) await Promise.all(work.slice(i, i + 2).map((fn) => fn()));
    out.influencers.sort((a, b) => (b.posts.length - a.posts.length) || ((b.views_per_follower || 0) - (a.views_per_follower || 0)));
    return out;
  }

  // Görsel yorum için son paylaşımların küçük görselleri (sunucuda indirilir, data: olarak gönderilir)
  async function thumbs(md, n = 6) {
    const out = [];
    for (const x of (md.media || []).filter((m) => m.thumb).slice(0, 10)) {
      if (out.length >= n) break;
      try { const img = await safeFetchImage(x.thumb, { maxBytes: 3e6, timeoutMs: 8000 }); if (!/^image\/(jpe?g|png|webp)$/.test(img.type)) continue; out.push({ type: 'input_image', image_url: `data:${img.type};base64,${img.buf.toString('base64')}`, _for: `${fmtOf(x)} · ${String(x.date || '').slice(0, 10)}` }); } catch { /* görsel alınamadı */ }
    }
    return out;
  }
  async function generate(u, ws, p) {
    const md = parse(p.meta_data); if (!md) throw new HttpErr(400, 'Önce “Verisini çek” ile Meta verisini alın');
    if (!aiProvider()) throw new HttpErr(503, 'Yapay zekâ yorumu için Claude API anahtarı gerekli (Ayarlar › Entegrasyonlar › Infy Asistan). Puan ve sinyaller anahtarsız da görünür.');
    const sig = watchSignals(md); const imgs = await thumbs(md);
    const data = {
      hesap: `@${md.username || p.handle}`, tur: KIND[p.kind] || 'Marka', ad: md.name || p.name, kategori: md.category, biyografi: md.biography, takipci: md.followers, toplam_paylasim: md.media_count,
      veri_kaynagi: md.limited ? 'Instagram Business Discovery (izlenme/erişim/kitle yok)' : 'Meta üretici pazar yeri',
      reels_etkilesim_orani_90g_pct: md.interaction_rate ?? null, ort_reels_izlenme: md.avg_views ?? null, kitle: md.limited ? null : { cinsiyet: md.gender, yas: md.age, ulke: md.countries, sehir: md.cities },
      son_paylasimlar: (md.media || []).slice(0, 30).map((x) => ({ format: fmtOf(x), tarih: String(x.date || '').slice(0, 10), begeni: x.likes, yorum: x.comments, izlenme: x.views ?? null, paylasim: x.shares ?? null,
        reklam_etiketli: !!(x.ad || isAdCaption(x.caption)), aciklama: x.caption ? String(x.caption).slice(0, 220) : null })),
      etiketlenen_influencerlar: (md.tagged?.influencers || []).map((t) => ({ hesap: '@' + t.handle, takipci: t.followers, kaynak: t.source, veri: t.limited ? 'yalnız beğeni/yorum' : 'izlenme dahil', icerik_sayisi: t.posts.length,
        ort_izlenme: t.avg_views, izlenme_takipci_pct: t.views_per_follower, ort_etkilesim: t.avg_engagement, etkilesim_takipci_pct: t.er_follower, etkilesim_izlenme_pct: t.er_views, hesabin_normal_ort_reels_izlenmesi: t.normal_avg_views,
        icerikler: t.posts.slice(0, 6).map((x) => ({ format: x.type, tarih: String(x.date || '').slice(0, 10), izlenme: x.views, begeni: x.likes, yorum: x.comments, paylasim: x.shares, reklam: x.ad })) })),
      taranan_hesap: md.tagged?.candidates ?? 0,
      hesaplanmis: sig, gorseller: imgs.map((x, i) => `${i + 1}. görsel: ${x._for}`),
    };
    const input = [{ role: 'user', content: [{ type: 'input_text', text: JSON.stringify(data) }, ...imgs.map(({ _for, ...x }) => x)] }];
    const res = await callAI(`Sen Infy ajansının (İstanbul; kafe/restoran ağırlıklı influencer ve sosyal medya ajansı) kıdemli sosyal medya ve performans reklamı uzmanısın. Bir markanın (ya da profilin) Instagram verisini, son paylaşımlarının görsellerini ve onu etiketleyen influencer içeriklerini inceleyip ajans sahibine Türkçe, net ve uygulanabilir değerlendirme yaz.
Kurallar: Yalnızca verilen sayıları kullan, yeni sayı uydurma; görsellerde gördüğünü söylerken genelle (ör. “ürün yakın çekimleri ağırlıkta”). "hesaplanmis" kodla bulunmuş sinyaller ve puandır; tekrar sıralama, birlikte yorumla. Açıklamasında #reklam, #işbirliği, #sponsor, #tanıtım, #ad vb. etiket ya da “(reklam)” geçen her paylaşım reklamdır.
icerik_yorumu (sosyal medya uzmanı gibi): içerik stratejisi — format dağılımı (Reels/carousel/gönderi), paylaşım sıklığı, açıklama/hashtag/CTA kullanımı, hangi içerik türünün daha iyi çalıştığı — 3-5 cümle.
tasarim_yorumu: görsellere bakarak tasarım dili — görsel tutarlılık, renk/ışık, ürün sunumu, kapak/ilk kare, metin kullanımı, marka kimliği; görsel yoksa bunu söyle — 2-4 cümle.
reklam_stratejisi (performans reklamı uzmanı gibi): Meta’nın Reklam Kütüphanesi API’si Türkiye’de gösterilen ticari reklamları vermediği için markanın Meta reklam bütçesi ve hedeflemesi bilinmiyor; bunu bir cümleyle belirt, ardından reklam etiketli içeriklerden, influencer iş birliklerinden ve organik performanstan çıkarılabilecek reklam yaklaşımını değerlendir ve somut bir reklam stratejisi öner (hangi içerikler reklamla öne çıkarılmalı, partnership ads/whitelisting, hedef kitle, kampanya hedefi) — 3-5 cümle.
takipci_etkilesim: takipçi büyüklüğü, paylaşım başına etkileşim oranı, trend ve yorum/beğeni dengesi — 2-3 cümle.
etiketlenenler_yorumu: markayı etiketleyen influencer içeriklerinin genel verimliliği (izlenme/takipçi, etkileşim/izlenme, hesabın normal izlenmesine göre), influencer seçiminin isabeti — 2-4 cümle; veri yoksa ne yapılması gerektiğini söyle.
influencerlar: etiketlenen her influencer için hesap (@ile), verim (yuksek/orta/dusuk/belirsiz) ve tek cümle gerekçe (sayıya dayanarak).
karar: guclu | gelistirilmeli | zayif. baslik: tek cümle sonuç. guclu ve riskler: en fazla 4’er kısa madde. oneriler: Infy’nin bu markaya sunabileceği 3-5 somut öneri (içerik, influencer, reklam). Fiyat konuşma.`, input, 'marka_profil_yorumu', SCHEMA);
    if (!res) throw new HttpErr(503, 'Yapay zekâ sağlayıcısı yapılandırılmamış');
    run('INSERT INTO watch_insights(ws, profile_id, meta_at, content, engine, model, created_by, created_at) VALUES(?,?,?,?,?,?,?,?)', ws, p.id, md.fetched_at || null, JSON.stringify(res.data), res.engine, res.model || null, u.id, now());
    audit(u, ws, 'profil yorumu', 'watch_profile', p.id, { handle: p.handle, engine: res.engine, images: imgs.length });
    return { ...res.data, engine: res.engine, model: res.model || null, created_at: now(), meta_at: md.fetched_at || null };
  }

  async function refreshJob(u, ws, p, withAi) {
    const key = `${ws}:${p.id}`; const J = { state: 'running', step: 'Profil verisi alınıyor', started_at: now(), warnings: [] }; JOBS.set(key, J);
    const setStep = (s) => { J.step = s; };
    try {
      const d = await METACM.creatorData(ws, p.handle);
      const prev = parse(p.meta_data) || {};
      d.fetched_at = now();
      const hist = (prev.history || []).filter((x) => x.date !== d.fetched_at.slice(0, 10));
      if (d.followers) hist.push({ date: d.fetched_at.slice(0, 10), followers: d.followers });
      d.history = hist.slice(-36);
      if (d.followers && d.avg_views) d.views_per_follower = Math.round((d.avg_views / d.followers) * 10000) / 100;
      setStep('Etiketlenen influencerlar taranıyor');
      try { d.tagged = await scanTagged(ws, String(p.handle).toLowerCase(), d, setStep); } catch (e) { d.tagged = prev.tagged || null; J.warnings.push('Etiketlenenler taranamadı: ' + String(e.message || e).slice(0, 160)); }
      const sets = ['meta_data=?', 'meta_at=?', 'last_error=NULL']; const vals = [JSON.stringify(d), d.fetched_at];
      if (!p.name && d.name) { sets.push('name=?'); vals.push(String(d.name).slice(0, 120)); }
      if (!p.photo_url && d.picture) { try { const url = await METACM.savePhoto(d.picture); sets.push('photo_url=?'); vals.push(url); } catch (e) { J.warnings.push('Profil fotoğrafı indirilemedi'); } }
      run(`UPDATE watch_profiles SET ${sets.join(', ')} WHERE id=? AND ws=?`, ...vals, p.id, ws);
      J.warnings.push(...(d.warnings || []).slice(0, 4));
      audit(u, ws, 'profil verisi çekildi', 'watch_profile', p.id, { handle: p.handle, limited: !!d.limited, tagged: d.tagged?.influencers?.length || 0 });
      if (withAi && aiProvider()) { setStep('Yapay zekâ yorumluyor'); try { await generate(u, ws, get(ws, p.id)); } catch (e) { J.warnings.push('Yapay zekâ yorumu alınamadı: ' + String(e.message || e).slice(0, 160)); } }
      J.state = 'done'; J.step = null; J.done_at = now();
    } catch (e) {
      J.state = 'error'; J.error = String(e.message || e).slice(0, 300); J.step = null;
      run('UPDATE watch_profiles SET last_error=? WHERE id=? AND ws=?', J.error, p.id, ws);
    }
    setTimeout(() => { if (JOBS.get(key) === J && J.state !== 'running') JOBS.delete(key); }, 10 * 60 * 1000).unref?.();
  }

  const listRow = (p) => { const md = parse(p.meta_data); const s = md ? watchSignals(md) : null; const ai = one('SELECT created_at FROM watch_insights WHERE profile_id=? ORDER BY id DESC LIMIT 1', p.id);
    return { id: p.id, handle: p.handle, platform: p.platform, kind: p.kind, name: p.name || md?.name || null, photo_url: p.photo_url, meta_at: p.meta_at, last_error: p.last_error, followers: md?.followers ?? null, limited: !!md?.limited,
      score: s?.score ?? null, verdict: s?.verdict ?? null, ai_at: ai?.created_at || null, tagged: md?.tagged?.influencers?.filter((x) => x.posts?.length).length ?? null, job: job(p.ws, p.id), created_at: p.created_at }; };

  R('GET', '/api/watch-profiles', ({ ws }) => ({ ai: !!aiProvider(), meta: !!METACM?.metaCreatorsReady?.(ws), profiles: all('SELECT * FROM watch_profiles WHERE ws=? ORDER BY id DESC', ws).map(listRow) }));
  R('POST', '/api/watch-profiles', ({ u, ws, body }) => {
    canW(u);
    const a = parseProfileLink(body?.profile);
    if (!a?.handle) throw new HttpErr(400, 'Profil bağlantısı ya da @kullanıcı adı girin (ör. instagram.com/marka ya da @marka)');
    if (a.platform !== 'instagram') throw new HttpErr(400, 'Şimdilik yalnız Instagram profilleri incelenebilir');
    const h = String(a.handle).replace(/^@/, '').toLowerCase();
    const ex = one('SELECT id FROM watch_profiles WHERE ws=? AND platform=? AND handle=?', ws, 'instagram', h);
    if (ex) throw new HttpErr(409, `@${h} listede zaten var`, { existing_id: ex.id });
    const kind = body?.kind === 'profil' ? 'profil' : 'marka';
    const id = run('INSERT INTO watch_profiles(ws, platform, handle, kind, created_by, created_at) VALUES(?,?,?,?,?,?)', ws, 'instagram', h, kind, u.id, now()).lastInsertRowid;
    audit(u, ws, 'profil inceleme eklendi', 'watch_profile', id, { handle: h, kind });
    return { id: Number(id), handle: h };
  });
  R('GET', '/api/watch-profiles/:id', ({ ws, p }) => {
    const w = get(ws, p.id); const md = parse(w.meta_data); const ai = latestAi(w.id);
    return { ...listRow(w), meta_data: md, signals: md ? watchSignals(md) : null, ai: ai ? { ...ai, stale: !!(md?.fetched_at && ai.meta_at && md.fetched_at !== ai.meta_at) } : null, ai_ready: !!aiProvider(), meta: !!METACM?.metaCreatorsReady?.(ws) };
  });
  R('PUT', '/api/watch-profiles/:id', async ({ u, ws, p, body }) => {
    canW(u); const w = get(ws, p.id); const sets = []; const vals = []; let warning = null;
    if (body.name !== undefined) { sets.push('name=?'); vals.push(String(body.name || '').trim().slice(0, 120) || null); }
    if (body.kind !== undefined) { sets.push('kind=?'); vals.push(body.kind === 'profil' ? 'profil' : 'marka'); }
    if (body.photo_url !== undefined) {
      let url = String(body.photo_url || '').trim() || null;
      if (url && !url.startsWith('/uploads/')) { if (!/^https:\/\//i.test(url)) throw new HttpErr(400, 'Fotoğraf için yükleme ya da https bağlantısı gerekli'); try { url = await METACM.savePhoto(url); } catch (e) { warning = 'Görsel indirilemedi, bağlantı olarak kaydedildi'; } }
      sets.push('photo_url=?'); vals.push(url);
    }
    if (sets.length) run(`UPDATE watch_profiles SET ${sets.join(', ')} WHERE id=? AND ws=?`, ...vals, w.id, ws);
    audit(u, ws, 'profil inceleme düzenlendi', 'watch_profile', w.id, Object.keys(body || {}));
    return { ok: true, warning };
  });
  R('DELETE', '/api/watch-profiles/:id', ({ u, ws, p }) => {
    canW(u); const w = get(ws, p.id);
    if (job(ws, w.id)?.state === 'running') throw new HttpErr(409, 'Veri çekilirken silinemez; bitince tekrar deneyin');
    run('DELETE FROM watch_insights WHERE profile_id=? AND ws=?', w.id, ws); run('DELETE FROM watch_profiles WHERE id=? AND ws=?', w.id, ws);
    audit(u, ws, 'profil inceleme silindi', 'watch_profile', w.id, { handle: w.handle });
    return { ok: true };
  });
  R('POST', '/api/watch-profiles/:id/refresh', ({ u, ws, p, body }) => {
    canW(u); const w = get(ws, p.id);
    if (!METACM?.metaCreatorsReady?.(ws)) throw new HttpErr(400, 'Meta bağlantısı gerekli (Ayarlar › Entegrasyonlar › Meta’ya bağlan)');
    if (job(ws, w.id)?.state === 'running') return { job: job(ws, w.id), already: true };
    if (limited('wr:' + u.id, 20)) throw new HttpErr(429, 'Çok fazla veri çekme isteği; birkaç dakika sonra tekrar deneyin');
    refreshJob(u, ws, w, body?.ai !== false);
    return { job: job(ws, w.id) };
  });
  R('POST', '/api/watch-profiles/:id/insight', async ({ u, ws, p }) => {
    canW(u); const w = get(ws, p.id);
    if (limited('wi:' + u.id, 20)) throw new HttpErr(429, 'Çok fazla yorum isteği; birkaç dakika sonra tekrar deneyin');
    return { ai: await generate(u, ws, w) };
  });
  return { watchSignals };
}
