// Paraşüt › Nakit › Kasa ve Bankalar: hesap bakiyeleri, hesap hareketleri ve hareketlerin panel kayıtlarıyla eşleştirilmesi.
// Paraşüt'e HİÇBİR ŞEY yazılmaz (yalnızca GET). Eşleştirme panelde iz bırakır:
//  - Giriş ↔ açık satış faturası: fatura bir kampanyaya bağlıysa kampanyaya "tahsilat" kaydı (external_source='parasut_tx').
//  - Çıkış ↔ bekleyen influencer ödemesi: ödeme "Ödendi" yapılır (ctx.payPayable; stopaj/tevkifat payı ayrı kayıt).
import { payBreakdown } from './payment_methods.js';
import { normKey } from './influencer_files.js';

const TX_TR = { contact_credit: 'Cari tahsilatı', contact_debit: 'Cari ödemesi', money_transfer: 'Virman', initial_account_balance: 'Açılış bakiyesi', balance_adjustment: 'Bakiye düzeltme', collection: 'Tahsilat', payment: 'Ödeme', transfer: 'Virman', account_debit: 'Para girişi', account_credit: 'Para çıkışı', account_opening: 'Açılış bakiyesi', bank_fee: 'Banka masrafı', tax: 'Vergi', salary: 'Maaş', cheque: 'Çek', bond: 'Senet' };
const ACC_TR = { cash: 'Kasa', bank: 'Banka', sys: 'Sistem' };

