// Influencer ödeme yöntemleri ve vergi hesabı (sunucu + testler). Tarayıcıdaki kopyası public/app.js içinde PAYM / payCalc.
// Tutar her zaman influencer'ın istediği NET tutardır (fiyat listesindeki alış fiyatı, "ARTI KDV / ARTI STOPAJ" mantığı).
//  - fatura:         +%20 KDV. Influencer'a net + KDV ödenir; KDV indirilebilir, gider = net.
//  - tevkifatli:     625 Ticari reklam hizmetleri, KDV'nin 3/10'u ajans tarafından tevkif edilip vergi dairesine ödenir;
//                    influencer'a net + KDV'nin 7/10'u ödenir. Gider = net.
//  - istisna:        Sosyal içerik üreticiliği istisnası, %15 stopaj. Brüt = net / 0,85 (ör. 20.000 → 23.529,41; stopaj 3.529,41).
//                    Ajans brütü influencer'ın İSTİSNA HESABINA gönderir; stopajı BANKA keser ve vergi dairesine yatırır,
//                    influencer'ın eline net geçer. Ajansın hesabından çıkan = brüt; ayrıca vergi ödemesi yoktur. Gider = brüt.
//  - gider_pusulasi: %10 stopaj, aynı brütleştirme: brüt = net / 0,90. Influencer'a net ödenir, stopajı ajans muhtasarla beyan eder.
//  - elden:          nakit/elden ödeme; belge, KDV ve stopaj yok. Influencer'a net ödenir (kasadan çıkan = net), gider = net.
// Alanlar: bank_out = ajansın hesabından bu ödeme için çıkan tutar; to_state = ajansın AYRICA beyan edip ödeyeceği vergi
// (tevkifat / gider pusulası stopajı); bank_withholding = bankanın kestiği stopaj (istisna); to_influencer = influencer'ın eline geçen.
export const PAY_METHODS = {
  fatura: { label: 'Fatura (+%20 KDV)', short: 'Fatura', kdv: 0.20 },
  tevkifatli: { label: 'Tevkifatlı fatura (625 Ticari reklam, 3/10)', short: 'Tevkifatlı fatura', kdv: 0.20, tevkifat: 0.3 },
  istisna: { label: 'İstisna ile ödeme (%15 stopaj)', short: 'İstisna', stopaj: 0.15 },
  gider_pusulasi: { label: 'Gider pusulası (%10 stopaj)', short: 'Gider pusulası', stopaj: 0.10 },
  elden: { label: 'Elden (nakit, belgesiz)', short: 'Elden', cash_hand: true },
};
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function payBreakdown(method, net) {
  const n = r2(net); const m = PAY_METHODS[method];
  const out = { method: m ? method : null, net: n, kdv: 0, tevkifat: 0, stopaj: 0, gross: n, to_influencer: n, to_state: 0, bank_withholding: 0, bank_out: n, cost: n, cash: n };
  if (!m || !(n > 0)) return out;
  if (m.kdv) {
    out.kdv = r2(n * m.kdv); out.tevkifat = r2(out.kdv * (m.tevkifat || 0));
    out.to_influencer = r2(n + out.kdv - out.tevkifat); out.bank_out = out.to_influencer; out.to_state = out.tevkifat; out.cash = r2(n + out.kdv); out.gross = out.cash;
  } else if (m.stopaj) {
    out.gross = r2(n / (1 - m.stopaj)); out.stopaj = r2(out.gross - n); out.cost = out.gross; out.cash = out.gross;
    if (method === 'istisna') { out.bank_out = out.gross; out.bank_withholding = out.stopaj; }
    else { out.bank_out = n; out.to_state = out.stopaj; }
  }
  return out;
}
// Ajansın gerçek ek gideri (indirilemeyen vergi): yalnızca stopajlı yöntemlerde brüt − net
export const extraCost = (method, net) => { const b = payBreakdown(method, net); return r2(b.cost - b.net); };

// Excel'deki "Resmiyet durumu" metninden yöntem tahmini (ARTI %20 KDV → fatura, ARTI %15 STOPAJ → istisna). Belirsizse null.
export function methodFromTaxStatus(s) {
  const t = String(s || '').toLocaleLowerCase('tr');
  if (!t.trim()) return null;
  if (/elden|nakit/.test(t)) return 'elden';
  if (/tevkifat/.test(t)) return 'tevkifatli';
  if (/gider\s*pusula/.test(t)) return 'gider_pusulasi';
  const kdv = /kdv|fatura/.test(t), stp = /stopaj|istisna/.test(t);
  if (stp && !kdv) return 'istisna';
  if (kdv && !stp) return 'fatura';
  return null;
}
