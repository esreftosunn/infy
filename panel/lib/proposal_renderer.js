// Infy Ajans Paneli — 16:9 Influencer Teklif Sunumu Şablonu ve PDF Üreticisi
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { safeFetchImage, CSP_PDF } from './security.js';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const DEFAULT_TERMS = {
  change_clause: 'Infy, uygun gördüğü takdirde ya da olası bir aksilikte markanın kurumsal kimliğine zarar gelmemesi adına aynı bütçede ve aynı etkileşim oranına sahip olma şartıyla içerik üreticileri arasında değişiklik yapabilir.',
  payment_terms: 'İletilen fiyatlar peşin ödeme fiyatlarıdır. Vadeli ödemede toplam fiyata +%20 uygulanır.\nPeşin ödeme proje başlamadan temin edilmektedir.\nVadeli ödemede; ödemenin yarısı proje başlamadan, kalan kısmı ise proje ortasında.',
  usage_clause: 'İçerikler yalnızca içerik üreticisinin Instagram hesabında paylaşılır, ek bütçe onaylanmadığı sürece sponsorlu reklam verilemez.',
  reporting_clause: 'Proje boyunca Infy istatistik takibi, müşteri analizi ve raporlamasını yapacaktır.',
};

export function fmtCompact(n) {
  if (n == null || n === '' || !Number.isFinite(Number(n))) return null;
  const v = Number(n);
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 1).replace('.', ',') + ' M';
  if (v >= 1_000) return Math.round(v / 1_000) + ' K';
  return String(Math.round(v));
}

export function fmtCurrencyAmount(amount, currency = 'TRY') {
  const sym = currency === 'TRY' ? 'TL' : currency === 'EUR' ? 'EUR' : currency === 'USD' ? 'USD' : currency;
  const numStr = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(r2(amount));
  return `${numStr} ${sym}`;
}

export function fmtDateTr(iso) {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso);
}

export function parseDemographics(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return null; }
}

// Influencer profil + fiyat özeti + eksik veri kontrolleri (hiçbir zaman başka profilden değer taşımaz)
export function computeProposalSummary(proposal, profilesById) {
  const items = Array.isArray(proposal.items) ? proposal.items : [];
  const uniqueIds = [];
  const seen = new Set();
  for (const it of items) {
    const id = Number(it.influencer_id);
    if (id && !seen.has(id)) { seen.add(id); uniqueIds.push(id); }
  }

  const counts = { reels: 0, story: 0, post: 0, tiktok: 0, youtube: 0, collab: 0, etkinlik: 0 };
  let linesSellSubtotal = 0;
  let linesBuyTotal = 0;
  for (const it of items) {
    for (const k of Object.keys(counts)) counts[k] += Math.max(0, parseInt(it[k], 10) || 0);
    linesSellSubtotal += Number(it.sell_price) || 0;
    linesBuyTotal += Number(it.buy_price) || 0;
  }

  // Hizmet bedeli satış fiyatına dahilse ikinci kez EKLEME!
  const feePct = Number(proposal.service_fee_pct) || 0;
  const feeIncluded = Boolean(proposal.service_fee_included);
  const serviceFeeAdded = feeIncluded ? 0 : r2(linesSellSubtotal * feePct / 100);
  const netTotal = r2(linesSellSubtotal + serviceFeeAdded);
  const vatPct = Number(proposal.vat_pct ?? 20);
  const vatAmount = r2(netTotal * vatPct / 100);
  const grossTotal = r2(netTotal + vatAmount);
  const buyTotal = r2(linesBuyTotal);
  const grossProfit = r2(netTotal - buyTotal);
  const grossMargin = netTotal > 0 ? r2((grossProfit / netTotal) * 100) : null;

  const warnings = [];
  const profiles = uniqueIds.map((id) => {
    const inf = profilesById[id];
    if (!inf) {
      warnings.push({ influencer_id: id, name: `#${id}`, missing: ['Kayıt bulunamadı'] });
      return null;
    }
    const primaryAcc = (inf.accounts || []).find((a) => a.platform === 'instagram') || (inf.accounts || [])[0] || null;
    const demo = parseDemographics(inf.demographics);
    const g = demo?.gender || null;
    const hasGender = g && ((Number(g.female) || 0) + (Number(g.male) || 0) > 0);
    const a = demo?.age || null;
    const ageVals = a ? [Number(a.u18) || 0, Number(a['18_24']) || 0, Number(a['25_34']) || 0, Number(a['35_44']) || 0, Number(a['45p']) || 0] : [];
    const hasAge = ageVals.some((v) => v > 0);

    const missing = [];
    if (!inf.photo_url) missing.push('Profil fotoğrafı');
    if (!primaryAcc?.handle) missing.push('Kullanıcı adı');
    if (primaryAcc?.followers == null) missing.push('Takipçi sayısı');
    if (primaryAcc?.avg_views == null) missing.push('Ortalama izlenme');
    if (primaryAcc?.er == null) missing.push('Etkileşim oranı');
    if (!hasGender) missing.push('Cinsiyet dağılımı');
    if (!hasAge) missing.push('Yaş dağılımı');
    if (missing.length) warnings.push({ influencer_id: inf.id, name: inf.name, missing });

    return {
      id: inf.id,
      name: inf.name,
      handle: primaryAcc?.handle || null,
      profile_url: primaryAcc?.url || (primaryAcc?.handle && primaryAcc?.platform === 'instagram' ? `https://instagram.com/${primaryAcc.handle}` : ''),
      category: inf.categories ? inf.categories.split(',')[0].trim() : null,
      photo_url: inf.photo_url || null,
      followers: primaryAcc?.followers ?? null,
      avg_views: primaryAcc?.avg_views ?? null,
      er: primaryAcc?.er ?? null,
      gender: hasGender ? { female: Number(g.female) || 0, male: Number(g.male) || 0 } : null,
      age: hasAge ? { u18: ageVals[0], '18_24': ageVals[1], '25_34': ageVals[2], '35_44': ageVals[3], '45p': ageVals[4] } : null,
      missing,
    };
  }).filter(Boolean);

  return {
    unique_influencers: uniqueIds.length,
    counts,
    lines_sell_subtotal: r2(linesSellSubtotal),
    service_fee_pct: feePct,
    service_fee_included: feeIncluded,
    service_fee_added: serviceFeeAdded,
    net_total: netTotal,
    vat_pct: vatPct,
    vat_amount: vatAmount,
    gross_total: grossTotal,
    currency: proposal.currency || 'TRY',
    vat_mode: proposal.vat_mode || 'excluded',
    // İç alanlar — müşteri çıktısında asla kullanılmaz
    buy_total: buyTotal,
    gross_profit: grossProfit,
    gross_margin: grossMargin,
    warnings,
    profiles,
  };
}