// Açıklamadaki kelimelerle bir adın/kullanıcı adının örtüşmesi (≥4 harfli parça)
function nameHit(desc, names) {
  const d = normKey(desc); if (!d) return 0;
  let best = 0;
  for (const n of names) {
    const k = normKey(n); if (k.length >= 5 && d.includes(k)) best = Math.max(best, 30);
    for (const w of String(n || '').split(/[\s._\-()]+/)) { const t = normKey(w); if (t.length >= 4 && !/^(ltd|sti|san|tic|ltdsti|anonim|sirketi|limited|gida|turizm|ins|insaat|reklam|ajans)$/.test(t) && d.includes(t)) best = Math.max(best, 20); }
  }
  return best;
}
// Eşleştirme gerektirmeyen hareketler: hesaplar arası virman, açılış bakiyesi, bakiye düzeltmesi, sıfır tutar
const NO_MATCH = new Set(['money_transfer', 'initial_account_balance', 'balance_adjustment']);
const needsMatch = (t) => !NO_MATCH.has(t.tx_type) && Math.abs(t.amount || 0) >= 0.01;
// Açıklamadaki kullanıcı adları: "dilarakaya1 - Sushico", "@ezgi.yemek ödeme" → {dilarakaya1, sushico, ezgi.yemek, odeme…}
const handleTokens = (desc) => new Set(String(desc || '').replace(/İ/g, 'i').toLowerCase().split(/[\s,;:|/()\[\]"'“”‘’\-–—+*#!?]+/).map((w) => w.replace(/^@+/, '').replace(/\.+$/, '')).filter((w) => w.length >= 3));
const normHandle = (h) => String(h || '').trim().replace(/^@+/, '').replace(/\/+$/, '').replace(/İ/g, 'i').toLowerCase();
const isoShift = (iso, n) => { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Ad soyad (en az iki kelime, her biri ≥2 harf) açıklamada tam geçiyor mu
const fullName = (name, dk) => { const ws = String(name || '').split(/\s+/).map(normKey).filter((w) => w.length >= 2); return ws.length >= 2 && ws.join('').length >= 6 && dk.includes(ws.join('')); };
const near = (a, b) => a != null && b != null && Math.abs(Math.abs(a) - Math.abs(b)) <= 1;

export function registerParasutCash(ctx) {
  const { R, all, one, run, now, today, r2, num, need, can, audit, HttpErr, getParasutAccessToken, parasutCfg, parasutFetchAll } = ctx;
  const GAP = Number(process.env.PARASUT_GAP_MS ?? 1100);

  // Hareketin hesaba göre yönü. Paraşüt: debit_amount = hesaba giriş, credit_amount = hesaptan çıkış (canlı veride bakiyeyle doğrulandı).
  // İki taraflı hareketlerde (virman, cari tahsilat/ödeme) ikisi de dolu gelir: önce include edilen debit_account/credit_account kimliği,
  // yoksa virmanda auto_description "Kaynak > Hedef", cari hareketinde contact_credit = tahsilat (giriş), contact_debit = ödeme (çıkış).
  function txAmount(t, accId, accName) {
    const a = t.attributes || {}; const rel = t.relationships || {};
    const debId = rel.debit_account?.data?.id, credId = rel.credit_account?.data?.id;
    const deb = num(a.debit_amount) || 0, cred = num(a.credit_amount) || 0;
    const dc = a.debit_currency, cc = a.credit_currency;
    if (debId && String(debId) === String(accId)) return { amount: Math.abs(deb || cred), currency: dc || cc };
    if (credId && String(credId) === String(accId)) return { amount: -Math.abs(cred || deb), currency: cc || dc };
    if (deb && !cred) return { amount: Math.abs(deb), currency: dc || cc };
    if (cred && !deb) return { amount: -Math.abs(cred), currency: cc || dc };
    const v = Math.abs(deb || cred || num(a.amount_in_trl) || 0); const tt = String(a.transaction_type || '');
    if (tt === 'money_transfer') { const [l, r] = String(a.auto_description || a.description || '').split(' > ').map((x) => (x || '').trim()); if (r && r === accName) return { amount: v, currency: dc || cc }; if (l && l === accName) return { amount: -v, currency: cc || dc }; }
    if (/^contact_debit|payment|fee|tax|salary/.test(tt)) return { amount: -v, currency: cc || dc };
    return { amount: v, currency: dc || cc };
  }
  // Hareket sayfaları: hızlı eşitlemede ilk sayfa + son 2 sayfa (sıralama yönünden bağımsız en yeni kayıtlar), tam eşitlemede hepsi.
  async function fetchTx(base, accId, headers, full) {
    const pageOf = async (url, n) => {
      for (let tries = 0; ; tries++) {
        const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}page[size]=25&page[number]=${n}`, { headers });
        if (r.status === 429 && tries < 4) { await new Promise((ok) => setTimeout(ok, (Number(r.headers.get('retry-after')) || 10) * 1000)); continue; }
        const d = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`Paraşüt hareketleri alınamadı (${r.status})${d?.errors?.[0]?.title ? ' — ' + d.errors[0].title : ''}`); e.status = r.status; throw e; }
        return d;
      }
    };
    let url = `${base}/accounts/${encodeURIComponent(accId)}/transactions?include=debit_account,credit_account`, first;
    try { first = await pageOf(url, 1); } catch (e) { if (e.status !== 400) throw e; url = `${base}/accounts/${encodeURIComponent(accId)}/transactions`; first = await pageOf(url, 1); }
    const total = Math.min(Number(first.meta?.total_pages) || 1, 200);
    const pages = full ? Array.from({ length: total - 1 }, (_, i) => i + 2) : [...new Set([total - 1, total].filter((n) => n > 1))];
    const data = [...(first.data || [])];
    for (const n of pages) { if (GAP) await new Promise((ok) => setTimeout(ok, GAP)); const d = await pageOf(url, n); data.push(...(d.data || [])); }
    return data;
  }

  async function cashSync(u, ws, full) {
    const { access, conn } = await getParasutAccessToken(ws);
    const cfg = parasutCfg(); const headers = { Authorization: 'Bearer ' + access, Accept: 'application/json' };
    const base = `${cfg.apiBase}/${encodeURIComponent(conn.company_id)}`;
    const ad = await parasutFetchAll(`${base}/accounts`, headers, 20);
    const ts = now(); let txSeen = 0; const errors = [];
    for (const acc of ad.data) {
      const a = acc.attributes || {};
      run(`INSERT INTO parasut_accounts(ws,external_id,name,account_type,currency,balance,bank_name,iban,archived,raw,synced_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(ws,external_id) DO UPDATE SET name=excluded.name, account_type=excluded.account_type, currency=excluded.currency, balance=excluded.balance, bank_name=excluded.bank_name, iban=excluded.iban, archived=excluded.archived, raw=excluded.raw, synced_at=excluded.synced_at`,
        ws, String(acc.id), a.name || `Hesap #${acc.id}`, a.account_type || null, a.currency || 'TRL', num(a.balance), a.bank_name || null, a.iban || null, a.archived ? 1 : 0, JSON.stringify(a), ts);
    }
    for (const acc of ad.data.filter((x) => !x.attributes?.archived)) {
      if (GAP) await new Promise((ok) => setTimeout(ok, GAP));
      let txs;
      try { txs = await fetchTx(base, acc.id, headers, full); } catch (e) { errors.push(`${acc.attributes?.name || acc.id}: ${e.message}`); continue; }
      for (const t of txs) {
        const a = t.attributes || {}; const { amount, currency } = txAmount(t, acc.id, acc.attributes?.name); txSeen++;
        run(`INSERT INTO parasut_transactions(ws,external_id,account_ext_id,date,amount,currency,description,tx_type,raw,synced_at) VALUES(?,?,?,?,?,?,?,?,?,?)
             ON CONFLICT(ws,external_id,account_ext_id) DO UPDATE SET date=excluded.date, amount=excluded.amount, currency=excluded.currency, description=excluded.description, tx_type=excluded.tx_type, raw=excluded.raw, synced_at=excluded.synced_at`,
          ws, String(t.id), String(acc.id), String(a.date || a.created_at || '').slice(0, 10) || null, r2(amount), (currency || acc.attributes?.currency || 'TRL'), String(a.description || a.auto_description || '').slice(0, 500), a.transaction_type || null, JSON.stringify({ attributes: a, relationships: t.relationships || {} }), ts);
      }
    }
    run("UPDATE parasut_connections SET last_error=NULL WHERE ws=?", ws);
    audit(u, ws, 'kasa/banka eşitle', 'entegrasyon', null, { accounts: ad.data.length, transactions: txSeen, full: !!full, errors: errors.length });
    const auto = await autoMatch(u, ws).catch((e) => ({ done: 0, items: [], skipped: [], note: e.message }));
    return { accounts: ad.data.length, transactions: txSeen, errors, auto };
  }

  const cur = (c) => (c === 'TRL' || !c ? 'TRY' : c);

  // ---- Otomatik ödeme eşleştirmesi: çıkış hareketinin açıklamasında kullanıcı adı BİREBİR (ya da influencerın ad soyadı tam) + tutar ±1 TL
  //      (ödenecek net ya da kayıt tutarı) + tek aday. Banka o kişiye ödemeyi gösteriyorsa ödendi işaretlenir; belge gelmediyse "belge eksik" uyarısı kalır. ----
  const autoOn = (ws) => (one('SELECT auto_pay FROM cash_settings WHERE ws=?', ws)?.auto_pay ?? 1) === 1;
  function autoPlan(ws) {
    const txs = all("SELECT * FROM parasut_transactions WHERE ws=? AND match_status IS NULL AND amount<0 AND COALESCE(match_auto,0)<>-1 ORDER BY date, id", ws).filter(needsMatch);
    if (!txs.length) return [];
    const pays = all(`SELECT p.*, i.name influencer, b.name brand, c.name campaign FROM influencer_payables p JOIN campaigns c ON c.id=p.campaign_id JOIN brands b ON b.id=c.brand_id
                      LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.ws=? AND p.status='bekliyor' AND p.parasut_tx_ext IS NULL`, ws)
      .map((p) => ({ ...p, out: payBreakdown(p.payment_method, p.amount).bank_out }));
    const hs = {}; for (const a of all('SELECT influencer_id, handle FROM accounts WHERE handle IS NOT NULL')) { const h = normHandle(a.handle); if (h.length >= 3) (hs[a.influencer_id] ??= new Set()).add(h); }
    const plan = [];
    for (const t of txs) {
      const toks = handleTokens(t.description); const dk = normKey(t.description); if (!toks.size && !dk) continue;
      const who = (p) => [...(hs[p.influencer_id] || [])].some((h) => toks.has(h)) || fullName(p.influencer, dk);
      let c = pays.filter((p) => cur(p.currency) === cur(t.currency) && (near(t.amount, p.out) || near(t.amount, p.amount)) && who(p)
        && (!p.created_at || !t.date || t.date >= isoShift(p.created_at, -7))); // ödeme kaydından çok önceki eski bir ödemeyle eşleşmesin
      if (c.length > 1) { const byBrand = c.filter((p) => { const bk = normKey(p.brand); return bk.length >= 3 && dk.includes(bk); }); if (byBrand.length) c = byBrand; }
      if (!c.length) continue;
      if (c.length > 1) { plan.push({ t, skip: `${c[0].influencer || 'Influencer'} için birden fazla bekleyen ödeme tutuyor (marka adı açıklamada yok)` }); continue; }
      const p = c[0];
      plan.push({ t, p, no_doc: !p.doc_received && p.doc_type !== 'yok' });
    }
    const cnt = {}; for (const x of plan) if (!x.skip) cnt[x.p.id] = (cnt[x.p.id] || 0) + 1;
    return plan.map((x) => (!x.skip && cnt[x.p.id] > 1 ? { ...x, skip: 'aynı ödemeye birden fazla banka hareketi tutuyor' } : x));
  }
  async function autoMatch(u, ws) {
    if (!can(u, 'finance.w') || !can(u, 'inf.cost')) return { done: 0, items: [], skipped: [], note: 'Influencer ödemelerini otomatik işlemek alış görme yetkisi ister' };
    if (!autoOn(ws)) return { done: 0, items: [], skipped: [], off: true };
    const items = [], skipped = [];
    for (const x of autoPlan(ws)) {
      const base = { tx_id: x.t.id, date: x.t.date, amount: x.t.amount, description: x.t.description, influencer: x.p?.influencer || null, payable_id: x.p?.id || null };
      if (x.skip) { skipped.push({ ...base, reason: x.skip }); continue; }
      try {
        const res = await ctx.payPayable(u, ws, x.p.id, { date: x.t.date, confirm_no_doc: x.no_doc, note: 'Paraşüt banka hareketinden otomatik' });
        run('UPDATE influencer_payables SET parasut_tx_ext=?, parasut_account_ext=? WHERE id=?', x.t.external_id, x.t.account_ext_id, x.p.id);
        run("UPDATE parasut_transactions SET match_kind='payable', match_id=?, match_status='eslesti', match_label=?, finance_entry_id=?, matched_by=?, matched_at=?, match_auto=1 WHERE id=? AND match_status IS NULL",
          String(x.p.id), `Influencer ödemesi · ${x.p.influencer || ''} · ${x.p.brand || ''}`, res.finance_entry_id, u.id, now(), x.t.id);
        items.push({ ...base, brand: x.p.brand, campaign: x.p.campaign, doc_missing: !!x.no_doc });
      } catch (e) { skipped.push({ ...base, reason: e.message }); }
    }
    if (items.length) audit(u, ws, 'banka hareketi otomatik eşleştir', 'finans', null, { count: items.length, items: items.map((d) => ({ tx: d.tx_id, payable: d.payable_id, amount: d.amount })) });
    return { done: items.length, items, skipped };
  }
  R('POST', '/api/cash/auto-match', async ({ u, ws }) => { need(u, 'finance.w'); need(u, 'inf.cost'); return autoMatch(u, ws); });
  R('PUT', '/api/cash/settings', ({ u, ws, body }) => {
    need(u, 'finance.w'); need(u, 'inf.cost'); const on = body?.auto_pay ? 1 : 0;
    run('INSERT INTO cash_settings(ws,auto_pay,updated_at) VALUES(?,?,?) ON CONFLICT(ws) DO UPDATE SET auto_pay=excluded.auto_pay, updated_at=excluded.updated_at', ws, on, now());
    audit(u, ws, 'kasa ayarı', 'finans', null, { auto_pay: on }); return { ok: true, auto_pay: on };
  });
  // Önerileri hesapla (saklanmaz; her listede güncel veriyle yeniden hesaplanır)
  function suggestions(u, ws, rows) {
    const invs = all(`SELECT pi.*, b.name brand FROM parasut_invoices pi LEFT JOIN brands b ON b.id=COALESCE(pi.brand_id,(SELECT brand_id FROM parasut_contacts pc WHERE pc.ws=pi.ws AND pc.external_id=pi.contact_external_id))
                      WHERE pi.ws=? AND COALESCE(pi.cancelled,0)=0 AND (pi.remaining IS NULL OR pi.remaining > 0.5)`, ws);
    const usedInv = new Set(all("SELECT match_id FROM parasut_transactions WHERE ws=? AND match_kind='invoice' AND match_status='eslesti'", ws).map((x) => x.match_id));
    const pays = can(u, 'inf.cost') ? all(`SELECT p.*, i.name influencer, c.name campaign, b.name brand FROM influencer_payables p JOIN campaigns c ON c.id=p.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.ws=? AND p.status='bekliyor'`, ws) : [];
    const handles = {}; for (const a of all('SELECT influencer_id, handle FROM accounts')) (handles[a.influencer_id] ??= []).push(a.handle);
    return rows.map((t) => {
      if (t.match_status || !t.needs_match) return t;
      const c = [];
      if (t.amount > 0) for (const v of invs) {
        if (usedInv.has(v.external_id) || cur(v.currency) !== cur(t.currency)) continue;
        const tev = v.gross_total != null && v.net_total != null ? r2(v.gross_total - (v.gross_total - v.net_total) * 0.3) : null;
        let sc = 0, why = [];
        if (near(t.amount, v.remaining)) { sc += 60; why.push('kalan tutar'); } else if (near(t.amount, v.gross_total)) { sc += 60; why.push('fatura toplamı'); } else if (near(t.amount, tev)) { sc += 55; why.push('tevkifat sonrası tutar'); }
        const nh = nameHit(t.description, [v.contact_name, v.brand].filter(Boolean)); if (nh) { sc += nh; why.push('açıklamada ad'); }
        if (sc >= 30 && v.issue_date && t.date && t.date >= v.issue_date) sc += 10;
        if (sc >= 55) c.push({ kind: 'invoice', id: v.external_id, score: sc, why: why.join(' + '), label: `${v.invoice_no || 'Fatura'} · ${v.contact_name || ''}${v.brand ? ' (' + v.brand + ')' : ''}`, amount: v.remaining ?? v.gross_total, currency: cur(v.currency), date: v.issue_date, campaign_id: v.campaign_id });
      }
      if (t.amount < 0) for (const p of pays) {
        if (cur(p.currency) !== cur(t.currency)) continue;
        const bd = payBreakdown(p.payment_method, p.amount); let sc = 0, why = [];
        if (near(t.amount, bd.bank_out)) { sc += 60; why.push('ödenecek tutar'); } else if (near(t.amount, p.amount)) { sc += 50; why.push('net tutar'); }
        const nh = nameHit(t.description, [p.influencer, ...(handles[p.influencer_id] || [])]); if (nh) { sc += nh; why.push('açıklamada ad'); }
        if (sc >= 50) c.push({ kind: 'payable', id: String(p.id), score: sc, why: why.join(' + '), label: `${p.influencer} · ${p.brand} / ${p.campaign}`, amount: bd.bank_out, currency: cur(p.currency), date: p.due_date, doc_missing: !p.doc_received && p.doc_type !== 'yok' });
      }
      c.sort((a, b) => b.score - a.score);
      return { ...t, suggestions: c.slice(0, 3) };
    });
  }

  const txOut = (t) => ({ needs_match: needsMatch(t), id: t.id, account_ext_id: t.account_ext_id, account: t.account, account_type: t.account_type, date: t.date, amount: t.amount, currency: cur(t.currency), description: t.description, tx_type: t.tx_type, tx_type_tr: TX_TR[t.tx_type] || t.tx_type, match_kind: t.match_kind, match_id: t.match_id, match_status: t.match_status, match_label: t.match_label, matched_at: t.matched_at, match_auto: t.match_auto || 0 });

  R('GET', '/api/cash', ({ u, ws }) => {
    need(u, 'finance.r');
    const conn = one('SELECT company_name FROM parasut_connections WHERE ws=?', ws);
    const accounts = all('SELECT external_id id, name, account_type, currency, balance, bank_name, iban, archived, synced_at FROM parasut_accounts WHERE ws=? ORDER BY archived, account_type DESC, name', ws)
      .map((a) => ({ ...a, currency: cur(a.currency), type_tr: ACC_TR[a.account_type] || a.account_type, iban: a.iban ? String(a.iban).replace(/\s/g, '').replace(/^(.{4}).*(.{4})$/, '$1 •••• $2') : null }));
    const totals = {}; for (const a of accounts.filter((x) => !x.archived)) { const k = a.currency; totals[k] ??= { kasa: 0, banka: 0, toplam: 0 }; const v = a.balance || 0; if (a.account_type === 'cash') totals[k].kasa = r2(totals[k].kasa + v); else totals[k].banka = r2(totals[k].banka + v); totals[k].toplam = r2(totals[k].toplam + v); }
    const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
    const counts = one(`SELECT COUNT(*) n, SUM(CASE WHEN match_status IS NULL AND date>=? AND ABS(amount)>=0.01 AND COALESCE(tx_type,'') NOT IN ('money_transfer','initial_account_balance','balance_adjustment') THEN 1 ELSE 0 END) open, MAX(synced_at) last FROM parasut_transactions WHERE ws=?`, since, ws);
    return { auto_pay: autoOn(ws), auto_count: one("SELECT COUNT(*) n FROM parasut_transactions WHERE ws=? AND match_auto=1 AND match_status='eslesti'", ws).n, connected: !!conn, company: conn?.company_name || null, accounts, totals, transactions: counts.n || 0, unmatched: counts.open || 0, last_sync: accounts[0]?.synced_at || counts.last || null };
  });

  R('POST', '/api/cash/sync', async ({ u, ws, body }) => { need(u, 'finance.w'); try { return await cashSync(u, ws, !!body?.full); } catch (e) { if (e instanceof HttpErr) throw e; throw new HttpErr(502, e.message || 'Paraşüt isteği başarısız'); } });

  R('GET', '/api/cash/transactions', ({ u, ws, query }) => {
    need(u, 'finance.r');
    let rows = all(`SELECT t.*, a.name account, a.account_type FROM parasut_transactions t LEFT JOIN parasut_accounts a ON a.ws=t.ws AND a.external_id=t.account_ext_id WHERE t.ws=?
                    ${query.account ? 'AND t.account_ext_id=?' : ''} ${query.since ? 'AND t.date>=?' : ''} ORDER BY t.date DESC, t.id DESC LIMIT ?`, ...[ws, ...(query.account ? [String(query.account)] : []), ...(query.since ? [String(query.since)] : []), Math.min(+query.limit || 1500, 5000)]);
    if (query.dir === 'in') rows = rows.filter((t) => t.amount > 0); else if (query.dir === 'out') rows = rows.filter((t) => t.amount < 0);
    if (query.q) { const q = normKey(query.q); rows = rows.filter((t) => normKey(t.description).includes(q)); }
    let out = suggestions(u, ws, rows.map((t) => ({ ...txOut(t) })));
    const st = query.status || '';
    if (st === 'oneri') out = out.filter((t) => !t.match_status && t.suggestions?.length);
    else if (st === 'acik') out = out.filter((t) => !t.match_status && t.needs_match);
    else if (st === 'eslesti') out = out.filter((t) => t.match_status === 'eslesti');
    else if (st === 'yok') out = out.filter((t) => t.match_status === 'yok');
    // Influencer ödemesi bilgisi alış niteliğindedir: inf.cost olmayan role eşleşme etiketi gizlenir
    if (!can(u, 'inf.cost')) out = out.map((t) => t.match_kind === 'payable' ? { ...t, match_label: 'Influencer ödemesi' } : t);
    return { rows: out };
  });

  R('POST', '/api/cash/transactions/:id/match', async ({ u, ws, p, body }) => {
    need(u, 'finance.w');
    const t = one('SELECT * FROM parasut_transactions WHERE id=? AND ws=?', +p.id, ws); if (!t) throw new HttpErr(404, 'Hareket bulunamadı');
    if (t.match_status === 'eslesti') throw new HttpErr(409, 'Bu hareket zaten eşleştirildi');
    const ts = now(); let label, feId = null, extra = {};
    if (body.kind === 'invoice') {
      if (!(t.amount > 0)) throw new HttpErr(400, 'Faturaya yalnızca para girişi eşlenir');
      const v = one('SELECT * FROM parasut_invoices WHERE ws=? AND external_id=?', ws, String(body.target_id)); if (!v) throw new HttpErr(404, 'Fatura bulunamadı');
      if (v.cancelled) throw new HttpErr(400, 'Bu fatura Paraşüt’te iptal edilmiş; tahsilatla eşleştirilemez');
      if (one("SELECT id FROM parasut_transactions WHERE ws=? AND match_kind='invoice' AND match_id=? AND match_status='eslesti'", ws, v.external_id) && !body.force) throw new HttpErr(409, 'Bu faturaya başka bir banka hareketi zaten eşlendi (kısmi tahsilatsa yeniden onaylayın)');
      label = `${v.invoice_no || 'Fatura'} · ${v.contact_name || ''}`;
      if (v.campaign_id) {
        const c = one('SELECT id, currency FROM campaigns WHERE id=? AND ws=?', v.campaign_id, ws);
        if (c) {
          const fx = cur(t.currency) === cur(c.currency) ? 1 : num(body.fx_rate); if (!fx) throw new HttpErr(400, `Para birimi farklı (${cur(t.currency)}→${c.currency}): kur zorunlu`);
          const ins = run(`INSERT OR IGNORE INTO finance_entries(ws,campaign_id,kind,category,amount,currency,fx_rate,fx_date,date,status,note,external_id,external_source,synced_at,created_by,created_at) VALUES(?,?,'collection','Tahsilat (banka)',?,?,?,?,?,'gerçekleşti',?,?,'parasut_tx',?,?,?)`,
            ws, c.id, t.amount, cur(t.currency), fx, t.date, t.date || today(), `Banka hareketi · ${label}`, `${t.account_ext_id}:${t.external_id}`, ts, u.id, ts);
          feId = ins.changes ? Number(ins.lastInsertRowid) : one("SELECT id FROM finance_entries WHERE external_source='parasut_tx' AND external_id=?", `${t.account_ext_id}:${t.external_id}`)?.id || null;
          if (!ins.changes && feId) run("UPDATE finance_entries SET status='gerçekleşti', campaign_id=? WHERE id=?", c.id, feId);
          extra.campaign_id = c.id;
        }
      }
      extra.collection_entry = feId; extra.note = v.campaign_id ? null : 'Fatura bir kampanyaya bağlı değil; yalnızca eşleşme kaydedildi';
    } else if (body.kind === 'payable') {
      if (!(t.amount < 0)) throw new HttpErr(400, 'Influencer ödemesine yalnızca para çıkışı eşlenir');
      const res = await ctx.payPayable(u, ws, +body.target_id, { date: t.date, confirm_no_doc: !!body.confirm_no_doc });
      run('UPDATE influencer_payables SET parasut_tx_ext=?, parasut_account_ext=? WHERE id=?', t.external_id, t.account_ext_id, +body.target_id);
      const pr = one('SELECT p.id, i.name FROM influencer_payables p LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.id=?', +body.target_id);
      label = `Influencer ödemesi · ${pr?.name || ''}`; feId = res.finance_entry_id; extra = { payment: res };
    } else throw new HttpErr(400, 'Eşleşme türü invoice ya da payable olmalı');
    run("UPDATE parasut_transactions SET match_kind=?, match_id=?, match_status='eslesti', match_label=?, finance_entry_id=?, matched_by=?, matched_at=? WHERE id=?", body.kind, String(body.target_id), label, feId, u.id, ts, t.id);
    audit(u, ws, 'banka hareketi eşleştir', 'finans', t.id, { kind: body.kind, target: body.target_id, amount: t.amount, finance_entry: feId });
    return { ok: true, label, ...extra };
  });

  // Tanı: Paraşüt'ün ham hareket verisi (yön/tutar alanlarını doğrulamak için; gizli anahtar içermez)
  R('GET', '/api/cash/transactions/:id/raw', ({ u, ws, p }) => {
    need(u, 'integration.w'); const t = one('SELECT raw, account_ext_id FROM parasut_transactions WHERE id=? AND ws=?', +p.id, ws); if (!t) throw new HttpErr(404, 'Hareket bulunamadı');
    return { account_ext_id: t.account_ext_id, ...JSON.parse(t.raw || '{}') };
  });
  R('POST', '/api/cash/transactions/:id/ignore', ({ u, ws, p, body }) => {
    need(u, 'finance.w'); const t = one('SELECT * FROM parasut_transactions WHERE id=? AND ws=?', +p.id, ws); if (!t) throw new HttpErr(404, 'Hareket bulunamadı');
    if (t.match_status === 'eslesti') throw new HttpErr(409, 'Eşleşmiş hareket yok sayılamaz; önce eşleşmeyi kaldırın');
    const off = body?.undo === true;
    run('UPDATE parasut_transactions SET match_status=?, match_label=?, matched_by=?, matched_at=? WHERE id=?', off ? null : 'yok', off ? null : String(body?.reason || 'Eşleşme gerekmiyor').slice(0, 120), u.id, now(), t.id);
    return { ok: true };
  });

  R('POST', '/api/cash/transactions/:id/unmatch', ({ u, ws, p }) => {
    need(u, 'finance.w'); const t = one('SELECT * FROM parasut_transactions WHERE id=? AND ws=?', +p.id, ws); if (!t) throw new HttpErr(404, 'Hareket bulunamadı');
    if (t.match_status !== 'eslesti') throw new HttpErr(409, 'Hareket eşleşmiş değil');
    if (t.match_kind === 'payable') {
      // Geri al: ödeme "bekliyor"a döner, ödeme/stopaj/tevkifat finans kayıtları iptal edilir; hareket bir daha otomatik eşlenmez
      need(u, 'inf.cost');
      const r = one('SELECT * FROM influencer_payables WHERE id=? AND ws=?', +t.match_id, ws);
      if (r && r.status === 'odendi') {
        const key = `Influencer ödemesi #${r.id}`;
        run("UPDATE finance_entries SET status='iptal', note=COALESCE(note,'') || ' · banka eşleşmesi geri alındı' WHERE ws=? AND kind='payment' AND COALESCE(campaign_id,0)=COALESCE(?,0) AND status<>'iptal' AND (note=? OR note LIKE ?)", ws, r.campaign_id, key, key + ' ·%');
        run("UPDATE influencer_payables SET status='bekliyor', paid_at=NULL, finance_entry_id=NULL, parasut_tx_ext=NULL, parasut_account_ext=NULL WHERE id=?", r.id);
      }
      run('UPDATE parasut_transactions SET match_kind=NULL, match_id=NULL, match_status=NULL, match_label=NULL, finance_entry_id=NULL, matched_by=NULL, matched_at=NULL, match_auto=-1 WHERE id=?', t.id);
      audit(u, ws, 'banka eşleşmesini kaldır', 'finans', t.id, { kind: 'payable', target: t.match_id, auto: t.match_auto === 1, payable_reset: r?.status === 'odendi' });
      return { ok: true, payable_reset: r?.status === 'odendi' };
    }
    if (t.finance_entry_id) run("UPDATE finance_entries SET status='iptal', note=note || ' · eşleşme kaldırıldı' WHERE id=? AND external_source='parasut_tx'", t.finance_entry_id);
    run('UPDATE parasut_transactions SET match_kind=NULL, match_id=NULL, match_status=NULL, match_label=NULL, finance_entry_id=NULL, matched_by=NULL, matched_at=NULL WHERE id=?', t.id);
    audit(u, ws, 'banka eşleşmesini kaldır', 'finans', t.id, { kind: t.match_kind, target: t.match_id });
    return { ok: true };
  });

  // Panelde "Ödendi" yapılan ödemeyi Paraşüt'e para çıkışı olarak işler (POST /accounts/:id/credit_transactions).
  // Aynı hesapta ±1 TL / ±7 gün içinde eşleşmemiş bir çıkış zaten varsa (elle girilmiş olabilir) yeni kayıt açmaz, ona bağlanır.
  async function cashOut(u, ws, { account_id, date, amount, description }) {
    need(u, 'finance.w');
    const acc = one('SELECT * FROM parasut_accounts WHERE ws=? AND external_id=?', ws, account_id);
    if (!acc) throw new HttpErr(400, 'Paraşüt hesabı bulunamadı; önce Kasa ve Bankalar’dan güncelleyin');
    if (acc.archived) throw new HttpErr(400, 'Arşivlenmiş hesaba işlem yapılamaz');
    if (!(amount > 0)) throw new HttpErr(400, 'Tutar sıfır');
    const d0 = new Date(date + 'T12:00:00Z'); const lo = new Date(d0 - 7 * 864e5).toISOString().slice(0, 10), hi = new Date(+d0 + 7 * 864e5).toISOString().slice(0, 10);
    const ex = all("SELECT * FROM parasut_transactions WHERE ws=? AND account_ext_id=? AND match_status IS NULL AND amount<0 AND date BETWEEN ? AND ?", ws, account_id, lo, hi).find((x) => needsMatch(x) && near(x.amount, amount));
    if (ex) return { linked: true, tx_id: ex.id, external_id: ex.external_id, account_ext_id: account_id, amount: ex.amount, date: ex.date, description: ex.description };
    const { access, conn } = await getParasutAccessToken(ws); const cfg = parasutCfg();
    const r = await fetch(`${cfg.apiBase}/${encodeURIComponent(conn.company_id)}/accounts/${encodeURIComponent(account_id)}/credit_transactions`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + access, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { type: 'transactions', attributes: { date, amount: r2(amount), description } } }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.data?.id) throw new HttpErr(502, `Paraşüt para çıkışı oluşturulamadı (${r.status})${d?.errors?.[0]?.detail || d?.errors?.[0]?.title ? ' — ' + (d.errors[0].detail || d.errors[0].title) : ''}`);
    const a = d.data.attributes || {}; const ts = now();
    const ins = run(`INSERT INTO parasut_transactions(ws,external_id,account_ext_id,date,amount,currency,description,tx_type,raw,synced_at) VALUES(?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(ws,external_id,account_ext_id) DO UPDATE SET synced_at=excluded.synced_at`, ws, String(d.data.id), account_id, String(a.date || date).slice(0, 10), -r2(amount), acc.currency || 'TRL', description, a.transaction_type || 'account_credit', JSON.stringify({ attributes: a, relationships: d.data.relationships || {} }), ts);
    const txId = one('SELECT id FROM parasut_transactions WHERE ws=? AND external_id=? AND account_ext_id=?', ws, String(d.data.id), account_id)?.id ?? Number(ins.lastInsertRowid);
    run('UPDATE parasut_accounts SET balance=COALESCE(balance,0)-? WHERE ws=? AND external_id=?', r2(amount), ws, account_id);
    audit(u, ws, 'paraşüt para çıkışı', 'entegrasyon', txId, { account: acc.name, amount: r2(amount), date, description });
    return { linked: false, tx_id: txId, external_id: String(d.data.id), account_ext_id: account_id, amount: -r2(amount), date, description };
  }

  return { cashSync, cashOut };
}
