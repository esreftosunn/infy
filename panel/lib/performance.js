// Infy Ajans Paneli — Influencer performans puanı (0–100)
// Kaynak: raporlardaki videolar (report_posts) + kampanya içerik metrikleri (deliverables.metrics); aynı video (shortcode) bir kez sayılır.
// İçerik verisi yoksa profildeki ortalama izlenme / etkileşim oranı "profil verisi" olarak kullanılır (güven düşük).
// Ölçütler çalışma alanındaki diğer üreticilere göre yüzdelik sıradır:
//   izlenme oranı (ortalama izlenme ÷ takipçi) %35 · etkileşim oranı ((beğeni+yorum) ÷ izlenme) %30 · 1.000 izlenme başına satış fiyatı (CPM, düşük iyi) %35.
// Eksik ölçüt varsa ağırlıklar kalanlara dağıtılır; en az iki ölçüt gerekir. Alışa dayalı CPM yalnızca inf.cost rolüne döner, puana girmez.
import { parseMetrics } from './features.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const shortcode = (url) => /instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(String(url || ''))?.[1] || null;
const W = { view_rate: 0.35, er: 0.30, cpm: 0.35 };

export function registerPerformance(ctx) {
  const { R, all, can } = ctx;

  function compute(ws, showCost) {
    const infs = all('SELECT id, name FROM influencers WHERE ws=?', ws);
    const acc = {}; for (const a of all('SELECT a.influencer_id, MAX(a.followers) f, MAX(a.avg_views) v, MAX(a.er) er FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? GROUP BY a.influencer_id', ws)) acc[a.influencer_id] = a;
    // Fiyat: en güncel Reels fiyatı, yoksa herhangi bir içeriğin en güncel fiyatı
    const price = {}; for (const p of all(`SELECT p.influencer_id, p.item_type, p.sell_price, p.buy_price, p.currency FROM prices p JOIN influencers i ON i.id=p.influencer_id WHERE i.ws=? AND COALESCE(p.currency,'TRY') IN ('TRY','TRL') ORDER BY p.id`, ws)) {
      const o = (price[p.influencer_id] ||= {}); if (p.item_type === 'reels' || !o.reels) { if (p.sell_price) o.sell = p.sell_price; if (p.buy_price) o.buy = p.buy_price; if (p.item_type === 'reels') o.reels = true; }
    }
    const posts = {}; const seen = new Set();
    for (const p of all('SELECT rp.influencer_id, rp.shortcode, rp.url, rp.views, rp.likes, rp.comments FROM report_posts rp JOIN reports r ON r.id=rp.report_id WHERE r.ws=? AND rp.influencer_id IS NOT NULL AND rp.views > 0', ws)) {
      const sc = p.shortcode || shortcode(p.url); if (sc) { if (seen.has(sc)) continue; seen.add(sc); }
      (posts[p.influencer_id] ||= []).push({ views: p.views, eng: (p.likes || 0) + (p.comments || 0) });
    }
    for (const d of all('SELECT d.influencer_id, d.link, d.metrics FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE c.ws=? AND d.influencer_id IS NOT NULL AND d.metrics IS NOT NULL', ws)) {
      const sc = shortcode(d.link); if (sc && seen.has(sc)) continue; if (sc) seen.add(sc);
      const m = parseMetrics(d.metrics); if (!(m.izlenme > 0)) continue;
      (posts[d.influencer_id] ||= []).push({ views: m.izlenme, eng: (m['beğeni'] || 0) + (m.yorum || 0) });
    }
    const rows = infs.map((i) => {
      const a = acc[i.id] || {}; const ps = posts[i.id] || []; const pr = price[i.id] || {};
      let avgViews = null, er = null, source = null, n = ps.length;
      if (n) { const v = ps.reduce((s, x) => s + x.views, 0); avgViews = v / n; er = v ? ps.reduce((s, x) => s + x.eng, 0) / v * 100 : null; source = 'icerik'; }
      else if (a.v || a.er) { avgViews = a.v || null; er = a.er ?? null; source = 'profil'; }
      const viewRate = avgViews && a.f ? avgViews / a.f * 100 : null;
      const cpm = avgViews && pr.sell ? pr.sell / avgViews * 1000 : null;
      const o = { id: i.id, name: i.name, source, contents: n, followers: a.f || null, avg_views: avgViews === null ? null : Math.round(avgViews), er: er === null ? null : r2(er), view_rate: viewRate === null ? null : r2(viewRate), cpm: cpm === null ? null : r2(cpm) };
      if (showCost) o.cpm_cost = avgViews && pr.buy ? r2(pr.buy / avgViews * 1000) : null;
      return o;
    });
    // Yüzdelik sıra (0..1); CPM'de düşük değer iyidir
    const pct = (key, lowGood) => {
      const vals = rows.filter((r) => r[key] !== null && r.source).map((r) => r[key]).sort((a, b) => a - b); const n = vals.length;
      return (v) => { if (v === null || n < 2) return n === 1 && v !== null ? 0.5 : null; let lo = 0; while (lo < n && vals[lo] < v) lo++; let hi = lo; while (hi < n && vals[hi] === v) hi++; const p = (lo + (hi - lo - 1) / 2) / (n - 1); return lowGood ? 1 - p : p; };
    };
    const P = { view_rate: pct('view_rate'), er: pct('er'), cpm: pct('cpm', true) };
    const out = {};
    for (const r of rows) {
      if (!r.source) { out[r.id] = { ...r, score: null, confidence: null }; continue; }
      const parts = Object.keys(W).map((k) => [W[k], P[k](r[k])]).filter(([, v]) => v !== null);
      const w = parts.reduce((s, [x]) => s + x, 0);
      const score = parts.length >= 2 ? Math.round(parts.reduce((s, [x, v]) => s + x * v, 0) / w * 100) : null;
      const confidence = r.source === 'profil' ? 'düşük' : r.contents >= 5 ? 'yüksek' : r.contents >= 2 ? 'orta' : 'düşük';
      out[r.id] = { ...r, score, confidence };
    }
    return out;
  }
  ctx.influencerPerformance = (ws, u) => compute(ws, can(u, 'inf.cost'));
  R('GET', '/api/influencer-performance', ({ u, ws }) => ({
    rows: compute(ws, can(u, 'inf.cost')),
    note: 'Puan, bu paneldeki diğer üreticilere göre sıradır: izlenme oranı %35, etkileşim oranı %30, 1.000 izlenme başına satış fiyatı %35. Rapor ve kampanya içeriklerinden hesaplanır; içerik yoksa profildeki ortalama değerler kullanılır (düşük güven).',
  }));
}
