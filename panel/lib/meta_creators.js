// Infy Ajans Paneli — Meta Instagram Creator Marketplace API bağlantısı
// Facebook ile giriş (OAuth) → uzun ömürlü kullanıcı tokenı → Instagram işletme hesabına bağlı Facebook sayfasının tokenı (şifreli saklanır).
// Üretici pazar yerinden: kullanıcı adıyla profil + metrikler (takipçi, Reels etkileşim/hook oranı, izlenme, erişim) ve
// etkileşen kitle demografisi (cinsiyet, yaş, ülke, şehir) havuzdaki profile yazılır; filtreli üretici araması havuza eklenebilir.
// Kural: Meta'ya hiçbir fiyat, maliyet ya da iç not gönderilmez; yalnızca kullanıcı adı ve arama filtreleri gider.
// Not: uygulama instagram_creator_marketplace_discovery için "Gelişmiş erişim" (App Review) alana kadar Meta test verisi döndürür.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// instagram_manage_insights + pages_read_engagement: Business Discovery (hızlı ekle / profilden takipçi ve fotoğraf) için gerekli
// Instagram mesajlaşma ve yorumlar (Sanal Yönetim › Gelen kutusu): App Review ile ayrıca onaylanır
export const META_MSG_SCOPES = ['instagram_manage_messages', 'instagram_manage_comments'];
export const META_CM_SCOPES = ['instagram_creator_marketplace_discovery', 'instagram_basic', 'pages_show_list', 'pages_manage_metadata', 'business_management', 'instagram_manage_insights', 'pages_read_engagement'];
// Tam veri (Meta belgesindeki tüm alanlar): profil ve paylaşımlar ayrı sorulur, hata veren alan setinde daha sadesine düşülür
const PROFILE_FULL = 'id,username,biography,category,country,gender,age_bucket,profile_picture_url,is_account_verified,onboarded_status,badges,email,portfolio_url,has_brand_partnership_experience,past_brand_partnership_partners,is_brand_following_creator,is_creator_following_brand';
const PROFILE_MID = 'id,username,biography,category,country,gender,age_bucket,profile_picture_url,is_account_verified,onboarded_status,badges,portfolio_url,has_brand_partnership_experience,past_brand_partnership_partners';
const PROFILE_MIN = 'id,username,biography,category,country,profile_picture_url,is_account_verified,onboarded_status,badges';
const META_RANGES = { week: 'this_week', d14: 'last_14_days', month: 'this_month' };
const SEARCH_FIELDS = 'id,username,biography,category,country,gender,age_bucket,profile_picture_url,is_account_verified,onboarded_status,badges';
const FOLLOWERS_INS = 'insights.metrics(total_followers).period(overall).time_range(lifetime)';
// Arama filtreleri: panel adı → Meta parametresi (liste olanlar JSON dizi olarak gider)
const SEARCH_PARAMS = {
  q: ['query'], country: ['creator_countries', 'list'], min: ['creator_min_followers', 'int'], max: ['creator_max_followers', 'int'],
  gender: ['creator_gender'], age: ['creator_age_bucket'], interests: ['creator_interests', 'list', 5], language: ['creator_language', 'list', 10],
  aud_gender: ['major_audience_gender'], aud_age: ['major_audience_age_bucket'], aud_country: ['major_audience_countries', 'list'],
  rec: ['recommendation_type'], similar: ['similar_to_creators', 'list', 5], activity: ['creator_latest_post_activity'], growth: ['creator_follower_growth'],
  verified: ['verified_account', 'bool'], has_email: ['has_public_contact_email', 'bool'], partnership: ['featured_in_paid_ads', 'bool'],
};
const ENUMS = {
  gender: ['male', 'female'], age: ['18_to_24', '25_to_34', '35_to_44', '45_to_54', '55_to_64', '65_and_above'],
  rec: ['most_relevant_for_me', 'high_ad_performance', 'most_ads_experience', 'similar_brands', 'similar_audience', 'interested_in_collaboration'],
  activity: ['last_7_days', 'last_30_days', 'last_90_days'], growth: ['top_10_percent', 'top_30_percent', 'top_50_percent'],
};

import { metaSignals, isAdCaption } from './meta_insight.js';

