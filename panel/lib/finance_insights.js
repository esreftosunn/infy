// Infy Ajans Paneli — Finans yorumu
// Finans verisini (Paraşüt satış faturaları + paneldeki fatura/tahsilat/gider kayıtları + kampanya kârlılığı) kodla hesaplar,
// kural tabanlı bulgular üretir; yapay zekâ anahtarı varsa aynı özet veriden Türkçe yönetici yorumu yazdırır.
// Kurallar: yalnızca finance.r; influencer ödemeleri (alış) yalnızca inf.cost; iç notlar yapay zekâya gönderilmez;
// rakamlar her zaman koddan gelir, yapay zekâ sayı üretmez/yuvarlamaz.

const MONTHS_TR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const ym = (d) => String(d || '').slice(0, 7);
const addMonths = (m, k) => { const [y, mo] = m.split('-').map(Number); const t = y * 12 + (mo - 1) + k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const dayDiff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('tr-TR') + ' TL';

const COMMENT_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['ozet', 'one_cikanlar', 'riskler', 'oneriler', 'sorular'],
  properties: {
    ozet: { type: 'string' },
    one_cikanlar: { type: 'array', items: { type: 'string' } },
    riskler: { type: 'array', items: { type: 'string' } },
    oneriler: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['baslik', 'detay'], properties: { baslik: { type: 'string' }, detay: { type: 'string' } } } },
    sorular: { type: 'array', items: { type: 'string' } },
  },
};
const ASK_SCHEMA = { type: 'object', additionalProperties: false, required: ['cevap'], properties: { cevap: { type: 'string' } } };