// Gerçek SVG pasta grafiği (her dilim kendi gerçek yüzdesiyle çizilir)
function renderPieSvg(slices, { size = 340, r = 112 } = {}) {
  const cx = size / 2, cy = size / 2;
  const valid = slices.filter((s) => s.value > 0);
  const total = valid.reduce((a, s) => a + s.value, 0);
  if (!total) {
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-label="Veri eksik">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#f6f6f6" stroke="#d0c4cb" stroke-width="2" stroke-dasharray="6 6"/>
      <text x="${cx}" y="${cy + 5}" text-anchor="middle" font-size="15" fill="#735768" font-family="Arimo,Helvetica,Arial,sans-serif">Veri eksik</text>
    </svg>`;
  }
  let angle = -Math.PI / 2; // 12 o'clock start like Roastory PDF
  const paths = [];
  const labels = [];
  for (const s of valid) {
    const frac = s.value / total;
    const sweep = frac * Math.PI * 2;
    const end = angle + sweep;
    const mid = angle + sweep / 2;
    if (valid.length === 1) {
      paths.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${s.color}"/>`);
    } else {
      const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(end), y2 = cy + r * Math.sin(end);
      const large = sweep > Math.PI ? 1 : 0;
      paths.push(`<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${s.color}"/>`);
    }
    const lr = r + 24;
    const lx = cx + lr * Math.cos(mid);
    const ly = cy + lr * Math.sin(mid);
    const anchor = Math.cos(mid) > 0.25 ? 'start' : Math.cos(mid) < -0.25 ? 'end' : 'middle';
    const pct = Math.round(s.value);
    labels.push(`<text x="${lx.toFixed(1)}" y="${(ly - 4).toFixed(1)}" text-anchor="${anchor}" font-size="13" font-weight="700" fill="#181818" font-family="Arimo,Helvetica,Arial,sans-serif">${esc(s.label)}<tspan x="${lx.toFixed(1)}" dy="15">${pct}%</tspan></text>`);
    angle = end;
  }
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="overflow:visible">${paths.join('')}${labels.join('')}</svg>`;
}

function fileToDataUri(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return '';
  const ext = path.extname(filePath).toLowerCase();
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }[ext] || 'image/png';
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

export function resolveImageSrc(url, rootDir, uploadsDir) {
  if (!url) return '';
  const s = String(url).trim();
  if (/^data:image\//i.test(s) || /^https?:\/\//i.test(s)) return s;
  if (s.startsWith('/uploads/')) {
    const f = path.join(uploadsDir, path.basename(s));
    return fileToDataUri(f);
  }
  if (s.startsWith('/')) {
    const f = path.join(rootDir, 'public', path.basename(s));
    return fileToDataUri(f);
  }
  return '';
}

const SVG_ASTERISK = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><g fill="#db0175" transform="translate(100,100)">
  <rect x="-14" y="-96" width="28" height="192"/><rect x="-14" y="-96" width="28" height="192" transform="rotate(45)"/>
  <rect x="-14" y="-96" width="28" height="192" transform="rotate(90)"/><rect x="-14" y="-96" width="28" height="192" transform="rotate(135)"/>
</g></svg>`;

