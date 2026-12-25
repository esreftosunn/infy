// Gelir / Gider defteri — Eşref'in aylık e-tablosunun (GİDER: tarih, tür, kalem, tutar, KDV, stopaj, resmiyet · GELİR: tarih, tür,
// kalem, tutar, KDV, resmiyet · BEKLENEN) panel karşılığı.
//  - Geçmiş: e-tablodan içe aktarılır (source='excel'; aylık 2026 sayfaları, "İşlem Kayıtları" ve 2025 eski düzen).
//  - Sonrası: aktarılan son tarihten (cutoff) sonraki Paraşüt kasa/banka hareketlerinden kendiliğinden oluşur (source='parasut');
//    eşleşen influencer ödemesi/fatura varsa tür, kalem, KDV, stopaj ve resmiyet oradan doldurulur. Elle düzeltilen satır (edited=1) ezilmez.
//  - Elden/şahsi gibi bankaya düşmeyen kalemler elle eklenir (source='manuel').
// Satırlar influencer alış tutarlarını içerir → görmek için finance.r + inf.cost, yazmak için finance.w + inf.cost.
import crypto from 'node:crypto';
import { PAY_METHODS, payBreakdown } from './payment_methods.js';
import { normKey } from './influencer_files.js';

const MONTHS = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik'];
const FORMAL = { fatura: 'Fatura', tevkifatli: 'Tevkifatlı', istisna: 'İstisna', gider_pusulasi: 'Gider Pusulası', elden: 'Elden' };
const NO_MATCH = new Set(['money_transfer', 'initial_account_balance', 'balance_adjustment']);
// Resmiyet metnini tek biçime indirir: "gider pusulası", "Fatura Tevkifatlı", "şahsi" → Gider Pusulası / Tevkifatlı / Şahsi
export function canonForm(v) {
  const k = String(v ?? '').toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c])).trim();
  if (!k) return '';
  if (k.includes('istisna')) return 'İstisna';
  if (k.includes('gider pusula') || k.includes('giderpusula')) return 'Gider Pusulası';
  if (k.includes('tevkifat')) return 'Tevkifatlı';
  if (k.includes('fatura')) return 'Fatura';
  if (k.includes('elden')) return 'Elden';
  if (k.includes('sahsi')) return 'Şahsi';
  if (k === 'yok' || k === '-') return 'Yok';
  if (k.includes('gayri')) return 'Gayriresmi';
  if (k === 'resmi') return 'Fatura';
  return String(v).trim();
}

const trKey = (s) => String(s ?? '').toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c])).normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
// "₺15.174,00", "18.000TL", "12525", "1,5" → sayı
export function money(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim(); if (!s || s.startsWith('=')) return null;
  s = s.replace(/[^0-9,.\-]/g, ''); if (!s || s === '-' ) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
// Excel seri günü ya da "gg.aa.yyyy" / ISO → YYYY-MM-DD
export function xDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const n = Number(s); if (Number.isFinite(n) && n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10);
  return null;
}
const sheetMonth = (name) => { const k = trKey(name); const mi = MONTHS.findIndex((m) => k.includes(m)); const y = /(20\d\d)/.exec(k)?.[1]; return mi >= 0 && y ? `${y}-${String(mi + 1).padStart(2, '0')}` : null; };
const kindNorm = (s) => { const t = String(s || '').trim(); const k = trKey(t); if (!k) return ''; if (k === 'im' || k === 'influencer') return 'İM'; if (k === 'sahsi') return 'Şahsi'; if (k === 'genel' || k === 'genel giderler') return 'Genel'; return t.charAt(0).toLocaleUpperCase('tr') + t.slice(1); };
const txt = (v) => String(v ?? '').trim();