export function registerFinanceInsights(ctx) {
  const { R, all, one, run, now, today, r2, need, can, audit, HttpErr, callAI, aiProvider, campaignFinance } = ctx;

  const periodOf = (q) => { const m = Number(q); return [3, 6, 12, 24].includes(m) ? m : 12; };

  // Tüm satış faturaları tek biçimde: Paraşüt (KDV hariç net, KDV dahil gross, kalan) + panelde elle girilen fatura kayıtları
  function invoiceRows(ws) {
    const ps = all(`SELECT pi.external_id id, pi.invoice_no no, pi.issue_date date, pi.due_date due, pi.currency, pi.net_total net, pi.gross_total gross, pi.remaining open,
        COALESCE(pi.brand_id, pc.brand_id) brand_id, b.name brand, pi.contact_name contact, pi.campaign_id
      FROM parasut_invoices pi LEFT JOIN parasut_contacts pc ON pc.ws=pi.ws AND pc.external_id=pi.contact_external_id
      LEFT JOIN brands b ON b.id=COALESCE(pi.brand_id, pc.brand_id) WHERE pi.ws=? AND pi.issue_date IS NOT NULL AND COALESCE(pi.cancelled,0)=0`, ws);
    const manual = all(`SELECT 'p' || f.id id, f.note no, f.date, f.due_date due, f.currency, f.amount net, f.amount gross, CASE WHEN f.status='bekliyor' THEN f.amount ELSE 0 END open,
        c.brand_id, b.name brand, NULL contact, f.campaign_id
      FROM finance_entries f LEFT JOIN campaigns c ON c.id=f.campaign_id LEFT JOIN brands b ON b.id=c.brand_id
      WHERE f.ws=? AND f.kind='invoice' AND f.status!='iptal' AND f.is_barter=0 AND COALESCE(f.external_source,'')<>'parasut'`, ws);
    return [...ps, ...manual].map((r) => ({ ...r, currency: r.currency || 'TRY', net: r.net || 0, gross: r.gross ?? r.net ?? 0, open: Math.max(0, r.open || 0), who: r.brand || r.contact || 'Bilinmeyen müşteri' }));
  }

  function snapshot(u, ws, months) {
    const t = today(), cur = ym(t);
    const start = addMonths(cur, -(months - 1)), prevStart = addMonths(start, -months), m12 = addMonths(cur, -11);
    const all0 = invoiceRows(ws);
    const rows = all0.filter((r) => r.currency === 'TRY');
    const other = {};
    for (const r of all0.filter((r) => r.currency !== 'TRY')) { const o = (other[r.currency] ||= { currency: r.currency, net: 0, open: 0, count: 0 }); o.net = r2(o.net + r.net); o.open = r2(o.open + r.open); o.count++; }
    const inRange = (r, a, b) => ym(r.date) >= a && ym(r.date) <= b;
    const per = rows.filter((r) => inRange(r, start, cur)), prev = rows.filter((r) => inRange(r, prevStart, addMonths(start, -1))), y12 = rows.filter((r) => inRange(r, m12, cur));
    const sum = (a, k = 'net') => r2(a.reduce((s, r) => s + (r[k] || 0), 0));

    // Aylık seri (son 12 ay): faturalanan, tahsil edilen (KDV dahil − kalan), genel gider
    const oh = all(`SELECT substr(date,1,7) m, SUM(amount*fx_rate) s FROM finance_entries WHERE ws=? AND kind='overhead' AND status!='iptal' GROUP BY m`, ws);
    const ohBy = Object.fromEntries(oh.map((x) => [x.m, r2(x.s)]));
    const monthly = Array.from({ length: 12 }, (_, i) => {
      const m = addMonths(m12, i), rs = rows.filter((r) => ym(r.date) === m);
      return { month: m, label: MONTHS_TR[+m.slice(5) - 1] + ' ' + m.slice(2, 4), revenue: sum(rs), count: rs.length, billed_incl_vat: sum(rs, 'gross'), collected: r2(sum(rs, 'gross') - sum(rs, 'open')), overhead: ohBy[m] || 0 };
    });

    // Alacak yaşlandırma (KDV dahil açık bakiye)
    const open = rows.filter((r) => r.open > 0.5);
    const B = [['Vadesi gelmedi', -Infinity, 0], ['1–30 gün', 1, 30], ['31–60 gün', 31, 60], ['61–90 gün', 61, 90], ['90+ gün', 91, Infinity]];
    const late = (r) => dayDiff(t, r.due || r.date);
    const aging = B.map(([label, a, b]) => { const rs = open.filter((r) => { const d = late(r); return d >= a && d <= b; }); return { bucket: label, amount: sum(rs, 'open'), count: rs.length }; });
    const overdue = open.filter((r) => late(r) > 0);
    const debtorsMap = {};
    for (const r of open) { const d = (debtorsMap[r.who] ||= { name: r.who, brand_id: r.brand_id, open: 0, overdue: 0, invoices: 0, max_days: 0 }); d.open = r2(d.open + r.open); d.invoices++; if (late(r) > 0) { d.overdue = r2(d.overdue + r.open); d.max_days = Math.max(d.max_days, late(r)); } }
    const debtors = Object.values(debtorsMap).sort((a, b) => b.overdue - a.overdue || b.open - a.open).slice(0, 8);
    const expected30 = r2(open.filter((r) => { const d = late(r); return d <= 0 && d >= -30; }).reduce((s, r) => s + r.open, 0));

    // Müşteriler: son N ay ciro payı, yeni ve uzun süredir fatura kesilmeyenler
    const byWho = {};
    for (const r of rows) { const c = (byWho[r.who] ||= { name: r.who, brand_id: r.brand_id, total: 0, invoices: 0, first: r.date, last: r.date, period: 0 }); c.total = r2(c.total + r.net); c.invoices++; if (r.date < c.first) c.first = r.date; if (r.date > c.last) c.last = r.date; if (inRange(r, start, cur)) c.period = r2(c.period + r.net); }
    const custs = Object.values(byWho);
    const revPer = sum(per), revPrev = sum(prev);
    const top = custs.filter((c) => c.period > 0).sort((a, b) => b.period - a.period).slice(0, 8).map((c) => ({ name: c.name, brand_id: c.brand_id, revenue: c.period, share_pct: pct(c.period, revPer), last: c.last }));
    const newCusts = custs.filter((c) => ym(c.first) >= start).map((c) => c.name);
    const dormant = custs.filter((c) => dayDiff(t, c.last) > 90 && (c.invoices >= 2 || c.total >= 50000)).sort((a, b) => b.total - a.total).slice(0, 8)
      .map((c) => ({ name: c.name, brand_id: c.brand_id, last: c.last, days: dayDiff(t, c.last), total: c.total, invoices: c.invoices }));

    // Kampanya kârlılığı (dönemde başlayan/süren kampanyalar)
    const camps = all('SELECT c.*, b.name brand FROM campaigns c JOIN brands b ON b.id=c.brand_id WHERE c.ws=?', ws)
      .filter((c) => !c.end_date || ym(c.end_date) >= start)
      .map((c) => { const f = campaignFinance(c); return { id: c.id, name: c.name, brand: c.brand, currency: f.currency, revenue: f.approved, gross_profit: f.gross_profit, margin: f.gross_margin }; })
      .filter((c) => c.revenue > 0);
    const campTry = camps.filter((c) => (c.currency || 'TRY') === 'TRY');
    const gp = r2(campTry.reduce((s, c) => s + c.gross_profit, 0)), gpRev = r2(campTry.reduce((s, c) => s + c.revenue, 0));
    const linkedShare = pct(sum(y12.filter((r) => r.campaign_id)), sum(y12));

    // Influencer ödemeleri (alış) yalnızca inf.cost
    let payables = null;
    if (can(u, 'inf.cost')) {
      const p = all(`SELECT amount*COALESCE(fx_rate,1) a, due_date FROM influencer_payables WHERE ws=? AND status='bekliyor'`, ws);
      payables = { open: r2(p.reduce((s, x) => s + x.a, 0)), next30: r2(p.filter((x) => !x.due_date || x.due_date <= ctx.addDays(30)).reduce((s, x) => s + x.a, 0)), overdue: r2(p.filter((x) => x.due_date && x.due_date < t).reduce((s, x) => s + x.a, 0)), count: p.length };
    }
    const ohPer = r2(monthly.filter((m) => m.month >= start).reduce((s, m) => s + m.overhead, 0));
    const curM = monthly.at(-1), lastM = monthly.at(-2);
    const billed12 = sum(y12, 'gross'), open12 = sum(y12, 'open');

    const dataStart = all0.reduce((m, r) => (!m || r.date < m ? r.date : m), null);
    const prevCovered = !!dataStart && ym(dataStart) <= prevStart; // önceki dönemin başında veri var mı
    const kpi = {
      revenue_period: revPer, revenue_prev_period: revPrev, change_pct: revPrev && prevCovered ? pct(revPer - revPrev, revPrev) : null, data_start: dataStart, prev_covered: prevCovered,
      revenue_12m: sum(y12), avg_month_12m: r2(sum(y12) / 12), mtd: curM.revenue, last_month: lastM.revenue,
      invoices_period: per.length, avg_invoice: per.length ? r2(revPer / per.length) : null,
      customers_period: custs.filter((c) => c.period > 0).length, customers_new: dataStart && ym(dataStart) >= start ? null : newCusts.length,
      open_receivable: sum(open, 'open'), overdue: sum(overdue, 'open'), overdue_count: overdue.length,
      collection_rate_pct: billed12 ? pct(billed12 - open12, billed12) : null, expected_30d: expected30,
      overhead_period: ohPer, campaign_gross_profit: gp, campaign_margin_pct: gpRev ? pct(gp, gpRev) : null, campaign_linked_pct: linkedShare,
    };
    const data = {
      generated_at: now(), today: t, period: { months, from: start + '-01', to: t, prev_from: prevStart + '-01' }, currency: 'TRY',
      kpi, monthly, aging, debtors, top_customers: top, concentration: { top1_pct: top[0]?.share_pct ?? null, top3_pct: pct(top.slice(0, 3).reduce((s, c) => s + c.revenue, 0), revPer) },
      new_customers: newCusts.slice(0, 12), dormant, campaigns: camps.sort((a, b) => (a.margin ?? 1e9) - (b.margin ?? 1e9)).slice(0, 10), payables, other_currencies: Object.values(other),
    };
    data.findings = findings(data);
    return data;
  }

  // Kural tabanlı bulgular (yapay zekâ olmadan da çalışır). level: iyi | firsat | bilgi | dikkat | risk
  function findings(d) {
    const k = d.kpi, out = [], n = d.period.months;
    const add = (level, title, detail, link = null) => out.push({ level, title, detail, link });
    if (k.revenue_12m === 0 && !d.debtors.length) { add('bilgi', 'Henüz fatura verisi yok', 'Finans › Paraşüt’ten “Tüm geçmişi çek” ile faturaları çekin ya da kampanyalara fatura kaydı girin.'); return out; }
    if (k.change_pct != null) {
      const s = `Son ${n} ayda ${fmt(k.revenue_period)} faturalandı; önceki ${n} ay ${fmt(k.revenue_prev_period)}.`;
      if (k.change_pct >= 15) add('iyi', `Ciro %${k.change_pct} arttı`, s);
      else if (k.change_pct <= -15) add('dikkat', `Ciro %${Math.abs(k.change_pct)} düştü`, s + ' Düşüşün hangi müşterilerden geldiğine “Uzun süredir fatura kesilmeyenler” listesinden bakın.');
      else add('bilgi', `Ciro yatay (%${k.change_pct > 0 ? '+' : ''}${k.change_pct})`, s);
    } else if (k.revenue_period > 0) add('bilgi', `Son ${n} ayda ${fmt(k.revenue_period)} faturalandı`, k.data_start && !k.prev_covered ? `Fatura verisi ${k.data_start} tarihinden başlıyor; önceki ${n} ayla karşılaştırma için yeterli veri yok. Daha kısa bir dönem seçerek karşılaştırabilirsiniz.` : `Karşılaştırma için önceki ${n} ayda fatura verisi yok.`);
    if (k.mtd > 0 || k.last_month > 0) add('bilgi', `Bu ay şimdiye kadar ${fmt(k.mtd)}`, `Geçen ay toplam ${fmt(k.last_month)}; son 12 ayın aylık ortalaması ${fmt(k.avg_month_12m)}.`);
    if (k.overdue > 0) {
      const top = d.debtors.filter((x) => x.overdue > 0)[0];
      const old = d.aging.slice(3).reduce((s, b) => s + b.amount, 0);
      add(old > 0 || k.overdue > k.avg_month_12m * 0.3 ? 'risk' : 'dikkat', `Vadesi geçmiş alacak ${fmt(k.overdue)} (${k.overdue_count} fatura)`,
        `${top ? `En büyük gecikme: ${top.name} — ${fmt(top.overdue)}, ${top.max_days} gün.` : ''}${old > 0 ? ` 60 günü aşan alacak: ${fmt(old)}.` : ''} Tahsilat takibi için müşteriye hatırlatma gönderin.`.trim(), '#/receivables');
    } else if (k.open_receivable > 0) add('iyi', 'Vadesi geçmiş alacak yok', `Açık alacağın tamamı (${fmt(k.open_receivable)}) henüz vadesinde.`);
    if (k.collection_rate_pct != null) {
      if (k.collection_rate_pct < 85) add('dikkat', `Tahsilat oranı %${k.collection_rate_pct}`, 'Son 12 ayda kesilen faturaların (KDV dahil) tahsil edilen payı. %90’ın altı nakit sıkışması belirtisidir.');
      else add('iyi', `Tahsilat oranı %${k.collection_rate_pct}`, 'Son 12 ayda kesilen faturaların büyük kısmı tahsil edilmiş.');
    }
    if (d.concentration.top1_pct != null && d.top_customers.length >= 2) {
      const c = d.top_customers[0];
      if (d.concentration.top1_pct >= 30) add('dikkat', `Ciro tek müşteriye bağımlı: ${c.name} %${d.concentration.top1_pct}`, `Son ${n} ayın en büyük müşterisi; ilk 3 müşteri toplamın %${d.concentration.top3_pct}’i. Bu müşteri giderse ciro ciddi düşer; yeni marka kazanımına ağırlık verin.`, c.brand_id ? `#/brand/${c.brand_id}` : null);
      else if (d.concentration.top3_pct >= 60) add('dikkat', `İlk 3 müşteri cironun %${d.concentration.top3_pct}’i`, 'Müşteri dağılımı dar; birkaç markadaki kayıp ciroyu belirgin etkiler.');
    }
    if (k.customers_new) add('iyi', `${k.customers_new} yeni müşteri`, `Son ${n} ayda ilk kez fatura kesilenler: ${d.new_customers.slice(0, 6).join(', ')}${d.new_customers.length > 6 ? '…' : ''}.`);
    if (d.dormant.length) add('firsat', `${d.dormant.length} müşteriye 90+ gündür fatura kesilmedi`, `${d.dormant.slice(0, 4).map((x) => `${x.name} (son ${x.last}, toplam ${fmt(x.total)})`).join(', ')}. Yeni dönem teklifiyle tekrar aranabilir.`);
    const low = d.campaigns.filter((c) => c.margin != null && c.margin < 20);
    if (low.length) add(low.some((c) => c.margin < 0) ? 'risk' : 'dikkat', `${low.length} kampanyada brüt marj %20’nin altında`, low.slice(0, 4).map((c) => `${c.name} (${c.brand}) %${c.margin}`).join(', ') + '.', `#/campaign/${low[0].id}/finance`);
    if (k.campaign_margin_pct != null) add(k.campaign_margin_pct >= 25 ? 'iyi' : 'bilgi', `Kampanya brüt marjı ortalama %${k.campaign_margin_pct}`, `Panelde teklifiyle kayıtlı kampanyalarda brüt kâr ${fmt(k.campaign_gross_profit)}.`);
    if (k.campaign_linked_pct != null && k.campaign_linked_pct < 50 && k.revenue_12m > 0) add('bilgi', `Cironun yalnızca %${k.campaign_linked_pct ?? 0}’i kampanyaya bağlı`, 'Faturalar kampanyalara eşleşmediği için kârlılık (marj) bu faturalar için hesaplanamıyor. Finans › Paraşüt eşleştirmeden kampanyaya bağlayın.');
    if (d.payables) {
      const cashNeed = d.payables.next30 + (d.kpi.overhead_period ? d.kpi.overhead_period / n : 0);
      if (d.payables.overdue > 0) add('risk', `Vadesi geçmiş influencer ödemesi ${fmt(d.payables.overdue)}`, 'Üreticilerle ilişkiyi korumak için önce bu ödemeleri planlayın.', '#/payables');
      if (cashNeed > d.kpi.expected_30d + d.kpi.overdue && d.payables.next30 > 0) add('dikkat', '30 günlük nakit açığı riski', `Önümüzdeki 30 günde ${fmt(d.payables.next30)} influencer ödemesi${d.kpi.overhead_period ? ' ve ortalama genel gider' : ''} var; aynı dönemde vadesi gelecek tahsilat ${fmt(d.kpi.expected_30d)}, gecikmiş alacak ${fmt(d.kpi.overdue)}.`, '#/payables');
    }
    if (!d.kpi.overhead_period) add('bilgi', 'Genel gider girilmemiş', 'Kira, maaş gibi genel giderleri Finans › “Genel gider ekle”den girerseniz net kârlılık da yorumlanır.');
    else if (d.kpi.campaign_gross_profit && d.kpi.overhead_period > d.kpi.campaign_gross_profit) add('risk', 'Genel giderler brüt kârı aşıyor', `Son ${n} ayda genel gider ${fmt(d.kpi.overhead_period)}, kampanya brüt kârı ${fmt(d.kpi.campaign_gross_profit)}.`);
    if (d.other_currencies.length) add('bilgi', 'TL dışı faturalar ayrı tutuldu', d.other_currencies.map((o) => `${o.count} fatura ${o.net.toLocaleString('tr-TR')} ${o.currency}`).join(', ') + '; kur girilmeden TL toplamlarına katılmaz.');
    const order = { risk: 0, dikkat: 1, firsat: 2, iyi: 3, bilgi: 4 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  }

  // Yapay zekâya giden özet: rakamlar + bulgular; iç not, alış satırı, kişi iletişim bilgisi yok
  const aiInput = (d) => JSON.stringify({ ...d, monthly: d.monthly.map(({ month, revenue, collected, overhead, count }) => ({ month, revenue, collected, overhead, count })) });
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h >>> 0); };

  R('GET', '/api/finance/insights', ({ u, ws, query }) => {
    need(u, 'finance.r');
    const months = periodOf(query.months);
    const d = snapshot(u, ws, months);
    const c = one(`SELECT id, months, content, engine, model, created_at, data_hash FROM finance_insights WHERE ws=? AND months=? AND (with_cost=0 OR ?) ORDER BY id DESC LIMIT 1`, ws, months, can(u, 'inf.cost') ? 1 : 0);
    let comment = null;
    if (c) { try { comment = { ...JSON.parse(c.content), engine: c.engine, model: c.model, created_at: c.created_at, stale: c.data_hash !== hash(JSON.stringify(d.kpi)) }; } catch {} }
    return { ...d, comment, ai: !!aiProvider() };
  });
  R('POST', '/api/finance/insights/comment', async ({ u, ws, body }) => {
    need(u, 'finance.r');
    if (!aiProvider()) throw new HttpErr(503, 'Yapay zekâ yorumu için Claude API anahtarı gerekli (ajans sahibi Ayarlar › Entegrasyonlar › Infy Asistan kartından girer). Kural tabanlı bulgular anahtar olmadan da görünür.');
    const months = periodOf(body?.months);
    const d = snapshot(u, ws, months);
    const res = await callAI(`Sen Infy ajansının (İstanbul; kafe/restoran ağırlıklı influencer ve sosyal medya ajansı) mali danışmanısın. Ajans sahibine verilen finans özetini yorumla.
Kurallar: Yalnızca verilen rakamları kullan; yeni sayı türetme, tahmin uydurma, yuvarlarken "yaklaşık" de. Tutarlar TL; "revenue/net" KDV hariç ciro, "open/overdue" KDV dahil açık alacaktır. "findings" kodla hesaplanmış bulgulardır; onları tekrar sıralama, aralarındaki ilişkiyi ve nedenini yorumla.
ozet: 3-5 cümle, işin genel sağlığı (ciro yönü, tahsilat, müşteri dağılımı, kârlılık). one_cikanlar: en fazla 4 olumlu nokta. riskler: en fazla 4 risk, en önemlisi önce. oneriler: en fazla 5 somut adım (başlık + 1-2 cümle; kime/neye, ne zaman). sorular: verinin cevaplayamadığı ama karar için gereken en fazla 3 soru (ör. eksik genel gider, kampanyaya bağlanmamış faturalar).
Muhasebe/vergi konusunda kesin hüküm verme; gerekiyorsa mali müşavire danışılmasını öner. Türkçe, sade, kısa.`, aiInput(d), 'finans_yorumu', COMMENT_SCHEMA);
    const content = JSON.stringify(res.data);
    const id = run('INSERT INTO finance_insights(ws, months, with_cost, content, data_hash, engine, model, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?)', ws, months, d.payables ? 1 : 0, content, hash(JSON.stringify(d.kpi)), res.engine, res.model || null, u.id, now()).lastInsertRowid;
    audit(u, ws, 'finans yorumu', 'finans', id, { months, engine: res.engine });
    return { ...res.data, engine: res.engine, model: res.model || null, created_at: now(), stale: false };
  });
  // Serbest soru: hesaplanmış özetle yanıt (sayılar özetten aynen)
  ctx.financeAsk = async (u, ws, question) => {
    const d = snapshot(u, ws, 12);
    const res = await callAI(`Sen Infy ajansının mali danışmanısın. Soruyu YALNIZCA verilen finans özetine dayanarak Türkçe, kısa cevapla (önce doğrudan cevap, gerekirse en fazla 5 madde "- " ile). Sayıları özetten aynen al; özette yoksa "panelde bu bilgi yok" de ve nereden girilebileceğini söyle. Tutarlar TL; net = KDV hariç, open/overdue = KDV dahil.`,
      JSON.stringify({ soru: String(question).slice(0, 1000), ozet: JSON.parse(aiInput(d)) }), 'finans_soru', ASK_SCHEMA);
    return { answer: res.data.cevap, range: `${d.period.from} → ${d.today}`, currency: 'TRY', basis: d.findings.map((f) => ({ bulgu: f.title })), engine: res.engine };
  };
  ctx.financeAiInput = (u, ws) => aiInput(snapshot(u, ws, 12)); // Sanal Yönetim › Finans Direktörü
  return ctx;
}
