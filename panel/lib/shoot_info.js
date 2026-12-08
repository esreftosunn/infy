// Infy Ajans Paneli — "Çekim Bilgisi" belgesi (dikey 1080×1920, Canva'daki "Mutabakat Formu ve Çekim Planı" düzeni)
// Kapak (marka logosu + Infy) → Mutabakat formu (içerik onay süreci, kullanım hakkı, taahhüt) → Çekim brief'i (markanın
// öncelikli maddeleri + ek notlar) → Çekim konumu (adres ve harita kartı tıklanabilir) → Infy kapanış sayfası.
// Kural: fiyat, alış, marj ve iç not (plan notu) bu belgeye girmez.
import { screenFit } from './shares.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PINK = '#db0175', YEL = '#ffd94a', INK = '#25141f';
const mapsOk = (u) => /^https:\/\//i.test(String(u || ''));
const months = (v, d) => { const n = Math.round(+v); return Number.isFinite(n) && n >= 0 && n <= 60 ? n : d; };

export const INFO_DEFAULTS = (camp) => ({
  intro: 'Markanın bizden çekimde öncelik tanımamızı istediği maddeler.',
  brief: [], notes: '', repost_months: 6, ad_months: camp?.ad_usage_months != null ? +camp.ad_usage_months : 6, show_schedule: false,
});
export function cleanInfo(raw, HttpErr) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const brief = (Array.isArray(b.brief) ? b.brief : []).map((x) => ({ title: String(x?.title ?? '').trim().slice(0, 120), text: String(x?.text ?? '').trim().slice(0, 4000) })).filter((x) => x.title || x.text);
  if (brief.length > 20) throw new HttpErr(400, 'Brief en fazla 20 madde olabilir');
  return { intro: String(b.intro ?? '').trim().slice(0, 400), brief, notes: String(b.notes ?? '').trim().slice(0, 4000),
    repost_months: months(b.repost_months, 6), ad_months: months(b.ad_months, 6), show_schedule: !!b.show_schedule };
}

// Mutabakat formunun sabit metni (Infy'nin kendi formu); süreler plandan gelir
function agreement(info) {
  const ad = info.ad_months;
  return [
    ['İÇERİK ONAY SÜRECİ', [
      'Influencer, içerik metni, video kurgusu veya benzeri ön hazırlıkları Infy ve/veya marka ile paylaşmakla yükümlüdür.',
      'Final içerik, paylaşım öncesinde Infy ve/veya markaya sunulmalı ve yalnızca onay alındıktan sonra yayına alınabilir.',
      'Yayın tarihi markanın onay sürecine göre ileri alınabilir. Ancak influencer, belirtilen deadline’a kadar içeriği eksiksiz ve brief’e uygun şekilde üretmiş olmalıdır.',
      'Influencer, markanın son onayı doğrultusunda belirlenen tarihte paylaşımı gerçekleştirmekle yükümlüdür.',
      'Influencer, marka tarafından iletilecek içerik revizelerini uygun şekilde uygulamayı kabul eder.',
    ]],
    ['İÇERİĞİN KULLANIM HAKKI', [
      `Influencer, kampanya kapsamında oluşturduğu içeriğin sosyal medya hesaplarında ${info.repost_months} ay süreyle yeniden paylaşımı için Infy ve markaya kullanım izni verir.`,
      ...(ad > 0 ? [
        'Marka, bu içeriği kendi dijital mecralarında (Instagram, TikTok, YouTube vb.) reklamlı olarak kullanmak isterse, aşağıdaki süre boyunca kullanım hakkı elde eder:',
        `<b>Reklam Kullanım Süresi: ${ad} ay</b>`,
        'Bu süre boyunca içerik, markanın ücretli kampanyalarında ve tanıtım faaliyetlerinde kullanılabilir. Süre bitiminde içerik yeniden kullanılacaksa influencer ile ayrıca iletişime geçilir.',
      ] : ['İçeriğin reklamlı (ücretli tanıtım) kullanımı bu iş birliğine dahil değildir; reklamlı kullanım istenirse influencer ile ayrıca anlaşılır.']),
    ]],
    ['TAAHHÜT', [
      'Influencer, kampanya brief’ine uygun, özenli içerikler üretmeyi ve belirtilen tarihlerde teslim etmeyi/yayına almayı taahhüt eder.',
      'Gecikme veya brief dışı paylaşım durumunda, ücretin ödenmeme veya eksik ödeme hakkı Infy ve/veya markada saklıdır.',
      'Proje sürecinde herhangi bir iptal ya da aksaklık durumunda taraflar karşılıklı bilgilendirme yapar.',
      'Influencer, işbu mutabakat kapsamında taahhüt ettiği içerikleri süresinde üretmemesi, teslim etmemesi, brief’e uygun içeriği yayına almaması veya projeyi aksatacak şekilde hareket etmesi durumunda, Infy ve/veya markanın uğrayacağı zararları karşılamakla yükümlüdür. Bu durumda influencer, anlaşılan işbirliği ücreti kadar cezai bedeli Infy’ye ödemeyi kabul eder.',
    ]],
  ];
}