export function registerMetaCreators(ctx) {
  const { R, all, one, run, now, today, need, owned, audit, HttpErr, encryptToken, decryptToken, safeFetchImage, sniffImage, UPLOADS_DIR, PORT } = ctx;
  const cfg = () => {
    const app = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
    const ver = process.env.META_API_VERSION || 'v26.0';
    return {
      appId: (process.env.META_APP_ID || '').trim(), appSecret: (process.env.META_APP_SECRET || '').trim(), ver,
      graph: (process.env.META_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/$/, ''),
      dialog: process.env.META_DIALOG_URL || `https://www.facebook.com/${ver}/dialog/oauth`,
      redirectUri: process.env.META_REDIRECT_URI || `${app}/api/integrations/meta/callback`,
      configId: (process.env.META_LOGIN_CONFIG_ID || '').trim(), appUrl: app,
    };
  };
  const conn = (ws) => one('SELECT * FROM meta_connections WHERE ws=?', ws);
  const proof = (tok) => { const s = cfg().appSecret; return s ? crypto.createHmac('sha256', s).update(tok).digest('hex') : null; };

  // ---- Graph API çağrısı (anahtar başlıkta; appsecret_proof ile) ----
  async function graph(pathname, params = {}, tok = null) {
    const c = cfg(); const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''));
    if (tok && proof(tok)) qs.set('appsecret_proof', proof(tok));
    let r, j;
    try { r = await fetch(`${c.graph}/${c.ver}${pathname}?${qs}`, { headers: tok ? { Authorization: 'Bearer ' + tok } : {}, signal: AbortSignal.timeout(20_000) }); j = await r.json().catch(() => ({})); }
    catch { throw new HttpErr(503, 'Meta’ya (Facebook) şu an ulaşılamadı; biraz sonra tekrar deneyin'); }
    if (!r.ok || j?.error) { const e = new Error(j?.error?.message || 'Meta isteği başarısız (' + r.status + ')'); e.meta = j?.error || {}; e.status = r.status; throw e; }
    return j;
  }
  const metaErr = (ws, e) => {
    if (e instanceof HttpErr) return e;
    const code = e.meta?.code, msg = String(e.message || '').slice(0, 240);
    if (ws) run('UPDATE meta_connections SET last_error=?, updated_at=? WHERE ws=?', `${code || e.status || ''} ${msg}`.trim(), now(), ws);
    if (code === 190 || e.status === 401) return new HttpErr(401, 'Meta bağlantısının süresi dolmuş ya da iptal edilmiş. Ayarlar › Entegrasyonlar’dan “Meta’ya bağlan” ile yeniden bağlanın.', { meta_reconnect: true });
    if (code === 10 || code === 200 || e.status === 403) return new HttpErr(403, 'Meta bu sorguya izin vermedi: uygulamanın “instagram_creator_marketplace_discovery” izni için Gelişmiş erişim (App Review) onayı yok, girişte bu izin verilmemiş ya da marka üretici pazar yerine uygun değil.');
    if ([4, 17, 32, 613, 80002].includes(code) || e.status === 429) return new HttpErr(429, 'Meta saatlik sorgu sınırına ulaşıldı; biraz sonra tekrar deneyin');
    if (code === 100 || code === 110) return new HttpErr(400, 'Meta isteği reddetti: ' + msg);
    return new HttpErr(502, 'Meta hatası: ' + msg);
  };
  const ready = (ws) => {
    const c = conn(ws);
    if (!c) throw new HttpErr(400, 'Meta (Instagram üretici pazar yeri) bağlı değil. Ayarlar › Entegrasyonlar’dan “Meta’ya bağlan”a tıklayın.');
    if (!c.page_token_enc || !c.ig_user_id) throw new HttpErr(400, 'Meta bağlı ama Instagram işletme hesabına bağlı bir Facebook sayfası seçilmedi. Ayarlar › Entegrasyonlar’da sayfayı seçin.');
    return c;
  };
  async function cm(ws, params) {
    const c = ready(ws);
    if (params.username && !params.limit) params = { ...params, limit: 1 }; // limitsiz sorguda Meta “reduce the amount of data” hatası veriyor
    try { const j = await graph(`/${encodeURIComponent(c.ig_user_id)}/creator_marketplace_creators`, params, decryptToken(c.page_token_enc)); run('UPDATE meta_connections SET last_error=NULL, last_ok_at=? WHERE ws=?', now(), ws); return j; }
    catch (e) { throw metaErr(ws, e); }
  }
  // Standart erişimde Meta sahte (mocked_…) üretici döndürür: bu veri profillere asla yazılmaz
  const isMock = (c) => !!c && (/^mocked_/i.test(String(c.username || '')) || (Array.isArray(c.badges) ? c.badges : c.badges?.data || []).some((b) => /mocked/i.test(typeof b === 'string' ? b : b?.name || '')));
  const MOCK_MSG = 'Meta şu an yalnızca test verisi döndürüyor (uygulamanın “instagram_creator_marketplace_discovery” izni için Gelişmiş erişim / App Review onayı henüz yok). Profil verileri değiştirilmedi.';
  const first = (j) => (Array.isArray(j?.data) ? j.data[0] : j?.id || j?.username ? j : null);

  // ---- Yanıt ayrıştırma (Meta biçimi esnek okunur) ----
  const insArr = (j) => { const c = first(j); return c?.insights?.data || j?.insights?.data || []; };
  const numOf = (v) => (typeof v === 'number' ? v : v != null && v !== '' && Number.isFinite(+v) ? +v : null);
  const metric = (arr, name) => { const e = arr.find((x) => x.name === name); if (!e) return null; const v = e.total_value?.value ?? e.value ?? (Array.isArray(e.values) ? e.values.at(-1)?.value : null); return numOf(v); };
  const breakdown = (arr, name) => {
    const e = (arr || []).find((x) => x.name === name); const out = {}; let isPct = false;
    // Meta biçimi: breakdowns tek nesne { dimension_key, results:[{ dimension_value, value | percentage }] } (eski/test biçimi dizi + dimension_values)
    const bds = e?.total_value?.breakdowns; const list = Array.isArray(bds) ? bds : bds ? [bds] : [];
    for (const b of list) for (const r of Array.isArray(b?.results) ? b.results : []) {
      const k = (Array.isArray(r.dimension_values) ? r.dimension_values : [r.dimension_value]).filter((x) => x != null).join('|'); if (!k) continue;
      if (r.value == null && r.percentage != null) isPct = true;
      out[k] = (out[k] || 0) + (numOf(r.value ?? r.percentage) || 0);
    }
    if (isPct) Object.defineProperty(out, '__pct', { value: true }); // değerler toplamın yüzdesi (Meta yalnız büyük dilimleri döndürür; yeniden ölçeklenmez)
    if (!Object.keys(out).length) { const v = e?.total_value?.value ?? (Array.isArray(e?.values) ? e.values.at(-1)?.value : null); if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) out[k] = numOf(x) || 0; }
    return out;
  };
  const pct = (x, tot) => (tot > 0 ? Math.round((x / tot) * 1000) / 10 : 0);
  const rate = (v) => (v == null ? null : Math.round((v <= 1 ? v * 100 : v) * 100) / 100); // Meta oranı 0–1 verirse yüzdeye çevrilir
  function genderPct(map) {
    let f = 0, m = 0;
    for (const [k, v] of Object.entries(map)) { const s = k.toLocaleLowerCase('tr'); if (s === 'f' || s.startsWith('fem') || s.startsWith('kad')) f += v; else if (s === 'm' || s === 'male' || s.startsWith('erk')) m += v; }
    return f + m > 0 ? { female: Math.round(pct(f, f + m)), male: Math.round(100 - pct(f, f + m)) } : null;
  }
  function agePct(map) {
    const b = { u18: 0, '18_24': 0, '25_34': 0, '35_44': 0, '45p': 0 }; let tot = 0;
    for (const [k0, v] of Object.entries(map)) {
      const k = k0.toLowerCase().replace(/\s+/g, '').replace(/_to_|_/g, '-').replace(/-and-above|-and-over/, '+'); const lo = parseInt(k, 10); if (!Number.isFinite(lo)) continue;
      tot += v; if (lo < 18) b.u18 += v; else if (lo < 25) b['18_24'] += v; else if (lo < 35) b['25_34'] += v; else if (lo < 45) b['35_44'] += v; else b['45p'] += v;
    }
    if (!tot) return null;
    if (map.__pct) tot = 100; // Meta yüzdeleri: dönmeyen küçük dilimler 0 kalır
    return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(pct(v, tot))]));
  }
  let regionTr; try { regionTr = new Intl.DisplayNames(['tr'], { type: 'region' }); } catch { regionTr = null; }
  const topList = (map, isCountry) => {
    const tot = map.__pct ? 100 : Object.values(map).reduce((a, b) => a + b, 0); if (!tot || !Object.keys(map).length) return [];
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => ({ name: isCountry && /^[A-Z]{2}$/.test(k) && regionTr ? regionTr.of(k) : k.split(',')[0], pct: pct(v, tot) }));
  };

  // ---- Bir Instagram hesabını pazar yerinden güncelle ----
  const series = (arr, name) => { const e = arr.find((x) => x.name === name); return (e?.values || []).map((v) => ({ date: String(v.end_time || '').slice(0, 10), value: numOf(v.value) })).filter((v) => v.date && v.value != null); };
  const mediaOf = (list) => (list?.data || list || []).map((m) => {
    const mi = (n) => numOf(m[n]) ?? metric(m.insights?.data || [], n); // Meta paylaşım sayılarını insights.metrics(...) içinde verir
    const v = mi('views'), l = mi('likes'), c = mi('comments'), sh = mi('shares');
    return { id: m.id || null, permalink: m.permalink || null, type: m.product_type || m.media_type || null, media_type: m.media_type || null, product_type: m.product_type || null,
      date: m.creation_time || null, caption: m.caption ? String(m.caption).slice(0, 400) : null, thumb: m.thumbnail_url || null,
      brand: typeof m.tagged_brand === 'string' ? m.tagged_brand : m.tagged_brand?.username || m.tagged_brand?.name || null,
      views: v, likes: l, comments: c, shares: sh, er: v ? Math.round((((l || 0) + (c || 0) + (sh || 0)) / v) * 10000) / 100 : null,
      ad: isAdCaption(m.caption) || undefined }; // #reklam / #işbirliği … etiketli içerik reklamdır
  });
  const isReel = (m) => /reel/i.test(m.product_type || '') || /video/i.test(m.media_type || '');
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return Math.round(s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2); };
  async function pool(tasks, n) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => { while (i < tasks.length) { const k = i++; out[k] = await tasks[k](); } })); return out; }
  // Meta üretici pazar yeri bazı profesyonel hesapları markaya göstermiyor (“User not visible”: hesap pazar yerinin aday
  // havuzunda değil). Bu durumda temel profil ve son paylaşımlar Instagram Business Discovery’den alınır (limited: true).
  const NOT_VISIBLE = /not visible/i;
  const BD_SETS = [
    'username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url,media.limit(50){id,media_type,media_product_type,permalink,timestamp,caption,like_count,comments_count,thumbnail_url,media_url}',
    'username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url,media.limit(30){id,media_type,media_product_type,permalink,timestamp,caption,like_count,comments_count,thumbnail_url,media_url}',
    'username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url,media.limit(30){id,media_type,media_product_type,permalink,timestamp,caption,like_count,comments_count,thumbnail_url}',
    'username,name,biography,followers_count,media_count,profile_picture_url,media.limit(30){id,media_type,permalink,timestamp,caption,like_count,comments_count}',
    'username,name,biography,followers_count,media_count,profile_picture_url',
  ];
  async function bdProfile(ws, h) {
    let b = null, last = null;
    for (const f of BD_SETS) { try { b = await ctx.metaBusinessDiscovery(ws, h, f); if (b) break; } catch (e) { last = e; if ([401, 403, 422, 429].includes(e.code ?? e.status)) break; } }
    if (!b) throw last || new HttpErr(422, `@${h} Meta’da bulunamadı`);
    const media = (b.media?.data || []).map((m) => ({ id: m.id || null, permalink: m.permalink || null, type: m.media_product_type || m.media_type || null, media_type: m.media_type || null, product_type: m.media_product_type || null,
      date: m.timestamp || null, caption: m.caption ? String(m.caption).slice(0, 400) : null, thumb: m.thumbnail_url || (m.media_type !== 'VIDEO' ? m.media_url : null) || null, brand: null,
      views: null, likes: numOf(m.like_count), comments: numOf(m.comments_count), shares: null, er: null, ad: isAdCaption(m.caption) || undefined }));
    const avg = (k) => { const a = media.map((m) => m[k]).filter((x) => x != null); return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; };
    const fol = numOf(b.followers_count), al = avg('likes'), ac = avg('comments');
    return { handle: h, id: b.id || null, username: b.username || h, name: b.name || null, biography: b.biography || null, picture: b.profile_picture_url || null, portfolio_url: b.website || null,
      followers: fol, follows: numOf(b.follows_count), media_count: numOf(b.media_count), media, avg_likes: al, avg_comments: ac, avg_views: null, interaction_rate: null, hook_rate: null,
      // takipçiye göre etkileşim: (ort. beğeni + yorum) ÷ takipçi (izlenme bu kaynakta yok)
      follower_er: fol && (al != null || ac != null) ? Math.round((((al || 0) + (ac || 0)) / fol) * 10000) / 100 : null,
      reels_count: media.filter(isReel).length, limited: true, source: 'business_discovery', badges: [], partners: [], recent: media.slice(0, 12),
      warnings: ['Bu hesap Meta üretici pazar yerinde Infy’e görünmüyor; temel profil ve paylaşımlar Instagram Business Discovery’den alındı (izlenme, erişim ve kitle verisi yok).'] };
  }
  async function creatorData(ws, h, opts = {}) {
    try { return await fetchCreator(ws, h, opts); }
    catch (e) { if (!NOT_VISIBLE.test(String(e.message || ''))) throw e; return bdProfile(ws, h); }
  }
  // opts.lite: yalnızca profil + paylaşımlar (+ markalı içerik); dönem/kitle sorguları atlanır (~6 istek)
  async function fetchCreator(ws, handle, opts = {}) {
    const h = String(handle || '').replace(/^@/, '').trim().toLowerCase();
    if (!/^[\w.]{1,30}$/.test(h)) throw new HttpErr(400, 'Geçersiz Instagram kullanıcı adı: ' + handle);
    // Kademeli: Meta bazı alan birleşimlerinde 400/500 verebiliyor; profil ve paylaşımlar ayrı sorulur, hata verende daha sade alan setine düşülür
    const warnings = [];
    const st = (e) => e.code ?? e.status; // HttpErr kodu .code'da
    const soft = (e) => [400, 500, 502, 503].includes(st(e));
    async function tryChain(sets, label) {
      let last;
      for (const f of sets) { try { return first(await cm(ws, { username: h, fields: f })); } catch (e) { if (!soft(e) || NOT_VISIBLE.test(e.message)) throw e; last = e; warnings.push(`${label} (${f.split(/[,{]/)[0]}…): ${e.message}`); } }
      if (last && label === 'profil') throw last; return null;
    }
    const base = await tryChain(opts.lite ? [PROFILE_MIN] : [PROFILE_FULL, PROFILE_MID, PROFILE_MIN], 'profil');
    if (!base) throw new HttpErr(404, `@${h} Meta üretici pazar yerinde bulunamadı (hesap işletme/içerik üreticisi hesabı değil ya da pazar yerinde listelenmiyor)`);
    if (isMock(base) || (base.username && String(base.username).toLowerCase() !== h)) throw new HttpErr(409, MOCK_MSG, { meta_test_data: true });
    // Paylaşımlar üç parçada sorulur (Meta tek sorguda “reduce the amount of data” / 500 veriyor) ve kimlikle birleştirilir:
    // tür/tarih/görsel (30) + sayılar insights.metrics(views,likes,comments,shares) (30) + açıklama (en çok 15)
    const ins = new Proxy({}, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? [] : undefined) }); const extra = {}; const parts = {}; // hafif sorguda sorulmayan metrikler boş dizi
    const part = (key, edge, sets, label) => async () => { try { parts[key] = (await tryChain(sets, label))?.[edge]?.data || null; } catch (e) { if (st(e) === 401 || st(e) === 429) throw e; parts[key] = null; warnings.push(`${label}: ${e.message}`); } };
    const MI = 'insights.metrics(views,likes,comments,shares)';
    const tryIns = (key, fields) => async () => { try { ins[key] = insArr(await cm(ws, { username: h, fields })); } catch (e) { if (st(e) === 401 || st(e) === 429) throw e; ins[key] = []; warnings.push(e.message); } };
    const M4 = 'total_views,creator_reach,account_interactions,creator_engaged_accounts';
    const LITE = new Set();
    const lt = (fn) => { LITE.add(fn); return fn; };
    const tasks = [
      lt(tryIns('fol', FOLLOWERS_INS)),
      tryIns('rate', 'insights.metrics(reels_interaction_rate,reels_hook_rate).period(overall).time_range(last_90_days)'),
      ...Object.entries(META_RANGES).map(([k, r]) => tryIns('r_' + k, `insights.metrics(${M4}).period(overall).time_range(${r})`)),
      tryIns('daily', `insights.metrics(${M4}).period(day).time_range(last_14_days)`),
      ...['gender', 'age', 'top_countries', 'top_cities', 'follow_type'].map((bd) => tryIns('bd_' + bd, `insights.metrics(creator_engaged_accounts).period(overall).time_range(this_month).breakdown(${bd})`)),
      ...['total_views', 'creator_reach', 'account_interactions'].flatMap((mt) => ['follow_type', 'media_type'].map((bd) => tryIns(`b_${mt}_${bd}`, `insights.metrics(${mt}).period(overall).time_range(this_month).breakdown(${bd})`))),
      lt(part('rm_meta', 'recent_media', ['recent_media.limit(30){id,media_type,product_type,permalink,creation_time,thumbnail_url}', 'recent_media.limit(30){id,media_type,product_type,permalink,creation_time}', 'recent_media.limit(12){id,media_type,product_type,permalink,creation_time}'], 'paylaşımlar')),
      lt(part('rm_ins', 'recent_media', [`recent_media.limit(30){id,${MI}}`, `recent_media.limit(12){id,${MI}}`], 'paylaşım istatistikleri')),
      lt(part('rm_cap', 'recent_media', ['recent_media.limit(15){id,caption}', 'recent_media.limit(8){id,caption}'], 'açıklamalar')),
      lt(part('br_meta', 'branded_content_media', ['branded_content_media.limit(30){id,media_type,product_type,permalink,creation_time,tagged_brand,thumbnail_url}', 'branded_content_media.limit(15){id,media_type,product_type,permalink,creation_time,tagged_brand}'], 'markalı içerik')),
      lt(part('br_ins', 'branded_content_media', [`branded_content_media.limit(30){id,${MI}}`, `branded_content_media.limit(12){id,${MI}}`], 'markalı içerik istatistikleri')),
      part('ads', 'past_partnership_ads_media', ['past_partnership_ads_media.limit(30){id,media_type,product_type,permalink,creation_time,tagged_brand}'], 'iş birliği reklamları'),
    ];
    await pool(opts.lite ? tasks.filter((t) => LITE.has(t)) : tasks, 6);
    const merge = (...lists) => { const byId = new Map(); const order = [];
      for (const l of lists) (l || []).forEach((m, i) => { const k = m.id || m.permalink || '#' + i; if (!byId.has(k)) { byId.set(k, {}); order.push(k); } Object.assign(byId.get(k), m); });
      return order.map((k) => byId.get(k)); };
    // Tek sorguda gelen (eski biçim / test) recent_media da birleştirilir
    base.recent_media = merge(parts.rm_meta || base.recent_media?.data || [], parts.rm_ins, parts.rm_cap);
    extra.branded_content_media = merge(parts.br_meta || base.branded_content_media?.data || [], parts.br_ins);
    extra.past_partnership_ads_media = parts.ads || base.past_partnership_ads_media?.data || [];
    const media = mediaOf(base.recent_media);
    const vids = media.filter((m) => m.views != null && isReel(m));
    const avgViews = vids.length ? Math.round(vids.reduce((a, m) => a + m.views, 0) / vids.length) : null;
    const avgOf = (k) => (vids.length && vids.some((m) => m[k] != null) ? Math.round(vids.reduce((a, m) => a + (m[k] || 0), 0) / vids.length) : null);
    const g = genderPct(breakdown(ins.bd_gender, 'creator_engaged_accounts')); const a = agePct(breakdown(ins.bd_age, 'creator_engaged_accounts'));
    const periods = Object.fromEntries(Object.keys(META_RANGES).map((k) => [k, { views: metric(ins['r_' + k], 'total_views'), reach: metric(ins['r_' + k], 'creator_reach'), interactions: metric(ins['r_' + k], 'account_interactions'), engaged: metric(ins['r_' + k], 'creator_engaged_accounts') }]));
    const bdOf = (mt, bd) => { const m = breakdown(ins[`b_${mt}_${bd}`] || [], mt); return Object.keys(m).length ? m : null; };
    return {
      handle: h, id: base.id, username: base.username || h, category: base.category || null, country: base.country || null, biography: base.biography || null,
      picture: base.profile_picture_url || null, verified: !!base.is_account_verified, onboarded: base.onboarded_status ?? null,
      creator_gender: base.gender || null, creator_age: base.age_bucket || null, email: base.email || null, portfolio_url: base.portfolio_url || null,
      brand_follows_creator: base.is_brand_following_creator ?? null, creator_follows_brand: base.is_creator_following_brand ?? null,
      badges: Array.isArray(base.badges) ? base.badges : base.badges?.data || [], partnership: base.has_brand_partnership_experience ?? null,
      partners: (base.past_brand_partnership_partners?.data || base.past_brand_partnership_partners || []).map((p) => (typeof p === 'string' ? p : p.username || p.name)).filter(Boolean).slice(0, 30),
      followers: metric(ins.fol, 'total_followers'), interaction_rate: rate(metric(ins.rate, 'reels_interaction_rate')), hook_rate: rate(metric(ins.rate, 'reels_hook_rate')),
      views_month: periods.month.views, reach_month: periods.month.reach, interactions_month: periods.month.interactions, engaged_month: periods.month.engaged,
      periods,
      daily: { views: series(ins.daily || [], 'total_views'), reach: series(ins.daily || [], 'creator_reach'), interactions: series(ins.daily || [], 'account_interactions'), engaged: series(ins.daily || [], 'creator_engaged_accounts') },
      breakdowns: {
        engaged_follow: (() => { const m = breakdown(ins.bd_follow_type, 'creator_engaged_accounts'); return Object.keys(m).length ? m : null; })(),
        views_follow: bdOf('total_views', 'follow_type'), views_media: bdOf('total_views', 'media_type'),
        reach_follow: bdOf('creator_reach', 'follow_type'), reach_media: bdOf('creator_reach', 'media_type'),
        interactions_follow: bdOf('account_interactions', 'follow_type'), interactions_media: bdOf('account_interactions', 'media_type'),
      },
      avg_views: avgViews, median_views: median(vids.map((m) => m.views)), avg_likes: avgOf('likes'), avg_comments: avgOf('comments'), avg_shares: avgOf('shares'),
      reels_count: vids.length, views_per_follower: null,
      gender: g, age: a,
      countries: topList(breakdown(ins.bd_top_countries, 'creator_engaged_accounts'), true), cities: topList(breakdown(ins.bd_top_cities, 'creator_engaged_accounts'), false),
      media, branded: mediaOf(extra.branded_content_media), partnership_ads: mediaOf(extra.past_partnership_ads_media),
      recent: media.slice(0, 12).map((m) => ({ permalink: m.permalink, type: m.type, date: m.date, views: m.views, likes: m.likes, comments: m.comments })),
      warnings: [...new Set(warnings)],
    };
  }
  const SRC = 'Meta (üretici pazar yeri)';
  async function savePhoto(url) {
    const img = await safeFetchImage(url, { maxBytes: 10e6, timeoutMs: 12_000 });
    const ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp' }[img.type];
    if (!ext || !sniffImage(img.buf, ext)) throw new Error('Görsel içeriği güvenli değil ya da bozuk');
    const fname = `${Date.now()}-${crypto.randomBytes(16).toString('hex')}${ext}`; fs.writeFileSync(path.join(UPLOADS_DIR, fname), img.buf); return '/uploads/' + fname;
  }
  // Havuza eklemeden önizleme: Meta verisi 30 dk bellekte tutulur, “Havuza ekle” aynı veriyi yeniden çekmeden yazar
  const PREVIEW = new Map(); const PREVIEW_MS = 30 * 60 * 1000;
  const previewGet = (ws, h) => { const x = PREVIEW.get(`${ws}:${h}`); return x && Date.now() - x.at < PREVIEW_MS ? x.d : null; };
  async function refreshInfluencer(ws, inf, pre = null) {
    const accs = all("SELECT * FROM accounts WHERE influencer_id=? AND platform='instagram' ORDER BY id", inf.id);
    if (!accs.length) throw new HttpErr(400, `${inf.name}: kayıtlı Instagram hesabı yok`);
    const out = { accounts: [], warnings: [], demographics: false, photo: false };
    let demo = null, d0 = null;
    for (const acc of accs) {
      const d = (pre && pre[String(acc.handle || '').toLowerCase()]) || await creatorData(ws, String(acc.handle || '').replace(/^@/, '').trim().toLowerCase()); d0 = d0 || d;
      if (d.followers && d.avg_views) d.views_per_follower = Math.round((d.avg_views / d.followers) * 10000) / 100;
      let prev = {}; try { prev = JSON.parse(acc.meta_data || '{}') || {}; } catch { /* bozuk kayıt */ }
      // Güncelleme geçmişi: takipçi ve oranların zaman içindeki değişimi (gün başına bir kayıt, son 36)
      const snap = { date: today(), followers: d.followers, interaction_rate: d.interaction_rate, hook_rate: d.hook_rate, avg_views: d.avg_views, views_month: d.views_month };
      const history = [...(prev.history || (prev.fetched_at ? [{ date: String(prev.fetched_at).slice(0, 10), followers: prev.followers, interaction_rate: prev.interaction_rate, hook_rate: prev.hook_rate, avg_views: prev.avg_views, views_month: prev.views_month }] : [])).filter((x) => x.date !== snap.date), snap].slice(-36);
      const metaData = { ...d, history, fetched_at: now() }; delete metaData.warnings;
      // Elle girilen değerler (accounts.manual): Meta o alanı veriyorsa Meta'nınki yazılır ve elle işareti kalkar; vermiyorsa elle girilen korunur
      let man = {}; try { man = JSON.parse(acc.manual || '{}') || {}; } catch { man = {}; }
      if (d.followers != null) delete man.followers; if (d.avg_views != null) delete man.avg_views;
      let er = d.interaction_rate ?? null; if (er != null) delete man.er; else if (!man.er) er = d.follower_er ?? null; // takipçiye göre oran yalnız elle değer yoksa
      run('UPDATE accounts SET followers=COALESCE(?,followers), avg_views=COALESCE(?,avg_views), er=COALESCE(?,er), metric_source=?, metric_updated=?, meta_data=?, manual=? WHERE id=?',
        d.followers ?? null, d.avg_views ?? null, er, d.limited ? 'Instagram (Meta)' : SRC, today(), JSON.stringify(metaData), Object.keys(man).length ? JSON.stringify(man) : null, acc.id);
      out.accounts.push({ id: acc.id, handle: acc.handle, before: acc.followers, followers: d.followers ?? acc.followers, er: d.interaction_rate, avg_views: d.avg_views });
      out.warnings.push(...d.warnings.map((w) => `@${acc.handle}: ${w}`));
      if (!demo && (d.gender || d.age)) demo = d;
    }
    const cur = one('SELECT * FROM influencers WHERE id=?', inf.id); const sets = [], vals = [];
    if (demo) {
      let old = {}; try { old = JSON.parse(cur.demographics || '{}') || {}; } catch { /* bozuk kayıt */ }
      const man = { ...(old.manual || {}) }; if (demo.gender) delete man.gender; if (demo.age) delete man.age;
      sets.push('demographics=?'); vals.push(JSON.stringify({ ...old, gender: demo.gender || old.gender || null, age: demo.age || old.age || null, source: SRC, updated: today(), manual: Object.keys(man).length ? man : undefined })); out.demographics = true;
      // Hedef kitle özeti: elle yazılmışsa ezilmez (kaynağı boş ya da Meta ise güncellenir)
      if (!cur.audience_source || /^Meta/.test(cur.audience_source) || !cur.audience) {
        const parts = [];
        if (demo.gender) parts.push(`%${demo.gender.female} kadın / %${demo.gender.male} erkek`);
        if (demo.age) { const [k, v] = Object.entries(demo.age).sort((x, y) => y[1] - x[1])[0]; parts.push(`ağırlıklı ${{ u18: '18 altı', '18_24': '18-24', '25_34': '25-34', '35_44': '35-44', '45p': '45+' }[k]} yaş (%${v})`); }
        if (demo.countries?.length) parts.push(demo.countries.slice(0, 2).map((c) => `${c.name} %${c.pct}`).join(', '));
        if (demo.cities?.length) parts.push(demo.cities.slice(0, 2).map((c) => `${c.name} %${c.pct}`).join(', '));
        sets.push('audience=?', 'audience_source=?', 'audience_updated=?'); vals.push(parts.join(' · '), SRC, today());
      }
    }
    if (!cur.categories && d0?.category) { sets.push('categories=?'); vals.push(d0.category); }
    if (d0?.name && (!cur.name || String(cur.name).replace(/^@/, '').toLowerCase() === String(d0.username || d0.handle || '').toLowerCase())) { sets.push('name=?'); vals.push(String(d0.name).slice(0, 120)); }
    if (!cur.contact_email && d0?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d0.email)) { sets.push('contact_email=?'); vals.push(String(d0.email).slice(0, 200)); out.email = true; }
    if (!cur.photo_url && d0?.picture) { try { const u = await savePhoto(d0.picture); sets.push('photo_url=?'); vals.push(u); out.photo = true; } catch (e) { out.warnings.push('Profil fotoğrafı indirilemedi: ' + e.message); } }
    if (sets.length) run(`UPDATE influencers SET ${sets.join(', ')} WHERE id=?`, ...vals, inf.id);
    return out;
  }

  // ---- OAuth (Facebook ile giriş) ----
  R('POST', '/api/integrations/meta/connect', ({ u, ws }) => {
    need(u, 'integration.w'); const c = cfg();
    if (!c.appId || !c.appSecret) throw new HttpErr(400, 'Sunucuda META_APP_ID ve META_APP_SECRET tanımlı değil (developers.facebook.com › Uygulamam › Ayarlar › Temel)');
    run('DELETE FROM oauth_states WHERE created_at<?', Date.now() - 600_000);
    const state = crypto.randomBytes(32).toString('base64url');
    run('INSERT INTO oauth_states(state,provider,user_id,ws,code_verifier,created_at) VALUES(?,?,?,?,?,?)', state, 'meta', u.id, ws, null, Date.now());
    const qs = new URLSearchParams({ client_id: c.appId, redirect_uri: c.redirectUri, state, response_type: 'code' });
    if (c.configId) qs.set('config_id', c.configId); else qs.set('scope', [...META_CM_SCOPES, ...META_MSG_SCOPES, 'instagram_creator_marketplace_messaging'].join(','));
    return { url: `${c.dialog}?${qs}`, redirect_uri: c.redirectUri };
  });
  R('GET', '/api/integrations/meta/callback', async ({ query }) => {
    const c = cfg();
    const back = (q) => ({ __redirect: `/#/integrations?${q}` });
    const fail = (m) => back('meta=error&msg=' + encodeURIComponent(m));
    if (query.error) return fail('Facebook girişi iptal edildi: ' + (query.error_description || query.error_reason || query.error));
    if (!query.code || !query.state) return fail('Eksik OAuth parametresi');
    const st = one("SELECT * FROM oauth_states WHERE state=? AND provider='meta'", query.state);
    run('DELETE FROM oauth_states WHERE state=?', query.state);
    if (!st || Date.now() - st.created_at > 600_000) return fail('Yetkilendirme süresi doldu, tekrar deneyin');
    let longTok, exp, me, perms, pages;
    try {
      const short = await graph('/oauth/access_token', { client_id: c.appId, redirect_uri: c.redirectUri, client_secret: c.appSecret, code: query.code });
      const ll = await graph('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: c.appId, client_secret: c.appSecret, fb_exchange_token: short.access_token });
      longTok = ll.access_token || short.access_token; exp = ll.expires_in ? Date.now() + ll.expires_in * 1000 : null;
      me = await graph('/me', { fields: 'id,name' }, longTok);
      perms = (await graph('/me/permissions', {}, longTok)).data || [];
      pages = (await graph('/me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: 100 }, longTok)).data || [];
    } catch (e) { return fail('Meta bağlantısı tamamlanamadı: ' + String(e.message || '').slice(0, 200)); }
    const granted = perms.filter((p) => p.status === 'granted').map((p) => p.permission);
    const declined = perms.filter((p) => p.status !== 'granted').map((p) => p.permission);
    const withIg = pages.filter((p) => p.instagram_business_account?.id && p.access_token);
    const pick = withIg.find((p) => p.instagram_business_account.id === process.env.META_IG_USER_ID) || withIg[0] || null;
    const ts = now();
    run(`INSERT INTO meta_connections(ws,user_ext_id,user_name,user_token_enc,user_token_expires,pages_enc,page_id,page_name,page_token_enc,ig_user_id,ig_username,granted,declined,connected_by,connected_at,last_error,last_ok_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL,?)
      ON CONFLICT(ws) DO UPDATE SET user_ext_id=excluded.user_ext_id, user_name=excluded.user_name, user_token_enc=excluded.user_token_enc, user_token_expires=excluded.user_token_expires, pages_enc=excluded.pages_enc,
        page_id=excluded.page_id, page_name=excluded.page_name, page_token_enc=excluded.page_token_enc, ig_user_id=excluded.ig_user_id, ig_username=excluded.ig_username, granted=excluded.granted, declined=excluded.declined,
        connected_by=excluded.connected_by, connected_at=excluded.connected_at, last_error=NULL, updated_at=excluded.updated_at`,
      st.ws, me?.id || null, me?.name || null, encryptToken(longTok), exp, encryptToken(JSON.stringify(withIg.map((p) => ({ id: p.id, name: p.name, token: p.access_token, ig_id: p.instagram_business_account.id, ig_username: p.instagram_business_account.username || null })))),
      pick?.id || null, pick?.name || null, pick ? encryptToken(pick.access_token) : null, pick?.instagram_business_account.id || null, pick?.instagram_business_account.username || null,
      granted.join(','), declined.join(','), st.user_id, ts, ts);
    audit({ id: st.user_id }, st.ws, 'meta bağla', 'entegrasyon', null, { user: me?.name, page: pick?.name, ig: pick?.instagram_business_account.username, granted, declined });
    if (!pick) return back('meta=nopage');
    return back('meta=connected');
  }, { pub: true });
  R('PUT', '/api/integrations/meta/page', ({ u, ws, body }) => {
    need(u, 'integration.w'); const c = conn(ws); if (!c) throw new HttpErr(400, 'Meta bağlı değil');
    let pages = []; try { pages = JSON.parse(decryptToken(c.pages_enc)); } catch { /* boş */ }
    const p = pages.find((x) => x.id === String(body?.page_id)); if (!p) throw new HttpErr(404, 'Sayfa bulunamadı; yeniden bağlanmayı deneyin');
    run('UPDATE meta_connections SET page_id=?, page_name=?, page_token_enc=?, ig_user_id=?, ig_username=?, updated_at=? WHERE ws=?', p.id, p.name, encryptToken(p.token), p.ig_id, p.ig_username, now(), ws);
    audit(u, ws, 'meta sayfa seç', 'entegrasyon', null, { page: p.name, ig: p.ig_username });
    return { ok: true };
  });
  R('POST', '/api/integrations/meta/disconnect', ({ u, ws }) => {
    need(u, 'integration.w'); const c = conn(ws);
    run('DELETE FROM meta_connections WHERE ws=?', ws);
    if (c) audit(u, ws, 'meta bağlantısını kes', 'entegrasyon', null, { page: c.page_name });
    return { ok: true };
  });
  ctx.metaCreatorStatus = (ws) => {
    const c = cfg(); const cn = conn(ws); let pages = [];
    if (cn?.pages_enc) { try { pages = JSON.parse(decryptToken(cn.pages_enc)).map((p) => ({ id: p.id, name: p.name, ig_username: p.ig_username })); } catch { /* boş */ } }
    const granted = cn?.granted ? cn.granted.split(',').filter(Boolean) : [];
    return {
      configured: !!(c.appId && c.appSecret), connected: !!cn, ready: !!(cn?.page_token_enc && cn?.ig_user_id),
      user_name: cn?.user_name || null, page_id: cn?.page_id || null, page_name: cn?.page_name || null, ig_username: cn?.ig_username || null, pages,
      granted, missing: cn ? META_CM_SCOPES.filter((s) => !granted.includes(s)) : [], connected_at: cn?.connected_at || null,
      token_expires: cn?.user_token_expires ? new Date(cn.user_token_expires).toISOString() : null,
      last_error: cn?.last_error || null, last_ok_at: cn?.last_ok_at || null, redirect_uri: c.redirectUri, scopes: META_CM_SCOPES, login_config: !!c.configId,
      status: cn ? (cn.ig_user_id ? `bağlı (@${cn.ig_username || cn.ig_user_id} · ${cn.page_name || 'sayfa'})` : 'bağlı — Instagram sayfası seçilmedi') : c.appId ? 'yapılandırıldı — bağlanmaya hazır' : 'bağlı değil (ortam değişkeni eksik)',
      need: 'META_APP_ID, META_APP_SECRET (developers.facebook.com › uygulama › Ayarlar › Temel), isteğe bağlı META_LOGIN_CONFIG_ID (Facebook Login for Business yapılandırması). Geçerli OAuth yönlendirme adresi: ' + c.redirectUri,
    };
  };
  R('GET', '/api/integrations/meta', ({ ws }) => ctx.metaCreatorStatus(ws));
  // Bağlantı testi: her izin için bir okuma çağrısı (Meta, App Review'dan önce her iznin en az bir kez kullanılmasını ister)
  R('POST', '/api/integrations/meta/test', async ({ u, ws }) => {
    need(u, 'integration.w'); const c = ready(ws); const ut = c.user_token_enc ? decryptToken(c.user_token_enc) : null; const pt = decryptToken(c.page_token_enc);
    const checks = [
      ['pages_show_list', 'Sayfa listesi', () => graph('/me/accounts', { fields: 'id,name', limit: 5 }, ut || pt)],
      ['instagram_basic', 'Instagram işletme hesabı', () => graph(`/${encodeURIComponent(c.ig_user_id)}`, { fields: 'id,username,followers_count,media_count' }, pt)],
      ['business_management', 'İşletme portföyleri', () => graph('/me/businesses', { fields: 'id,name', limit: 5 }, ut || pt)],
      ['pages_manage_metadata', 'Sayfaya bağlı uygulamalar', () => graph(`/${encodeURIComponent(c.page_id)}/subscribed_apps`, {}, pt)],
      ['instagram_creator_marketplace_discovery', 'Üretici pazar yeri', () => graph(`/${encodeURIComponent(c.ig_user_id)}/creator_marketplace_creators`, { fields: 'id,username', limit: 1 }, pt)],
    ];
    const out = [];
    for (const [perm, label, fn] of checks) {
      try { const j = await fn(); out.push({ perm, label, ok: true, detail: j.username ? '@' + j.username : Array.isArray(j.data) ? `${j.data.length} kayıt` : 'tamam' }); }
      catch (e) { out.push({ perm, label, ok: false, detail: String(e.message || '').slice(0, 160) }); }
    }
    run('UPDATE meta_connections SET last_ok_at=? WHERE ws=?', now(), ws);
    audit(u, ws, 'meta bağlantı testi', 'entegrasyon', null, { ok: out.filter((x) => x.ok).map((x) => x.perm) });
    return { checks: out };
  });

  // ---- Profil güncelleme ----
  const LIMIT = new Map();
  const limited = (key, max = 120) => { const t = Date.now(), w = 10 * 60 * 1000; const a = (LIMIT.get(key) || []).filter((x) => t - x < w); if (a.length >= max) return true; a.push(t); LIMIT.set(key, a); return false; };
  // Tanı: tek bir alan setini Meta'ya sorar, ham sonucu ya da hatayı döndürür (yalnızca bağlantı yöneticisi)
  R('POST', '/api/meta/probe', async ({ u, ws, body }) => {
    need(u, 'integration.w'); ready(ws);
    if (limited('p:' + u.id, 60)) throw new HttpErr(429, 'Çok fazla deneme');
    const user = String(body?.username || '').replace(/^@/, '').trim(); const fields = String(body?.fields || '').slice(0, 1500);
    if (!/^[\w.]{1,30}$/.test(user) || !fields) throw new HttpErr(400, 'username ve fields gerekli');
    const params = { username: user, fields }; if (body?.limit) params.limit = Math.min(50, Math.max(1, +body.limit || 1));
    try { const j = await cm(ws, params); return { ok: true, data: JSON.stringify(j).slice(0, 6000) }; }
    catch (e) { return { ok: false, status: e.status, error: e.message }; }
  });
  R('POST', '/api/influencers/:id/meta-refresh', async ({ u, ws, p }) => {
    need(u, 'inf.w'); const inf = owned('influencers', p.id, ws); ready(ws);
    if (limited('r:' + u.id)) throw new HttpErr(429, 'Çok fazla güncelleme isteği; birkaç dakika sonra tekrar deneyin');
    let out;
    try { out = await refreshInfluencer(ws, inf); }
    catch (e) { if (e instanceof HttpErr) throw e; if (ctx.logError) ctx.logError('meta güncelle', e, { path: 'influencer#' + p.id, user_id: u.id }); else console.error('[meta-refresh]', e); throw new HttpErr(500, 'Meta verisi işlenirken hata: ' + String(e.message || e).slice(0, 200) + ' · ' + String(e.stack || '').split('\n')[1]?.trim().slice(0, 160)); }
    audit(u, ws, 'meta güncelle', 'influencer', inf.id, { followers: out.accounts.map((a) => a.followers), demographics: out.demographics });
    return out;
  });
  // Eksik istatistiği elle gir: takipçi, ort. Reels izlenme, etkileşim oranı (hesap başına) ve kitle cinsiyet/yaş yüzdeleri.
  // Elle girilen alan işaretlenir (accounts.manual / demographics.manual); Meta'dan güncellemede Meta o alanı vermezse silinmez.
  if (!all('PRAGMA table_info(accounts)').some((c) => c.name === 'manual')) run('ALTER TABLE accounts ADD COLUMN manual TEXT');
  R('POST', '/api/influencers/:id/manual-stats', ({ u, ws, p, body }) => {
    need(u, 'inf.w'); const inf = owned('influencers', p.id, ws); const b = body || {};
    const n = (v, lo, hi, label) => { if (v === undefined || v === null || v === '') return undefined; const x = Number(String(v).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); if (!Number.isFinite(x) || x < lo || x > hi) throw new HttpErr(400, `${label} ${lo}–${hi} arasında olmalı`); return x; };
    const out = { account: null, demographics: false };
    if (b.account_id) {
      const a = one('SELECT * FROM accounts WHERE id=? AND influencer_id=?', +b.account_id, inf.id); if (!a) throw new HttpErr(404, 'Hesap bulunamadı');
      const f = { followers: n(b.followers, 0, 1e9, 'Takipçi'), avg_views: n(b.avg_views, 0, 1e10, 'Ortalama izlenme'), er: n(b.er, 0, 100, 'Etkileşim oranı (%)') };
      let man = {}; try { man = JSON.parse(a.manual || '{}') || {}; } catch { man = {}; }
      const sets = [], vals = [];
      for (const [k, v] of Object.entries(f)) if (v !== undefined) { sets.push(`${k}=?`); vals.push(k === 'er' ? Math.round(v * 100) / 100 : Math.round(v)); man[k] = today(); }
      if (sets.length) { run(`UPDATE accounts SET ${sets.join(', ')}, manual=?, metric_updated=? WHERE id=?`, ...vals, JSON.stringify(man), today(), a.id); out.account = Object.keys(f).filter((k) => f[k] !== undefined); }
    }
    const g = b.gender || {}, ag = b.age || {};
    const gF = n(g.female, 0, 100, 'Kadın %'), gM = n(g.male, 0, 100, 'Erkek %');
    const AG = ['u18', '18_24', '25_34', '35_44', '45p']; const ages = Object.fromEntries(AG.map((k) => [k, n(ag[k], 0, 100, `Yaş ${k} %`)]));
    const hasG = gF !== undefined || gM !== undefined, hasA = AG.some((k) => ages[k] !== undefined);
    if (hasG || hasA) {
      let old = {}; try { old = JSON.parse(inf.demographics || '{}') || {}; } catch { old = {}; }
      const man = { ...(old.manual || {}) }; const next = { ...old };
      if (hasG) { const fe = gF ?? (gM !== undefined ? 100 - gM : 0), ma = gM ?? 100 - fe; if (Math.abs(fe + ma - 100) > 1) throw new HttpErr(400, 'Kadın + Erkek yüzdesi 100 olmalı'); next.gender = { female: Math.round(fe), male: Math.round(ma) }; man.gender = today(); }
      if (hasA) { const sum = AG.reduce((a, k) => a + (ages[k] || 0), 0); if (sum < 95 || sum > 105) throw new HttpErr(400, `Yaş yüzdelerinin toplamı 100 olmalı (şu an ${Math.round(sum)})`); next.age = Object.fromEntries(AG.map((k) => [k, Math.round(ages[k] || 0)])); man.age = today(); }
      next.manual = man; next.updated = today(); if (!old.source) next.source = 'Elle';
      run('UPDATE influencers SET demographics=? WHERE id=?', JSON.stringify(next), inf.id); out.demographics = true;
    }
    if (!out.account && !out.demographics) throw new HttpErr(400, 'Girilen bir değer yok');
    audit(u, ws, 'istatistik elle gir', 'influencer', inf.id, { fields: out.account, demographics: out.demographics });
    return out;
  });
  // Toplu: istemci döngüyle çağırır (4'erli), 7 gün içinde Meta'dan güncellenenler atlanır (force hariç)
  R('POST', '/api/meta/refresh-batch', async ({ u, ws, body }) => {
    need(u, 'inf.w'); ready(ws);
    // quote_id: yalnız o teklifteki influencerlar, 7 gün kuralı olmadan (teklif linki öncesi anlık güncelleme)
    const qid = +body?.quote_id || 0; if (qid && !one('SELECT 1 FROM quotes WHERE id=? AND ws=?', qid, ws)) throw new HttpErr(404, 'Teklif bulunamadı');
    const after = Math.max(0, +body?.after_id || 0), force = !!body?.force || !!qid, size = 4; // profil başına ~20 Meta isteği
    const cutoff = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const cond = `i.ws=? AND a.platform='instagram' AND COALESCE(a.handle,'')<>''${force ? '' : " AND NOT (COALESCE(a.metric_source,'') LIKE 'Meta (%' AND COALESCE(a.metric_updated,'')>=?)"}${qid ? ' AND i.id IN (SELECT influencer_id FROM quote_lines WHERE quote_id=?)' : ''}`;
    const args = [ws, ...(force ? [] : [cutoff]), ...(qid ? [qid] : [])];
    const infs = all(`SELECT DISTINCT i.id, i.name FROM influencers i JOIN accounts a ON a.influencer_id=i.id WHERE ${cond} AND i.id>? ORDER BY i.id LIMIT ?`, ...args, after, size);
    const remaining = one(`SELECT COUNT(DISTINCT i.id) n FROM influencers i JOIN accounts a ON a.influencer_id=i.id WHERE ${cond} AND i.id>?`, ...args, infs.at(-1)?.id ?? after).n;
    const res = { ok: 0, failed: [], ids: infs.map((i) => i.id), next_after: infs.at(-1)?.id ?? after, remaining, done: !infs.length || remaining === 0 };
    for (const i of infs) {
      try { await refreshInfluencer(ws, i); res.ok++; }
      catch (e) { if ([401, 403, 409, 429].includes(e.status)) { res.done = true; res.stopped = e.message; break; } res.failed.push({ id: i.id, name: i.name, error: e.message }); }
    }
    if (res.ok || res.failed.length) audit(u, ws, 'meta toplu güncelle', qid ? 'teklif' : 'influencer', qid || null, { ok: res.ok, failed: res.failed.length });
    return res;
  });

  // ---- Üretici arama (pazar yeri) ve havuza ekleme ----
  const poolMap = (ws) => new Map(all("SELECT lower(replace(a.handle,'@','')) h, a.influencer_id id FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram'", ws).map((r) => [r.h, r.id]));
  R('GET', '/api/meta/creators', async ({ u, ws, query }) => {
    need(u, 'inf.w'); ready(ws);
    if (limited('s:' + u.id, 60)) throw new HttpErr(429, 'Çok fazla arama; birkaç dakika sonra tekrar deneyin');
    const params = {};
    const user = String(query.username || '').replace(/^@/, '').trim();
    if (user) { if (!/^[\w.]{1,30}$/.test(user)) throw new HttpErr(400, 'Geçersiz kullanıcı adı'); params.username = user; }
    else {
      for (const [k, [mk, type, max]] of Object.entries(SEARCH_PARAMS)) {
        const v = String(query[k] ?? '').trim(); if (!v) continue;
        if (ENUMS[k] && !ENUMS[k].includes(v)) throw new HttpErr(400, 'Geçersiz filtre: ' + k);
        if (k === 'aud_gender' && !ENUMS.gender.includes(v)) throw new HttpErr(400, 'Geçersiz filtre: ' + k);
        if (k === 'aud_age' && !ENUMS.age.includes(v)) throw new HttpErr(400, 'Geçersiz filtre: ' + k);
        if (type === 'int') { const n = parseInt(v.replace(/\D/g, ''), 10); if (Number.isFinite(n)) params[mk] = n; }
        else if (type === 'bool') { if (v === '1' || v === 'true') params[mk] = 'true'; }
        else if (type === 'list') { const arr = v.split(/[,\s]+/).map((x) => x.replace(/^@/, '').trim()).filter(Boolean).slice(0, max || 10); if (arr.length) params[mk] = JSON.stringify(/countr/.test(mk) ? arr.map((x) => x.toUpperCase()) : arr); }
        else params[mk] = v.slice(0, 100);
      }
      if (params.similar_to_creators && params.query) delete params.query; // Meta ikisini birlikte kabul etmiyor
      if (params.creator_min_followers && params.creator_max_followers && params.creator_min_followers > params.creator_max_followers) throw new HttpErr(400, 'En az takipçi en çoktan büyük olamaz');
    }
    if (query.after) params.after = String(query.after).slice(0, 400);
    params.limit = 25;
    let j;
    const pool = poolMap(ws);
    try {
      try { j = await cm(ws, { ...params, fields: `${SEARCH_FIELDS},${FOLLOWERS_INS}` }); }
      catch (e) { if (e.status === 400 && /insight/i.test(e.message)) j = await cm(ws, { ...params, fields: SEARCH_FIELDS }); else throw e; }
    } catch (e) {
      // Kullanıcı adıyla aramada hesap pazar yerinde görünmüyorsa Business Discovery’den temel profil
      if (!params.username || !NOT_VISIBLE.test(String(e.message || ''))) throw e;
      const b = await bdProfile(ws, params.username.toLowerCase());
      const { warnings, ...bd } = b; PREVIEW.set(`${ws}:${bd.handle}`, { d: { ...bd, warnings, fetched_at: now() }, at: Date.now() });
      return { rows: [{ id: bd.id, username: bd.username, page_name: null, category: null, country: null, biography: bd.biography ? String(bd.biography).slice(0, 300) : null, picture: bd.picture, verified: false, onboarded: null, badges: [], followers: bd.followers,
        in_pool: pool.get(bd.handle) || null, test: false, not_in_marketplace: true }], test_data: false, after: null, notice: warnings[0] };
    }
    const rows = (Array.isArray(j.data) ? j.data : first(j) ? [first(j)] : []).map((c) => ({
      id: c.id, username: c.username || null, page_name: c.page_name || null, category: c.category || null, country: c.country || null, biography: c.biography ? String(c.biography).slice(0, 300) : null,
      picture: c.profile_picture_url || null, verified: !!c.is_account_verified, onboarded: c.onboarded_status ?? null,
      badges: Array.isArray(c.badges) ? c.badges : c.badges?.data || [], followers: metric(c.insights?.data || [], 'total_followers'),
      in_pool: c.username ? pool.get(String(c.username).toLowerCase()) || null : null, test: isMock(c),
    }));
    return { rows, test_data: rows.some((r) => r.test), after: j.paging?.cursors?.after && j.paging?.next ? j.paging.cursors.after : null };
  });
  R('GET', '/api/meta/creators/preview', async ({ u, ws, query }) => {
    need(u, 'inf.w'); ready(ws);
    const h = String(query.username || '').replace(/^@/, '').trim().toLowerCase();
    if (!/^[\w.]{1,30}$/.test(h)) throw new HttpErr(400, 'Geçersiz kullanıcı adı');
    let d = query.fresh ? null : previewGet(ws, h);
    if (!d) {
      if (limited('pv:' + u.id, 60)) throw new HttpErr(429, 'Çok fazla önizleme; birkaç dakika sonra tekrar deneyin');
      d = await creatorData(ws, h);
      if (d.followers && d.avg_views) d.views_per_follower = Math.round((d.avg_views / d.followers) * 10000) / 100;
      d.fetched_at = now(); PREVIEW.set(`${ws}:${h}`, { d, at: Date.now() });
      if (PREVIEW.size > 300) for (const [k, v] of PREVIEW) if (Date.now() - v.at > PREVIEW_MS) PREVIEW.delete(k);
    }
    const { warnings, ...data } = d;
    return { data, warnings: warnings || [], signals: metaSignals(data), in_pool: poolMap(ws).get(h) || null };
  });
  R('POST', '/api/meta/creators/add', async ({ u, ws, body }) => {
    need(u, 'inf.w'); ready(ws);
    const h = String(body?.username || '').replace(/^@/, '').trim().toLowerCase();
    if (!/^[\w.]{1,30}$/.test(h)) throw new HttpErr(400, 'Geçersiz kullanıcı adı');
    const ex = poolMap(ws).get(h); if (ex) return { id: ex, existed: true };
    if (/^mocked_/.test(h)) throw new HttpErr(409, MOCK_MSG.replace('Profil verileri değiştirilmedi.', 'Test hesapları havuza eklenmez.'), { meta_test_data: true });
    const ts = now();
    const id = run('INSERT INTO influencers(ws,name,categories,created_at) VALUES(?,?,?,?)', ws, String(body?.name || h).slice(0, 120), body?.category ? String(body.category).slice(0, 120) : null, ts).lastInsertRowid;
    run('INSERT INTO accounts(influencer_id,platform,handle,url) VALUES(?,?,?,?)', id, 'instagram', h, 'https://instagram.com/' + h);
    audit(u, ws, 'meta pazar yerinden ekle', 'influencer', Number(id), { handle: h });
    let warning = null;
    const cached = previewGet(ws, h); // önizlemede çekilen veri varsa Meta’ya tekrar gidilmez
    try { const r = await refreshInfluencer(ws, { id: Number(id), name: h }, cached ? { [h]: cached } : null); if (r.warnings.length) warning = r.warnings[0]; } catch (e) { warning = 'Havuza eklendi ama metrikler alınamadı: ' + e.message; }
    return { id: Number(id), existed: false, warning, from_preview: !!cached };
  });
  ctx.creatorData = creatorData; ctx.savePhoto = savePhoto;
  // Genel Graph API çağrısı (Gelen kutusu: konuşmalar, mesaj gönderme, yorumlar). Meta hatasını ham haliyle (e.meta, e.status) fırlatır.
  ctx.metaConn = (ws) => conn(ws);
  ctx.metaGraph = async (ws, pathname, { params = {}, method = 'GET', body = null, token = 'page' } = {}) => {
    const c = ready(ws); const tok = decryptToken(token === 'user' ? c.user_token_enc : c.page_token_enc);
    if (method === 'GET') { const j = await graph(pathname, params, tok); run('UPDATE meta_connections SET last_ok_at=? WHERE ws=?', now(), ws); return j; }
    const g = cfg(); const qs = new URLSearchParams(params); if (proof(tok)) qs.set('appsecret_proof', proof(tok));
    let r, j;
    try { r = await fetch(`${g.graph}/${g.ver}${pathname}?${qs}`, { method, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000) }); j = await r.json().catch(() => ({})); }
    catch { throw new HttpErr(503, 'Meta’ya (Facebook) şu an ulaşılamadı; biraz sonra tekrar deneyin'); }
    if (!r.ok || j?.error) { const e = new Error(j?.error?.message || 'Meta isteği başarısız (' + r.status + ')'); e.meta = j?.error || {}; e.status = r.status; throw e; }
    return j;
  };
  ctx.metaAppSecret = () => cfg().appSecret;
  ctx.metaCreatorsReady = (ws) => { const c = conn(ws); return !!(c?.page_token_enc && c?.ig_user_id); };
  // Instagram Business Discovery, Facebook ile bağlanan sayfanın anahtarıyla (META_ACCESS_TOKEN tanımlı değilse yedek yol).
  // Herkese açık işletme/içerik üreticisi hesaplarının ad, takipçi ve profil fotoğrafını verir; kişisel hesaplar için veri dönmez.
  ctx.metaDiscoveryWs = (ws) => { const c = ws ? conn(ws) : one('SELECT * FROM meta_connections WHERE page_token_enc IS NOT NULL AND ig_user_id IS NOT NULL ORDER BY updated_at DESC LIMIT 1'); return c?.page_token_enc && c?.ig_user_id ? c.ws : null; };
  ctx.metaBusinessDiscovery = async (ws, handle, fields) => {
    const c = conn(ws); if (!c?.page_token_enc || !c?.ig_user_id) throw new HttpErr(400, 'Meta bağlantısı gerekli (Ayarlar › Entegrasyonlar › Meta’ya bağlan)');
    const q = { fields: `business_discovery.username(${handle}){${fields}}` };
    try {
      try { const j = await graph(`/${encodeURIComponent(c.ig_user_id)}`, q, decryptToken(c.page_token_enc)); return j.business_discovery || null; }
      catch (e) { // sayfa anahtarı reddedilirse kullanıcı anahtarıyla bir kez daha (aynı izinler)
        if (!c.user_token_enc || e.meta?.code === 110 || [4, 17, 32, 613, 80002].includes(e.meta?.code)) throw e;
        const j = await graph(`/${encodeURIComponent(c.ig_user_id)}`, q, decryptToken(c.user_token_enc)); return j.business_discovery || null;
      }
    } catch (e) {
      if (e instanceof HttpErr) throw e;
      const code = e.meta?.code;
      if (code === 190 || e.status === 401) throw metaErr(ws, e);
      if ([4, 17, 32, 613, 80002].includes(code)) throw new HttpErr(429, 'Meta saatlik sorgu sınırına ulaşıldı; biraz sonra tekrar deneyin');
      const msg = String(e.message || '').slice(0, 200);
      run('UPDATE meta_connections SET last_error=?, updated_at=? WHERE ws=?', `business_discovery ${code || e.status || ''} ${msg}`.trim(), now(), ws);
      if (code === 110 || /username|not found|cannot be found|Invalid user/i.test(msg)) throw new HttpErr(422, `@${handle} bulunamadı ya da işletme/içerik üreticisi hesabı değil (kişisel hesapların verisini Meta vermiyor)`);
      if (code === 10 || code === 200 || e.status === 403) throw new HttpErr(403, 'Instagram profil bilgisi (ad, takipçi, fotoğraf) için Meta bağlantısında instagram_manage_insights ve pages_read_engagement izinleri gerekli: Ayarlar › Entegrasyonlar › Meta › “Yeniden bağlan”.');
      throw new HttpErr(502, 'Meta hatası: ' + msg);
    }
  };
  // ---- Şehre / ülkeye göre kitle: “Mersin'den influencer bul” ----
  // Meta'nın verdiği kitle konumu: üreticinin bu ayki ETKİLEŞEN hesaplarının en çok 5 şehri / ülkesi (creator_engaged_accounts, top_cities/top_countries).
  // Pazar yeri araması şehir filtresi sunmaz (yalnız major_audience_countries); şehir payı aday başına ayrı insight isteğiyle bulunur.
  const foldTr = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();
  const cityPct = (list, city) => { const c = foldTr(city); const hit = (list || []).find((x) => { const n = foldTr(x.name); return n === c || n.startsWith(c + ' ') || n.split(' ')[0] === c; }); return hit ? hit.pct : null; };
  ctx.cityAudiencePool = (ws, city, country = 'TR', limit = 30) => {
    const rows = all(`SELECT i.id, i.name, i.city, i.categories, i.blacklisted, a.handle, a.followers, a.er, a.avg_views, a.meta_data FROM influencers i JOIN accounts a ON a.influencer_id=i.id
      WHERE i.ws=? AND a.platform='instagram'`, ws);
    const cname = regionTr && /^[A-Z]{2}$/.test(country) ? regionTr.of(country) : country;
    const out = [];
    for (const r of rows) {
      let md = null; try { md = r.meta_data ? JSON.parse(r.meta_data) : null; } catch { md = null; }
      const cp = cityPct(md?.cities, city); const own = foldTr(r.city) === foldTr(city);
      if (cp == null && !own) continue;
      out.push({ id: r.id, ad: r.name, hesap: r.handle, takipci: r.followers, er: r.er, ort_izlenme: r.avg_views, kategori: r.categories, kara_liste: !!r.blacklisted, kendi_sehri: r.city || null,
        sehir_payi: cp, ulke_payi: cityPct(md?.countries, cname), veri_tarihi: md?.fetched_at?.slice(0, 10) || null, ilk_5_sehir: (md?.cities || []).map((x) => `${x.name} %${x.pct}`).join(', ') || null });
    }
    out.sort((a, b) => (b.sehir_payi ?? -1) - (a.sehir_payi ?? -1) || (b.takipci || 0) - (a.takipci || 0));
    const noData = one("SELECT COUNT(*) n FROM influencers i JOIN accounts a ON a.influencer_id=i.id WHERE i.ws=? AND a.platform='instagram' AND (a.meta_data IS NULL OR a.meta_data NOT LIKE '%\"cities\":[{%')", ws).n;
    return { rows: out.slice(0, limit), meta_verisi_olmayan: noData };
  };
  const CITY_INS = 'insights.metrics(creator_engaged_accounts).period(overall).time_range(this_month).breakdown(top_cities)';
  const COUNTRY_INS = 'insights.metrics(creator_engaged_accounts).period(overall).time_range(this_month).breakdown(top_countries)';
  ctx.cityAudienceMarket = async (ws, city, { country = 'TR', q = '', limit = 15, min = null, max = null } = {}) => {
    ready(ws);
    const inPool = poolMap(ws); const seen = new Set(); const cands = [];
    const base = { creator_countries: JSON.stringify([country]), major_audience_countries: JSON.stringify([country]), limit: 25, ...(min ? { creator_min_followers: min } : {}), ...(max ? { creator_max_followers: max } : {}) };
    for (const query of [q || city, null]) { // önce anahtar kelimeyle (şehir adı), sonra yalnız ülke kitlesiyle
      if (cands.length >= limit) break;
      let j; try { j = await cm(ws, { ...base, ...(query ? { query: String(query).slice(0, 100) } : {}), fields: `${SEARCH_FIELDS},${FOLLOWERS_INS}` }); }
      catch (e) { if (e.status === 400 && /insight/i.test(e.message)) j = await cm(ws, { ...base, ...(query ? { query } : {}), fields: SEARCH_FIELDS }); else throw e; }
      for (const c of (Array.isArray(j.data) ? j.data : [])) { const h = String(c.username || '').toLowerCase(); if (!h || seen.has(h) || isMock(c)) continue; seen.add(h); cands.push({ c, h }); if (cands.length >= limit) break; }
    }
    const cname = regionTr && /^[A-Z]{2}$/.test(country) ? regionTr.of(country) : country;
    const rows = await pool(cands.map(({ c, h }) => async () => {
      let cities = [], countries = [], err = null;
      try { cities = topList(breakdown(insArr(await cm(ws, { username: h, fields: CITY_INS })), 'creator_engaged_accounts'), false); } catch (e) { if (e.status === 401 || e.status === 429) throw e; err = e.message; }
      try { countries = topList(breakdown(insArr(await cm(ws, { username: h, fields: COUNTRY_INS })), 'creator_engaged_accounts'), true); } catch (e) { if (e.status === 401 || e.status === 429) throw e; }
      return { username: c.username, ad: c.page_name || null, kategori: c.category || null, ulke: c.country || null, takipci: metric(c.insights?.data || [], 'total_followers'), picture: c.profile_picture_url || null,
        sehir_payi: cityPct(cities, city), ulke_payi: cityPct(countries, cname), ilk_5_sehir: cities.map((x) => `${x.name} %${x.pct}`).join(', ') || null, in_pool: inPool.get(String(c.username).toLowerCase()) || null, hata: err };
    }), 4);
    rows.sort((a, b) => (b.sehir_payi ?? -1) - (a.sehir_payi ?? -1) || (b.takipci || 0) - (a.takipci || 0));
    return { rows, checked: rows.length };
  };
  R('GET', '/api/meta/audience-city', async ({ u, ws, query }) => {
    need(u, 'inf.w');
    const city = String(query.city || '').trim(); if (city.length < 2 || city.length > 40) throw new HttpErr(400, 'Şehir adı yaz (ör. Mersin)');
    const country = /^[A-Za-z]{2}$/.test(query.country || '') ? String(query.country).toUpperCase() : 'TR';
    const out = { city, country, pool: ctx.cityAudiencePool(ws, city, country, 50), market: null };
    if (query.meta === '1') {
      if (limited('c:' + u.id, 20)) throw new HttpErr(429, 'Çok fazla şehir araması; birkaç dakika sonra tekrar deneyin');
      out.market = await ctx.cityAudienceMarket(ws, city, { country, q: String(query.q || '').trim(), limit: Math.min(25, Math.max(5, +query.limit || 15)) });
      audit(u, ws, 'meta şehir kitlesi araması', 'influencer', null, { city, country, checked: out.market.checked });
    }
    return out;
  });
  return ctx;
}