// Çalışma kitabından defter satırları (sheets: [{ name, rows: [[...]] }])
export function parseLedgerWorkbook(sheets) {
  const out = []; const report = [];
  for (const sh of sheets) {
    const rows = sh.rows || []; const mon = sheetMonth(sh.name); let n = 0;
    const H = (r) => (r || []).map((c) => trKey(c));
    const hA = rows.findIndex((r) => { const h = H(r); return h[0] === 'tarih' && h[1] === 'tur' && h[2] === 'kalem' && h[3] === 'tutar' && h[5] === 'stopaj'; });
    const hB = rows.findIndex((r) => { const h = H(r); return h[0] === 'tarih' && /^tur \(gelir\/gider\)/.test(h[1] || '') && h[3] === 'tutar'; });
    const hC = rows.findIndex((r) => { const h = H(r); return h[0] === 'tur' && h[1] === 'kalem' && h[2] === 'tarih' && h[3] === 'tutar'; });
    const push = (o) => { out.push({ ...o, sheet: sh.name }); n++; };
    if (hA >= 0 && mon) {
      let lastG = `${mon}-01`, lastI = `${mon}-01`;
      rows.slice(hA + 1).forEach((r, i) => {
        const gk = txt(r[2]), ga = money(r[3]);
        if (gk && ga) { const d = xDate(r[0]) || lastG; lastG = d; push({ key: `${i}g`, date: d, side: 'gider', kind: kindNorm(r[1]), item: gk, amount: ga, kdv: money(r[4]), stopaj: money(r[5]), formality: txt(r[6]) }); }
        const ik = txt(r[9]), ia = money(r[10]);
        if (ik && ia) { const d = xDate(r[7]) || lastI; lastI = d; push({ key: `${i}i`, date: d, side: 'gelir', kind: kindNorm(r[8]), item: ik, amount: ia, kdv: money(r[11]), stopaj: null, formality: txt(r[12]) }); }
      });
    } else if (hB >= 0 && /islem kayit/.test(trKey(sh.name))) {
      rows.slice(hB + 1).forEach((r, i) => {
        const side = trKey(r[1]) === 'gelir' ? 'gelir' : trKey(r[1]) === 'gider' ? 'gider' : null; const a = money(r[3]); const d = xDate(r[0]);
        if (!side || !a || !d || /kasa acilis/.test(trKey(r[2]))) return;
        const item = [txt(r[4]), txt(r[5])].filter(Boolean).join(' - ') || txt(r[2]);
        const kdv = (money(r[6]) || 0) + (money(r[7]) || 0);
        push({ key: `${i}`, date: d, side, kind: kindNorm(r[2]), item, amount: a, kdv: kdv || null, stopaj: money(r[8]) || null, formality: txt(r[10]) === 'Yok' && txt(r[11]) ? txt(r[11]) : txt(r[10]), account: txt(r[9]) || null });
      });
    } else if (hC >= 0 && mon) {
      const last = { gider: null, gelir: null }; let lastD = { gider: `${mon}-01`, gelir: `${mon}-01` };
      rows.slice(hC + 1).forEach((r, i) => {
        for (const [side, o] of [['gider', 0], ['gelir', 4]]) {
          const tk = trKey(r[o]), k = txt(r[o + 1]), a = money(r[o + 3]); if (!k || !a) continue;
          const d = xDate(r[o + 2]) || lastD[side]; lastD[side] = d;
          const prev = last[side];
          if ((tk === 'stopaj' || tk === 'kdv') && prev && trKey(prev.item) === trKey(k)) { prev[tk] = (prev[tk] || 0) + a; continue; }
          const row = { key: `${i}${side[1]}`, date: d, side, kind: kindNorm(r[o]), item: k, amount: a, kdv: null, stopaj: null, formality: '' };
          push(row); last[side] = out[out.length - 1];
        }
      });
    }
    if (n) report.push({ sheet: sh.name, rows: n });
  }
  return { rows: out, report };
}