const SVG_ICON_PEOPLE = `<svg viewBox="0 0 64 64" width="60" height="60" fill="none" stroke="#111" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="32" cy="34" r="10"/><circle cx="32" cy="31" r="3.5"/><path d="M26 42c1.2-3 4-4.5 6-4.5s4.8 1.5 6 4.5"/>
  <circle cx="14" cy="24" r="6"/><circle cx="50" cy="20" r="6"/><circle cx="52" cy="44" r="5.5"/><circle cx="16" cy="48" r="5"/>
  <path d="M19.5 27L23.5 30M45 24L40 28.5M47 41.5L41.5 38.5M20 44.5L24.5 40.5"/>
</svg>`;
const SVG_ICON_CAMERA = `<svg viewBox="0 0 64 64" width="64" height="60" fill="none" stroke="#111" stroke-width="2.4" stroke-linejoin="round">
  <circle cx="21" cy="19" r="8"/><circle cx="40" cy="19" r="8"/><rect x="13" y="28" width="32" height="22" rx="3"/>
  <path d="M45 35l11-6v20l-11-6z"/><rect x="8" y="34" width="5" height="9" rx="1"/>
  <circle cx="21" cy="16" r="1" fill="#111"/><circle cx="24" cy="19" r="1" fill="#111"/><circle cx="18" cy="19" r="1" fill="#111"/><circle cx="21" cy="22" r="1" fill="#111"/>
  <circle cx="40" cy="16" r="1" fill="#111"/><circle cx="43" cy="19" r="1" fill="#111"/><circle cx="37" cy="19" r="1" fill="#111"/><circle cx="40" cy="22" r="1" fill="#111"/>
</svg>`;
const SVG_ICON_ER = `<svg viewBox="0 0 64 64" width="60" height="60" fill="none" stroke="#111" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 10v44h42"/><rect x="18" y="34" width="7" height="14"/><rect x="30" y="26" width="7" height="22"/><rect x="42" y="16" width="7" height="32"/>
  <path d="M18 26l14-14h-7m7 0v7"/>
</svg>`;
const SVG_WAVES = `<svg viewBox="0 0 260 220" fill="none" xmlns="http://www.w3.org/2000/svg">${Array.from({ length: 11 }, (_, i) => `<path d="M${-20 + i * 12} 220 C ${40 + i * 10} ${140 - i * 6}, ${120 + i * 8} ${180 - i * 8}, ${260} ${60 + i * 12}" stroke="#db0175" stroke-opacity="0.28" stroke-width="1.2"/>`).join('')}</svg>`;

