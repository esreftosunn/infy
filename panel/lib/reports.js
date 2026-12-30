// Infy Ajans Paneli — Raporlar
// Marka bazlı içerik sonuç raporları: Instagram video linkleri eklenir, herkese açık veriler (izlenme, beğeni, yorum)
// Meta Business Discovery API ile çekilir; kaydetme/gönderme Instagram tarafından herkese açık verilmediği için
// elle ya da üreticinin gönderdiği istatistik ekran görüntüsünden (yapay zekâ ile) girilir.
// Sıralamalar, toplu sonuçlar, geçmiş iş birlikleriyle karşılaştırma ve Claude/OpenAI yorumu üretir.
import { parseMetrics } from './features.js';

export const RMETRICS = ['views', 'likes', 'comments', 'saves', 'shares', 'story_views'];
export const RMETRIC_TR = { views: 'İzlenme', likes: 'Beğeni', comments: 'Yorum', saves: 'Kaydetme', shares: 'Gönderme', story_views: 'Hikâye görüntülenme' };
const DELIV_KEY = { views: 'izlenme', likes: 'beğeni', comments: 'yorum', saves: 'kaydetme', shares: 'gönderme', story_views: 'hikaye' };
export const PERF_BAND = 15; // geçmiş ortalamasına göre ±%15 "beklenen seviyede"
const MAX_POSTS = 60;