// Brief maddelerini sayfalara böl: piksel tahmini (satır ≈ 40 karakter × 60px, başlık ≈ 180px; sayfada ≈ 1250px yer).
// Çok uzun madde cümle sınırından bölünür ve sonraki sayfada "(devam)" ile sürer.
const lines = (t, w = 40) => String(t || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / w)), 0);
const costOf = (b) => 180 + (b.kind === 'notes' ? String(b.text).split('\n').reduce((n, l) => n + Math.ceil(Math.max(1, l.length) / 38) * 56 + 12, 0) : lines(b.text) * 60);
function paginate(items, budget = 1250) {
  const blocks = [];
  for (const it of items) {
    const parts = []; let buf = '';
    for (const sentence of String(it.text || '').split(it.kind === 'notes' ? /\n+/ : /(?<=[.!?…])\s+|\n+/).filter(Boolean)) {
      if (buf && costOf({ ...it, text: buf + ' ' + sentence }) > budget) { parts.push(buf); buf = ''; }
      buf += (buf ? (it.kind === 'notes' ? '\n' : ' ') : '') + sentence;
    }
    if (buf || !parts.length) parts.push(buf);
    parts.forEach((t, i) => blocks.push({ ...it, text: t, cont: i > 0 }));
  }
  const pages = []; let cur = []; let used = 0;
  for (const b of blocks) {
    const cost = costOf(b);
    if (cur.length && used + cost > budget) { pages.push(cur); cur = []; used = 0; }
    cur.push(b); used += cost;
  }
  if (cur.length) pages.push(cur);
  return pages;
}
const para = (t) => esc(t).replace(/\n/g, '<br>');