export function registerLedger(ctx) {
  const { R, all, one, run, now, today, r2, num, need, can, audit, HttpErr, parseXlsxSheets } = ctx;
  { const c = new Set(all('PRAGMA table_info(ledger_entries)').map((x) => x.name)); for (const [k, t] of [['influencer_id', 'INTEGER'], ['payable_id', 'INTEGER'], ['mailed_at', 'TEXT']]) if (!c.has(k)) run(`ALTER TABLE ledger_entries ADD COLUMN ${k} ${t}`); }
  for (const r of all("SELECT id, formality FROM ledger_entries WHERE COALESCE(formality,'')<>''")) { const f = canonForm(r.formality); if (f !== r.formality) run('UPDATE ledger_entries SET formality=? WHERE id=?', f, r.id); }
  // "esraco - Tavuk Dünyası" → havuzdaki esraco_ ; kullanıcı adı ya da ad (≥4 harf, normalize) ile
  function infIndex(ws) {
    const m = new Map();
    for (const i of all('SELECT i.id, i.name, a.handle FROM influencers i LEFT JOIN accounts a ON a.influencer_id=i.id WHERE i.ws=?', ws)) for (const k of [normKey(i.handle), normKey(i.name)]) if (k && k.length >= 4 && !m.has(k)) m.set(k, i.id);
    return m;
  }
  // Birebir yoksa tek bir hesabın baş kısmı olarak ara: "Jonturk" → jonturkfs (≥5 harf, tek aday)
  const infOfItem = (idx, item) => {
    const head = normKey(String(item || '').split(/\s+-\s+|\s-\s|-\s/)[0]); if (!head) return null;
    if (idx.get(head)) return idx.get(head); if (head.length < 5) return null;
    const ids = new Set(); for (const [k, id] of idx) if (k.startsWith(head) || (k.length >= 5 && head.startsWith(k))) ids.add(id);
    return ids.size === 1 ? [...ids][0] : null;
  };
  function resolveInfluencers(ws, rows) {
    const todo = rows.filter((r) => !r.influencer_id && r.side === 'gider' && (r.kind === 'İM' || /\s-\s/.test(r.item || ''))); if (!todo.length) return;
    const idx = infIndex(ws);
    for (const r of todo) { const id = infOfItem(idx, r.item); if (id) { run('UPDATE ledger_entries SET influencer_id=? WHERE id=?', id, r.id); r.influencer_id = id; } }
  }
  const needR = (u) => { need(u, 'finance.r'); need(u, 'inf.cost'); };
  const needW = (u) => { need(u, 'finance.w'); need(u, 'inf.cost'); };
  const settings = (ws) => one('SELECT * FROM ledger_settings WHERE ws=?', ws) || { ws, cutoff: null };
  const clean = (b, cur = {}) => {
    const side = b.side !== undefined ? (b.side === 'gelir' ? 'gelir' : 'gider') : cur.side;
    const date = b.date !== undefined ? (/^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : null) : cur.date;
    if (!date) throw new HttpErr(400, 'Tarih zorunlu (YYYY-AA-GG)');
    const amount = b.amount !== undefined ? num(b.amount) : cur.amount; if (!(Math.abs(amount || 0) > 0)) throw new HttpErr(400, 'Tutar zorunlu');
    const s = (k, n = 160) => b[k] !== undefined ? String(b[k] ?? '').trim().slice(0, n) : cur[k] ?? '';
    const nn = (k) => b[k] !== undefined ? (b[k] === '' || b[k] === null ? null : num(b[k])) : cur[k] ?? null;
    return { side, date, amount: r2(amount), kind: s('kind', 40), item: s('item'), kdv: nn('kdv'), stopaj: side === 'gelir' ? null : nn('stopaj'), formality: canonForm(s('formality', 40)), note: s('note', 300) };
  };

  // Tahsilatın faturası: 1) Paraşüt’te faturaya bağlı ödeme (payments → transaction), 2) Kasa ve Bankalar’da elle/otomatik eşleşme,
  // 3) tutar: tahsil edilecek toplamı (KDV dahil, tevkifat düşülmüş) ±1 TL olan tek fatura (düzenleme tarihi tahsilattan önce, en çok 1 yıl).
  function invoiceOf(ws, t, usedTx) {
    const inv = (id) => one('SELECT * FROM parasut_invoices WHERE ws=? AND external_id=? AND COALESCE(cancelled,0)=0', ws, id);
    const p = one('SELECT invoice_ext FROM parasut_invoice_payments WHERE ws=? AND tx_ext=?', ws, t.external_id);
    if (p) { const v = inv(p.invoice_ext); if (v) return { ...v, how: 'odeme' }; }
    { // hareket kimliği gelmediyse: aynı gün, aynı tutarda tek fatura ödemesi
      const q = all('SELECT invoice_ext FROM parasut_invoice_payments WHERE ws=? AND tx_ext IS NULL AND date=? AND ABS(amount-?)<=1', ws, t.date, Math.abs(t.amount));
      if (q.length === 1) { const v = inv(q[0].invoice_ext); if (v) return { ...v, how: 'odeme' }; } }
    try { for (const d of JSON.parse(t.raw || '{}').relationships?.payments?.data || []) { const q = one('SELECT invoice_ext FROM parasut_invoice_payments WHERE ws=? AND payment_ext=?', ws, String(d.id)); const v = q && inv(q.invoice_ext); if (v) return { ...v, how: 'odeme' }; } } catch { /* */ }
    if (t.match_kind === 'invoice') { const v = inv(t.match_id); if (v) return { ...v, how: 'eslesme' }; }
    if (t.tx_type !== 'contact_credit') return null; // tutarla arama yalnız cari tahsilatında (diğer girişler tesadüfen faturaya bağlanmasın)
    const c = all(`SELECT * FROM parasut_invoices WHERE ws=? AND COALESCE(cancelled,0)=0 AND ABS(gross_total-?)<=1 AND (issue_date IS NULL OR (issue_date<=? AND issue_date>=date(?,'-365 day')))
                   AND external_id NOT IN (SELECT invoice_ext FROM parasut_invoice_payments WHERE ws=? AND tx_ext IS NOT NULL) AND COALESCE(currency,'TRY') IN ('TRY','TRL')`, ws, Math.abs(t.amount), t.date, t.date, ws)
      .filter((v) => !usedTx.has(v.external_id) || usedTx.get(v.external_id) === t.id);
    if (c.length === 1) { usedTx.set(c[0].external_id, t.id); return { ...c[0], how: 'tutar' }; }
    return null;
  }
  // Tahsil edilen tutarı faturanın oranıyla böl: oran = tahsilat ÷ tahsil edilecek toplam (KDV dahil − tevkifat).
  // Gelir = KDV hariç × oran; KDV = tahsil edilen KDV (tevkifatlıda KDV − tevkifat); tevkifat kısmını alıcı vergi dairesine öder (nota yazılır).
  function splitCollection(abs, v) {
    let a = {}; try { a = JSON.parse(v.raw || '{}').attributes || {}; } catch { /* */ }
    const n = (x) => { const k = Number(x); return Number.isFinite(k) ? k : null; };
    const B = n(a.before_taxes_total) ?? n(v.net_total), P = n(a.net_total) ?? n(v.gross_total), W = n(a.total_vat_withholding) || 0;
    const how = { odeme: 'faturaya bağlı tahsilat', eslesme: 'eşleştirilmiş', tutar: 'tutardan bulundu' }[v.how] || '';
    if (!(B > 0) || !(P > 0)) return { item: v.contact_name || 'Cari tahsilatı', formality: 'Fatura', note: `${v.invoice_no || 'Fatura'} · KDV ayrılamadı (fatura tutarı yok)` };
    const ratio = abs / P; const amount = r2(B * ratio); const tev = r2(W * ratio);
    return { item: v.contact_name || 'Cari tahsilatı', amount, kdv: r2(abs - amount), formality: W > 0.005 ? 'Tevkifatlı' : 'Fatura',
      note: [v.invoice_no || 'Fatura', how, Math.abs(ratio - 1) > 0.001 ? `kısmi tahsilat %${Math.round(ratio * 100)}` : '', W > 0.005 ? `tevkifat ${tev.toLocaleString('tr-TR')} TL (alıcı vergi dairesine öder)` : ''].filter(Boolean).join(' · ') };
  }
  // Paraşüt hareketlerinden defter satırları (cutoff sonrası)
  function fromParasut(ws) {
    const st = settings(ws);
    const infs = all('SELECT i.id, i.name, i.payment_method, a.handle FROM influencers i LEFT JOIN accounts a ON a.influencer_id=i.id WHERE i.ws=?', ws);
    const byHandle = new Map(); for (const i of infs) { for (const k of [normKey(i.handle), normKey(i.name)]) if (k && k.length >= 4 && !byHandle.has(k)) byHandle.set(k, i); }
    const txs = all(`SELECT t.*, a.name account FROM parasut_transactions t LEFT JOIN parasut_accounts a ON a.ws=t.ws AND a.external_id=t.account_ext_id WHERE t.ws=? ${st.cutoff ? 'AND t.date>?' : ''}`, ...[ws, ...(st.cutoff ? [st.cutoff] : [])]);
    const ts = now(); let n = 0; const idxI = infIndex(ws);
    const usedTx = new Map(); // tutarla bulunan fatura → ilk hareket (aynı faturaya iki tahsilat tutarla bağlanmaz)
    for (const t of txs.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id)) {
      if (NO_MATCH.has(t.tx_type) || !(Math.abs(t.amount || 0) >= 0.01) || !t.date) continue;
      const key = `ptx:${t.account_ext_id}:${t.external_id}`;
      const ex = one('SELECT id, edited, hidden FROM ledger_entries WHERE ws=? AND source_key=?', ws, key);
      if (ex && (ex.edited || ex.hidden)) continue;
      const side = t.amount > 0 ? 'gelir' : 'gider'; const abs = r2(Math.abs(t.amount));
      let o = { kind: side === 'gelir' ? 'İM' : 'Genel', item: t.description || (t.tx_type === 'contact_credit' ? 'Cari tahsilatı' : t.tx_type === 'contact_debit' ? 'Cari ödemesi' : ''), amount: abs, kdv: null, stopaj: null, formality: '' };
      let pay = null;
      if (t.match_kind === 'payable') pay = one('SELECT p.*, i.name inf, i.payment_method ipm, b.name brand FROM influencer_payables p JOIN campaigns c ON c.id=p.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.id=?', +t.match_id);
      let method = pay ? pay.payment_method : null;
      if (!pay && side === 'gider') { // "esraco - Tavuk Dünyası" → kullanıcı adı havuzdaysa İM + o influencer'ın ödeme yöntemi
        const head = normKey(String(t.description || '').split(/\s+-\s+/)[0]); const hit = head && byHandle.get(head);
        if (hit && /\s-\s/.test(t.description || '')) { o.kind = 'İM'; method = hit.payment_method; }
        else if (/vergi|sgk|muhtasar|kdv beyan/.test(trKey(t.description))) o.kind = 'Vergi';
        else if (/sahsi/.test(trKey(t.description))) o.kind = 'Şahsi';
      }
      if (pay) { o.kind = 'İM'; o.item = `${pay.inf || ''}${pay.brand ? ' - ' + pay.brand : ''}`; }
      if (side === 'gider' && method && PAY_METHODS[method]) {
        o.formality = FORMAL[method];
        const net = pay ? pay.amount : method === 'istisna' ? r2(abs * (1 - PAY_METHODS.istisna.stopaj)) : method === 'fatura' ? r2(abs / 1.2) : method === 'tevkifatli' ? r2(abs / 1.14) : abs;
        const bd = payBreakdown(method, net);
        o.amount = bd.net; if (method === 'istisna') o.stopaj = bd.bank_withholding; if (bd.kdv) o.kdv = r2(bd.kdv - bd.tevkifat);
      }
      o.note = null;
      if (side === 'gelir') { // cari tahsilatı: faturası bulunup KDV (tevkifatlıysa yalnız tahsil edilen KDV) ayrılır; gelir = KDV hariç
        const v = invoiceOf(ws, t, usedTx);
        if (v) Object.assign(o, splitCollection(abs, v));
        else if (t.tx_type === 'contact_credit') { o.amount = r2(abs / 1.2); o.kdv = r2(abs - o.amount); o.formality = 'Fatura'; o.note = '⚠ Faturası bulunamadı: %20 KDV varsayıldı; tevkifatlıysa ✎ ile düzeltin (Paraşüt’te tahsilatı faturaya bağlayıp “Paraşüt’ten güncelle” de çözer).'; }
      }
      const infId = pay?.influencer_id || (side === 'gider' ? infOfItem(idxI, o.item) : null);
      if (ex) run('UPDATE ledger_entries SET date=?, side=?, kind=?, item=?, amount=?, kdv=?, stopaj=?, formality=?, note=?, account=?, parasut_tx_id=?, influencer_id=COALESCE(?, influencer_id), payable_id=?, updated_at=? WHERE id=?', t.date, side, o.kind, o.item, o.amount, o.kdv, o.stopaj, o.formality, o.note, t.account, t.id, infId, pay?.id || null, ts, ex.id);
      else { run(`INSERT INTO ledger_entries(ws,date,side,kind,item,amount,kdv,stopaj,formality,note,account,source,source_key,parasut_tx_id,influencer_id,payable_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?, 'parasut',?,?,?,?,?,?)`, ws, t.date, side, o.kind, o.item, o.amount, o.kdv, o.stopaj, o.formality, o.note, t.account, key, t.id, infId, pay?.id || null, ts, ts); n++; }
    }
    return n;
  }

  const rowOut = (r) => ({ id: r.id, date: r.date, side: r.side, kind: r.kind, item: r.item, amount: r.amount, kdv: r.kdv, stopaj: r.stopaj, formality: canonForm(r.formality), account: r.account, note: r.note, source: r.source, edited: !!r.edited, sheet: r.sheet, influencer_id: r.influencer_id || null, influencer: r.inf_name || null, istisna_doc: !!r.ist_doc, mailed_at: r.mailed_at || null });

  R('GET', '/api/ledger', ({ u, ws, query }) => {
    needR(u); fromParasut(ws);
    const months = all("SELECT DISTINCT substr(date,1,7) m FROM ledger_entries WHERE ws=? AND hidden=0 ORDER BY m DESC", ws).map((x) => x.m);
    const month = /^\d{4}-\d{2}$/.test(query.month || '') ? query.month : today().slice(0, 7);
    resolveInfluencers(ws, all("SELECT id, side, kind, item, influencer_id FROM ledger_entries WHERE ws=? AND hidden=0 AND substr(date,1,7)=?", ws, month));
    const rows = all(`SELECT l.*, i.name inf_name, (SELECT 1 FROM influencer_files f WHERE f.influencer_id=l.influencer_id AND f.kind='istisna_belgesi' LIMIT 1) ist_doc FROM ledger_entries l LEFT JOIN influencers i ON i.id=l.influencer_id WHERE l.ws=? AND l.hidden=0 AND substr(l.date,1,7)=? ORDER BY l.date, l.id`, ws, month).map(rowOut);
    const sum = (side, k) => r2(rows.filter((r) => r.side === side).reduce((a, r) => a + (r[k] || 0), 0));
    const byKind = {}; for (const r of rows.filter((x) => x.side === 'gider')) byKind[r.kind || 'Diğer'] = r2((byKind[r.kind || 'Diğer'] || 0) + r.amount);
    const totals = { gider: sum('gider', 'amount'), gider_kdv: sum('gider', 'kdv'), stopaj: sum('gider', 'stopaj'), gelir: sum('gelir', 'amount'), gelir_kdv: sum('gelir', 'kdv'), gider_by_kind: byKind };
    totals.net = r2(totals.gelir - totals.gider - totals.stopaj);
    // BEKLENEN: açık satış faturaları (kalan, KDV dahil) ve bekleyen influencer ödemeleri (hesaptan çıkacak)
    const inv = all(`SELECT pi.contact_name, b.name brand, pi.invoice_no, pi.remaining, pi.due_date, pi.currency FROM parasut_invoices pi LEFT JOIN brands b ON b.id=COALESCE(pi.brand_id,(SELECT brand_id FROM parasut_contacts pc WHERE pc.ws=pi.ws AND pc.external_id=pi.contact_external_id)) WHERE pi.ws=? AND COALESCE(pi.cancelled,0)=0 AND pi.remaining > 0.5 ORDER BY pi.due_date`, ws)
      .map((v) => ({ item: v.brand || v.contact_name, detail: v.invoice_no, amount: r2(v.remaining), due: v.due_date, currency: v.currency === 'TRL' ? 'TRY' : v.currency || 'TRY' }));
    const pays = all("SELECT p.*, i.name inf, b.name brand FROM influencer_payables p JOIN campaigns c ON c.id=p.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=p.influencer_id WHERE p.ws=? AND p.status='bekliyor' ORDER BY p.due_date", ws)
      .map((p) => ({ item: `${p.inf || ''} - ${p.brand}`, detail: FORMAL[p.payment_method] || '', amount: payBreakdown(p.payment_method, p.amount).bank_out, due: p.due_date, currency: p.currency }));
    return { month, months, rows, totals, expected: { gelir: inv, gider: pays }, cutoff: settings(ws).cutoff, imported: one("SELECT COUNT(*) n FROM ledger_entries WHERE ws=? AND source='excel'", ws).n };
  });

  R('GET', '/api/ledger/year', ({ u, ws, query }) => {
    needR(u); const y = /^\d{4}$/.test(query.year || '') ? query.year : today().slice(0, 4);
    const rows = all("SELECT substr(date,6,2) m, side, kind, SUM(amount) a, SUM(COALESCE(kdv,0)) k, SUM(COALESCE(stopaj,0)) s FROM ledger_entries WHERE ws=? AND hidden=0 AND substr(date,1,4)=? GROUP BY m, side, kind", ws, y);
    const months = Array.from({ length: 12 }, (_, i) => ({ month: `${y}-${String(i + 1).padStart(2, '0')}`, gelir: 0, gelir_kdv: 0, gider: 0, im: 0, genel: 0, vergi: 0, diger: 0, stopaj: 0, gider_kdv: 0 }));
    for (const r of rows) {
      const m = months[+r.m - 1]; if (!m) continue;
      if (r.side === 'gelir') { m.gelir = r2(m.gelir + r.a); m.gelir_kdv = r2(m.gelir_kdv + r.k); continue; }
      m.gider = r2(m.gider + r.a); m.stopaj = r2(m.stopaj + r.s); m.gider_kdv = r2(m.gider_kdv + r.k);
      const k = r.kind === 'İM' ? 'im' : r.kind === 'Genel' ? 'genel' : r.kind === 'Vergi' ? 'vergi' : 'diger'; m[k] = r2(m[k] + r.a);
    }
    for (const m of months) m.net = r2(m.gelir - m.gider - m.stopaj);
    return { year: y, months };
  });

  R('POST', '/api/ledger', ({ u, ws, body }) => {
    needW(u); const c = clean(body); const ts = now();
    const id = run(`INSERT INTO ledger_entries(ws,date,side,kind,item,amount,kdv,stopaj,formality,note,source,source_key,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,'manuel',?,?,?,?)`,
      ws, c.date, c.side, c.kind, c.item, c.amount, c.kdv, c.stopaj, c.formality, c.note, 'm:' + crypto.randomUUID(), u.id, ts, ts).lastInsertRowid;
    audit(u, ws, 'defter satırı ekle', 'finans', id, { side: c.side, amount: c.amount }); return { id };
  });
  R('PUT', '/api/ledger/:id', ({ u, ws, p, body }) => {
    needW(u); const r = one('SELECT * FROM ledger_entries WHERE id=? AND ws=?', +p.id, ws); if (!r) throw new HttpErr(404, 'Satır bulunamadı');
    const c = clean(body, r);
    run('UPDATE ledger_entries SET date=?, side=?, kind=?, item=?, amount=?, kdv=?, stopaj=?, formality=?, note=?, edited=1, updated_at=? WHERE id=?', c.date, c.side, c.kind, c.item, c.amount, c.kdv, c.stopaj, c.formality, c.note, now(), r.id);
    audit(u, ws, 'defter satırı düzelt', 'finans', r.id, { from: { amount: r.amount, kind: r.kind, formality: r.formality }, to: { amount: c.amount, kind: c.kind, formality: c.formality } }); return { ok: true };
  });
  R('DELETE', '/api/ledger/:id', ({ u, ws, p }) => {
    needW(u); const r = one('SELECT * FROM ledger_entries WHERE id=? AND ws=?', +p.id, ws); if (!r) throw new HttpErr(404, 'Satır bulunamadı');
    if (r.source === 'parasut') run('UPDATE ledger_entries SET hidden=1, updated_at=? WHERE id=?', now(), r.id); // yeniden oluşmasın
    else run('DELETE FROM ledger_entries WHERE id=?', r.id);
    audit(u, ws, 'defter satırı sil', 'finans', r.id, { item: r.item, amount: r.amount, source: r.source }); return { ok: true };
  });

  R('POST', '/api/ledger/import', ({ u, ws, body }) => {
    needW(u);
    if (!/\.xlsx$/i.test(String(body.filename || ''))) throw new HttpErr(400, 'Yalnızca .xlsx dosyası');
    const buf = Buffer.from(String(body.data || ''), 'base64'); if (!buf.length) throw new HttpErr(400, 'Dosya boş');
    let sheets; try { sheets = parseXlsxSheets(buf); } catch { throw new HttpErr(400, 'Excel dosyası okunamadı'); }
    const { rows, report } = parseLedgerWorkbook(sheets);
    if (!rows.length) throw new HttpErr(400, 'Dosyada GİDER/GELİR düzeninde sayfa bulunamadı');
    const ts = now(); let maxD = '';
    run('BEGIN');
    try {
      run("DELETE FROM ledger_entries WHERE ws=? AND source='excel'", ws);
      for (const r of rows) {
        run(`INSERT INTO ledger_entries(ws,date,side,kind,item,amount,kdv,stopaj,formality,account,sheet,source,source_key,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,'excel',?,?,?,?)`,
          ws, r.date, r.side, r.kind, r.item.slice(0, 160), r2(r.amount), r.kdv != null ? r2(r.kdv) : null, r.stopaj != null ? r2(r.stopaj) : null, canonForm(r.formality).slice(0, 40), r.account || null, r.sheet, `x:${r.sheet}:${r.key}`, u.id, ts, ts);
        if (r.date > maxD) maxD = r.date;
      }
      // Paraşüt'ten oluşan satırlar e-tablonun kapsadığı tarihlere kadar silinir (çift sayılmasın)
      run("DELETE FROM ledger_entries WHERE ws=? AND source='parasut' AND date<=? AND edited=0", ws, maxD);
      run('INSERT INTO ledger_settings(ws,cutoff,updated_at) VALUES(?,?,?) ON CONFLICT(ws) DO UPDATE SET cutoff=excluded.cutoff, updated_at=excluded.updated_at', ws, maxD, ts);
      run('COMMIT');
    } catch (e) { run('ROLLBACK'); throw e; }
    audit(u, ws, 'gelir/gider e-tablosu içe aktar', 'finans', null, { rows: rows.length, cutoff: maxD, sheets: report.length });
    return { rows: rows.length, cutoff: maxD, sheets: report, from_parasut: fromParasut(ws) };
  }, { maxBody: 30e6 });

  R('PUT', '/api/ledger/settings', ({ u, ws, body }) => {
    needW(u); const c = body.cutoff ? String(body.cutoff) : null; if (c && !/^\d{4}-\d{2}-\d{2}$/.test(c)) throw new HttpErr(400, 'Tarih YYYY-AA-GG olmalı');
    run('INSERT INTO ledger_settings(ws,cutoff,updated_at) VALUES(?,?,?) ON CONFLICT(ws) DO UPDATE SET cutoff=excluded.cutoff, updated_at=excluded.updated_at', ws, c, now());
    if (c) run("DELETE FROM ledger_entries WHERE ws=? AND source='parasut' AND date<=? AND edited=0", ws, c);
    return { ok: true, cutoff: c, from_parasut: fromParasut(ws) };
  });
  return { fromParasut, rowOut, resolveInfluencers };
}