// Instagram bağlantısını çözümle: /reel/KOD, /reels/KOD, /p/KOD, /tv/KOD, /kullanici/reel/KOD
export function parseIgUrl(raw) {
  let url; try { url = new URL(String(raw || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  if (!/^((www|m)\.)?instagram\.com$|^instagr\.am$/.test(host)) return { platform: 'diger', url: url.href.slice(0, 1000), shortcode: null, handle: null };
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.findIndex((p) => ['reel', 'reels', 'p', 'tv'].includes(p.toLowerCase()));
  if (i < 0 || !/^[\w-]{5,40}$/.test(parts[i + 1] || '')) return { platform: 'instagram', url: url.href.slice(0, 1000), shortcode: null, handle: null, invalid: true };
  const code = parts[i + 1]; const kind = parts[i].toLowerCase() === 'reels' ? 'reel' : parts[i].toLowerCase();
  const handle = i > 0 && /^[A-Za-z0-9._]{1,30}$/.test(parts[i - 1]) ? parts[i - 1].toLowerCase() : null;
  return { platform: 'instagram', url: `https://www.instagram.com/${kind}/${code}/`, shortcode: code, handle };
}
const codeFromPermalink = (p) => /\/(?:reel|reels|p|tv)\/([\w-]+)/.exec(String(p || ''))?.[1] || null;
const cleanHandle = (h) => String(h || '').trim().replace(/^@/, '').toLowerCase();
const validHandle = (h) => /^[a-z0-9._]{1,30}$/.test(h);

export function registerReports(ctx) {
  const { R, all, one, run, now, today, r2, need, can, owned, audit, HttpErr, callAI, aiProvider, renderHtmlToPdf } = ctx;
  const nint = (v) => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v));
  const numf = (n) => n == null ? '—' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
  const repOf = (id, ws) => owned('reports', id, ws);
  // Durum: yeni rapor "taslak"; markaya PDF ya da web bağlantısı gönderilince "gonderildi" (sent_at). Eski raporlar gönderilmiş sayılır.
  { const rc = new Set(all('PRAGMA table_info(reports)').map((c) => c.name));
    if (!rc.has('status')) { run("ALTER TABLE reports ADD COLUMN status TEXT DEFAULT 'taslak'"); run("UPDATE reports SET status='gonderildi'"); }
    if (!rc.has('sent_at')) run('ALTER TABLE reports ADD COLUMN sent_at TEXT');
    if (!rc.has('fetched_at')) run('ALTER TABLE reports ADD COLUMN fetched_at TEXT');
    if (!rc.has('quote_id')) run('ALTER TABLE reports ADD COLUMN quote_id INTEGER');
    if (!rc.has('proposal_group')) run('ALTER TABLE reports ADD COLUMN proposal_group TEXT'); } // onaylanan tekliften açılan taslak rapor
  const markSent = (u, ws, r, how) => { if (r.status !== 'gonderildi') { run("UPDATE reports SET status='gonderildi', sent_at=?, updated_at=? WHERE id=?", now(), now(), r.id); audit(u, ws, 'markaya gönder', 'rapor', r.id, { how }); } };

  // ---------- Ölçüm yardımcıları ----------
  const erPublic = (p) => p.views > 0 && p.likes != null && p.comments != null ? (p.likes + p.comments) / p.views * 100 : null;
  const erFull = (p) => p.views > 0 && [p.likes, p.comments, p.saves, p.shares].every((v) => v != null) ? (p.likes + p.comments + p.saves + p.shares) / p.views * 100 : null;
  const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  function agg(posts) {
    const out = { posts: posts.length };
    for (const k of RMETRICS) {
      const v = posts.map((p) => p[k]).filter((x) => x != null);
      out[k] = v.length ? v.reduce((a, b) => a + b, 0) : null; out['avg_' + k] = v.length ? Math.round(out[k] / v.length) : null; out['n_' + k] = v.length;
    }
    const e1 = posts.map(erPublic).filter((x) => x != null); const e2 = posts.map(erFull).filter((x) => x != null);
    out.er = e1.length ? r2(avg(e1)) : null; out.er_full = e2.length ? r2(avg(e2)) : null;
    const eng = ['likes', 'comments', 'saves', 'shares'].map((k) => out[k]).filter((x) => x != null);
    out.engagement = eng.length ? eng.reduce((a, b) => a + b, 0) : null;
    return out;
  }
  const delta = (cur, base) => cur == null || base == null || base === 0 ? null : r2((cur - base) / base * 100);
  function status(dv, de) {
    const ds = [dv, de].filter((x) => x != null);
    if (!ds.length) return { key: 'yok', label: 'Karşılaştırma için geçmiş veri yok' };
    const d = avg(ds);
    if (d >= PERF_BAND) return { key: 'ustunde', label: 'Geçmiş ortalamasının üstünde', delta: r2(d) };
    if (d <= -PERF_BAND) return { key: 'altinda', label: 'Geçmiş ortalamasının altında', delta: r2(d) };
    return { key: 'ortalama', label: 'Geçmiş ortalamasıyla aynı seviyede', delta: r2(d) };
  }

  // ---------- Geçmiş veri: raporlardaki videolar + kampanya içeriklerinde girilen performans ----------
  function historyPosts(ws) {
    const fromReports = all(`SELECT p.*, r.brand_id, r.campaign_id, r.title report_title, COALESCE(p.posted_at, r.period_end, substr(r.created_at,1,10)) d
      FROM report_posts p JOIN reports r ON r.id=p.report_id WHERE r.ws=?`, ws).map((p) => ({ ...p, source: 'rapor', date: p.d }))
      .filter((p) => RMETRICS.some((k) => p[k] != null)); // veri girilmemiş satır (ör. onaylı tekliften açılan taslak rapor) geçmişe sayılmaz
    const seen = new Set(fromReports.map((p) => p.shortcode).filter(Boolean));
    const fromDeliv = [];
    for (const d of all(`SELECT d.id, d.influencer_id, d.link, d.metrics, d.publish_date, d.type, c.brand_id, c.id campaign_id, c.name campaign FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE c.ws=? AND d.metrics IS NOT NULL AND d.metrics<>'' AND d.metrics<>'{}'`, ws)) {
      const m = parseMetrics(d.metrics); const sc = parseIgUrl(d.link)?.shortcode;
      if (sc && seen.has(sc)) continue; // aynı video raporda da varsa iki kez sayma
      const row = { id: 'd' + d.id, source: 'kampanya', influencer_id: d.influencer_id, brand_id: d.brand_id, campaign_id: d.campaign_id, report_id: null, url: d.link, shortcode: sc, date: d.publish_date };
      for (const k of RMETRICS) row[k] = m[DELIV_KEY[k]];
      if (RMETRICS.some((k) => row[k] != null)) fromDeliv.push(row);
    }
    return [...fromReports, ...fromDeliv];
  }
  const infName = (id) => id ? one('SELECT name FROM influencers WHERE id=?', id)?.name : null;
  const groupKey = (p) => p.influencer_id ? 'i' + p.influencer_id : p.handle ? 'h' + p.handle : 'x';

  // ---------- Rapor görünümü (sıralama, toplu sonuç, karşılaştırma) ----------
  function reportView(r, { client = false } = {}) {
    const brand = one('SELECT id, name, logo_url FROM brands WHERE id=?', r.brand_id);
    const campaign = r.campaign_id ? one('SELECT id, name FROM campaigns WHERE id=?', r.campaign_id) : null;
    const posts = all('SELECT * FROM report_posts WHERE report_id=? ORDER BY sort, id', r.id).map((p) => ({
      ...p, influencer: infName(p.influencer_id), sources: J(p.sources, {}), er: erPublic(p) == null ? null : r2(erPublic(p)), er_full: erFull(p) == null ? null : r2(erFull(p)),
    }));
    // Kişi bazında toplama
    const groups = new Map();
    for (const p of posts) {
      const k = groupKey(p);
      if (!groups.has(k)) groups.set(k, { key: k, influencer_id: p.influencer_id || null, name: p.influencer || (p.handle ? '@' + p.handle : 'Eşleşmemiş üretici'), handle: p.handle, posts: [] });
      groups.get(k).posts.push(p);
    }
    const people = [...groups.values()].map((g) => ({ ...g, ...agg(g.posts), post_ids: g.posts.map((p) => p.id), posts: undefined }));
    const totals = agg(posts);
    const rankings = Object.fromEntries(RMETRICS.map((k) => {
      const withV = people.filter((x) => x[k] != null).sort((a, b) => b[k] - a[k]);
      const sum = withV.reduce((a, x) => a + x[k], 0);
      return [k, [...withV.map((x, i) => ({ rank: i + 1, key: x.key, name: x.name, influencer_id: x.influencer_id, value: x[k], avg: x['avg_' + k], posts: x['n_' + k], share: sum ? r2(x[k] / sum * 100) : null })),
        ...people.filter((x) => x[k] == null).map((x) => ({ rank: null, key: x.key, name: x.name, influencer_id: x.influencer_id, value: null, posts: 0 }))]];
    }));
    // Geçmişle karşılaştırma (bu rapor hariç)
    const hist = historyPosts(r.ws).filter((h) => h.report_id !== r.id);
    const comparison = people.filter((x) => x.influencer_id).map((x) => {
      const all_ = hist.filter((h) => h.influencer_id === x.influencer_id);
      const same = all_.filter((h) => h.brand_id === r.brand_id);
      const A = agg(all_), S = agg(same);
      const dv = delta(x.avg_views, A.avg_views), de = delta(x.er, A.er);
      const row = {
        influencer_id: x.influencer_id, name: x.name, current: { posts: x.posts, avg_views: x.avg_views, er: x.er, avg_likes: x.avg_likes, avg_comments: x.avg_comments },
        same_brand: { posts: S.posts, avg_views: S.avg_views, er: S.er, delta_views: delta(x.avg_views, S.avg_views), delta_er: delta(x.er, S.er), status: status(delta(x.avg_views, S.avg_views), delta(x.er, S.er)) },
        status: client ? status(delta(x.avg_views, S.avg_views), delta(x.er, S.er)) : status(dv, de),
      };
      if (!client) row.history = { posts: A.posts, brands: new Set(all_.map((h) => h.brand_id)).size, avg_views: A.avg_views, er: A.er, delta_views: dv, delta_er: de };
      return row;
    });
    const brandHist = hist.filter((h) => h.brand_id === r.brand_id); const BH = agg(brandHist);
    const brandCmp = {
      past_posts: BH.posts, past_works: new Set(brandHist.map((h) => h.report_id ? 'r' + h.report_id : 'c' + h.campaign_id)).size,
      avg_views: BH.avg_views, er: BH.er, current_avg_views: totals.avg_views, current_er: totals.er,
      delta_views: delta(totals.avg_views, BH.avg_views), delta_er: delta(totals.er, BH.er),
    };
    brandCmp.status = status(brandCmp.delta_views, brandCmp.delta_er);
    const gaps = {
      no_saves_shares: posts.filter((p) => p.saves == null || p.shares == null).length,
      fetch_errors: posts.filter((p) => p.fetch_error).length,
      unmatched: posts.filter((p) => !p.influencer_id).length,
      not_fetched: posts.filter((p) => p.platform === 'instagram' && p.shortcode && !p.fetched_at).length,
    };
    const out = {
      id: r.id, title: r.title, period_start: r.period_start, period_end: r.period_end, notes: client ? undefined : r.notes, created_at: r.created_at, updated_at: r.updated_at,
      status: client ? undefined : (r.status || 'taslak'), sent_at: client ? undefined : r.sent_at, fetched_at: client ? undefined : r.fetched_at,
      brand, campaign, posts, people, totals, rankings, comparison, brand_comparison: brandCmp, gaps,
      ig: client ? undefined : igStatus(r.ws),
      notes_method: [
        'İzlenme, beğeni ve yorum herkese açık Instagram verisidir (Meta Business Discovery). Beğenisi gizlenmiş videolarda beğeni boş kalır.',
        'Kaydetme ve gönderme Instagram’da yalnızca hesap sahibine görünür; üreticinin istatistik ekran görüntüsünden ya da elle girilir.',
        'Etkileşim oranı = (beğeni + yorum) ÷ izlenme. Kaydetme ve gönderme de girilmişse tam etkileşim oranı ayrıca gösterilir.',
        `Geçmişle karşılaştırma: video başına ortalama izlenme ve etkileşim oranının geçmiş ortalamasına farkı; ±%${PERF_BAND} aralığı “aynı seviyede” sayılır.`,
      ],
    };
    if (!client) { out.ai = J(r.ai_comment, null); out.ai_engine = r.ai_engine; out.ai_model = r.ai_model; out.ai_at = r.ai_at; }
    return out;
  }

  // ---------- Kayıt ----------
  // Video bağlantısı olmayan sonuçlar (e-tablodan, ekran görüntüsünden): profil bağlantısı ya da yalnızca kullanıcı adıyla “elle” satır
  const profileHandle = (raw) => { try { const u = new URL(String(raw || '').trim()); if (!/^((www|m)\.)?instagram\.com$/i.test(u.hostname)) return null; return /^\/([A-Za-z0-9._]{1,30})\/?$/.exec(u.pathname)?.[1]?.toLowerCase() || null; } catch { return null; } };
  function cleanPost(x, ws) {
    const ph = !String(x.url || '').trim() ? cleanHandle(x.handle) || null : profileHandle(x.url);
    if (ph || (!String(x.url || '').trim() && x.influencer_id)) {
      let influencer_id = x.influencer_id ? +x.influencer_id : null; if (influencer_id) owned('influencers', influencer_id, ws);
      let handle = ph; if (handle && !validHandle(handle)) throw new HttpErr(400, `Geçersiz kullanıcı adı: @${handle}`);
      if (!influencer_id && handle) influencer_id = one("SELECT a.influencer_id FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram' AND lower(replace(a.handle,'@',''))=? LIMIT 1", ws, handle)?.influencer_id || null;
      if (influencer_id && !handle) handle = cleanHandle(one("SELECT handle FROM accounts WHERE influencer_id=? AND platform='instagram' ORDER BY followers DESC LIMIT 1", influencer_id)?.handle) || null;
      if (!handle) throw new HttpErr(400, 'Bağlantısız sonuç için üretici ya da @kullanıcı adı gerekli');
      return { url: `https://www.instagram.com/${handle}/`, shortcode: null, platform: 'instagram', influencer_id, handle, manual: true, followers: nint(x.followers), vals: Object.fromEntries(RMETRICS.map((k) => [k, nint(x[k])])) };
    }
    const parsed = parseIgUrl(x.url);
    if (!parsed) throw new HttpErr(400, `Geçersiz bağlantı: ${String(x.url || '').slice(0, 80) || '(boş)'}`);
    if (parsed.invalid) throw new HttpErr(400, `Instagram bağlantısında video kodu bulunamadı: ${String(x.url).slice(0, 80)}. Videonun “Bağlantıyı kopyala” adresini yapıştır.`);
    let influencer_id = x.influencer_id ? +x.influencer_id : null;
    if (influencer_id) owned('influencers', influencer_id, ws);
    let handle = cleanHandle(x.handle) || parsed.handle || null;
    if (handle && !validHandle(handle)) throw new HttpErr(400, `Geçersiz kullanıcı adı: @${handle}`);
    if (!influencer_id && handle) influencer_id = one("SELECT a.influencer_id FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram' AND lower(replace(a.handle,'@',''))=? LIMIT 1", ws, handle)?.influencer_id || null;
    if (influencer_id && !handle) handle = cleanHandle(one("SELECT handle FROM accounts WHERE influencer_id=? AND platform='instagram' ORDER BY followers DESC LIMIT 1", influencer_id)?.handle) || null;
    const vals = Object.fromEntries(RMETRICS.map((k) => [k, nint(x[k])]));
    return { url: parsed.url, shortcode: parsed.shortcode, platform: parsed.platform, influencer_id, handle, followers: nint(x.followers), vals };
  }
  function savePosts(u, ws, reportId, list, { replace }) {
    if (!Array.isArray(list)) return;
    const rows = list.filter((x) => String(x?.url || '').trim() || x?.handle || x?.influencer_id);
    const existing = all('SELECT * FROM report_posts WHERE report_id=?', reportId);
    if (rows.length + (replace ? 0 : existing.length) > MAX_POSTS) throw new HttpErr(400, `Bir raporda en fazla ${MAX_POSTS} video olabilir`);
    const seen = new Set(); const keep = new Set();
    rows.forEach((x, i) => {
      const c = cleanPost(x, ws);
      const dupKey = c.manual ? `m:${i}` : c.shortcode || c.url; if (seen.has(dupKey)) throw new HttpErr(400, `Aynı video iki kez eklenmiş: ${c.url}`); seen.add(dupKey);
      const prev = x.id ? existing.find((e) => e.id === +x.id) : c.manual ? null : existing.find((e) => (e.shortcode || e.url) === dupKey);
      if (prev) {
        const src = J(prev.sources, {});
        for (const k of RMETRICS) if (c.vals[k] !== prev[k]) src[k] = c.vals[k] == null ? undefined : 'elle';
        run(`UPDATE report_posts SET sort=?, url=?, shortcode=?, platform=?, influencer_id=?, handle=?, views=?, likes=?, comments=?, saves=?, shares=?, story_views=?, followers=COALESCE(?, followers), sources=?, fetched_at=CASE WHEN shortcode IS ? THEN fetched_at ELSE NULL END, fetch_error=CASE WHEN shortcode IS ? AND handle IS ? AND influencer_id IS ? THEN fetch_error ELSE NULL END WHERE id=?`,
          i, c.url, c.shortcode, c.platform, c.influencer_id, c.handle, c.vals.views, c.vals.likes, c.vals.comments, c.vals.saves, c.vals.shares, c.vals.story_views, c.followers, JSON.stringify(src), c.shortcode, c.shortcode, c.handle, c.influencer_id, prev.id);
        keep.add(prev.id);
      } else {
        const src = Object.fromEntries(RMETRICS.filter((k) => c.vals[k] != null).map((k) => [k, 'elle']));
        keep.add(run('INSERT INTO report_posts(report_id,sort,url,shortcode,platform,influencer_id,handle,views,likes,comments,saves,shares,story_views,followers,sources,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          reportId, i, c.url, c.shortcode, c.platform, c.influencer_id, c.handle, c.vals.views, c.vals.likes, c.vals.comments, c.vals.saves, c.vals.shares, c.vals.story_views, c.followers, JSON.stringify(src), now()).lastInsertRowid);
      }
    });
    if (replace) for (const e of existing) if (!keep.has(e.id)) run('DELETE FROM report_posts WHERE id=?', e.id);
  }
  function cleanHeader(body, ws, prev = {}) {
    const brand_id = body.brand_id !== undefined ? +body.brand_id : prev.brand_id;
    if (!brand_id) throw new HttpErr(400, 'Marka seçin');
    owned('brands', brand_id, ws);
    let campaign_id = body.campaign_id !== undefined ? (body.campaign_id ? +body.campaign_id : null) : (prev.campaign_id ?? null);
    if (campaign_id) { const c = owned('campaigns', campaign_id, ws); if (c.brand_id !== brand_id) throw new HttpErr(400, 'Kampanya seçilen markaya ait değil'); }
    const title = String(body.title ?? prev.title ?? '').trim().slice(0, 200) || `${one('SELECT name FROM brands WHERE id=?', brand_id).name} sonuç raporu`;
    const ds = (v, p) => { const s = v === undefined ? p : v; if (!s) return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) throw new HttpErr(400, 'Tarih biçimi YYYY-AA-GG olmalı'); return String(s); };
    const period_start = ds(body.period_start, prev.period_start), period_end = ds(body.period_end, prev.period_end);
    if (period_start && period_end && period_end < period_start) throw new HttpErr(400, 'Dönem bitişi başlangıçtan önce olamaz');
    return { brand_id, campaign_id, title, period_start, period_end, notes: String(body.notes ?? prev.notes ?? '').slice(0, 4000) };
  }

  R('GET', '/api/reports', ({ ws, query }) => {
    const rows = all(`SELECT r.id, r.title, r.brand_id, r.campaign_id, r.period_start, r.period_end, r.created_at, r.updated_at, r.ai_at, r.status, r.sent_at, r.fetched_at, r.quote_id, r.proposal_group, b.name brand, b.logo_url, (SELECT name FROM campaigns WHERE id=r.campaign_id) campaign,
      (SELECT COUNT(*) FROM report_posts p WHERE p.report_id=r.id) posts, (SELECT SUM(views) FROM report_posts p WHERE p.report_id=r.id) views,
      (SELECT COUNT(DISTINCT COALESCE(p.influencer_id, p.handle)) FROM report_posts p WHERE p.report_id=r.id) creators
      FROM reports r JOIN brands b ON b.id=r.brand_id WHERE r.ws=? ${query.brand_id ? 'AND r.brand_id=?' : ''} ORDER BY CASE WHEN COALESCE(r.status,'taslak')='taslak' THEN 0 ELSE 1 END, CASE WHEN COALESCE(r.status,'taslak')='taslak' THEN r.created_at END DESC, COALESCE(r.period_end, substr(r.created_at,1,10)) DESC, r.id DESC`, ...[ws, ...(query.brand_id ? [+query.brand_id] : [])]); // taslaklar en üstte (yeni açılan önce), sonra gönderilenler dönem sırasıyla
    return rows;
  });
  R('POST', '/api/reports', async ({ u, ws, body }) => {
    need(u, 'deliv.w');
    const h = cleanHeader(body, ws);
    const posts = (Array.isArray(body.posts) ? body.posts : []).filter((x) => String(x?.url || '').trim() || x?.handle || x?.influencer_id);
    if (!posts.length) throw new HttpErr(400, 'En az bir video bağlantısı ya da üretici sonucu ekleyin');
    run('BEGIN');
    let id;
    try {
      id = run("INSERT INTO reports(ws,brand_id,campaign_id,title,period_start,period_end,notes,created_by,created_at,updated_at,status) VALUES(?,?,?,?,?,?,?,?,?,?,'taslak')", ws, h.brand_id, h.campaign_id, h.title, h.period_start, h.period_end, h.notes, u.id, now(), now()).lastInsertRowid;
      savePosts(u, ws, id, posts, { replace: true });
      run('COMMIT');
    } catch (e) { run('ROLLBACK'); throw e; }
    audit(u, ws, 'oluştur', 'rapor', id, { posts: posts.length, brand_id: h.brand_id });
    // Taslak kaydında da videoyu paylaşan hesap bulunur (yalnızca hesap; izlenme/beğeni çekilmez)
    const fetched = body.fetch === false ? await resolveOnly(u, ws, id) : await fetchReport(u, ws, id);
    return { id, fetch: fetched };
  });
  R('GET', '/api/reports/:id', ({ ws, p }) => reportView(repOf(p.id, ws)));
  // Influencer profili › Rapor sonuçları: hangi markada nasıl verdi (rapor ortalamasına göre endeks, izlenme/takipçi, etkileşim)
  R('GET', '/api/influencers/:id/report-results', ({ u, ws, p }) => {
    const inf = owned('influencers', p.id, ws);
    const acc = one("SELECT handle, followers FROM accounts WHERE influencer_id=? AND platform='instagram' ORDER BY followers DESC LIMIT 1", inf.id);
    const reps = all(`SELECT DISTINCT r.id, r.title, r.brand_id, r.campaign_id, r.period_start, r.period_end, r.created_at, b.name brand, b.logo_url FROM report_posts rp JOIN reports r ON r.id=rp.report_id JOIN brands b ON b.id=r.brand_id
      WHERE r.ws=? AND rp.influencer_id=? ORDER BY COALESCE(r.period_end, substr(r.created_at,1,10)) DESC, r.id DESC`, ws, inf.id);
    const costOk = can(u, 'inf.cost');
    const costFor = (brandId) => { // aynı markanın teklifindeki alış, yoksa son teklifteki alış (içerik başına)
      const q = (sql, ...a) => one(`SELECT l.unit_cost, l.qty, b.name brand FROM quote_lines l JOIN quotes q ON q.id=l.quote_id JOIN brands b ON b.id=q.brand_id WHERE q.ws=? AND l.influencer_id=? AND l.unit_cost>0 ${sql} ORDER BY q.id DESC LIMIT 1`, ws, inf.id, ...a);
      const x = q('AND q.brand_id=?', brandId) || q(''); return x ? { amount: x.unit_cost, same_brand: !!q('AND q.brand_id=?', brandId), from_brand: x.brand } : null;
    };
    const verdict = (ix) => ix == null ? null : ix >= 100 + PERF_BAND ? 'guclu' : ix <= 100 - PERF_BAND ? 'zayif' : 'ortalama';
    const rows = reps.map((r) => {
      const v = reportView(repOf(r.id, ws));
      const me = v.people.find((x) => x.influencer_id === inf.id) || {};
      const others = v.people.filter((x) => x.avg_views != null);
      const avgV = others.length ? others.reduce((s, x) => s + x.avg_views, 0) / others.length : null;
      const ers = v.people.filter((x) => x.er != null); const avgE = ers.length ? ers.reduce((s, x) => s + x.er, 0) / ers.length : null;
      const mine = v.posts.filter((x) => x.influencer_id === inf.id);
      const fol = mine.map((x) => x.followers).find((x) => x) || acc?.followers || null;
      const ix = me.avg_views != null && avgV ? Math.round(me.avg_views / avgV * 100) : null;
      const eix = me.er != null && avgE ? Math.round(me.er / avgE * 100) : null;
      const score = [ix, eix].filter((x) => x != null); const comb = score.length ? Math.round(score.reduce((a, b) => a + b, 0) / score.length) : null;
      const cost = costOk ? costFor(r.brand_id) : null;
      return { report_id: r.id, title: r.title, brand_id: r.brand_id, brand: r.brand, logo_url: r.logo_url, period: r.period_end || r.period_start || r.created_at.slice(0, 10), posts: me.posts || mine.length,
        views: me.views, story_views: me.story_views, likes: me.likes, comments: me.comments, saves: me.saves, shares: me.shares, er: me.er, er_full: me.er_full, followers: fol,
        view_rate: me.views != null && fol ? r2(me.views / fol * 100) : null, story_rate: me.story_views != null && fol ? r2(me.story_views / fol * 100) : null,
        save_share_rate: me.views ? (me.saves != null || me.shares != null ? r2(((me.saves || 0) + (me.shares || 0)) / me.views * 100) : null) : null,
        rank: v.rankings.views.find((x) => x.influencer_id === inf.id)?.rank ?? null, creators: v.people.length, report_avg_views: avgV == null ? null : Math.round(avgV), report_er: avgE == null ? null : r2(avgE),
        views_index: ix, er_index: eix, index: comb, verdict: verdict(comb),
        cost: cost ? { amount: cost.amount, same_brand: cost.same_brand, from_brand: cost.from_brand, cpm: me.views ? r2(cost.amount / me.views * 1000) : null } : undefined };
    });
    const byBrand = new Map();
    for (const x of rows) { if (!byBrand.has(x.brand_id)) byBrand.set(x.brand_id, { brand_id: x.brand_id, brand: x.brand, logo_url: x.logo_url, works: 0, views: 0, idx: [], er: [] }); const g = byBrand.get(x.brand_id); g.works++; g.views += x.views || 0; if (x.index != null) g.idx.push(x.index); if (x.er != null) g.er.push(x.er); }
    const brands = [...byBrand.values()].map((g) => { const index = g.idx.length ? Math.round(avg(g.idx)) : null; return { brand_id: g.brand_id, brand: g.brand, logo_url: g.logo_url, works: g.works, views: g.views, er: g.er.length ? r2(avg(g.er)) : null, index, verdict: verdict(index) }; })
      .sort((a, b) => (b.index ?? -1) - (a.index ?? -1));
    const allIdx = rows.map((x) => x.index).filter((x) => x != null);
    return { influencer: { id: inf.id, name: inf.name, handle: acc?.handle, followers: acc?.followers }, rows, brands, band: PERF_BAND,
      summary: { works: rows.length, brands: brands.length, index: allIdx.length ? Math.round(avg(allIdx)) : null, best: brands.find((b) => b.index != null) || null, weakest: brands.filter((b) => b.index != null).at(-1) || null } };
  });
  R('PUT', '/api/reports/:id', ({ u, ws, p, body }) => {
    need(u, 'deliv.w'); const r = repOf(p.id, ws); const h = cleanHeader(body, ws, r);
    run('BEGIN');
    try {
      run('UPDATE reports SET brand_id=?, campaign_id=?, title=?, period_start=?, period_end=?, notes=?, updated_at=? WHERE id=?', h.brand_id, h.campaign_id, h.title, h.period_start, h.period_end, h.notes, now(), r.id);
      if (body.posts !== undefined) { if (!body.posts.filter((x) => String(x?.url || '').trim() || x?.handle || x?.influencer_id).length) throw new HttpErr(400, 'Raporda en az bir video kalmalı'); savePosts(u, ws, r.id, body.posts, { replace: true }); }
      run('COMMIT');
    } catch (e) { run('ROLLBACK'); throw e; }
    audit(u, ws, 'güncelle', 'rapor', r.id, body.posts !== undefined ? { posts: body.posts.length } : undefined);
    return reportView(repOf(p.id, ws));
  });
  R('DELETE', '/api/reports/:id', ({ u, ws, p }) => {
    need(u, 'deliv.w'); const r = repOf(p.id, ws);
    run('DELETE FROM reports WHERE id=?', r.id); audit(u, ws, 'sil', 'rapor', r.id, { title: r.title }); return { ok: true };
  });

  // ---------- Instagram herkese açık veri (Meta Business Discovery) ----------
  // Öncelik: sunucu ortamındaki META_ACCESS_TOKEN + META_IG_USER_ID; yoksa Ayarlar › Entegrasyonlar’da Facebook ile bağlanan sayfa (METACM.metaGraph, appsecret_proof dahil)
  function igCfg(ws) {
    const env = { token: process.env.META_ACCESS_TOKEN || '', igUser: process.env.META_IG_USER_ID || '', version: process.env.META_API_VERSION || 'v26.0', base: (process.env.META_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/$/, '') };
    if (env.token && env.igUser) return env;
    const mc = ws && ctx.METACM?.metaConn?.(ws);
    if (mc?.page_token_enc && mc?.ig_user_id) return { ...env, token: 'meta-baglantisi', igUser: mc.ig_user_id, viaMeta: true, ws };
    return env;
  }
  function igStatus(ws) {
    const c = igCfg(ws);
    if (c.token && c.igUser) return { configured: true, label: c.viaMeta ? 'Instagram herkese açık verisi Meta bağlantısıyla çekiliyor (Business Discovery)' : 'Instagram herkese açık verisi bağlı (Business Discovery)' };
    return { configured: false, label: !c.token ? 'Meta bağlantısı yok' : 'META_IG_USER_ID (Infy’nin Instagram işletme hesabı kimliği) tanımlı değil', help: 'İzlenme, beğeni ve yorumu otomatik çekmek için Ayarlar › Entegrasyonlar’dan “Meta’ya bağlan” (ya da sunucuya META_ACCESS_TOKEN ve META_IG_USER_ID ekle). O zamana kadar değerleri elle ya da ekran görüntüsünden girebilirsin.' };
  }
  const MEDIA_FIELDS = 'id,permalink,media_type,media_product_type,timestamp,like_count,comments_count,view_count';
  async function discover(cfg, handle, codes, maxPages = 6) {
    const found = new Map(); let followers = null, after = null;
    for (let page = 0; page < maxPages && found.size < codes.size; page++) {
      const fields = `business_discovery.username(${handle}){username,followers_count,media${after ? `.after(${after})` : ''}.limit(50){${MEDIA_FIELDS}}}`;
      let res, d;
      if (cfg.viaMeta) { // panelin Meta bağlantısı (sayfa anahtarı + appsecret_proof)
        try { d = await ctx.METACM.metaGraph(cfg.ws, `/${encodeURIComponent(cfg.igUser)}`, { params: { fields } }); res = { ok: true, status: 200 }; }
        catch (e) { if (!e.meta && !e.status) return { error: 'Instagram’a bağlanılamadı (zaman aşımı ya da ağ hatası)' }; d = { error: e.meta || { message: e.message } }; res = { ok: false, status: e.status || e.code || 500 }; }
      } else try {
        res = await fetch(`${cfg.base}/${cfg.version}/${encodeURIComponent(cfg.igUser)}?fields=${encodeURIComponent(fields)}`, { headers: { Authorization: 'Bearer ' + cfg.token }, signal: AbortSignal.timeout(20_000) });
        d = await res.json().catch(() => ({}));
      } catch { return { error: 'Instagram’a bağlanılamadı (zaman aşımı ya da ağ hatası)' }; }
      if (!res.ok || d.error) {
        const e = d.error || {}; const msg = String(e.message || '');
        if (e.code === 190 || res.status === 401) return { error: 'Meta erişim tokenı geçersiz ya da süresi dolmuş', fatal: true };
        if (e.code === 4 || e.code === 17 || e.code === 32 || res.status === 429) return { error: 'Meta istek sınırına ulaşıldı; birkaç dakika sonra tekrar dene', fatal: true };
        if (e.code === 110 || /cannot find user|invalid user/i.test(msg)) return { error: `@${handle} bulunamadı ya da işletme/içerik üreticisi hesabı değil (kişisel ve gizli hesapların verisi çekilemez)` };
        return { error: `Instagram verisi alınamadı: ${msg.slice(0, 160) || 'HTTP ' + res.status}` };
      }
      const bd = d.business_discovery || {}; followers = bd.followers_count ?? followers;
      for (const m of bd.media?.data || []) { const c = codeFromPermalink(m.permalink); if (c && codes.has(c)) found.set(c, m); }
      after = bd.media?.paging?.cursors?.after; if (!after || !bd.media?.paging?.next) break;
    }
    return { found, followers };
  }
  async function fetchReport(u, ws, reportId, onlyIds) {
    const cfg = igCfg(ws);
    const posts = all("SELECT * FROM report_posts WHERE report_id=? AND platform='instagram' AND shortcode IS NOT NULL", reportId).filter((p) => !onlyIds || onlyIds.includes(p.id));
    if (!cfg.token || !cfg.igUser) return { configured: false, updated: 0, errors: [], message: igStatus(ws).help };
    const cache = new Map(); const resolved = await resolveHandles(cfg, ws, repOf(reportId, ws), posts, cache);
    const byHandle = new Map(); const errors = [];
    for (const p of posts) {
      if (!p.handle) { run('UPDATE report_posts SET fetch_error=? WHERE id=?', 'Videoyu paylaşan hesap bulunamadı: markanın çalıştığı üreticilerin son paylaşımlarında yok. Videolar sekmesinde üreticiyi seç ya da @kullanıcı adını yaz', p.id); errors.push({ id: p.id, error: 'kullanıcı adı yok' }); continue; }
      if (!byHandle.has(p.handle)) byHandle.set(p.handle, []); byHandle.get(p.handle).push(p);
    }
    let updated = 0;
    for (const [handle, list] of byHandle) {
      const want = new Set(list.map((p) => p.shortcode)); const c = cache.get(handle);
      const r = c && [...want].every((k) => c.found.has(k)) ? c : await discover(cfg, handle, want);
      if (r.error) {
        for (const p of list) run('UPDATE report_posts SET fetch_error=? WHERE id=?', r.error, p.id);
        errors.push({ handle, error: r.error }); if (r.fatal) break; continue;
      }
      if (r.followers != null) {
        run("UPDATE accounts SET followers=?, metric_source='instagram (rapor)', metric_updated=? WHERE platform='instagram' AND lower(replace(handle,'@',''))=? AND influencer_id IN (SELECT id FROM influencers WHERE ws=?)", r.followers, today(), handle, ws);
      }
      for (const p of list) {
        const m = r.found.get(p.shortcode);
        if (!m) { run('UPDATE report_posts SET fetch_error=?, followers=COALESCE(?, followers) WHERE id=?', `Video @${handle} hesabının son paylaşımlarında bulunamadı (bağlantı ya da kullanıcı yanlış olabilir, video silinmiş ya da ortak paylaşım olabilir)`, r.followers, p.id); errors.push({ id: p.id, error: 'video bulunamadı' }); continue; }
        const src = J(p.sources, {}); const set = {};
        if (m.view_count != null) { set.views = m.view_count; src.views = 'instagram'; }
        if (m.like_count != null) { set.likes = m.like_count; src.likes = 'instagram'; } else if (src.likes === 'instagram') src.likes = 'gizli';
        if (m.comments_count != null) { set.comments = m.comments_count; src.comments = 'instagram'; }
        run(`UPDATE report_posts SET views=COALESCE(?, views), likes=COALESCE(?, likes), comments=COALESCE(?, comments), sources=?, media_type=?, posted_at=?, followers=?, fetched_at=?, fetch_error=? WHERE id=?`,
          set.views ?? null, set.likes ?? null, set.comments ?? null, JSON.stringify(src), m.media_product_type || m.media_type || null, m.timestamp ? String(m.timestamp).slice(0, 10) : p.posted_at,
          r.followers, now(), m.like_count == null ? 'Beğeni sayısı gizlenmiş; varsa ekran görüntüsünden ya da elle girilebilir' : null, p.id);
        updated++;
      }
    }
    run('UPDATE reports SET updated_at=?, fetched_at=? WHERE id=?', now(), now(), reportId);
    audit(u, ws, 'instagram verisi çek', 'rapor', reportId, { updated, errors: errors.length, resolved });
    return { configured: true, updated, errors, resolved };
  }
  async function resolveOnly(u, ws, reportId) {
    const cfg = igCfg(ws); if (!cfg.token || !cfg.igUser) return null;
    const posts = all("SELECT * FROM report_posts WHERE report_id=? AND platform='instagram' AND shortcode IS NOT NULL AND handle IS NULL", reportId);
    if (!posts.length) return null; // bulunacak hesap yok
    const resolved = await resolveHandles(cfg, ws, repOf(reportId, ws), posts, new Map());
    if (resolved) audit(u, ws, 'hesap bul', 'rapor', reportId, { resolved });
    return { configured: true, resolved, updated: 0, errors: [], resolve_only: true, unresolved: posts.length - resolved };
  }
  R('POST', '/api/reports/:id/fetch', async ({ u, ws, p, body }) => {
    need(u, 'deliv.w'); const r = repOf(p.id, ws);
    const res = await fetchReport(u, ws, r.id, Array.isArray(body.post_ids) ? body.post_ids.map(Number) : null);
    return { ...res, report: reportView(repOf(p.id, ws)) };
  });

  // Yalnızca video bağlantısı verilen satırlar: Instagram'ın kopyalanan bağlantısı kullanıcı adını içermez, oEmbed de artık hesap adı vermez.
  // Aday hesaplar: bu rapordaki diğer videoların hesapları → kampanyanın üreticileri (içerik, çekim, teklif) → markayla çalışmış üreticiler
  // (teklif, kampanya, çekim, paylaşım takvimi, önceki raporlar). Her adayın son ~100 paylaşımında video kodu aranır; bulunan hesap satıra yazılır.
  async function resolveHandles(cfg, ws, rep, posts, cache) {
    const need = posts.filter((p) => !p.handle && p.shortcode); if (!need.length) return 0;
    const ids = (sql, ...a) => all(sql, ...a).map((x) => x.influencer_id).filter(Boolean);
    const tiers = [
      // önce bu raporun tüm üreticileri (tekliften açılan taslaktaki elle satırlar dahil), sonra raporun teklifi
      [...posts.filter((p) => p.influencer_id).map((p) => p.influencer_id), ...ids('SELECT influencer_id FROM report_posts WHERE report_id=? ORDER BY sort', rep.id),
        ...(rep.quote_id ? ids('SELECT influencer_id FROM quote_lines WHERE quote_id=?', rep.quote_id) : [])],
      rep.campaign_id ? [...ids('SELECT influencer_id FROM deliverables WHERE campaign_id=?', rep.campaign_id), ...ids('SELECT influencer_id FROM shoots WHERE ws=? AND campaign_id=?', ws, rep.campaign_id),
        ...ids('SELECT l.influencer_id FROM quote_lines l JOIN campaigns c ON c.quote_id=l.quote_id WHERE c.id=?', rep.campaign_id)] : [],
      [...ids('SELECT l.influencer_id FROM quote_lines l JOIN quotes q ON q.id=l.quote_id WHERE q.ws=? AND q.brand_id=? ORDER BY q.id DESC', ws, rep.brand_id),
        ...ids('SELECT d.influencer_id FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE c.ws=? AND c.brand_id=? ORDER BY c.id DESC', ws, rep.brand_id),
        ...ids('SELECT influencer_id FROM shoots WHERE ws=? AND brand_id=? ORDER BY id DESC', ws, rep.brand_id),
        ...ids('SELECT influencer_id FROM posts WHERE ws=? AND brand_id=? ORDER BY id DESC', ws, rep.brand_id),
        ...ids('SELECT rp.influencer_id FROM report_posts rp JOIN reports r ON r.id=rp.report_id WHERE r.ws=? AND r.brand_id=? ORDER BY r.id DESC', ws, rep.brand_id)],
    ];
    const handles = []; const seen = new Set(posts.map((p) => p.handle).filter(Boolean));
    for (const h of posts.map((p) => p.handle).filter(Boolean)) if (!handles.some((x) => x.h === h)) handles.push({ h, id: posts.find((p) => p.handle === h)?.influencer_id || null });
    for (const tier of tiers) for (const id of tier) {
      for (const a of all("SELECT handle FROM accounts WHERE influencer_id=? AND platform='instagram' AND handle IS NOT NULL", id)) { const h = cleanHandle(a.handle); if (validHandle(h) && !seen.has(h)) { seen.add(h); handles.push({ h, id }); } }
    }
    let left = new Set(need.map((p) => p.shortcode)); let found = 0;
    for (const { h, id } of handles.slice(0, Number(process.env.REPORT_RESOLVE_MAX || 40))) {
      if (!left.size) break;
      const r = await discover(cfg, h, left, 2); if (r.error) { if (r.fatal) break; continue; }
      cache.set(h, r);
      for (const [code] of r.found) {
        for (const p of need.filter((x) => x.shortcode === code)) {
          const inf = id || one("SELECT a.influencer_id FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram' AND lower(replace(a.handle,'@',''))=? LIMIT 1", ws, h)?.influencer_id || null;
          run('UPDATE report_posts SET handle=?, influencer_id=COALESCE(influencer_id, ?) WHERE id=?', h, inf, p.id); p.handle = h; p.influencer_id = p.influencer_id || inf; found++;
        }
        left.delete(code);
      }
    }
    return found;
  }

  // Markaya gönder: PDF ya da markaya özel web bağlantısı (/s/<token>); ikisi de raporu "gönderildi" yapar
  const clientHtml = (ws, id) => { const r = repOf(id, ws); const v = reportView(r, { client: true }); return { html: reportHtml(v).replace('<button onclick="print()">PDF olarak kaydet</button>', ''), title: `${v.brand?.name || ''} · ${v.title}` }; };
  ctx.shareKind?.('report', { label: 'rapor', link: (id) => '#/report/' + id, check: (u, ws, id, read) => { if (!read) need(u, 'deliv.w'); repOf(id, ws); }, render: (ws, id) => clientHtml(ws, id), onShare: (u, ws, id) => markSent(u, ws, repOf(id, ws), 'bağlantı') });
  R('POST', '/api/reports/:id/status', ({ u, ws, p, body }) => {
    need(u, 'deliv.w'); const r = repOf(p.id, ws); const st = body?.status === 'gonderildi' ? 'gonderildi' : body?.status === 'taslak' ? 'taslak' : null;
    if (!st) throw new HttpErr(400, 'Durum taslak ya da gonderildi olmalı');
    run('UPDATE reports SET status=?, sent_at=?, updated_at=? WHERE id=?', st, st === 'gonderildi' ? (r.sent_at || now()) : null, now(), r.id);
    audit(u, ws, 'durum', 'rapor', r.id, { from: r.status, to: st }); return { ok: true, status: st };
  });

  // ---------- Ekran görüntüsünden okuma (kaydetmez, öneri döner) ----------
  const SHOT_SCHEMA = { type: 'object', additionalProperties: false, required: [...RMETRICS, 'notes'], properties: { ...Object.fromEntries(RMETRICS.map((k) => [k, { type: ['number', 'null'] }])), notes: { type: 'string' } } };
  R('POST', '/api/report-posts/:id/read', async ({ u, ws, p, body }) => {
    need(u, 'deliv.w');
    const post = one('SELECT p.* FROM report_posts p JOIN reports r ON r.id=p.report_id WHERE p.id=? AND r.ws=?', p.id, ws);
    if (!post) throw new HttpErr(404, 'Kayıt bulunamadı');
    let img = String(body.image || '');
    if (!img) throw new HttpErr(400, 'Ekran görüntüsü gerekli');
    if (!img.startsWith('data:')) img = `data:${body.mime || 'image/png'};base64,${img}`;
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(img)) throw new HttpErr(400, 'Yalnızca PNG, JPG, WEBP veya GIF ekran görüntüsü okunabilir');
    if (img.length > 14e6) throw new HttpErr(413, 'Görsel çok büyük (en fazla ~10 MB)');
    if (!aiProvider()) throw new HttpErr(503, 'Ekran görüntüsü okuma için Claude API anahtarı gerekli (ajans sahibi Ayarlar › Entegrasyonlar › Infy Asistan kartından girer). Değerleri elle de girebilirsin.');
    const r = await callAI(
      'Sen bir Instagram istatistik okuyucususun. Görsel bir Reels/gönderinin istatistik (Insights) ekranıdır. Yalnızca görselde açıkça yazan sayıları döndür: views = izlenme/oynatma, likes = beğeni, comments = yorum, saves = kaydetme, shares = gönderme/paylaşım. Görünmeyen ya da emin olmadığın alan için null ver, tahmin etme. "1,2B" = 1200, "1,2 Mn" = 1200000, "12K" = 12000. notes alanına kısa Türkçe açıklama yaz.',
      [{ role: 'user', content: [{ type: 'input_text', text: 'Bu ekran görüntüsündeki istatistikleri oku.' }, { type: 'input_image', image_url: img }] }],
      'reel_metrics', SHOT_SCHEMA, { fast: true });
    audit(u, ws, 'ekran görüntüsünden metrik oku', 'rapor videosu', post.id, { model: r.model, provider: r.provider });
    return { proposed: Object.fromEntries(RMETRICS.map((k) => [k, nint(r.data[k])])), notes: r.data.notes || '', model: r.model, provider: r.provider, saved: false };
  });

  // ---------- Yapay zekâ yorumu: tek rapor ----------
  const REPORT_AI_SCHEMA = {
    type: 'object', additionalProperties: false, required: ['ozet', 'one_cikanlar', 'influencerlar', 'riskler', 'sonraki_adimlar'],
    properties: {
      ozet: { type: 'string' }, one_cikanlar: { type: 'array', items: { type: 'string' } },
      influencerlar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ad', 'degerlendirme', 'oneri'], properties: { ad: { type: 'string' }, degerlendirme: { type: 'string' }, oneri: { type: 'string', enum: ['tekrar çalışılmalı', 'koşullu devam', 'öncelik verilmemeli', 'veri yetersiz'] } } } },
      riskler: { type: 'array', items: { type: 'string' } }, sonraki_adimlar: { type: 'array', items: { type: 'string' } },
    },
  };
  const AI_RULES = 'Yalnızca verilen sayılara dayan, sayı uydurma; veri yoksa açıkça "veri yok" de. Kaydetme ve gönderme boşsa bunu eksik veri olarak belirt, sıfır sayma. Takipçi sayısı tek başına başarı ölçütü değildir. Kısa, net, Türkçe yaz; ajans içi kullanım içindir. Fiyat ya da maliyet verisi verilmedi; bütçe yorumu yapma.';
  R('POST', '/api/reports/:id/ai', async ({ u, ws, p }) => {
    need(u, 'deliv.w'); const r = repOf(p.id, ws); const v = reportView(r);
    if (!v.posts.some((x) => RMETRICS.some((k) => x[k] != null))) throw new HttpErr(400, 'Yorum için önce videoların verisini çek ya da gir');
    if (!aiProvider()) throw new HttpErr(503, 'Yorum için Claude API anahtarı gerekli (ajans sahibi Ayarlar › Entegrasyonlar › Infy Asistan kartından girer).');
    const input = {
      marka: v.brand?.name, rapor: v.title, donem: [v.period_start, v.period_end].filter(Boolean).join(' → ') || null, kampanya: v.campaign?.name || null,
      toplam: { video: v.totals.posts, izlenme: v.totals.views, begeni: v.totals.likes, yorum: v.totals.comments, kaydetme: v.totals.saves, gonderme: v.totals.shares, etkilesim_orani_yuzde: v.totals.er, tam_etkilesim_orani_yuzde: v.totals.er_full },
      marka_gecmisine_gore: { onceki_isler: v.brand_comparison.past_works, onceki_video: v.brand_comparison.past_posts, gecmis_ort_izlenme: v.brand_comparison.avg_views, gecmis_etkilesim_orani: v.brand_comparison.er, izlenme_farki_yuzde: v.brand_comparison.delta_views, etkilesim_farki_yuzde: v.brand_comparison.delta_er, durum: v.brand_comparison.status.label },
      ureticiler: v.people.map((x) => {
        const c = v.comparison.find((y) => y.influencer_id === x.influencer_id);
        return { ad: x.name, video: x.posts, izlenme: x.views, begeni: x.likes, yorum: x.comments, kaydetme: x.saves, gonderme: x.shares, ort_izlenme: x.avg_views, etkilesim_orani_yuzde: x.er,
          sira: Object.fromEntries(RMETRICS.map((k) => [RMETRIC_TR[k].toLowerCase(), v.rankings[k].find((y) => y.key === x.key)?.rank ?? null])),
          gecmis: c ? { tum_isler_video: c.history.posts, farkli_marka: c.history.brands, ort_izlenme: c.history.avg_views, etkilesim_orani: c.history.er, izlenme_farki_yuzde: c.history.delta_views, etkilesim_farki_yuzde: c.history.delta_er, bu_markayla_onceki_video: c.same_brand.posts, durum: c.status.label } : null };
      }),
      eksik_veri: v.gaps,
    };
    const res = await callAI(`Sen Infy ajansının (İstanbul; kafe/restoran ağırlıklı influencer ve sosyal medya ajansı) performans analistisin. Bir markanın influencer içerik sonuç raporunu yorumla: genel sonuç, öne çıkan üreticiler, geçmiş iş birliklerine göre durum ve bir sonraki iş birliği için öneriler. ${AI_RULES}`,
      JSON.stringify(input), 'report_comment', REPORT_AI_SCHEMA);
    run('UPDATE reports SET ai_comment=?, ai_engine=?, ai_model=?, ai_at=? WHERE id=?', JSON.stringify(res.data), res.engine, res.model, now(), r.id);
    audit(u, ws, 'yapay zekâ yorumu', 'rapor', r.id, { model: res.model, provider: res.provider });
    return reportView(repOf(p.id, ws));
  });

  // ---------- Geçmiş analizi: markalar ve üreticiler ----------
  function overview(ws, brandId) {
    let hist = historyPosts(ws); if (brandId) hist = hist.filter((h) => h.brand_id === brandId);
    const byInf = new Map();
    for (const h of hist) { if (!h.influencer_id) continue; if (!byInf.has(h.influencer_id)) byInf.set(h.influencer_id, []); byInf.get(h.influencer_id).push(h); }
    const influencers = [...byInf.entries()].map(([id, ps]) => {
      const A = agg(ps); const sorted = [...ps].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      const last = sorted.slice(-3), prev = sorted.slice(0, -3);
      const lv = agg(last).avg_views, pv = agg(prev).avg_views;
      const best = [...ps].filter((x) => x.views != null).sort((a, b) => b.views - a.views)[0];
      return { influencer_id: id, name: infName(id), ...A, works: new Set(ps.map((h) => h.report_id ? 'r' + h.report_id : 'c' + h.campaign_id)).size, brands: new Set(ps.map((h) => h.brand_id)).size,
        trend: prev.length && lv != null && pv != null ? delta(lv, pv) : null, last_date: sorted.at(-1)?.date || null, best: best ? { url: best.url, views: best.views } : null };
    }).sort((a, b) => (b.avg_views ?? -1) - (a.avg_views ?? -1));
    const byBrand = new Map();
    for (const h of hist) { if (!byBrand.has(h.brand_id)) byBrand.set(h.brand_id, []); byBrand.get(h.brand_id).push(h); }
    const brands = [...byBrand.entries()].map(([id, ps]) => {
      const b = one('SELECT id, name, logo_url FROM brands WHERE id=?', id);
      return { brand_id: id, name: b?.name, logo_url: b?.logo_url, ...agg(ps), works: new Set(ps.map((h) => h.report_id ? 'r' + h.report_id : 'c' + h.campaign_id)).size, creators: new Set(ps.map((h) => h.influencer_id).filter(Boolean)).size };
    }).sort((a, b) => (b.views ?? -1) - (a.views ?? -1));
    return { totals: { ...agg(hist), works: new Set(hist.map((h) => h.report_id ? 'r' + h.report_id : 'c' + h.campaign_id)).size, creators: byInf.size }, influencers, brands };
  }
  const scopeKey = (brandId) => brandId ? 'brand:' + brandId : 'all';
  R('GET', '/api/insights', ({ ws, query }) => {
    const brandId = query.brand_id ? +query.brand_id : null; if (brandId) owned('brands', brandId, ws);
    const ins = one('SELECT * FROM report_insights WHERE ws=? AND scope_key=? ORDER BY id DESC LIMIT 1', ws, scopeKey(brandId));
    return { ...overview(ws, brandId), ig: igStatus(ws), insight: ins ? { ...J(ins.data, {}), engine: ins.engine, model: ins.model, at: ins.created_at } : null };
  });
  const INSIGHT_SCHEMA = {
    type: 'object', additionalProperties: false, required: ['genel', 'influencerlar', 'firsatlar', 'uyarilar'],
    properties: {
      genel: { type: 'string' },
      influencerlar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ad', 'etiket', 'yorum'], properties: { ad: { type: 'string' }, etiket: { type: 'string', enum: ['öne çıkan', 'istikrarlı', 'yükselişte', 'düşüşte', 'zayıf', 'veri yetersiz'] }, yorum: { type: 'string' } } } },
      firsatlar: { type: 'array', items: { type: 'string' } }, uyarilar: { type: 'array', items: { type: 'string' } },
    },
  };
  R('POST', '/api/insights/ai', async ({ u, ws, body }) => {
    need(u, 'deliv.w');
    const brandId = body.brand_id ? +body.brand_id : null; const brand = brandId ? owned('brands', brandId, ws) : null;
    const o = overview(ws, brandId);
    if (!o.influencers.length) throw new HttpErr(400, 'Yorumlanacak geçmiş veri yok. Önce rapor oluştur ya da kampanya içeriklerine performans gir.');
    if (!aiProvider()) throw new HttpErr(503, 'Yorum için Claude API anahtarı gerekli (ajans sahibi Ayarlar › Entegrasyonlar › Infy Asistan kartından girer).');
    const input = {
      kapsam: brand ? `Yalnızca ${brand.name} markası için yapılan işler` : 'Tüm markalar',
      toplam: { is: o.totals.works, video: o.totals.posts, uretici: o.totals.creators, ort_izlenme: o.totals.avg_views, etkilesim_orani_yuzde: o.totals.er },
      ureticiler: o.influencers.slice(0, 40).map((x) => ({ ad: x.name, is: x.works, marka: x.brands, video: x.posts, ort_izlenme: x.avg_views, ort_begeni: x.avg_likes, ort_yorum: x.avg_comments, ort_kaydetme: x.avg_saves, ort_gonderme: x.avg_shares, etkilesim_orani_yuzde: x.er, son3_onceki_izlenme_farki_yuzde: x.trend, son_is: x.last_date })),
      markalar: brand ? undefined : o.brands.slice(0, 30).map((b) => ({ ad: b.name, is: b.works, video: b.posts, uretici: b.creators, ort_izlenme: b.avg_views, etkilesim_orani_yuzde: b.er })),
    };
    const res = await callAI(`Sen Infy ajansının (İstanbul; kafe/restoran ağırlıklı influencer ajansı) performans analistisin. Geçmiş iş birliklerinin sonuçlarına bakarak her üretici hakkında kısa yorum yap (tutarlılık, izlenme ve etkileşim seviyesi, son işlerdeki eğilim), kime öncelik verilmesi gerektiğini ve dikkat edilmesi gerekenleri yaz. Az veriyle (1-2 video) kesin hüküm verme, "veri yetersiz" etiketini kullan. ${AI_RULES}`,
      JSON.stringify(input), 'influencer_insights', INSIGHT_SCHEMA);
    run('INSERT INTO report_insights(ws,scope_key,data,engine,model,created_by,created_at) VALUES(?,?,?,?,?,?,?)', ws, scopeKey(brandId), JSON.stringify(res.data), res.engine, res.model, u.id, now());
    audit(u, ws, 'yapay zekâ geçmiş analizi', 'rapor', null, { brand_id: brandId, model: res.model });
    const ins = one('SELECT * FROM report_insights WHERE ws=? AND scope_key=? ORDER BY id DESC LIMIT 1', ws, scopeKey(brandId));
    return { ...o, ig: igStatus(ws), insight: { ...res.data, engine: ins.engine, model: ins.model, at: ins.created_at } };
  });

  // ---------- Müşteriye verilebilir çıktı (diğer markaların verisi ve iç notlar yok) ----------
  function reportHtml(v) {
    const kpi = (l, x) => `<div class="k"><span>${l}</span><b>${x}</b></div>`;
    const T = v.totals; const bc = v.brand_comparison;
    const rankTable = (k) => { const rows = v.rankings[k].filter((x) => x.value != null); const max = rows[0]?.value || 1;
      return `<div class="rk"><h3>${RMETRIC_TR[k]}</h3>${rows.length ? `<table>${rows.map((x) => `<tr><td class="n" style="width:22px">${x.rank}.</td><td>${esc(x.name)}</td><td style="width:38%"><div class="bar"><i style="width:${Math.max(2, x.value / max * 100)}%"></i></div></td><td class="n">${numf(x.value)}</td></tr>`).join('')}</table>` : '<p class="muted">Veri yok</p>'}</div>`; };
    return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(v.brand?.name)} · ${esc(v.title)}</title>
<style>@page{size:A4;margin:14mm}body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#23131d;margin:28px}h1{color:#db0175;margin:0}h2{font-size:16px;margin:22px 0 8px;break-after:avoid}h3{font-size:13px;margin:0 0 6px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.k{background:#fde8f3;border-radius:10px;padding:10px 12px}.k span{display:block;font-size:11px;color:#735768}.k b{font-size:17px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.rk{border:1px solid #f1d4e4;border-radius:10px;padding:10px;break-inside:avoid}.bar{background:#fde8f3;border-radius:4px;height:8px}.bar i{display:block;height:8px;border-radius:4px;background:#db0175}
table{width:100%;border-collapse:collapse;font-size:11.5px}td,th{padding:5px 6px;border-bottom:1px solid #f1d4e4;text-align:left}td.n,th.n{text-align:right}.muted{color:#735768;font-size:11px}a{color:#a8005a}@media print{button{display:none}}</style></head><body>
<button onclick="print()">PDF olarak kaydet</button>
<div style="display:flex;align-items:center;gap:14px;margin:14px 0 4px"><img src="/infy-logo.png" alt="Infy" style="height:32px">${v.brand?.logo_url ? `<img src="${esc(v.brand.logo_url)}" alt="" style="height:40px;max-width:120px;object-fit:contain">` : ''}<h1>İçerik Sonuç Raporu</h1></div>
<p><b>${esc(v.brand?.name)}</b> · ${esc(v.title)}${v.period_start ? ' · ' + esc(v.period_start) + (v.period_end ? ' → ' + esc(v.period_end) : '') : ''}</p>
<h2>Toplu sonuçlar</h2><div class="kpis">${kpi('Video', numf(T.posts))}${kpi('Toplam izlenme', numf(T.views))}${kpi('Toplam beğeni', numf(T.likes))}${kpi('Toplam yorum', numf(T.comments))}${kpi('Toplam kaydetme', numf(T.saves))}${kpi('Toplam gönderme', numf(T.shares))}${kpi('Video başına izlenme', numf(T.avg_views))}${kpi('Etkileşim oranı', T.er == null ? '—' : '%' + numf(T.er))}</div>
${bc.past_posts ? `<p>Markanın önceki ${bc.past_works} işine göre video başına izlenme ${bc.delta_views == null ? '—' : (bc.delta_views > 0 ? '+' : '') + '%' + numf(bc.delta_views)}, etkileşim oranı ${bc.delta_er == null ? '—' : (bc.delta_er > 0 ? '+' : '') + '%' + numf(bc.delta_er)} · <b>${esc(bc.status.label)}</b></p>` : ''}
<h2>Üretici sıralamaları</h2><div class="grid">${RMETRICS.map(rankTable).join('')}</div>
<h2>Video bazında</h2><table><tr><th>Üretici</th><th>Video</th><th>Tarih</th>${RMETRICS.map((k) => `<th class="n">${RMETRIC_TR[k]}</th>`).join('')}<th class="n">ER</th></tr>
${v.posts.map((p) => `<tr><td>${esc(p.influencer || (p.handle ? '@' + p.handle : '—'))}</td><td><a href="${esc(p.url)}">${esc(p.shortcode || 'profil')}</a></td><td>${esc(p.posted_at || '—')}</td>${RMETRICS.map((k) => `<td class="n">${numf(p[k])}</td>`).join('')}<td class="n">${p.er == null ? '—' : '%' + numf(p.er)}</td></tr>`).join('')}</table>
${v.notes_method.map((n) => `<p class="muted">${esc(n)}</p>`).join('')}</body></html>`;
  }
  R('GET', '/api/reports/:id/export', ({ u, ws, p }) => {
    const r = repOf(p.id, ws); audit(u, ws, 'rapor dışa aktar', 'rapor', r.id, { format: 'html' });
    return { __html: reportHtml(reportView(r, { client: true })) };
  });
  R('GET', '/api/reports/:id/pdf', async ({ u, ws, p, query }) => {
    const r = repOf(p.id, ws); const v = reportView(r, { client: true });
    let html = reportHtml(v).replace('src="/infy-logo.png"', `src="file://${ctx.ROOT}/public/infy-logo.png"`).replace('<button onclick="print()">PDF olarak kaydet</button>', '');
    if (v.brand?.logo_url?.startsWith('/uploads/')) html = html.replace(`src="${esc(v.brand.logo_url)}"`, `src="file://${ctx.UPLOADS_DIR}/${v.brand.logo_url.slice(9)}"`);
    const pdf = await renderHtmlToPdf(html); audit(u, ws, 'rapor pdf indir', 'rapor', r.id, { bytes: pdf.length });
    if (query?.gonder === '1') { need(u, 'deliv.w'); markSent(u, ws, r, 'pdf'); }
    return { __pdf: pdf, filename: `${v.brand?.name || 'marka'}-${v.title}.pdf`.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ._-]+/g, '_') };
  });

  // Onaylanan tekliften taslak rapor: teklifteki her influencer için boş (veri girilmemiş) bir satır; video bağlantıları ve sonuçlar sonra girilir. Teklif başına bir kez.
  function draftFromQuote(u, ws, { quote_id, proposal_group, brand_id, campaign_id, influencer_ids, title }) {
    const ex = quote_id ? one('SELECT id FROM reports WHERE ws=? AND quote_id=?', ws, quote_id) : one('SELECT id FROM reports WHERE ws=? AND proposal_group=?', ws, proposal_group);
    if (ex) return { id: ex.id, created: false, n: one('SELECT COUNT(*) n FROM report_posts WHERE report_id=?', ex.id).n, skipped: [] };
    if (!brand_id || !influencer_ids?.length) return null;
    const rows = []; const skipped = [];
    for (const iid of influencer_ids) { try { rows.push(cleanPost({ influencer_id: iid }, ws)); } catch { skipped.push(one('SELECT name FROM influencers WHERE id=?', iid)?.name || '#' + iid); } }
    if (!rows.length) return { id: null, created: false, n: 0, skipped };
    const id = run("INSERT INTO reports(ws,brand_id,campaign_id,title,notes,created_by,created_at,updated_at,status,quote_id,proposal_group) VALUES(?,?,?,?,?,?,?,?,'taslak',?,?)",
      ws, brand_id, campaign_id || null, String(title || '').slice(0, 200) || `${one('SELECT name FROM brands WHERE id=?', brand_id)?.name || 'Marka'} sonuç raporu`, '', u.id, now(), now(), quote_id || null, proposal_group || null).lastInsertRowid;
    rows.forEach((c, i) => run('INSERT INTO report_posts(report_id,sort,url,shortcode,platform,influencer_id,handle,sources,created_at) VALUES(?,?,?,?,?,?,?,?,?)', id, i, c.url, null, c.platform, c.influencer_id, c.handle, '{}', now()));
    audit(u, ws, 'taslak oluştur (onaylı tekliften)', 'rapor', id, { quote_id, proposal_group, influencers: rows.length, skipped: skipped.length });
    return { id, created: true, n: rows.length, skipped };
  }

  // Onaylı teklif revize edilince taslak rapora yeni influencerlar elle satır olarak eklenir; çıkarılanların verisiz, bağlantısız satırları silinir
  function syncFromQuote(u, ws, reportId, { add = [], remove = [] }) {
    const r = one('SELECT * FROM reports WHERE id=? AND ws=?', reportId, ws); if (!r) return null;
    const out = { added: 0, removed: 0, kept: 0, skipped: [] };
    let sort = (one('SELECT MAX(sort) m FROM report_posts WHERE report_id=?', r.id)?.m ?? -1) + 1;
    for (const iid of add) {
      if (one('SELECT 1 FROM report_posts WHERE report_id=? AND influencer_id=?', r.id, iid)) continue;
      let c; try { c = cleanPost({ influencer_id: iid }, ws); } catch { out.skipped.push(one('SELECT name FROM influencers WHERE id=?', iid)?.name || '#' + iid); continue; }
      run('INSERT INTO report_posts(report_id,sort,url,shortcode,platform,influencer_id,handle,sources,created_at) VALUES(?,?,?,?,?,?,?,?,?)', r.id, sort++, c.url, null, c.platform, c.influencer_id, c.handle, '{}', now()); out.added++;
    }
    for (const iid of remove) {
      for (const p of all('SELECT * FROM report_posts WHERE report_id=? AND influencer_id=?', r.id, iid)) {
        const empty = !p.shortcode && RMETRICS.every((k) => p[k] == null);
        if (empty) { run('DELETE FROM report_posts WHERE id=?', p.id); out.removed++; } else out.kept++;
      }
    }
    if (out.added || out.removed) { run('UPDATE reports SET updated_at=? WHERE id=?', now(), r.id); audit(u, ws, 'teklif revizyonuyla güncelle', 'rapor', r.id, out); }
    return out;
  }
  return { igStatus, historyPosts, overview, draftFromQuote, syncFromQuote };
}