export function renderProposalHtml(proposal, summary, { rootDir, uploadsDir }) {
  const logoPink = fileToDataUri(path.join(rootDir, 'public', 'infy-logo.png'));
  const logoWhite = fileToDataUri(path.join(rootDir, 'public', 'infy-logo-white.png'));
  const logoYellow = fileToDataUri(path.join(rootDir, 'public', 'infy-logo-yellow.png'));
  const brandLogo = resolveImageSrc(proposal.brand_logo_url, rootDir, uploadsDir);

  // Fiyat özet satırları (benzersiz influencer sayısı + teslimat adetleri)
  const delivParts = [];
  if (summary.counts.reels) delivParts.push(`${summary.counts.reels} Reels`);
  if (summary.counts.story) delivParts.push(`${summary.counts.story} Story`);
  if (summary.counts.post) delivParts.push(`${summary.counts.post} Post`);
  if (summary.counts.tiktok) delivParts.push(`${summary.counts.tiktok} TikTok`);
  if (summary.counts.youtube) delivParts.push(`${summary.counts.youtube} YouTube`);
  if (summary.counts.collab) delivParts.push(`${summary.counts.collab} Collab`);
  if (summary.counts.etkinlik) delivParts.push(`${summary.counts.etkinlik} Etkinlik`);
  const delivLine = delivParts.length ? `${delivParts.join(', ')} paylaşımı` : 'İçerik kapsamı';

  const priceDisplay = summary.vat_mode === 'included'
    ? `${fmtCurrencyAmount(summary.gross_total, summary.currency)} (KDV Dahil)`
    : `${fmtCurrencyAmount(summary.net_total, summary.currency)} + KDV`;

  const validStr = fmtDateTr(proposal.valid_until) || 'Belirtilmedi';
  const vatBullet = summary.vat_mode === 'included'
    ? `Fiyata <b>%${summary.vat_pct} KDV dahildir.</b>`
    : `Fiyata <b>KDV dahil değildir!</b> KDV oranı %${summary.vat_pct}’dir.`;
  const feeBullet = summary.service_fee_pct > 0
    ? (summary.service_fee_included
      ? `Sunulan fiyat bilgisi içerisinde <b>%${summary.service_fee_pct} hizmet bedeli dahildir.</b>`
      : `Sunulan fiyat üzerine <b>+%${summary.service_fee_pct} ajans hizmet bedeli</b> ayrıca eklenmiştir.`)
    : null;
  const paymentLines = String(proposal.payment_terms || DEFAULT_TERMS.payment_terms).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const customBullets = Array.isArray(proposal.terms_bullets) && proposal.terms_bullets.length ? proposal.terms_bullets : null;
  const termsHtml = customBullets
    ? customBullets.map((b) => `<li>${esc(b)}</li>`).join('')
    : [
        `<li>Fiyat teklifi <b>${esc(validStr)}</b> tarihine kadar geçerlidir.</li>`,
        `<li>${vatBullet}</li>`,
        `<li>${esc(DEFAULT_TERMS.change_clause)}</li>`,
        ...(feeBullet ? [`<li>${feeBullet}</li>`] : []),
        ...paymentLines.map((l) => `<li>${esc(l)}</li>`),
        `<li>${esc(DEFAULT_TERMS.usage_clause)}</li>`,
        `<li>${esc(DEFAULT_TERMS.reporting_clause)}</li>`,
      ].join('');

  const profileSlides = summary.profiles.map((p) => {
    const photo = resolveImageSrc(p.photo_url, rootDir, uploadsDir);
    const initials = (p.name || '?').split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
    const folStr = fmtCompact(p.followers) || 'Belirtilmedi';
    const viewsStr = fmtCompact(p.avg_views) || 'Belirtilmedi';
    const erStr = p.er != null ? `${Number(p.er).toFixed(2)}%` : 'Belirtilmedi';
    const genderPie = renderPieSvg(
      p.gender ? [
        { label: 'Kadın', value: p.gender.female, color: '#5f5f5f' },
        { label: 'Erkek', value: p.gender.male, color: '#b4b4b4' },
      ] : [],
      { size: 350, r: 122 }
    );
    const agePie = renderPieSvg(
      p.age ? [
        { label: '-18', value: p.age.u18, color: '#616161' },
        { label: '18-24', value: p.age['18_24'], color: '#b6b6b6' },
        { label: '25-34', value: p.age['25_34'], color: '#8a8a8a' },
        { label: '35-44', value: p.age['35_44'], color: '#1f1f1f' },
        { label: '45+', value: p.age['45p'], color: '#dfdfdf' },
      ] : [],
      { size: 350, r: 122 }
    );
    const handleText = p.handle || p.name;
    const catText = p.category ? (p.category.toLowerCase().includes('içerik') ? p.category : `${p.category} İçerik Üreticisi`) : 'İçerik Üreticisi';
    return `<section class="slide slide-profile" data-slide="profile" data-influencer-id="${p.id}">
      <div class="wave-bl">${SVG_WAVES}</div>
      <div class="wave-br">${SVG_WAVES}</div>
      <div class="prof-top-left"><b>Influencer</b><br>Kimlikleri</div>
      <div class="prof-bar">
        <span class="prof-handle">${p.profile_url ? `<a href="${esc(p.profile_url)}" target="_blank">${esc(handleText)}</a>` : esc(handleText)}</span>
        <span class="prof-cat">▶ ${esc(catText)}</span>
      </div>
      <div class="prof-photo-wrap">
        ${photo ? `<img src="${photo}" alt="${esc(p.name)}">` : `<div class="prof-photo-empty">${esc(initials)}</div>`}
      </div>
      <div class="prof-metrics">
        <div class="metric">${SVG_ICON_PEOPLE}<div class="m-val">${esc(folStr)}</div><div class="m-lbl">Takipçi</div></div>
        <div class="metric">${SVG_ICON_CAMERA}<div class="m-val">${esc(viewsStr)}</div><div class="m-lbl">Ortalama Total İzlenme</div></div>
        <div class="metric">${SVG_ICON_ER}<div class="m-val">${esc(erStr)}</div><div class="m-lbl">Etkileşim Oranı</div></div>
      </div>
      <div class="prof-charts">
        <div class="chart-box" data-chart="gender">${genderPie}</div>
        <div class="chart-box" data-chart="age">${agePie}</div>
      </div>
      <div class="foot-url">www.infy.com.tr</div>
      <img class="foot-logo" src="${logoYellow}" alt="Infy">
    </section>`;
  }).join('\n');

  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8">
<title>${esc(proposal.brand_name)} — ${esc(proposal.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&family=Paytone+One&display=swap" rel="stylesheet">
<style>
@page { size: 1440px 810px; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #1e1820; font-family: 'Arimo', Helvetica, Arial, sans-serif; color: #111; }
.deck { display: flex; flex-direction: column; align-items: center; gap: 22px; padding: 24px 0; }
.slide { width: 1440px; height: 810px; position: relative; overflow: hidden; background: #fff; box-shadow: 0 12px 36px rgba(0,0,0,.35); page-break-after: always; break-after: page; flex-shrink: 0; }
.slide:last-child { page-break-after: auto; break-after: auto; }
@media print {
  html, body { background: #fff; }
  .deck { padding: 0; gap: 0; display: block; }
  .slide { box-shadow: none; margin: 0; }
}

/* SLIDE 1: COVER */
.slide-cover {
  background:
    radial-gradient(ellipse at 22% 18%, rgba(255,255,255,.9) 0%, rgba(232,232,232,.5) 48%, transparent 72%),
    radial-gradient(ellipse at 78% 72%, rgba(255,255,255,.85) 0%, rgba(220,220,220,.55) 45%, transparent 75%),
    linear-gradient(125deg, #ededed 0%, #f8f8f8 28%, #e4e4e4 55%, #f5f5f5 78%, #e9e9e9 100%);
}
.cover-sun { position: absolute; top: -64px; right: -56px; width: 230px; height: 230px; }
.cover-star { position: absolute; top: -22px; left: -18px; width: 92px; height: 92px; }
.cover-squiggle { position: absolute; bottom: -25px; left: -20px; width: 210px; height: 250px; }
.cover-center { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 42px; padding: 0 120px 60px; }
.cover-brand-logo { width: 400px; height: 320px; object-fit: contain; display: block; flex: none; }
.cover-brand-fallback { width: 220px; height: 220px; border-radius: 36px; border: 6px solid #111; display: flex; align-items: center; justify-content: center; font-family: 'Paytone One', sans-serif; font-size: 56px; color: #111; background: rgba(255,255,255,.6); }
.cover-text { max-width: 560px; }
.cover-title { font-size: 58px; font-weight: 700; line-height: 1.08; letter-spacing: -1.2px; color: #0e0e0e; margin: 0 0 14px; }
.cover-sub { display: inline-block; background: #db0175; color: #fff; font-size: 52px; font-weight: 400; padding: 4px 18px 8px; line-height: 1.15; }
.cover-infy { position: absolute; bottom: 44px; left: 50%; transform: translateX(-50%); height: 68px; width: auto; }

/* DIVIDERS */
.slide-divider { background: #db0175; color: #fff; }
.div-tri { position: absolute; left: 0; bottom: 185px; width: 0; height: 0; border-top: 48px solid transparent; border-bottom: 48px solid transparent; border-left: 72px solid #fff; }
.div-title { position: absolute; left: 96px; bottom: 108px; font-family: 'Paytone One', 'Arimo', sans-serif; font-size: 98px; line-height: 1.16; margin: 0; font-weight: 400; }

/* PROFILE SLIDE */
.slide-profile { background: #fff; }
.wave-bl { position: absolute; left: -12px; bottom: -16px; width: 280px; height: 240px; pointer-events: none; }
.wave-br { position: absolute; right: -12px; bottom: -16px; width: 260px; height: 220px; transform: scaleX(-1); pointer-events: none; }
.prof-top-left { position: absolute; top: 44px; left: 64px; font-size: 26px; line-height: 1.18; color: #111; }
.prof-top-left b { font-weight: 700; }
.prof-bar { position: absolute; top: 96px; left: 386px; right: 112px; height: 56px; background: #db0175; border: 1.5px solid #111; display: flex; align-items: center; justify-content: space-between; padding: 0 28px; color: #fff; }
.prof-handle { font-size: 26px; font-weight: 700; text-decoration: underline; }
.prof-handle a { color: #fff; text-decoration: underline; }
.prof-cat { font-size: 22px; font-weight: 400; }
.prof-photo-wrap { position: absolute; left: 38px; top: 204px; width: 396px; height: 396px; border-radius: 50%; border: 7px solid #111; overflow: hidden; background: #f2f2f2; display: flex; align-items: center; justify-content: center; }
.prof-photo-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
.prof-photo-empty { font-family: 'Paytone One', sans-serif; font-size: 88px; color: #db0175; background: #fde8f3; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
.prof-metrics { position: absolute; top: 184px; left: 468px; right: 112px; display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; gap: 16px; }
.metric { display: flex; flex-direction: column; align-items: center; }
.m-val { font-size: 27px; font-weight: 700; margin-top: 8px; color: #111; }
.m-lbl { font-size: 20px; color: #1e1e1e; margin-top: 2px; }
.prof-charts { position: absolute; top: 374px; left: 492px; right: 94px; display: flex; align-items: center; justify-content: space-around; gap: 20px; }
.chart-box { display: flex; align-items: center; justify-content: center; }
.foot-url { position: absolute; left: 16px; bottom: 14px; font-size: 21px; color: #db0175; text-decoration: underline; }
.foot-logo { position: absolute; right: 18px; bottom: 16px; height: 58px; width: auto; }

/* PRICE SUMMARY SLIDE */
.slide-price { background: #f7f7f7; }
.price-star-sm { position: absolute; top: 18px; left: 26px; width: 66px; height: 66px; }
.price-star-lg { position: absolute; top: -60px; right: 90px; width: 720px; height: 720px; }
.price-badge { position: absolute; top: 122px; left: 74px; background: #db0175; color: #fff; font-size: 46px; font-weight: 700; padding: 6px 14px; letter-spacing: -.5px; }
.price-card { position: absolute; top: 238px; left: 82px; width: 766px; min-height: 382px; background: #fff; border: 2px solid #111; border-radius: 16px; padding: 64px 48px; display: flex; flex-direction: column; justify-content: center; z-index: 2; }
.price-line { font-size: 36px; line-height: 1.32; color: #111; margin: 0; }
.price-total { font-size: 40px; font-weight: 700; line-height: 1.3; color: #000; margin: 8px 0 0; }

/* TERMS SLIDE */
.slide-terms { background: #f7f7f7; }
.terms-star-lg { position: absolute; top: 72px; left: -115px; width: 690px; height: 690px; }
.terms-badge { position: absolute; top: 72px; left: 588px; background: #db0175; color: #fff; font-size: 46px; font-weight: 700; padding: 6px 14px; letter-spacing: -.5px; }
.terms-card { position: absolute; top: 174px; left: 582px; right: 82px; background: #fff; border: 2px solid #111; border-radius: 16px; padding: 28px 34px 28px 46px; z-index: 2; }
.terms-card ul { margin: 0; padding: 0; font-size: 21px; line-height: 1.46; color: #111; }
.terms-card li { margin-bottom: 6px; }

/* CLOSING SLIDE */
.slide-close { background: #db0175; color: #fff; }
.close-logo { position: absolute; top: 82px; right: 78px; height: 112px; width: auto; }
.close-title { position: absolute; left: 82px; bottom: 204px; font-family: 'Paytone One', 'Arimo', sans-serif; font-size: 98px; margin: 0; font-weight: 400; }
.close-contact { position: absolute; left: 82px; bottom: 102px; font-size: 21px; line-height: 2.1; color: #fff; font-family: 'Arimo', Georgia, serif; }
</style></head><body><div class="deck">
  <!-- 1. KAPAK -->
  <section class="slide slide-cover" data-slide="cover">
    <svg class="cover-star" viewBox="0 0 100 100"><g stroke="#f3c614" stroke-width="5" stroke-linecap="round">${Array.from({ length: 8 }, (_, i) => `<line x1="50" y1="50" x2="${(50 + 42 * Math.cos(i * Math.PI / 4)).toFixed(1)}" y2="${(50 + 42 * Math.sin(i * Math.PI / 4)).toFixed(1)}"/>`).join('')}</g></svg>
    <svg class="cover-sun" viewBox="0 0 200 200"><polygon fill="#f3c614" points="${Array.from({ length: 24 }, (_, i) => { const r = i % 2 === 0 ? 96 : 64; const a = i * Math.PI / 12; return `${(100 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`; }).join(' ')}"/></svg>
    <svg class="cover-squiggle" viewBox="0 0 200 240" fill="none"><path d="M10 10 C 80 40, 120 75, 108 145 C 102 185, 118 215, 155 235" stroke="#f3c614" stroke-width="26" stroke-linecap="round"/></svg>
    <div class="cover-center">
      ${brandLogo ? `<img class="cover-brand-logo" src="${brandLogo}" alt="${esc(proposal.brand_name)}">` : `<div class="cover-brand-fallback">${esc((proposal.brand_name || 'M').slice(0, 2).toUpperCase())}</div>`}
      <div class="cover-text">
        <h1 class="cover-title">${esc(proposal.title)}</h1>
        <div class="cover-sub">${esc(proposal.subtitle || 'Sunum Dosyası')}</div>
      </div>
    </div>
    <img class="cover-infy" src="${logoPink}" alt="Infy">
  </section>

  <!-- 2. BÖLÜM AYRACI 1 -->
  <section class="slide slide-divider" data-slide="divider-profiles">
    <div class="div-tri"></div>
    <h2 class="div-title">Influencer<br>Kimlikleri</h2>
  </section>

  <!-- 3..(2+N). INFLUENCER PROFİLLERİ -->
  ${profileSlides}

  <!-- (3+N). BÖLÜM AYRACI 2 -->
  <section class="slide slide-divider" data-slide="divider-pricing">
    <div class="div-tri"></div>
    <h2 class="div-title">Proje<br>Fiyatlandırması</h2>
  </section>

  <!-- (4+N). FİYAT ÖZETİ -->
  <section class="slide slide-price" data-slide="pricing">
    <div class="price-star-sm">${SVG_ASTERISK}</div>
    <div class="price-star-lg">${SVG_ASTERISK}</div>
    <div class="price-badge">FİYAT TEKLİFİ</div>
    <div class="price-card">
      <p class="price-line">Toplam ${summary.unique_influencers} Influencer,</p>
      <p class="price-line">${esc(delivLine)}</p>
      <p class="price-total">${esc(priceDisplay)}</p>
    </div>
    <img class="foot-logo" src="${logoYellow}" alt="Infy">
  </section>

  <!-- (5+N). TEKLİF KOŞULLARI -->
  <section class="slide slide-terms" data-slide="terms">
    <div class="terms-star-lg">${SVG_ASTERISK}</div>
    <div class="terms-badge">FİYAT TEKLİFİ BİLGİLENDİRME!</div>
    <div class="terms-card"><ul>${termsHtml}</ul></div>
    <div class="foot-url">www.infy.com.tr</div>
    <img class="foot-logo" src="${logoYellow}" alt="Infy">
  </section>

  <!-- (6+N). KAPANIŞ -->
  <section class="slide slide-close" data-slide="closing">
    <img class="close-logo" src="${logoWhite}" alt="Infy">
    <h2 class="close-title">Teşekkürler!</h2>
    <div class="close-contact">
      esref@infy.com.tr<br>
      Zühtüpaşa Mah. Şefikbey Sok. Archerson Köşkü No:3&nbsp;&nbsp;Kadıköy / İstanbul
    </div>
  </section>
</div>
<script>
function fitDeck(){const d=document.querySelector('.deck');if(!d)return;if(matchMedia('print').matches){d.style.zoom='';return;}d.style.zoom=String(Math.min(1,(window.innerWidth-32)/1440));}
addEventListener('resize',fitDeck);addEventListener('beforeprint',()=>{const d=document.querySelector('.deck');if(d)d.style.zoom='';});addEventListener('afterprint',fitDeck);fitDeck();
</script>
</body></html>`;
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  // Playwright headless shell fallback on macOS
  const pwRoot = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  if (fs.existsSync(pwRoot)) {
    for (const dir of fs.readdirSync(pwRoot)) {
      if (!dir.startsWith('chromium')) continue;
      for (const rel of ['chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac/headless_shell', 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/headless_shell']) {
        const p = path.join(pwRoot, dir, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return null;
}

// PDF güvenliği: Chromium yerel dosyalara ve iç ağa erişemez. Görseller önceden data: olarak gömülür,
// yalnızca panelin public/ ve uploads/ klasörlerinden ya da herkese açık https adreslerinden alınır.
const PDF_DIRS = { publicDir: null, uploadsDir: null };
export function configurePdf({ publicDir, uploadsDir }) { PDF_DIRS.publicDir = publicDir; PDF_DIRS.uploadsDir = uploadsDir; }
async function inlineImages(html) {
  const srcs = [...new Set([...html.matchAll(/\ssrc="([^"]+)"/g)].map((m) => m[1]))];
  const map = new Map();
  for (const raw of srcs) {
    const s = raw.replace(/&amp;/g, '&');
    if (s.startsWith('data:image/')) continue;
    let out = '';
    try {
      let f = null;
      if (s.startsWith('file://')) f = decodeURIComponent(new URL(s).pathname);
      else if (s.startsWith('/uploads/') && PDF_DIRS.uploadsDir) f = path.join(PDF_DIRS.uploadsDir, path.basename(s));
      else if (/^\/[\w.-]+$/.test(s) && PDF_DIRS.publicDir) f = path.join(PDF_DIRS.publicDir, path.basename(s));
      if (f) {
        const real = fs.realpathSync(f);
        const okDir = [PDF_DIRS.publicDir, PDF_DIRS.uploadsDir].filter(Boolean).some((d) => real.startsWith(fs.realpathSync(d) + path.sep));
        if (okDir && /\.(png|jpe?g|webp|svg)$/i.test(real)) out = fileToDataUri(real);
      } else if (s.startsWith('https://')) {
        const { buf, type } = await safeFetchImage(s, { maxBytes: 8 * 1024 * 1024, timeoutMs: 10_000 });
        out = `data:${type};base64,${buf.toString('base64')}`;
      }
    } catch { out = ''; }
    map.set(raw, out);
  }
  return html.replace(/\ssrc="([^"]+)"/g, (m, raw) => (map.has(raw) ? ` src="${map.get(raw)}"` : m));
}
// Logoyu Canva'daki logo çerçevesinin oranına (varsayılan 1000×650 ≈ 491×319) şeffaf boşlukla ortalar; kare/geniş logo kırpılmaz.
// Chromium yoksa ya da hata olursa null döner (çağıran ham görseli kullanır).
export async function padLogoPng(buf, type, { w = 1000, h = 650 } = {}) {
  const bin = findChromeBinary(); if (!bin || !buf?.length) return null;
  const mime = /svg/i.test(type || '') ? 'image/svg+xml' : /png/i.test(type || '') ? 'image/png' : /webp/i.test(type || '') ? 'image/webp' : 'image/jpeg';
  const html = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${CSP_PDF}"><style>html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}body{display:flex;align-items:center;justify-content:center}img{max-width:94%;max-height:94%;object-fit:contain}</style></head><body><img src="data:${mime};base64,${buf.toString('base64')}"></body></html>`;
  const id = crypto.randomBytes(8).toString('hex');
  const htmlFile = path.join(os.tmpdir(), `infy-logo-${id}.html`), png = path.join(os.tmpdir(), `infy-logo-${id}.png`);
  fs.writeFileSync(htmlFile, html, 'utf8');
  try {
    await execFileAsync(bin, ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-extensions', '--disable-background-networking', '--no-first-run', '--hide-scrollbars',
      '--default-background-color=00000000', `--window-size=${w},${h}`, `--screenshot=${png}`, `file://${htmlFile}`], { timeout: 20_000 });
    const out = fs.readFileSync(png);
    return out.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? out : null;
  } catch { return null; } finally { fs.rmSync(htmlFile, { force: true }); fs.rmSync(png, { force: true }); }
}
// Herhangi bir görseli (JPG/WEBP/SVG/GIF) şeffaflığı koruyarak PNG'ye çevirir: doğal boyutunda (en çok `max` px), SVG 1200 px'e büyütülür.
// Chromium sayfada canvas'a çizer, sonucu DOM'a yazar (--dump-dom). Chromium yoksa ya da çizilemezse null.
export async function imageToPng(buf, type, { max = 1600 } = {}) {
  const bin = findChromeBinary(); if (!bin || !buf?.length) return null;
  const mime = /svg/i.test(type || '') ? 'image/svg+xml' : /png/i.test(type || '') ? 'image/png' : /webp/i.test(type || '') ? 'image/webp' : /gif/i.test(type || '') ? 'image/gif' : 'image/jpeg';
  const svg = mime === 'image/svg+xml';
  const html = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'"></head><body><pre id="o"></pre><script>
const i=new Image();i.onload=()=>{let w=i.naturalWidth||1200,h=i.naturalHeight||720;let s=${svg ? '1200/Math.max(w,h)' : `Math.min(1,${max}/Math.max(w,h))`};const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));c.getContext('2d').drawImage(i,0,0,c.width,c.height);document.getElementById('o').textContent=c.toDataURL('image/png');};
i.onerror=()=>{document.getElementById('o').textContent='HATA'};i.src='data:${mime};base64,${buf.toString('base64')}';</script></body></html>`;
  const id = crypto.randomBytes(8).toString('hex'); const htmlFile = path.join(os.tmpdir(), `infy-png-${id}.html`);
  fs.writeFileSync(htmlFile, html, 'utf8');
  try {
    const { stdout } = await execFileAsync(bin, ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-extensions', '--disable-background-networking', '--no-first-run',
      '--virtual-time-budget=8000', '--dump-dom', `file://${htmlFile}`], { timeout: 25_000, maxBuffer: 80 * 1024 * 1024 });
    const m = /data:image\/png;base64,([A-Za-z0-9+/=]+)/.exec(String(stdout)); if (!m) return null;
    const out = Buffer.from(m[1], 'base64');
    return out.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? out : null;
  } catch { return null; } finally { fs.rmSync(htmlFile, { force: true }); }
}
export async function renderHtmlToPdf(html) {
  html = await inlineImages(String(html));
  const csp = `<meta http-equiv="Content-Security-Policy" content="${CSP_PDF}">`;
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + csp) : csp + html;
  const bin = findChromeBinary();
  if (!bin) throw new Error('PDF üretimi için Chrome/Chromium bulunamadı (CHROME_PATH ayarlayın)');
  const id = crypto.randomBytes(8).toString('hex');
  const htmlFile = path.join(os.tmpdir(), `infy-prop-${id}.html`);
  const pdfFile = path.join(os.tmpdir(), `infy-prop-${id}.pdf`);
  fs.writeFileSync(htmlFile, html, 'utf8');
  try {
    await execFileAsync(bin, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-extensions',
      '--disable-background-networking',
      '--no-first-run',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfFile}`,
      `file://${htmlFile}`,
    ], { timeout: 30_000 });
    return fs.readFileSync(pdfFile);
  } finally {
    fs.rmSync(htmlFile, { force: true });
    fs.rmSync(pdfFile, { force: true });
  }
}
