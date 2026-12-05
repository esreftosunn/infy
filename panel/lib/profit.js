// Infy Ajans Paneli — Kârlılık (Finans › Kârlılık)
// Kampanya bazında: KDV hariç onaylı gelir − doğrudan maliyetler (influencer alışı + stopaj farkı + kampanyaya yazılan diğer giderler) = brüt kâr.
// Ay (kampanya başlangıcı, yoksa oluşturulma), marka ve influencer kırılımı. Alış içerdiği için finance.r + inf.cost gerekir.
// Influencer kırılımı teklif satırlarından: satış payı = satır satış toplamı × (net ÷ ara toplam), maliyet = alış + yönteme göre stopaj farkı.
// Kampanyaya bağlı olmayan Paraşüt faturaları burada yoktur (Finans yorumundaki ciroda vardır). TL dışı kampanyalar kur olmadan toplanmaz.
import { extraCost } from './payment_methods.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const ym = (d) => String(d || '').slice(0, 7);
const addM = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function registerProfit(ctx) {
  const { R, all, one, need, today, campaignFinance, quoteTotals } = ctx;
  const blank = () => ({ revenue: 0, influencer_cost: 0, withholding: 0, other_cost: 0, profit: 0, campaigns: 0 });
  const addTo = (o, x) => { for (const k of ['revenue', 'influencer_cost', 'withholding', 'other_cost', 'profit']) o[k] = r2(o[k] + (x[k] || 0)); o.campaigns += x.campaigns ?? 1; return o; };
  const fin = (o) => ({ ...o, margin: o.revenue > 0 ? r2(o.profit / o.revenue * 100) : null });

  R('GET', '/api/profit', ({ u, ws, query }) => {
    need(u, 'finance.r'); need(u, 'inf.cost');
    const to = /^\d{4}-\d{2}$/.test(query.to || '') ? query.to : ym(today());
    const from = /^\d{4}-\d{2}$/.test(query.from || '') ? query.from : addM(to, -11);
    const camps = all(`SELECT c.*, b.name brand FROM campaigns c LEFT JOIN brands b ON b.id=c.brand_id WHERE c.ws=? AND COALESCE(c.status,'') NOT IN ('iptal','iptal edildi') ${query.brand_id ? 'AND c.brand_id=?' : ''}`, ...[ws, ...(query.brand_id ? [+query.brand_id] : [])])
      .map((c) => ({ ...c, month: ym(c.start_date || c.created_at) })).filter((c) => c.month >= from && c.month <= to);
    const T = blank(); const byM = {}; const byB = {}; const byI = {}; const rows = []; const other = []; let noQuote = 0; let otherLines = 0;
    for (const c of camps) {
      const curC = c.currency || 'TRY';
      const f = campaignFinance(c);
      const cb = f.cost_breakdown || {};
      const x = { revenue: f.approved || 0, influencer_cost: cb['Influencer (teklif)'] || 0, withholding: cb['Stopaj (vergi dairesi)'] || 0 };
      x.other_cost = r2((f.direct_costs || 0) - x.influencer_cost - x.withholding); x.profit = f.gross_profit || 0;
      if (curC !== 'TRY') { other.push({ id: c.id, name: c.name, brand: c.brand, currency: curC, ...fin({ ...x, campaigns: 1 }) }); continue; }
      if (!c.quote_id) noQuote++;
      rows.push({ id: c.id, name: c.name, brand: c.brand, brand_id: c.brand_id, month: c.month, status: c.status, ...fin({ ...x, campaigns: 1 }) });
      addTo(T, x); addTo(byM[c.month] ||= blank(), x); addTo(byB[c.brand_id || 0] ||= { ...blank(), brand: c.brand || 'Markasız', brand_id: c.brand_id }, x);
      // Influencer kırılımı (teklif satırlarından)
      const q = c.quote_id ? one('SELECT * FROM quotes WHERE id=?', c.quote_id) : null; if (!q) continue;
      const lines = all('SELECT * FROM quote_lines WHERE quote_id=?', q.id); const t = quoteTotals(q, lines); const k = t.subtotal > 0 ? t.net / t.subtotal : 0;
      const per = {};
      for (const l of lines) {
        if (!l.influencer_id) { otherLines = r2(otherLines + l.qty * l.unit_price * k); continue; }
        const p = (per[l.influencer_id] ||= { sell: 0, cost: 0 }); p.sell += l.qty * l.unit_price; p.cost += l.qty * (l.unit_cost || 0);
      }
      for (const [iid, p] of Object.entries(per)) {
        const inf = one('SELECT name, payment_method FROM influencers WHERE id=?', +iid) || {};
        const wh = extraCost(inf.payment_method, p.cost);
        const o = (byI[iid] ||= { id: +iid, name: inf.name || '—', revenue: 0, cost: 0, withholding: 0, profit: 0, campaigns: 0, brands: new Set() });
        o.revenue = r2(o.revenue + p.sell * k); o.cost = r2(o.cost + p.cost); o.withholding = r2(o.withholding + wh); o.profit = r2(o.revenue - o.cost - o.withholding); o.campaigns++; if (c.brand) o.brands.add(c.brand);
      }
    }
    const months = []; for (let m = from; m <= to; m = addM(m, 1)) months.push({ month: m, label: `${MONTHS_TR[+m.slice(5) - 1]} ${m.slice(2, 4)}`, ...fin(byM[m] || blank()) });
    const handle = (id) => one("SELECT handle FROM accounts WHERE influencer_id=? ORDER BY (platform='instagram') DESC, followers DESC LIMIT 1", id)?.handle || null;
    const influencers = Object.values(byI).map((o) => ({ ...o, brands: [...o.brands].slice(0, 4), handle: handle(o.id), margin: o.revenue > 0 ? r2(o.profit / o.revenue * 100) : null }))
      .sort((a, b) => b.profit - a.profit);
    return {
      from, to, totals: fin(T), months, brands: Object.values(byB).map(fin).sort((a, b) => b.profit - a.profit), influencers, campaigns: rows.sort((a, b) => b.month.localeCompare(a.month) || b.profit - a.profit),
      other_currency: other, no_quote: noQuote, other_lines_revenue: otherLines,
      note: 'Brüt kâr = KDV hariç onaylı gelir − influencer alışı − stopaj farkı − kampanyaya yazılan diğer giderler. Kampanyaya bağlı olmayan faturalar ve genel giderler dahil değildir.',
    };
  });
}