export function infoHtml({ plan, info, rows = [], agency, viewer }) {
  const brandName = plan.brand || '';
  const logo = plan.brand_logo && (/^\/uploads\//.test(plan.brand_logo) || /^https:\/\//.test(plan.brand_logo)) ? `<img class="blogo" src="${esc(plan.brand_logo)}" alt="${esc(brandName)}">` : `<div class="bname disp">${esc(brandName)}</div>`;
  const title = `${brandName} Çekim Bilgisi`.trim();
  // Konumlar: plan konumu + plandaki farklı mekanlar (tekrarsız)
  const locs = []; const seen = new Set();
  for (const l of [plan, ...rows]) { const k = `${l.location || ''}|${l.address || ''}`; if ((l.location || l.address) && !seen.has(k)) { seen.add(k); locs.push({ location: l.location, address: l.address, maps_url: l.maps_url }); } }
  const notes = String(info.notes || '').split(/\n+/).map((x) => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  const items = info.brief.map((b, i) => ({ ...b, n: i + 1 }));
  if (notes.length) items.push({ kind: 'notes', title: 'EK NOTLAR', text: notes.join('\n') });
  const briefPages = items.length ? paginate(items) : [];
  const footer = `<a class="foot" href="https://${esc(agency.web.replace(/^https?:\/\//, ''))}">${esc(agency.web)}</a>`;
  const head = (h, sub) => `<div class="dots"></div><header><h1 class="disp">${h}</h1>${sub ? `<p>${sub}</p>` : ''}</header>`;
  const star = (x, y, s) => `<svg class="star" style="left:${x}px;top:${y}px;width:${s}px;height:${s}px" viewBox="0 0 100 100"><path d="M50 0 C55 35 65 45 100 50 C65 55 55 65 50 100 C45 65 35 55 0 50 C35 45 45 35 50 0Z" fill="${PINK}"/></svg>`;
  const mapCard = (l) => {
    const svg = `<svg viewBox="0 0 860 600" class="map"><rect width="860" height="600" fill="#eef0f3"/><g stroke="#fff" stroke-linecap="round"><path d="M-20 140 L880 220" stroke-width="34"/><path d="M-20 430 L880 360" stroke-width="44"/><path d="M180 -20 L260 620" stroke-width="30"/><path d="M560 -20 L500 620" stroke-width="38"/><path d="M700 -20 L820 620" stroke-width="18"/><path d="M-20 300 L400 270" stroke-width="16"/></g>
      <rect x="40" y="470" width="120" height="110" rx="14" fill="#cfe9c9"/><rect x="620" y="40" width="150" height="120" rx="14" fill="#cfe9c9"/><rect x="300" y="60" width="160" height="90" rx="10" fill="#dfe3ea"/><rect x="330" y="440" width="140" height="120" rx="10" fill="#dfe3ea"/>
      <path d="M430 330 c0-60 40-96 84-96 s84 36 84 96 c0 60-84 140-84 140 s-84-80-84-140z" fill="${PINK}" transform="translate(-84 -110)"/><circle cx="430" cy="236" r="30" fill="#fff"/>
      <rect x="250" y="370" width="360" height="62" rx="31" fill="#fff" stroke="${PINK}" stroke-width="4"/><text x="430" y="411" text-anchor="middle" font-family="Figtree,Arial" font-weight="700" font-size="30" fill="${INK}">${esc(String(l.location || brandName || 'Konum').slice(0, 26))}</text></svg>`;
    return mapsOk(l.maps_url) ? `<a class="mapwrap" href="${esc(l.maps_url)}">${svg}<span class="open">Haritada aç ↗</span></a>` : `<div class="mapwrap">${svg}</div>`;
  };
  const addr = (l) => { const t = esc(l.address || l.location || ''); return mapsOk(l.maps_url) ? `<a class="addr" href="${esc(l.maps_url)}"><b>Adres:</b> ${t}</a>` : `<div class="addr"><b>Adres:</b> ${t}</div>`; };
  const sched = info.show_schedule ? rows.filter((r) => r.influencer || r.title) : [];
  const fmtD = (d) => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' }) : 'Tarih belirlenecek';

  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
@page{size:1080px 1920px;margin:0}
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{font-family:Figtree,Helvetica,Arial,sans-serif;color:${INK};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pg{width:1080px;height:1920px;position:relative;overflow:hidden;page-break-after:always;break-after:page;background:${YEL};padding:150px 96px 150px}
.pg:last-child{page-break-after:auto;break-after:auto}
.disp{font-family:'Bricolage Grotesque',Figtree,sans-serif;font-weight:800;letter-spacing:-.015em}
.cover{background:#f7c51e;padding:0}
.frame{position:absolute;left:96px;right:96px;top:250px;bottom:300px;border:7px solid ${PINK};border-radius:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:60px;padding:80px;text-align:center}
.star{position:absolute}
.arc{position:absolute;left:0;width:1080px}
.blogo{max-width:600px;max-height:340px;object-fit:contain}
.bname{font-size:96px;line-height:1.05}
.cover h1{font-size:128px;line-height:1.02;margin:0}
.cover .sub{font-size:38px;font-weight:600;margin-top:-20px}
.cover .camp{font-size:40px;font-weight:700;color:${PINK}}
.cover .ilogo{height:110px}
.dots{position:absolute;left:96px;top:110px;width:150px;height:264px;background:radial-gradient(circle,${PINK} 7px,transparent 8px) 0 0/75px 66px}
header{text-align:right;margin:0 0 80px 230px;min-height:250px}
header h1{color:${PINK};font-size:88px;margin:0;line-height:1}
header p{font-size:38px;line-height:1.4;margin:22px 0 0}
h2{color:${PINK};font-size:84px;line-height:1.05;margin:0 0 34px}
ul{margin:0;padding-left:48px}li{font-size:38px;line-height:1.42;margin:0 0 12px}
.ag p{font-size:38px;line-height:1.42;margin:0 0 12px}
.bitem{margin:0 0 58px}.bitem h2{font-size:78px}.bitem p{font-size:40px;line-height:1.48;margin:0}
.foot{position:absolute;left:96px;bottom:70px;font-size:30px;color:${PINK};text-decoration:none}
.locp p.lead{font-size:40px;line-height:1.45;margin:0 0 70px}
.addr{display:block;font-size:46px;font-weight:700;line-height:1.3;color:${INK};text-decoration:underline;text-underline-offset:8px;margin:0 0 56px}
.mapwrap{display:block;position:relative;border:22px solid ${INK};border-radius:58px;overflow:hidden;background:#eef0f3;text-decoration:none}
.map{display:block;width:100%;height:auto}
.open{position:absolute;right:28px;bottom:26px;background:${PINK};color:#fff;font-size:32px;font-weight:700;padding:14px 28px;border-radius:40px}
.more{margin-top:60px}.more .addr{font-size:38px;margin-bottom:30px}
.sched table{width:100%;border-collapse:collapse;font-size:34px}.sched th{background:${PINK};color:#fff;text-align:left;padding:18px}.sched td{padding:18px;border-bottom:3px solid rgba(37,20,31,.15)}
.end{background:${PINK};color:#fff;padding:0}
.end .ilogo{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);width:440px}
.end p{position:absolute;left:96px;font-size:38px;margin:0;line-height:1.4;max-width:820px}
${viewer ? screenFit(1080) : ''}
</style></head><body>
<section class="pg cover">
  <svg class="arc" style="top:40px" viewBox="0 0 1080 300" fill="none"><path d="M-40 260 C300 40 760 40 1120 200" stroke="${PINK}" stroke-width="6"/><path d="M-40 300 C320 90 760 80 1120 250" stroke="${PINK}" stroke-width="6"/></svg>
  <svg class="arc" style="bottom:40px" viewBox="0 0 1080 300" fill="none"><path d="M-40 60 C320 260 760 260 1120 80" stroke="${PINK}" stroke-width="6"/><path d="M-40 20 C320 220 760 220 1120 30" stroke="${PINK}" stroke-width="6"/></svg>
  ${star(40, 190, 120)}${star(940, 1560, 110)}${star(300, 1660, 90)}${star(880, 210, 90)}
  <div class="frame">${logo}<h1 class="disp">Çekim<br>Bilgisi</h1><div class="sub">Mutabakat formu · Brief · Çekim konumu</div>${plan.campaign ? `<div class="camp">${esc(plan.campaign)}</div>` : ''}<img class="ilogo" src="/infy-logo.png" alt="Infy"></div>
</section>
${agreement(info).map(([h, list]) => `<section class="pg ag">${head('MUTABAKAT FORMU', 'Bu mutabakat ajans, marka ve içerik üreticisinin haklarını korumak amacıyla oluşturulmuştur.')}<h2 class="disp">${h}</h2>
<ul>${list.map((x) => x.startsWith('<b>') ? `</ul><p>${x}</p><ul>` : `<li>${esc(x)}</li>`).join('')}</ul>${footer}</section>`).join('').replace(/<ul><\/ul>/g, '')}
${briefPages.map((pg, i) => `<section class="pg">${head(i ? 'Çekim Brief’i <span style="font-size:.5em">(devam)</span>' : 'Çekim Brief’i', i ? '' : esc(info.intro || INFO_DEFAULTS().intro))}
${pg.map((b) => b.kind === 'notes' ? `<div class="bitem"><h2 class="disp">${b.cont ? 'EK NOTLAR (devam)' : 'EK NOTLAR'}</h2><ul>${b.text.split('\n').map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
    : `<div class="bitem">${b.title || !b.cont ? `<h2 class="disp">${b.cont ? '' : `${b.n}. `}${esc(b.title || 'Madde')}${b.cont ? ' (devam)' : ''}</h2>` : ''}<p>${para(b.text)}</p></div>`).join('')}${footer}</section>`).join('')}
${locs.length ? `<section class="pg locp">${head('Çekim Konumu')}
<p class="lead">${esc(locs[0].location || brandName)} konumu aşağıda belirtilmiştir. ${mapsOk(locs[0].maps_url) ? 'Adrese ya da haritaya tıklayarak doğrudan erişebilirsiniz.' : ''}</p>
${addr(locs[0])}${mapCard(locs[0])}
${locs.length > 1 ? `<div class="more"><h2 class="disp" style="font-size:60px">Diğer çekim noktaları</h2>${locs.slice(1, 4).map((l) => `${l.location ? `<div style="font-size:38px;font-weight:700">${esc(l.location)}</div>` : ''}${l.address || mapsOk(l.maps_url) ? addr(l) : ''}`).join('')}</div>` : ''}${footer}</section>` : ''}
${sched.length ? `<section class="pg sched">${head('Çekim Takvimi')}<table><tr><th>Influencer</th><th>Tarih</th><th>Saat</th></tr>${sched.slice(0, 16).map((r) => `<tr><td>${esc(r.handle ? '@' + r.handle : r.influencer || r.title)}</td><td>${esc(fmtD(r.date))}</td><td>${esc(r.start_time ? r.start_time + (r.end_time ? '–' + r.end_time : '') : '—')}</td></tr>`).join('')}</table>${footer}</section>` : ''}
<section class="pg end">
  <svg style="position:absolute;right:-70px;top:-70px;width:300px;height:300px" viewBox="0 0 100 100"><g fill="${YEL}"><circle cx="50" cy="50" r="30"/>${Array.from({ length: 12 }, (_, i) => `<path d="M50 6 L56 22 L44 22Z" transform="rotate(${i * 30} 50 50)"/>`).join('')}</g></svg>
  <svg style="position:absolute;left:-40px;bottom:-40px;width:260px;height:520px" viewBox="0 0 260 520" fill="none"><path d="M20 20 C200 110 -40 250 140 330 S120 470 200 540" stroke="${YEL}" stroke-width="34" stroke-linecap="round"/></svg>
  <img class="ilogo" src="/infy-logo-white.png" alt="Infy">
  <p style="bottom:330px">${esc(agency.email)}</p><p style="bottom:200px">${esc(agency.address)}</p>
</section>
</body></html>`;
  return { html, title };
}
