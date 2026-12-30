import zlib from 'node:zlib';
// Kabul senaryosu testi: node test/acceptance.mjs  (sunucuyu geçici veritabanıyla kendisi başlatır)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import crypto from 'node:crypto';
import { addMonths } from '../lib/features.js';
import { callClaude, sanitizeSchema, toClaudeMessages } from '../lib/ai.js';
import { assertPublicHttps, sniffImage, cleanLink } from '../lib/security.js';
import { payBreakdown, methodFromTaxStatus, extraCost } from '../lib/payment_methods.js';
import { costOf, isInvoiceAsk, AGENTS } from '../lib/agents.js';
import { parseLedgerWorkbook, money as ledMoney, xDate } from '../lib/ledger.js';
// Sahte Claude Messages API — gerçek ağa çıkılmaz
const claudeReqs = [];
const claudeMock = http.createServer((req, res) => {
  let raw = ''; req.on('data', (c) => (raw += c)); req.on('end', () => {
    const body = JSON.parse(raw || '{}'); claudeReqs.push({ headers: req.headers, body, url: req.url });
    const j = (code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
    if (req.headers['x-api-key'] === 'sk-ant-kredisiz-anahtar-0000') return j(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } });
    if (!['test-claude-key', 'sk-ant-test-panel-key-1234'].includes(req.headers['x-api-key'])) return j(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (body.model === 'kredisiz') return j(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } });
    if (body.model === 'reddet') return j(200, { model: body.model, stop_reason: 'refusal', content: [{ type: 'text', text: '' }] });
    const req2 = body.output_config?.format?.schema?.required || [];
    let text = 'Merhaba, talebiniz için teşekkürler.';
    if (body.tools?.some((t) => t.type === 'web_search_20250305')) { // web araması: ilk turda pause_turn, devamında metin
      if (body.messages.length === 1) return j(200, { model: body.model, stop_reason: 'pause_turn', usage: { input_tokens: 100, output_tokens: 10 }, content: [{ type: 'server_tool_use', id: 'srv1', name: 'web_search', input: { query: 'kafe' } }] });
      return j(200, { model: body.model, stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 200 }, content: [{ type: 'text', text: 'Kafe Moda (instagram: kafemoda), Kadıköy, yeni açıldı. Kaynak: https://ornek.com/haber' }] });
    }
    if (req2.includes('emin')) text = JSON.stringify(/çalışmak istiyorum/.test(JSON.stringify(body.messages)) ? { tur: 'influencer_basvurusu', emin: true, gerekce: 'İçerik üreticisi' } : { tur: 'marka_talebi', emin: true, gerekce: 'Marka' });
    else if (req2.includes('insan_gerekli')) text = JSON.stringify({ tur: 'marka_talebi', ozet: 'Fiyat soruyor', cevap: 'Merhaba, ilginiz için teşekkürler! Hangi tarihlerde ve kaç influencerla düşünüyorsunuz?', insan_gerekli: false, gerekce: 'Marka talebi' });
    else if (req2.includes('mail_konu')) text = JSON.stringify({ dm: 'Merhaba! Kadıköy’deki kahvenize bayıldık; Infy olarak kafelere influencer kampanyası kuruyoruz. Kısa bir görüşme ayarlayalım mı?', mail_konu: 'Kafe İstanbul için kış kampanyası', mail_metin: 'Merhaba,\nKafe İstanbul için bir fikrimiz var...\nİyi çalışmalar, Eşref / Infy', neden: 'Specialty kahve, iş birliği yapıyor', fikir: 'Kış menüsü lansmanı' });
    else if (req2.includes('paylasimlar')) text = JSON.stringify({ paylasimlar: [{ tarih: '2027-01-05', tur: 'ipucu', baslik: 'Influencer seçerken 3 hata', metin: 'İlk satır…', dayanak: 'genel', not: '' }, { tarih: '2027-01-08', tur: 'vaka', baslik: 'Ali Kahve vakası', metin: 'Vaka…', dayanak: 'rapor', not: 'Paylaşmadan önce markanın iznini al' }] });
    else if (req2.includes('adaylar')) text = JSON.stringify({ adaylar: [{ ad: 'Kafe Moda', instagram: 'kafemoda', web: 'https://kafemoda.com', eposta: '', sehir: 'İstanbul', sektor: 'Kafe', neden: 'Yeni açıldı', kaynak: 'https://ornek.com/haber' }] });
    else if (req2.includes('anlasilan')) text = JSON.stringify({ anlasilan: 'Roastory için strateji', yanit: 'Aras’a verdim.', gorevler: [{ ajan: 'aras', baslik: 'Strateji', talimat: 'Strateji kur' }, { ajan: 'ceo', baslik: 'x', talimat: 'x' }], fatura: { istek: false, marka: '' } });
    else if (req2.includes('oz_degerlendirme')) text = JSON.stringify({ ozet: 'Kış serisi öneriyorum.', yanit: 'Strateji:\n- Kış menüsü', bulgular: ['Son kampanya 60 gün önce'], oneriler: ['Mikro influencer'], taslaklar: [{ tur: 'mail', baslik: 'Yeni sezon önerisi', alici: 'Marka', icerik: 'Merhaba, öneri…' }], yapilacaklar: [{ baslik: 'Ön görüşme ayarla', son_tarih: '2027-01-05' }], sorular: [{ soru: 'Teklif neden reddedildi?', teklif_id: 0 }], hedefler: [{ baslik: 'Ocak hedefi', deger: '150.000 TL' }], baglantilar: [], eksik_bilgi: [], oz_degerlendirme: { guclu: 'Veriyi kullandım', eksik: 'Rakip verisi yok' } });
    else if (req2.includes('ajan_notlari')) text = JSON.stringify({ genel: 'Tutarlı.', strateji: '- Kış serisi', tutarsizliklar: [], hatalar: [], sonraki_adimlar: ['Mail gönder'], ajan_notlari: [{ ajan: 'aras', puan: 70, not: 'Bütçe eksik', gelisim: 'Hedefe bütçe aralığı ekle.' }] });
    else if (req2.includes('summary')) text = JSON.stringify({ requested_contents: ['5 Instagram Reels', '3 Story'], budget: 'Belirtilmedi', deadline: 'Belirtilmedi', ad_usage_rights: '6 ay Meta', questions_for_brand: ['Bütçe aralığınız nedir?'], summary: 'Yeni sezon kampanyası.' });
    else if (req2.includes('oncelikler')) text = JSON.stringify({ baslik: 'Günaydın, bugün 3 iş öne çıkıyor', oncelikler: [{ is: 'Geciken içerikleri takip et', neden: 'Teslim tarihi geçti' }], notlar: ['Raporlarda kaydetme verisi eksik'] });
    else if (req2.includes('cevap')) text = JSON.stringify({ cevap: 'En çok izlenen üretici Ali Kahve.\n- 2 video\n- 105.000 izlenme', baglantilar: [{ tur: 'influencer', id: 1, ad: 'Ali Kahve' }] });
    else if (req2.includes('genel_tema')) text = JSON.stringify({ genel_tema: 'Kış menüsü', fikirler: [{ uretici: 'Ali Kahve', icerik_turu: 'Reels', baslik: 'İlk yudum', kanca: 'Bu kahveyi denemeden kış bitmez', akis: ['Kapı', 'Sipariş', 'İlk yudum', 'Tepki'], cekim_listesi: ['Vitrin', 'Bar', 'Fincan yakın plan'], cta: 'Kaydet ve git', hashtagler: ['#kahve'] }] });
    else if (req2.includes('konu')) text = JSON.stringify({ konu: 'Haftalık özet', metin: 'Merhaba,\nBu hafta 4 video yayınlandı.\nInfy Ekibi' });
    else if (req2.includes('sorular')) text = JSON.stringify({ ozet: 'Ciro güçlü, tahsilat izlenmeli.', one_cikanlar: ['Yeni müşteri kazanıldı'], riskler: ['Vadesi geçmiş alacak'], oneriler: [{ baslik: 'Tahsilat araması', detay: 'Bu hafta gecikmiş müşteriyi arayın.' }], sorular: ['Genel giderler nedir?'] });
    else if (req2.includes('ozet')) text = JSON.stringify({ ozet: 'Kampanya izlenmede marka ortalamasının üstünde.', one_cikanlar: ['En çok izlenen üretici öne çıktı'], influencerlar: [{ ad: 'Test', degerlendirme: 'İyi', oneri: 'tekrar çalışılmalı' }], riskler: ['Kaydetme verisi eksik'], sonraki_adimlar: ['Ekran görüntülerini iste'] });
    else if (req2.includes('genel')) text = JSON.stringify({ genel: 'Üreticilerin çoğu istikrarlı.', influencerlar: [{ ad: 'Test', etiket: 'öne çıkan', yorum: 'Yüksek izlenme' }], firsatlar: ['Tekrar çalış'], uyarilar: ['Az veri'] });
    else if (req2.includes('saves')) text = JSON.stringify({ views: 52000, likes: null, comments: null, saves: 640, shares: 310, notes: 'Insights ekranı okundu' });
    else if (req2.includes('izlenme')) text = JSON.stringify({ izlenme: 1200, 'erişim': null, 'beğeni': 80, yorum: 5, kaydetme: null, 'gönderme': null, 'tıklama': null, 'dönüşüm': null, notes: 'okundu' });
    else if (body.output_config) text = '{}';
    j(200, { id: 'msg_test', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 } });
  });
});
await new Promise((r) => claudeMock.listen(3997, r));
// Sahte Canva Connect API — gerçek ağa çıkılmaz
const CV = { challenge: null, access: new Set(), refresh: new Set(), seq: 0, autofills: [], assetUploads: 0, jobs: {} };
const canvaMock = http.createServer((req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
    const raw = Buffer.concat(chunks); const u = new URL(req.url, 'http://x'); const pth = u.pathname;
    const j = (code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
    if (pth === '/files/sunum.pdf') { res.writeHead(200, { 'Content-Type': 'application/pdf' }); return res.end('%PDF-1.4 canva test'); }
    if (pth === '/rest/v1/oauth/token') {
      if (req.headers.authorization !== 'Basic ' + Buffer.from('test-canva-id:test-canva-secret').toString('base64')) return j(401, { error: 'invalid_client' });
      if (req.headers['content-type'] !== 'application/x-www-form-urlencoded') return j(400, { error: 'invalid_request' });
      const f = new URLSearchParams(raw.toString());
      const issue = () => { const a = 'acc' + ++CV.seq, r = 'ref' + CV.seq; CV.access.add(a); CV.refresh.add(r); return j(200, { access_token: a, refresh_token: r, token_type: 'Bearer', expires_in: 14400 }); };
      if (f.get('grant_type') === 'authorization_code') {
        const ok = f.get('code') === 'good-code' && crypto.createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') === CV.challenge;
        return ok ? issue() : j(400, { error: 'invalid_grant' });
      }
      if (f.get('grant_type') === 'refresh_token') { const r = f.get('refresh_token'); if (!CV.refresh.has(r)) return j(400, { error: 'invalid_grant' }); CV.refresh.delete(r); return issue(); }
      return j(400, { error: 'unsupported_grant_type' });
    }
    const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!CV.access.has(tok)) return j(401, { code: 'invalid_access_token', message: 'Access token is invalid' });
    if (pth === '/rest/v1/users/me/profile') return j(200, { profile: { display_name: 'Infy Ajans' } });
    if (pth === '/rest/v1/brand-templates') return j(200, { items: [{ id: 'BT1', title: 'Infy Teklif Sunumu', thumbnail: { url: 'https://example.com/t.png', width: 160, height: 90 } }, { id: 'BT2', title: 'Infy Çekim Planı' }] });
    if (pth === '/rest/v1/brand-templates/BT2/dataset') return j(200, { dataset: { Marka: { type: 'text' }, logo: { type: 'image' }, donem: { type: 'text' }, cekim1_kullanici: { type: 'text' }, cekim1_takipci: { type: 'text' }, cekim1_tarih: { type: 'text' }, cekim1_saat: { type: 'text' }, cekim1_mekan: { type: 'text' }, cekim1_foto: { type: 'image' }, 'Cekim 2 Kullanıcı adı': { type: 'text' }, tarih2: { type: 'text' }, tarih3: { type: 'text' }, fiyat1: { type: 'text' } } });
    if (pth === '/rest/v1/brand-templates/BT3/dataset') return j(200, { dataset: { marka: { type: 'text' }, logo: { type: 'image' }, kosullar: { type: 'text' }, inf1_hesap: { type: 'text' }, inf1_fiyat_kisa: { type: 'text' }, inf1_foto: { type: 'image' }, inf2_hesap: { type: 'text' }, inf2_fiyat_kisa: { type: 'text' } } });
    if (pth === '/rest/v1/brand-templates/BT1/dataset') return j(200, { dataset: { marka: { type: 'text' }, Kampanya: { type: 'text' }, toplam: { type: 'text' }, inf1_ad: { type: 'text' }, inf1_takipçi: { type: 'text' }, inf1_fiyat: { type: 'text' }, inf1_foto: { type: 'image' }, inf2_ad: { type: 'text' }, inf2_foto: { type: 'image' }, logo: { type: 'image' }, grafik: { type: 'chart' }, kapsam_ozet: { type: 'text' }, toplam_metin: { type: 'text' }, kosullar: { type: 'text' }, inf1_izlenme: { type: 'text' }, inf1_takipci_kisa: { type: 'text' }, inf1_etiket: { type: 'text' } } });
    if (pth === '/rest/v1/asset-uploads' && req.method === 'POST') {
      const meta = JSON.parse(req.headers['asset-upload-metadata'] || '{}');
      if (req.headers['content-type'] !== 'application/octet-stream' || !meta.name_base64 || !raw.length) return j(400, { code: 'bad_request' });
      CV.assetUploads++; const id = 'AU' + CV.assetUploads; CV.jobs[id] = { id, status: 'success', asset: { id: 'AS' + CV.assetUploads, type: 'image' } };
      return j(200, { job: { id, status: 'in_progress' } });
    }
    let m;
    if ((m = /^\/rest\/v1\/asset-uploads\/(.+)$/.exec(pth))) return j(200, { job: CV.jobs[m[1]] });
    if (pth === '/rest/v1/imports' && req.method === 'POST') { CV.imports = (CV.imports || 0) + 1; CV.importMeta = JSON.parse(req.headers['import-metadata'] || '{}'); CV.importPdf = raw.subarray(0, 5).toString(); return j(200, { job: { id: 'imp1', status: 'in_progress' } }); }
    if (pth === '/rest/v1/imports/imp1') return j(200, { job: { id: 'imp1', status: 'success', result: { designs: [{ id: 'DIMP1', title: 'Plan', urls: { edit_url: 'https://www.canva.com/d/imp1/edit', view_url: 'https://www.canva.com/d/imp1/view' } }] } } });
    if (pth === '/rest/v1/autofills' && req.method === 'POST') {
      const body = JSON.parse(raw.toString()); CV.autofills.push(body); const n = CV.autofills.length;
      CV.jobs['AF' + n] = { id: 'AF' + n, status: 'success', result: { type: 'create_design', design: { id: 'D' + n, title: body.title, urls: { edit_url: `https://www.canva.com/design/D${n}/edit`, view_url: `https://www.canva.com/design/D${n}/view` } } } };
      return j(200, { job: { id: 'AF' + n, status: 'in_progress' } });
    }
    if ((m = /^\/rest\/v1\/autofills\/(.+)$/.exec(pth))) return j(200, { job: CV.jobs[m[1]] });
    if (pth === '/rest/v1/exports' && req.method === 'POST') { const b = JSON.parse(raw.toString()); CV.jobs.EX1 = { id: 'EX1', status: 'success', urls: ['http://localhost:3996/files/sunum.pdf'] }; CV.lastExport = b; return j(200, { job: { id: 'EX1', status: 'in_progress' } }); }
    if ((m = /^\/rest\/v1\/exports\/(.+)$/.exec(pth))) return j(200, { job: CV.jobs[m[1]] });
    j(404, { code: 'not_found' });
  });
});
await new Promise((r) => canvaMock.listen(3996, r));
// Sahte Meta Marketing API (insights) — gerçek ağa çıkılmaz
const META_TOKEN = 'test-meta-token';
const IGDATA = {}; const IGCALLS = []; let MCLAST = null; const IGSENT = []; const IGCONV = []; let IGMID = 0;
// Sahte Instagram üretici pazar yeri (Creator Marketplace) + Facebook OAuth
let MCCOUNT = 0;
const MC_CREATORS = {
  metatest: { id: 'c1', username: 'metatest', category: 'Yemek', country: 'TR', is_account_verified: true, onboarded_status: 'onboarded', badges: ['strong_hooks'], past_brand_partnership_partners: { data: [{ username: 'markax' }] },
    email: 'is@metatest.com', is_creator_following_brand: true, gender: 'female', age_bucket: '25-34',
    recent_media: { data: [{ media_type: 'VIDEO', product_type: 'REELS', views: 10000, likes: 500, comments: 20, shares: 80, caption: 'Yeni kafe denedik', thumbnail_url: 'https://cdn.example.com/t1.jpg', creation_time: '2026-12-10T10:00:00+0000', permalink: 'https://www.instagram.com/reel/abc/' }, { media_type: 'VIDEO', product_type: 'REELS', insights: { data: [{ name: 'views', total_value: { value: 20000 } }, { name: 'comments', total_value: { value: 9 } }] } }, { media_type: 'IMAGE', likes: 100 }] },
    branded_content_media: { data: [{ media_type: 'VIDEO', product_type: 'REELS', views: 30000, likes: 900, comments: 40, shares: 60, tagged_brand: 'markax', permalink: 'https://www.instagram.com/reel/brd/' }] },
    past_partnership_ads_media: { data: [{ media_type: 'VIDEO', product_type: 'REELS', tagged_brand: { username: 'markay' }, permalink: 'https://www.instagram.com/reel/ads/' }] } },
  yenifenomen: { id: 'c2', username: 'yenifenomen', category: 'Kahve', country: 'TR' },
  sahtehesap: { id: 'c9', username: 'mocked_username_1', country: 'IN', badges: ['Mocked Badge'] },
};
const bd = (rows) => ({ breakdowns: [{ dimension_keys: ['x'], results: rows.map(([k, v]) => ({ dimension_values: [k], value: v })) }] });
function mcInsights(h, f) {
  if (h !== 'metatest') return [];
  if (f.includes('total_followers')) return [{ name: 'total_followers', period: 'overall', total_value: { value: 154000 } }];
  if (f.includes('reels_interaction_rate')) return [{ name: 'reels_interaction_rate', total_value: { value: 0.042 } }, { name: 'reels_hook_rate', total_value: { value: 0.31 } }];
  const b = /breakdown\((\w+)\)/.exec(f)?.[1];
  if (/period\(day\)/.test(f)) return ['total_views', 'creator_reach', 'account_interactions', 'creator_engaged_accounts'].map((name, n) => ({ name, period: 'day', values: [1, 2, 3].map((d) => ({ value: (n + 1) * 1000 * d, end_time: `2026-12-1${d}T08:00:00+0000` })) }));
  if (/time_range\(this_week\)/.test(f) && !b) return [{ name: 'total_views', total_value: { value: 210000 } }, { name: 'creator_reach', total_value: { value: 70000 } }, { name: 'account_interactions', total_value: { value: 9000 } }, { name: 'creator_engaged_accounts', total_value: { value: 6000 } }];
  const mt = /metrics\((\w+)\)/.exec(f)?.[1];
  if (b === 'media_type') return [{ name: mt, total_value: { value: 1000, breakdowns: { dimension_key: 'media_type', results: [{ dimension_value: 'reel_count', value: 800 }, { dimension_value: 'story_count', value: 150 }, { dimension_value: 'post_count', value: 50 }] } } }];
  if (b === 'follow_type') return [{ name: mt, total_value: { value: 1000, ...bd([['FOLLOWER', 300], ['NON_FOLLOWER', 700]]) } }];
  // Gerçek Meta biçimi: breakdowns tek nesne, dimension_value + percentage, Türkçe etiketler (yaş/şehir eski biçimde kalır: ikisi de okunmalı)
  if (b === 'gender') return [{ name: 'creator_engaged_accounts', total_value: { value: 1050, breakdowns: { dimension_key: 'gender', results: [{ dimension_value: 'Kadın', percentage: 62 }, { dimension_value: 'Erkek', percentage: 38 }] } } }];
  if (b === 'age') return [{ name: 'creator_engaged_accounts', total_value: { value: 1000, ...bd([['18-24', 300], ['25-34', 500], ['35-44', 150], ['45-54', 50]]) } }];
  if (b === 'top_countries') return [{ name: 'creator_engaged_accounts', total_value: { value: 1000, breakdowns: { dimension_key: 'top_countries', results: [{ dimension_value: 'Türkiye', percentage: 88 }, { dimension_value: 'Almanya', percentage: 4 }] } } }];
  if (b === 'top_cities') return [{ name: 'creator_engaged_accounts', total_value: { value: 530, ...bd([['Istanbul, Istanbul Province', 410], ['Ankara, Ankara Province', 120]]) } }];
  return [{ name: 'total_views', total_value: { value: 900000 } }, { name: 'creator_reach', total_value: { value: 300000 } }, { name: 'account_interactions', total_value: { value: 40000 } }, { name: 'creator_engaged_accounts', total_value: { value: 25000 } }];
}
// Cloudflare Access sahte anahtarları (JWKS)
const CFKEY = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }); const CFJWK = { ...CFKEY.publicKey.export({ format: 'jwk' }), kid: 'cfk1', alg: 'RS256', use: 'sig' };
const cfJwt = (claims, key = CFKEY.privateKey, kid = 'cfk1') => { const e = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); const h = e({ alg: 'RS256', kid, typ: 'JWT' }), p = e(claims); return h + '.' + p + '.' + crypto.sign('RSA-SHA256', Buffer.from(h + '.' + p), key).toString('base64url'); };
const metaMock = http.createServer((req, res) => {
  if (req.url === '/cdn-cgi/access/certs') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ keys: [CFJWK] })); }
  const j = (code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  const mu = new URL(req.url, 'http://x'); const sp = mu.searchParams; const bearer = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (mu.pathname === '/v26.0/oauth/access_token') {
    if (sp.get('client_secret') !== 'test-meta-secret') return j(400, { error: { message: 'bad secret', code: 1 } });
    if (sp.get('code') === 'good') return j(200, { access_token: 'short-tok', token_type: 'bearer' });
    if (sp.get('grant_type') === 'fb_exchange_token' && sp.get('fb_exchange_token') === 'short-tok') return j(200, { access_token: 'long-user-tok', expires_in: 5184000 });
    return j(400, { error: { message: 'Invalid verification code', code: 100 } });
  }
  if (bearer === 'long-user-tok') {
    if (/^\/v26\.0\/1234567890\/insights$/.test(mu.pathname)) return j(200, { data: [{ campaign_name: 'Anadolu Sofrası Reklam', spend: '1500.50', impressions: '200000', reach: '90000', clicks: '2500', account_currency: 'TRY', date_start: '2026-11-01', date_stop: '2026-11-20' }] });
    if (mu.pathname === '/v26.0/me') return j(200, { id: 'u1', name: 'Eşref Test' });
    if (mu.pathname === '/v26.0/me/permissions') return j(200, { data: ['instagram_creator_marketplace_discovery', 'instagram_basic', 'pages_show_list', 'pages_manage_metadata', 'business_management', 'instagram_manage_insights', 'pages_read_engagement', 'instagram_creator_marketplace_messaging'].map((permission) => ({ permission, status: 'granted' })) });
    if (mu.pathname === '/v26.0/me/accounts') return j(200, { data: [{ id: 'p0', name: 'Kişisel', access_token: 'x-tok' }, { id: 'p1', name: 'Infy', access_token: 'page-tok', instagram_business_account: { id: '17841499999', username: 'infyagency' } }] });
  }
  if (mu.pathname === '/v26.0/17841499999/creator_marketplace_creators') {
    MCCOUNT++;
    if (bearer !== 'page-tok') return j(401, { error: { message: 'Invalid OAuth access token', code: 190 } });
    if (!sp.get('appsecret_proof')) return j(400, { error: { message: 'appsecret_proof gerekli', code: 100 } });
    const f = sp.get('fields') || ''; const h = sp.get('username');
    if (h === 'yasak') return j(403, { error: { message: 'Permissions error', code: 10 } });
    if (h === 'gorunmez' || h === 'markax') return j(400, { error: { message: 'User not visible', code: 100 } });
    if (h && f === 'messaging_id') return j(200, { data: h === 'cmyok' ? [] : [{ messaging_id: 'MSG_' + h }] });
    if (h) {
      if (f.startsWith('insights.')) return j(200, { data: [{ id: MC_CREATORS[h]?.id, insights: { data: mcInsights(h, f) } }] });
      return j(200, { data: MC_CREATORS[h] ? [MC_CREATORS[h]] : [] });
    }
    MCLAST = sp;
    const withF = (c, n) => ({ ...c, recent_media: undefined, ...(f.includes('insights') ? { insights: { data: [{ name: 'total_followers', total_value: { value: n } }] } } : {}) });
    return j(200, { data: [withF(MC_CREATORS.yenifenomen, 52000), withF(MC_CREATORS.metatest, 154000)], paging: { cursors: { after: 'AF' }, next: 'http://next' } });
  }
  // Business Discovery, Facebook ile bağlanan sayfanın anahtarıyla (META_ACCESS_TOKEN yokken yedek yol)
  // Instagram mesajlaşma (Messenger Platform) + yorumlar
  if (bearer === 'page-tok' && mu.pathname === '/v26.0/p1/conversations' && sp.get('folder') === 'partnership') return j(200, { data: [{ id: 'pconv1', updated_time: new Date().toISOString(), participants: { data: [{ username: 'infyagency', id: '17841499999' }, { username: 'sayfaile', id: 'MSG_sayfaile' }] } }] });
  if (bearer === 'page-tok' && mu.pathname === '/v26.0/pconv1/messages') return j(200, { data: [{ id: 'pm2', created_time: '2026-12-30T10:05:00+0000', from: { username: 'sayfaile', id: 'MSG_sayfaile' }, message: 'Merhaba, fiyatımı iletiyorum' }, { id: 'pm1', created_time: '2026-12-30T10:00:00+0000', from: { username: 'infyagency', id: '17841499999' }, message: 'Merhaba, kampanya için yazıyoruz.' }] });
  if (bearer === 'page-tok' && mu.pathname === '/v26.0/p1/conversations') {
    const t = (h) => new Date(Date.now() - h * 36e5).toISOString();
    return j(200, { data: [
      { id: 'conv1', updated_time: t(1), participants: { data: [{ username: 'infyagency', id: '17841499999' }, { username: 'kafeistanbul', id: 'IGSID1' }] }, messages: { data: [{ id: 'm2', message: 'Fiyat alabilir miyim?', from: { username: 'kafeistanbul', id: 'IGSID1' }, created_time: t(1) }, { id: 'm1', message: 'Merhaba', from: { username: 'kafeistanbul', id: 'IGSID1' }, created_time: t(2) }] } },
      { id: 'conv2', updated_time: t(200), participants: { data: [{ username: 'infyagency', id: '17841499999' }, { username: 'eskikisi', id: 'IGSID2' }] }, messages: { data: [{ id: 'm3', message: 'Selam', from: { username: 'eskikisi', id: 'IGSID2' }, created_time: t(200) }] } },
      { id: 'conv3', updated_time: t(40), participants: { data: [{ username: 'infyagency', id: '17841499999' }, { username: 'dunkukisi', id: 'IGSID3' }] }, messages: { data: [{ id: 'm4', message: 'Dün yazmıştım', from: { username: 'dunkukisi', id: 'IGSID3' }, created_time: t(40) }] } },
      ...IGCONV.map((c) => ({ ...c, messages: { data: c.msgs } })),
    ] });
  }
  if (bearer === 'page-tok' && mu.pathname === '/v26.0/p1/messages' && req.method === 'POST') {
    let raw = ''; req.on('data', (c) => (raw += c)); req.on('end', () => { const b = JSON.parse(raw || '{}'); IGSENT.push(b); j(200, { recipient_id: b.recipient?.id || null, message_id: 'mid.out' + (++IGMID) }); }); return;
  }
  if (bearer === 'page-tok' && mu.pathname === '/v26.0/17841499999/media') return j(200, { data: [{ id: 'md1', caption: 'Yeni menü', permalink: 'https://www.instagram.com/p/MD1/', timestamp: new Date().toISOString() }] });
  if (bearer === 'page-tok' && mu.pathname === '/v26.0/md1/comments') return j(200, { data: [{ id: 'cm1', text: 'Fiyat bilgisi alabilir miyiz?', username: 'markay', timestamp: new Date().toISOString() }, { id: 'cm2', text: 'Harika 😍', username: 'fan1', timestamp: new Date().toISOString() }] });
  if (mu.pathname === '/v26.0/17841499999' && /business_discovery/.test(sp.get('fields') || '')) {
    if (bearer !== 'page-tok') return j(401, { error: { message: 'Invalid OAuth access token', code: 190 } });
    const h = /username\(([^)]+)\)/.exec(sp.get('fields'))?.[1]; IGCALLS.push({ handle: h, via: 'page' }); const acc = IGDATA[h];
    if (!acc) return j(400, { error: { message: 'Invalid user id', code: 110 } });
    return j(200, { business_discovery: { username: h, name: acc.name || null, followers_count: acc.followers, ...(acc.bio ? { biography: acc.bio, media_count: acc.media.length } : {}), ...(/media\.limit/.test(sp.get('fields')) && acc.bio ? { media: { data: acc.media } } : {}) }, id: '17841499999' });
  }
  if (req.headers.authorization !== 'Bearer ' + META_TOKEN) return j(401, { error: { message: 'Invalid OAuth access token', code: 190 } });
  // Instagram Business Discovery (herkese açık Reels verisi); 2'şerli sayfalama
  const bdq = new URL(req.url, 'http://x');
  if (bdq.pathname === '/v26.0/17841400000000000') {
    const f = bdq.searchParams.get('fields') || ''; const h = /username\(([^)]+)\)/.exec(f)?.[1]; const after = /media\.after\(([^)]+)\)/.exec(f)?.[1];
    IGCALLS.push({ handle: h, after: after || null });
    const acc = IGDATA[h]; if (!acc) return j(400, { error: { message: 'Invalid user id', code: 110 } });
    const start = after ? +after : 0; const page = acc.media.slice(start, start + 2); const more = start + 2 < acc.media.length;
    return j(200, { business_discovery: { username: h, name: acc.name || null, followers_count: acc.followers, media: { data: page, paging: more ? { cursors: { after: String(start + 2) }, next: 'http://next' } : { cursors: { after: String(start + 2) } } } }, id: '17841400000000000' });
  }
  const m = /^\/v\d+\.\d+\/(\d+)\/insights/.exec(req.url);
  if (m?.[1] === '1234567890') return j(200, { data: [{ campaign_name: 'Anadolu Sofrası Reklam', spend: '1500.50', impressions: '200000', reach: '90000', clicks: '2500', account_currency: 'TRY', date_start: '2026-11-01', date_stop: '2026-11-20' }] });
  return j(400, { error: { message: 'Unsupported get request', code: 100 } });
});
await new Promise((r) => metaMock.listen(3998, r));
fs.rmSync('/tmp/backups', { recursive: true, force: true });
const DB = '/tmp/infy-test.db'; for (const s of ['', '-wal', '-shm']) fs.rmSync(DB + s, { force: true });
const PORT = 3999, B = `http://localhost:${PORT}/api`;
const start = () => new Promise((ok) => { const p = spawn('node', ['server.js'], { env: { ...process.env, PORT, DB_FILE: DB, PARASUT_ENV: 'staging', PARASUT_CLIENT_ID: 'test-pid', PARASUT_CLIENT_SECRET: 'test-psec', META_ACCESS_TOKEN: META_TOKEN, META_GRAPH_BASE: 'http://localhost:3998', META_IG_USER_ID: '17841400000000000', META_APP_ID: 'test-meta-app', META_APP_SECRET: 'test-meta-secret', AI_PROVIDER: 'none', CANVA_CLIENT_ID: 'test-canva-id', CANVA_CLIENT_SECRET: 'test-canva-secret', CANVA_API_BASE: 'http://localhost:3996/rest', CANVA_AUTH_URL: 'http://localhost:3996/authorize', APP_URL: '' }, stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p); }); });
let srv = await start();
const bail = (e) => { console.error('\n✘ TEST BAŞARISIZ:', e?.stack || e, e?.cause); try { srv.kill(); metaMock.close(); claudeMock.close(); canvaMock.close(); } catch {} process.exit(1); };
process.on('uncaughtException', bail); process.on('unhandledRejection', bail);
const jar = {};
const call = async (who, path, body, method) => {
  const r = await fetch(B + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', cookie: jar[who] || '' }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
  const txt = await r.text(); let d; try { d = JSON.parse(txt); } catch { d = txt; } return { s: r.status, d };
};
const ok = (m) => console.log('✔', m);
for (const [w, e] of [['own', 'sahip'], ['pm', 'pm'], ['fin', 'finans']]) await call(w, '/login', { email: e + '@infy.local', password: 'infy2026' });
// 0. Varsayılan şifreyle giriş: şifre değiştirilmeden panel kullanılamaz
assert.equal((await call('own', '/brands')).s, 403);
assert.equal((await call('own', '/brands')).d.must_change_pw, true);
assert.equal((await call('own', '/me')).d.user.must_change_pw, true);
assert.equal((await call('own', '/me/password', { current: 'infy2026', new: 'kisa1' })).s, 400);
assert.equal((await call('own', '/me/password', { current: 'yanlis', new: 'GucluSifre2026' })).s, 400);
for (const w of ['own', 'pm', 'fin']) assert.equal((await call(w, '/me/password', { current: 'infy2026', new: 'GucluSifre2026' })).s, 200);
assert.equal((await call('own', '/brands')).s, 200);
ok('Varsayılan şifre: değiştirilene kadar panel kilitli, zayıf/yanlış şifre reddedildi, değişim sonrası erişim açıldı');

// 1. Marka
const brand = (await call('own', '/brands', { name: 'Anadolu Sofrası', sector: 'Gastronomi', est_budget: 200000, currency: 'TRY' })).d.id;
const other = (await call('own', '/brands', { name: 'Başka Marka', sector: 'Kozmetik' })).d.id;
ok('Marka oluşturuldu');
// 2. CSV içe aktarım (eşleştirme + önizleme + mükerrer)
const csv = fs.readFileSync('public/ornek-influencer.csv');
const parsed = (await call('own', '/import/parse', { filename: 'x.csv', data: csv.toString('base64') })).d;
const map = parsed.guess; assert.equal(parsed.headers[map.handle], 'Kullanıcı adı');
const pv = (await call('own', '/import/preview', { rows: parsed.rows, map })).d;
assert.equal(pv.filter((x) => x.action === 'birleştir').length, 1);
let res = (await call('own', '/import/commit', { rows: parsed.rows, map })).d; assert.equal(res.yeni, 4);
res = (await call('own', '/import/commit', { rows: parsed.rows, map })).d; assert.equal(res.yeni, 0); assert.equal(res.mükerrer, 5);
let infs = (await call('own', '/influencers')).d;
const ayse = infs.find((i) => i.name === 'Ayşe Fırın'); assert.equal(ayse.accounts.length, 2);
assert.equal(infs.find((i) => i.name === 'Kemal Izgara').accounts[0].followers, null);
ok('CSV aktarıldı: 4 yeni kart, aynı kişinin 2 hesabı tek kartta, tekrar aktarımda 5 mükerrer atlandı, bilinmeyen takipçi boş');
const extra = (await call('own', '/influencers', { name: 'Okan Şef', handle: 'okansef', followers: 300000, city: 'İstanbul', categories: 'yemek' })).d.id;
// 3. Filtre (Türkçe arama)
const f = (await call('own', '/influencers?q=' + encodeURIComponent('FIRIN'))).d; assert.equal(f.length, 1);
ok('Türkçe büyük/küçük harf duyarsız arama çalışıyor');
infs = (await call('own', '/influencers')).d; const five = infs.slice(0, 5).map((i) => i.id); assert.equal(five.length, 5);
// 4. Kısa liste + teklif
const sl = (await call('own', '/shortlists', { brand_id: brand, influencer_ids: five })).d.id;
const qid = (await call('own', '/quotes', { shortlist_id: sl, item_types: ['reels'] })).d.id;
let q = (await call('own', '/quotes/' + qid)).d;
// 5 üretici: satış 40.000 / alış 24.000 ; ilk üretici: 1 Reels + 2 Story (story satırı 0 TL ek; toplam korunur)
const lines = five.map((iid, k) => ({ influencer_id: iid, item_type: 'reels', qty: 1, unit_price: k === 0 ? 30000 : 40000, unit_cost: k === 0 ? 18000 : 24000 }));
lines.push({ influencer_id: five[0], item_type: 'story', qty: 2, unit_price: 5000, unit_cost: 3000 });
await call('own', '/quotes/' + qid, { ...q, service_fee_pct: 0, discount: 0, vat_pct: 20, lines }, 'PUT');
q = (await call('own', '/quotes/' + qid)).d;
assert.equal(q.totals.net, 200000); assert.equal(q.totals.cost, 120000); assert.equal(q.totals.total, 240000);
ok('Teklif: KDV hariç 200.000 TL, influencer maliyeti 120.000 TL, KDV dahil 240.000 TL');
const pmq = (await call('pm', '/quotes/' + qid)).d; assert.ok(!('unit_cost' in pmq.lines[0]) && !('cost' in pmq.totals));
ok('Proje yöneticisi alış fiyatını göremiyor (sunucu tarafında çıkarılıyor)');
// Yeni fiyat eski teklifi değiştirmez
await call('own', `/influencers/${five[1]}/prices`, { item_type: 'reels', buy_price: 99999, sell_price: 199999 });
assert.equal((await call('own', '/quotes/' + qid)).d.totals.net, 200000); ok('Yeni fiyat eski teklifi değiştirmedi');
{ // Profilde satış fiyatı zorunlu değil (toplu bütçede satış teklifte dağıtılır): yalnız alışla fiyat eklenebilir; ikisi de boşsa 400; alış göremeyen rol satışsız ekleyemez
  assert.equal((await call('own', `/influencers/${five[1]}/prices`, { item_type: 'story', buy_price: 4000, sell_price: '' })).s, 200);
  assert.equal((await call('own', `/influencers/${five[1]}/prices`, { item_type: 'story', buy_price: '', sell_price: '' })).s, 400);
  assert.equal((await call('pm', `/influencers/${five[1]}/prices`, { item_type: 'story', buy_price: 4000 })).s, 400);
  assert.equal((await call('own', `/influencers/${five[1]}/prices`, { item_type: 'story', sell_price: -5 })).s, 400);
  const pr = (await call('own', '/influencers/' + five[1])).d.prices.filter((x) => x.item_type === 'story');
  assert.equal(pr[0].buy_price, 4000); assert.equal(pr[0].sell_price, null); }
ok('Profilde fiyat eklerken satış fiyatı isteğe bağlı (yalnız alış girilebilir)');
// Müşteri çıktısı
const html = (await call('own', `/quotes/${qid}/export`)).d;
assert.ok(!html.includes('24.000') && !html.includes('120.000') && !/alış|marj|iç not/i.test(html)); assert.ok(html.includes('200.000'));
ok('Müşteri teklif çıktısında alış fiyatı, maliyet ve marj yok');
// 5. Onay + dönüştürme
assert.equal((await call('fin', `/quotes/${qid}/approve`, {})).s, 403);
const apr = await call('own', `/quotes/${qid}/approve`, {}); assert.equal(apr.s, 200);
assert.ok(apr.d.campaign_created && apr.d.campaign_id, 'onayda kampanya açılmalı'); assert.ok(apr.d.payables.created >= 1, 'onayda influencer ödemeleri oluşmalı');
assert.equal((await call('own', `/quotes/${qid}/approve`, {})).s, 409);
q = (await call('own', '/quotes/' + qid)).d; assert.ok(q.approved_at); assert.equal(q.version, 1);
const camp = apr.d.campaign_id;
assert.equal((await call('own', `/quotes/${qid}/convert`, {})).s, 409);
// Onaylı teklifin kampanyası varken onay geri alınamaz
assert.equal((await call('own', `/quotes/${qid}/status`, { status: 'bekliyor' })).s, 409);
{ const pl = (await call('own', '/payables')).d; const rows = pl.rows || pl; assert.ok(rows.some((r) => r.campaign_id === camp && r.source === 'teklif' && r.status === 'bekliyor'), 'ödeme listede bekliyor olmalı'); }
ok('Onaylanan teklif kampanyayı açtı ve influencer maliyetleri Influencer ödemelerine düştü; aynı onaydan ikinci kampanya ve kampanyalı onayın geri alınması engellendi');
// Onaylanan teklifteki influencerlarla taslak çekim planı (tarihsiz çekimler) ve taslak rapor (boş satırlar)
{ assert.ok(apr.d.shoot_plan?.created && apr.d.shoot_plan.n === 5, 'onayda taslak çekim planı açılmalı');
  const sp = (await call('own', '/shoot-plans/' + apr.d.shoot_plan.id)).d;
  assert.equal(sp.plan.quote_id, qid); assert.equal(sp.plan.campaign_id, camp); assert.equal(sp.rows.length, 5);
  assert.ok(sp.rows.every((r) => !r.date && !r.start_time && r.status === 'planlandi'), 'çekim tarihleri boş olmalı');
  assert.deepEqual(new Set(sp.rows.map((r) => r.influencer_id)), new Set(five));
  assert.ok(apr.d.report?.created && apr.d.report.n >= 1, 'onayda taslak rapor açılmalı');
  const rp = (await call('own', '/reports/' + apr.d.report.id)).d;
  assert.equal(rp.status, 'taslak'); assert.equal(rp.campaign?.id, camp);
  assert.ok(rp.posts.length === apr.d.report.n && rp.posts.every((x) => !x.shortcode && x.views == null && x.likes == null && five.includes(x.influencer_id)), 'rapor satırları boş olmalı');
  const qv = (await call('own', '/quotes/' + qid)).d; assert.equal(qv.shoot_plan.id, apr.d.shoot_plan.id); assert.equal(qv.shoot_plan.undated, 5); assert.equal(qv.report.id, apr.d.report.id);
  // Tarih sonradan girilir (düzenlenebilir taslak)
  assert.equal((await call('own', '/shoots/' + sp.rows[0].id, { date: '2027-01-12', start_time: '11:00' }, 'PUT')).s, 200);
  assert.equal((await call('own', '/shoot-plans/' + sp.plan.id)).d.rows.filter((r) => r.date).length, 1);
  assert.equal((await call('own', '/shoots/' + sp.rows[0].id, { date: '', start_time: '' }, 'PUT')).s, 200);
  // “Tümünü kaydet”: değişen satırlar tek istekte; bir satır hatalıysa hiçbiri kaydedilmez
  const bad = await call('own', '/shoots/batch', { items: [{ id: sp.rows[1].id, date: '2027-01-13', start_time: '10:00', end_time: '12:00' }, { id: sp.rows[2].id, date: '13.01.2027' }] });
  assert.equal(bad.s, 400); assert.match(bad.d.error, /2\. satır/); assert.equal((await call('own', '/shoot-plans/' + sp.plan.id)).d.rows.filter((r) => r.date).length, 0, 'hatalı toplu kayıtta hiçbiri kaydedilmez');
  const okb = await call('own', '/shoots/batch', { items: [{ id: sp.rows[1].id, date: '2027-01-13', start_time: '10:00', end_time: '12:00', status: 'onaylandi' }, { id: sp.rows[2].id, date: '2027-01-14', start_time: '14:00' }] });
  assert.equal(okb.s, 200, JSON.stringify(okb.d)); assert.equal(okb.d.saved, 2);
  { const R = (await call('own', '/shoot-plans/' + sp.plan.id)).d.rows; const r1 = R.find((r) => r.id === sp.rows[1].id); assert.equal(r1.date, '2027-01-13'); assert.equal(r1.end_time, '12:00'); assert.equal(r1.status, 'onaylandi'); assert.equal(R.find((r) => r.id === sp.rows[2].id).start_time, '14:00'); }
  assert.equal((await call('fin', '/shoots/batch', { items: [{ id: sp.rows[1].id, date: '' }] })).s, 403);
  assert.equal((await call('own', '/shoots/batch', { items: [{ id: sp.rows[1].id, date: '', start_time: '', end_time: '', status: 'planlandi' }, { id: sp.rows[2].id, date: '', start_time: '' }] })).s, 200); }
ok('Onaylanan teklifteki influencerlarla taslak çekim planı (tarihler boş) ve taslak rapor (veriler boş) oluştu; sonradan düzenlenebiliyor');
// 6. Teslimatlar: 1 Reels + 2 Story ayrı kayıt
let c = (await call('own', '/campaigns/' + camp)).d;
const firstDel = c.deliverables.filter((d) => d.influencer_id === five[0]);
assert.equal(firstDel.filter((d) => d.type === 'reels').length, 1); assert.equal(firstDel.filter((d) => d.type === 'story').length, 2);
assert.equal(new Set(firstDel.map((d) => d.id)).size, 3);
await call('own', '/deliverables/' + firstDel[1].id, { status: 'marka_onayi', file_url: 'https://ornek/story1.mp4' }, 'PUT');
ok('Bir üretici için 1 Reels + 2 Story ayrı ayrı takip ediliyor');
const task = (await call('own', `/campaigns/${camp}/tasks`, { title: 'Reels taslağını iste', assignee_id: 3, due_date: '2026-11-24', deliverable_id: firstDel[0].id })).d.id; assert.ok(task);
ok('Görev atandı');
// 7. Finans
await call('fin', '/finance', { campaign_id: camp, kind: 'cost', category: 'Prodüksiyon', amount: 20000, currency: 'TRY' });
c = (await call('fin', '/campaigns/' + camp)).d;
assert.equal(c.finance.gross_profit, 60000); assert.equal(c.finance.gross_margin, 30);
ok('Beklenen brüt kâr 60.000 TL, brüt marj %30');
await call('fin', '/finance', { campaign_id: camp, kind: 'invoice', category: 'Satış', amount: 200000, due_date: '2026-11-01' });
await call('fin', '/finance', { campaign_id: camp, kind: 'collection', category: 'Tahsilat', amount: 50000 });
c = (await call('fin', '/campaigns/' + camp)).d;
assert.equal(c.finance.collected, 50000); assert.equal(c.finance.gross_profit, 60000); assert.equal(c.finance.gross_margin, 30);
ok('50.000 TL tahsilat sonrası tahsil edilen güncellendi, brüt kâr 60.000 TL kaldı');
assert.equal((await call('pm', '/finance', { campaign_id: camp, kind: 'cost', amount: 1 })).s, 403); ok('PM finans kaydı ekleyemiyor');
assert.equal((await call('fin', '/finance', { campaign_id: camp, kind: 'cost', amount: 100, currency: 'EUR' })).s, 400); ok('Farklı para biriminde kur zorunlu');
const late = (await call('fin', '/assistant', { question: 'Hangi marka ödemeyi geciktirdi?' })).d; assert.ok(late.answer.includes('Anadolu Sofrası') && late.basis.length);
ok('Finans asistanı gecikmiş ödemeyi dayanak kayıtla yanıtladı');
// 8. Müşteri bağlantısı
const share = (await call('own', `/campaigns/${camp}/share`, {})).d.token;
const pr = await call('anon', '/client/' + share); const raw = JSON.stringify(pr.d);
assert.ok(!/unit_cost|buy_price|cost|Başka Marka|24000|120000/.test(raw));
assert.equal((await call('anon', '/campaigns/' + camp)).s, 401);
assert.equal((await call('anon', '/brands/' + other)).s, 401);
const othersDel = c.deliverables.find((d) => d.influencer_id !== five[0]);
assert.equal((await call('anon', `/client/${share}/deliverables/999999/decision`, { decision: 'onay', version: 1 })).s, 404);
assert.equal((await call('anon', `/client/${share}/deliverables/${firstDel[1].id}/decision`, { decision: 'onay', version: 1 })).s, 409);
assert.equal((await call('anon', `/client/${share}/deliverables/${firstDel[1].id}/decision`, { decision: 'onay', version: 2, comment: 'Harika' })).s, 200);
ok('Müşteri bağlantısında maliyet/diğer marka yok; iç API erişimi 401; eski sürüme karar reddedildi, karar kaydedildi');
// 9. Gmail entegrasyonu (OAuth URL, mükerrer görev engeli, yanıt taslakları)
const integ = (await call('own', '/integrations')).d;
assert.equal(integ.gmail.scope, 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send'); assert.equal(integ.gmail.can_send, false);
assert.ok(integ.gmail.redirect_uri.endsWith('/api/integrations/gmail/callback'));
const gconn = await call('own', '/integrations/gmail/connect', {});
if (integ.gmail.configured) { assert.equal(gconn.s, 200); assert.ok(gconn.d.url.includes('gmail.readonly') && gconn.d.url.includes('access_type=offline')); }
else assert.equal(gconn.s, 400);
assert.equal((await call('own', '/gmail/threads/thr_demo_1/task', { title: 'Marka teklif mailini yanıtla', campaign_id: camp })).s, 200);
assert.equal((await call('own', '/gmail/threads/thr_demo_1/task', { title: 'Tekrar dene', campaign_id: camp })).s, 409);
const dr = (await call('own', '/gmail/drafts', { thread_id: 'thr_demo_1', subject: 'Teklif hk.', to_email: 'ayse@marka.example', tone: 'marka', body: 'Merhaba Ayşe Hanım, güncel teklifimiz ektedir.' })).d;
assert.ok(dr.id);
assert.equal((await call('own', '/gmail/drafts')).d.length, 1);
assert.equal((await call('own', '/gmail/drafts/' + dr.id, null, 'DELETE')).s, 200);
assert.equal((await call('own', '/integrations/gmail/disconnect', {})).s, 200);
ok('Gmail: gmail.readonly kapsamı, aynı mailden çift görev engeli (409), taslak kaydı/silme ve bağlantı kesme doğrulandı');
// 9b. Yapılacaklar (yapılacak / yapılıyor / yapıldı + 7 gün sonra otomatik arşiv)
const t1 = (await call('own', '/tasks', { title: 'Brief kontrolü', status: 'yapilacak' })).d.id;
const s1 = (await call('own', `/tasks/${t1}/subitems`, { title: 'Metni oku' })).d.id;
const s2 = (await call('own', `/tasks/${t1}/subitems`, { title: 'Bütçeyi doğrula' })).d.id;
await call('own', '/subitems/' + s1, { done: true }, 'PUT');
await call('own', '/subitems/' + s2, null, 'DELETE');
await call('own', '/tasks/' + t1, { status: 'yapiliyor' }, 'PUT');
let tb = (await call('own', '/tasks?scope=team')).d;
const t1Row = tb.in_progress.find((x) => x.id === t1);
assert.ok(t1Row && t1Row.subitems.length === 1 && t1Row.subitems[0].done === 1);
await call('own', '/tasks/' + t1, { status: 'yapildi' }, 'PUT');
tb = (await call('own', '/tasks?scope=team')).d;
assert.ok(tb.done.some((x) => x.id === t1));
const eightDaysAgo = new Date(Date.now() - 8 * 864e5).toISOString();
const tOld = (await call('own', '/tasks', { title: '8 gün önce biten iş', status: 'yapildi', completed_at: eightDaysAgo })).d.id;
tb = (await call('own', '/tasks?scope=team')).d;
assert.ok(!tb.done.some((x) => x.id === tOld) && tb.archived.some((x) => x.id === tOld));
await call('own', '/tasks/' + tOld, { status: 'yapilacak', restore: true }, 'PUT');
tb = (await call('own', '/tasks?scope=team')).d;
assert.ok(tb.todo.some((x) => x.id === tOld));
await call('own', '/tasks/' + tOld, { title: 'Güncellenmiş görev', due_date: '2026-12-01' }, 'PUT');
tb = (await call('own', '/tasks?scope=team')).d;
assert.equal(tb.todo.find((x) => x.id === tOld).title, 'Güncellenmiş görev');
assert.equal((await call('own', '/tasks/' + tOld, null, 'DELETE')).s, 200);
tb = (await call('own', '/tasks?scope=team')).d;
assert.ok(!tb.todo.some((x) => x.id === tOld));
// Sürükle-bırak sırası: bölüm içinde sıra, başka bölüme taşıma durumu değiştirir, yeni madde en üstte
{
  const ra = (await call('own', '/tasks', { title: 'Sıra A', status: 'yapilacak' })).d.id;
  const rb = (await call('own', '/tasks', { title: 'Sıra B', status: 'yapilacak' })).d.id;
  const rc = (await call('own', '/tasks', { title: 'Sıra C', status: 'yapiliyor' })).d.id;
  let b = (await call('own', '/tasks?scope=team')).d;
  const todoIds = b.todo.map((x) => x.id);
  const wanted = [ra, ...todoIds.filter((x) => x !== ra && x !== rb), rb];
  assert.equal((await call('own', '/tasks/reorder', { status: 'yapilacak', ids: wanted })).s, 200);
  b = (await call('own', '/tasks?scope=team')).d;
  assert.deepEqual(b.todo.map((x) => x.id), wanted);
  // C'yi Yapılacak bölümünün 2. sırasına sürükle → durum yapilacak olur
  const moved = [wanted[0], rc, ...wanted.slice(1)];
  assert.equal((await call('own', '/tasks/reorder', { status: 'yapilacak', ids: moved })).s, 200);
  b = (await call('own', '/tasks?scope=team')).d;
  assert.deepEqual(b.todo.map((x) => x.id), moved); assert.ok(!b.in_progress.some((x) => x.id === rc));
  // Yapıldı'ya sürükleme tamamlanma zamanı yazar
  assert.equal((await call('own', '/tasks/reorder', { status: 'yapildi', ids: [rb, ...b.done.map((x) => x.id)] })).s, 200);
  b = (await call('own', '/tasks?scope=team')).d;
  assert.equal(b.done[0].id, rb); assert.ok(b.done[0].completed_at);
  const rn = (await call('own', '/tasks', { title: 'Yeni gelen', status: 'yapilacak' })).d.id;
  assert.equal((await call('own', '/tasks?scope=team')).d.todo[0].id, rn, 'yeni madde en üstte görünmeli');
  assert.equal((await call('pm', '/tasks/reorder', { status: 'kotu', ids: [ra] })).s, 400);
  assert.equal((await call('own', '/tasks/reorder', { status: 'yapilacak', ids: [999999] })).s, 404);
}
ok('Yapılacaklar: 3 bölüm, alt maddeler, düzenleme/silme, 7 gün sonra otomatik arşiv ve geri alma, sürükle-bırak sıralama ve bölüm değiştirme doğrulandı');
// 9b2. Çekim takvimi: kim/ne zaman/nerede, doğrulama, plan sunumu (fiyat yok), Canva bağlı değilken anlaşılır hata
{
  const inf0 = (await call('own', '/influencers')).d[0]; const br0 = (await call('own', '/brands')).d[0];
  assert.equal((await call('own', '/shoots', { date: '2026-13-40' })).s, 400);
  assert.equal((await call('own', '/shoots', { date: '2026-12-10', start_time: '25:00', influencer_id: inf0.id })).s, 400);
  assert.equal((await call('own', '/shoots', { date: '2026-12-10', start_time: '14:00', end_time: '13:00', influencer_id: inf0.id })).s, 400);
  assert.equal((await call('own', '/shoots', { date: '2026-12-10', maps_url: 'javascript:alert(1)', influencer_id: inf0.id })).s, 400);
  assert.equal((await call('fin', '/shoots', { date: '2026-12-10', influencer_id: inf0.id })).s, 403, 'finans rolü çekim ekleyemez');
  const s1 = (await call('own', '/shoots', { date: '2026-12-10', start_time: '16:00', end_time: '18:00', influencer_id: inf0.id, brand_id: br0.id, location: 'Maltepe Piazza', maps_url: 'https://maps.app.goo.gl/x', assignee_id: 1, notes: 'İÇ NOT gizli' })).d.id;
  const s2 = (await call('pm', '/shoots', { date: '2026-12-11', start_time: '12:30', influencer_id: inf0.id, brand_id: br0.id, location: 'Kadıköy' })).d.id;
  assert.ok(s1 && s2);
  let sl = (await call('pm', '/shoots?from=2026-12-01&to=2026-12-31&brand_id=' + br0.id)).d.rows;
  assert.deepEqual(sl.map((x) => x.id), [s1, s2]); assert.equal(sl[0].influencer, inf0.name); assert.equal(sl[0].assignee, 'Ajans Sahibi');
  assert.equal((await call('own', '/shoots/' + s2, { status: 'ertelendi', date: '2026-12-12' }, 'PUT')).s, 200);
  assert.equal((await call('own', '/shoots?from=2026-12-12&to=2026-12-12')).d.rows[0].status, 'ertelendi');
  const plan = await call('own', `/shoots/plan?brand_id=${br0.id}&from=2026-12-01&to=2026-12-31`);
  const ph = String(plan.d); assert.equal(plan.s, 200);
  assert.ok(ph.includes('ÇEKİM PLANI') && ph.includes('ÇEKİM TARİHLERİ') && ph.includes('Teşekkürler') && ph.includes('16:00–18:00'));
  assert.ok(!/İÇ NOT|unit_cost|alış/i.test(ph), 'iç not / alış sunuma girmemeli');
  assert.equal((await call('own', '/shoots/plan/canva', { brand_id: br0.id })).s, 400);
  assert.equal((await call('own', '/shoots/plan?from=2026-12-01')).s, 400, 'marka/kampanya seçilmeden plan yok');
  assert.equal((await call('own', '/shoots/' + s1, null, 'DELETE')).s, 200);
  assert.equal((await call('own', '/shoots/' + s2, null, 'DELETE')).s, 200);
  // Tarihi sonra belirlenecek çekim: tarihsiz kaydedilir, takvimde değil “undated” listesinde durur; tarih girilince yerleşir ve istenirse paylaşım açılır
  { const ub = await call('own', '/shoots/bulk', { brand_id: br0.id, location: 'Bağdat Cd.', posts: { enabled: true, offset_days: 2, content_type: 'reels' }, items: [{ influencer_id: inf0.id }, { influencer_id: inf0.id, date: '2027-02-01', start_time: '10:00' }] });
    assert.equal(ub.s, 200, JSON.stringify(ub.d)); assert.equal(ub.d.created, 2); assert.equal(ub.d.undated, 1); assert.equal(ub.d.posts, 1, 'tarihsiz satıra paylaşım açılmaz');
    const [uid, did] = ub.d.ids;
    const lst = (await call('own', '/shoots?from=2027-01-01&to=2027-12-31')).d;
    assert.deepEqual(lst.rows.map((x) => x.id), [did]); assert.ok(lst.undated.some((x) => x.id === uid && x.date === null && x.location === 'Bağdat Cd.' && x.post_count === 0));
    const one1 = await call('own', '/shoots', { influencer_id: inf0.id, start_time: '15:00', post: { offset_days: 3 } }); assert.equal(one1.s, 200); assert.equal(one1.d.post_id, null); assert.equal(one1.d.post_pending, true);
    assert.equal((await call('own', '/shoots/' + uid, { date: '2027-03-05', start_time: '11:00', end_time: '12:30', post: { offset_days: 3, content_type: 'reels' } }, 'PUT')).d.post_id > 0, true);
    const moved = (await call('own', '/shoots?from=2027-03-05&to=2027-03-05')).d; assert.equal(moved.rows[0].id, uid); assert.equal(moved.rows[0].start_time, '11:00'); assert.equal(moved.rows[0].post_count, 1);
    assert.equal((await call('own', '/posts?from=2027-03-08&to=2027-03-08')).d.rows.filter((x) => x.shoot_id === uid).length, 1, 'tarih girilince paylaşım çekim + 3 gün');
    assert.equal((await call('own', '/shoots/' + uid, { date: '2027-03-06', post: { offset_days: 3 } }, 'PUT')).d.post_id, null, 'bağlı paylaşım varken ikinci açılmaz');
    assert.equal((await call('own', '/posts?from=2027-03-09&to=2027-03-09')).d.rows.filter((x) => x.shoot_id === uid).length, 1, 'tarih değişince bağlı paylaşım kayar');
    assert.equal((await call('own', '/shoots/' + did, { date: '' }, 'PUT')).s, 200, 'tarih sonradan kaldırılabilir');
    assert.ok((await call('own', '/shoots?from=2027-01-01&to=2027-12-31')).d.undated.some((x) => x.id === did));
    assert.equal((await call('own', '/shoots/' + did, { date: '2027-02-31' }, 'PUT')).s, 400);
    for (const id of [uid, did, one1.d.id]) assert.equal((await call('own', '/shoots/' + id, null, 'DELETE')).s, 200); }
  // Toplu çekim planı: satır satır influencer + tarih + saat, ortak marka/mekan; paylaşım takvimine otomatik düşer
  { const infsAll = (await call('own', '/influencers')).d; const [ia, ib] = [infsAll[0], infsAll[1]];
    assert.equal((await call('own', '/shoots/bulk', { items: [] })).s, 400);
    const bad = await call('own', '/shoots/bulk', { brand_id: br0.id, items: [{ influencer_id: ia.id, date: '2027-01-10' }, { influencer_id: ib.id, date: '2027-01-11', start_time: '99:00' }] });
    assert.equal(bad.s, 400); assert.match(bad.d.error, /^2\. satır/);
    assert.equal((await call('own', '/shoots?from=2027-01-01&to=2027-01-31')).d.rows.length, 0, 'hatalı satırda hiçbiri kaydedilmez');
    assert.equal((await call('own', '/shoots/bulk', { brand_id: br0.id, posts: { enabled: true }, items: [{ influencer_id: ia.id, date: '2027-01-10', post_date: '2027-01-09' }] })).s, 400, 'paylaşım çekimden önce olamaz');
    assert.equal((await call('fin', '/shoots/bulk', { brand_id: br0.id, items: [{ influencer_id: ia.id, date: '2027-01-10' }] })).s, 403);
    const bk = await call('pm', '/shoots/bulk', { brand_id: br0.id, location: 'Maltepe Piazza', posts: { enabled: true, offset_days: 3, content_type: 'reels' },
      items: [{ influencer_id: ia.id, date: '2027-01-10', start_time: '14:00', end_time: '16:00' }, { influencer_id: ib.id, date: '2027-01-11', start_time: '12:30', post_date: '2027-01-20' }] });
    assert.equal(bk.s, 200, JSON.stringify(bk.d)); assert.equal(bk.d.created, 2); assert.equal(bk.d.posts, 2);
    const sh = (await call('own', '/shoots?from=2027-01-01&to=2027-01-31')).d.rows;
    assert.deepEqual(sh.map((x) => [x.influencer_id, x.date, x.start_time, x.location, x.brand_id]), [[ia.id, '2027-01-10', '14:00', 'Maltepe Piazza', br0.id], [ib.id, '2027-01-11', '12:30', 'Maltepe Piazza', br0.id]]);
    const po = (await call('own', '/posts?from=2027-01-01&to=2027-01-31')).d.rows;
    assert.deepEqual(po.map((x) => [x.influencer_id, x.date, x.brand_id, x.content_type, x.status]).sort(), [[ia.id, '2027-01-13', br0.id, 'reels', 'planlandi'], [ib.id, '2027-01-20', br0.id, 'reels', 'planlandi']].sort());
    assert.ok(po.every((x) => bk.d.ids.includes(x.shoot_id)));
    // Çekim kayınca bağlı paylaşım da kayar, iptal olunca iptal olur, silinince (paylaşılmamışsa) silinir
    { const mv = (await call('own', '/shoots/' + bk.d.ids[0], { date: '2027-01-12' }, 'PUT')).d; assert.equal(mv.posts_moved, 1);
      assert.equal((await call('own', '/posts?from=2027-01-01&to=2027-01-31')).d.rows.find((x) => x.shoot_id === bk.d.ids[0]).date, '2027-01-15');
      const cn = (await call('own', '/shoots/' + bk.d.ids[1], { status: 'iptal' }, 'PUT')).d; assert.equal(cn.posts_cancelled, 1);
      assert.equal((await call('own', '/posts?from=2027-01-01&to=2027-01-31')).d.rows.find((x) => x.shoot_id === bk.d.ids[1]).status, 'iptal');
      const dl = (await call('own', '/shoots/' + bk.d.ids[0], null, 'DELETE')).d; assert.equal(dl.posts_removed, 1);
      assert.ok(!(await call('own', '/posts?from=2027-01-01&to=2027-01-31')).d.rows.some((x) => x.influencer_id === ia.id)); }
    const off = await call('own', '/shoots/bulk', { brand_id: br0.id, posts: { enabled: false }, items: [{ influencer_id: ia.id, date: '2027-02-01' }] }); assert.equal(off.d.posts, 0);
    assert.equal((await call('own', '/posts?from=2027-02-01&to=2027-02-28')).d.rows.length, 0);
    const one1 = await call('own', '/shoots', { date: '2027-02-05', influencer_id: ib.id, brand_id: br0.id, post: { content_type: 'story' } }); assert.ok(one1.d.post_id);
    const p1 = (await call('own', '/posts?from=2027-02-01&to=2027-02-28')).d.rows; assert.equal(p1.length, 1); assert.equal(p1[0].date, '2027-02-08'); assert.equal(p1[0].content_type, 'story');
    for (const id of [...bk.d.ids, ...off.d.ids, one1.d.id]) await call('own', '/shoots/' + id, null, 'DELETE');
    for (const x of [...po, ...p1]) await call('own', '/posts/' + x.id, null, 'DELETE'); }
}
ok('Çekim takvimi: ekle/düzenle/sil, toplu çekim planı (satır satır, paylaşım takvimine otomatik), saat-tarih-bağlantı doğrulaması, rol yetkisi, filtre ve sıralama, Infy çekim planı sunumu (iç not yok), Canva bağlı değilken uyarı');
// 9b3. Çekim planları (marka bazlı liste) + markaya özel bağlantı + çekim bilgisi + teklif sunum listesi + hukuk
{
  const br0 = (await call('own', '/brands')).d[0]; const inf0 = (await call('own', '/influencers')).d[0];
  const br2 = (await call('own', '/brands', { name: 'İkinci Marka Plan' })).d.id;
  const getRaw = async (url, who) => { const r = await fetch(url, { headers: who ? { cookie: jar[who] } : {} }); return { s: r.status, h: r.headers, b: Buffer.from(await r.arrayBuffer()) }; };
  const b1 = await call('own', '/shoots/bulk', { brand_id: br0.id, plan_title: 'Aralık çekimleri', location: 'Moda Şubesi', address: 'Moda Cd. 1', maps_url: 'https://maps.app.goo.gl/abc', items: [{ influencer_id: inf0.id, date: '2027-04-02', start_time: '11:00' }, { influencer_id: inf0.id }] });
  assert.equal(b1.s, 200, JSON.stringify(b1.d)); const pid = b1.d.plan_id; assert.ok(pid);
  const b2 = await call('own', '/shoots/bulk', { brand_id: br2, items: [{ influencer_id: inf0.id, date: '2027-04-03' }] }); const pid2 = b2.d.plan_id; assert.ok(pid2 && pid2 !== pid);
  assert.equal((await call('own', '/shoots/bulk', { plan_id: pid2, brand_id: br0.id, items: [{ influencer_id: inf0.id }] })).s, 400, 'başka markanın planına çekim eklenemez');
  assert.equal((await call('own', '/shoots/bulk', { plan_id: pid, items: [{ influencer_id: inf0.id, date: '2027-04-05' }] })).d.plan_id, pid, 'mevcut plana eklenir');
  let pl = (await call('pm', '/shoot-plans?brand_id=' + br0.id)).d;
  assert.ok(pl.some((x) => x.id === pid && x.n === 3 && x.undated === 1 && x.title === 'Aralık çekimleri' && x.first_date === '2027-04-02'), JSON.stringify(pl));
  assert.ok(!pl.some((x) => x.id === pid2), 'diğer markanın planı bu markanın listesine karışmaz');
  let pd = (await call('own', '/shoot-plans/' + pid)).d; assert.equal(pd.rows.length, 3); assert.ok(pd.rows.every((r) => r.brand_id === br0.id && r.location === 'Moda Şubesi')); assert.equal(pd.rows.at(-1).date, null, 'tarihsiz çekim sonda');
  const one1 = (await call('own', '/shoots', { brand_id: br0.id, influencer_id: inf0.id, date: '2027-04-06' })).d; assert.equal(one1.plan_id, pid, 'plan verilmezse markanın son planına');
  assert.equal((await call('own', '/shoots/' + one1.id, { location: 'Özel Mekan', plan_id: pid2 }, 'PUT')).s, 400, 'çekim başka markanın planına taşınamaz');
  assert.equal((await call('own', '/shoots/' + one1.id, { location: 'Özel Mekan' }, 'PUT')).s, 200);
  const up = await call('own', '/shoot-plans/' + pid, { location: 'Yeni Şube', notes: 'İÇ PLAN NOTU', info: { brief: [{ title: 'İçerik', text: 'Date formatında içerik istiyoruz. Başlığı kendi tarzınıza göre yorumlayabilirsiniz.' }], notes: 'Teras manzarası çok beğeniliyor\nSessiz ortam', ad_months: 3, repost_months: 6 } }, 'PUT');
  assert.equal(up.s, 200, JSON.stringify(up.d)); assert.equal(up.d.shoots_updated, 3, 'planın mekanı aynı mekanlı çekimlere yayılır');
  pd = (await call('own', '/shoot-plans/' + pid)).d; assert.equal(pd.rows.find((r) => r.id === one1.id).location, 'Özel Mekan', 'çekime özel mekan korunur'); assert.equal(pd.plan.info.ad_months, 3);
  assert.equal((await call('own', '/shoot-plans/' + pid, { brand_id: br2 }, 'PUT')).s, 400, 'çekimi olan planın markası değişmez');
  assert.equal((await call('own', '/shoot-plans/' + pid, { maps_url: 'javascript:alert(1)' }, 'PUT')).s, 400);
  const prev = (await call('own', `/shoot-plans/${pid}/preview`)).d;
  assert.ok(prev.includes('Aralık çekimleri') && prev.includes('Tarih belirlenecek') && prev.includes('Yeni Şube') && prev.includes('https://maps.app.goo.gl/abc') && !prev.includes('İÇ PLAN NOTU') && !prev.includes('İkinci Marka Plan'));
  const info = (await call('own', `/shoot-plans/${pid}/info/preview`)).d;
  assert.ok(info.includes('MUTABAKAT FORMU') && info.includes('Reklam Kullanım Süresi: 3 ay') && info.includes('6 ay süreyle') && info.includes('1. İçerik') && info.includes('EK NOTLAR') && info.includes('Teras manzarası') && info.includes('href="https://maps.app.goo.gl/abc"') && info.includes('Çekim Konumu') && !info.includes('İÇ PLAN NOTU'));
  for (const path of [`/shoot-plans/${pid}/pdf`, `/shoot-plans/${pid}/info/pdf`]) { const r = await getRaw(B + path, 'own'); assert.equal(r.s, 200); assert.equal(r.b.subarray(0, 4).toString(), '%PDF'); }
  // markaya özel bağlantı
  assert.equal((await call('fin', '/shares', { kind: 'shoot_plan', ref_id: pid })).s, 403, 'finans rolü bağlantı oluşturamaz');
  assert.equal((await call('own', '/shares', { kind: 'shoot_plan', ref_id: 999999 })).s, 404);
  const sh = (await call('own', '/shares', { kind: 'shoot_plan', ref_id: pid })).d; assert.match(sh.url, /\/s\/[A-Za-z0-9_-]{32}$/);
  assert.equal((await call('pm', '/shares', { kind: 'shoot_plan', ref_id: pid })).d.token, sh.token, 'aynı belge için var olan bağlantı döner');
  const ROOT = `http://localhost:${PORT}`;
  const v = await getRaw(`${ROOT}/s/${sh.token}`); const vh = v.b.toString();
  assert.equal(v.s, 200); assert.ok(vh.includes('PDF indir') && vh.includes(`/s/${sh.token}/pdf`) && vh.includes('Aralık çekimleri') && !vh.includes('İkinci Marka Plan') && !vh.includes('İÇ PLAN NOTU'));
  assert.ok(!/script-src/.test(v.h.get('content-security-policy')) && /default-src 'none'/.test(v.h.get('content-security-policy')), 'paylaşım sayfasında betik çalışmaz');
  const vp = await getRaw(`${ROOT}/s/${sh.token}/pdf`); assert.equal(vp.s, 200); assert.equal(vp.b.subarray(0, 4).toString(), '%PDF'); assert.match(vp.h.get('content-disposition'), /attachment/);
  assert.equal((await getRaw(`${ROOT}/s/${'x'.repeat(32)}`)).s, 404); assert.equal((await getRaw(`${ROOT}/s/kisa`)).s, 404);
  assert.ok((await call('own', `/shares?kind=shoot_plan&ref_id=${pid}`)).d[0].views >= 1);
  const si = (await call('pm', '/shares', { kind: 'shoot_info', ref_id: pid })).d; const sv = (await getRaw(`${ROOT}/s/${si.token}`)).b.toString(); assert.ok(sv.includes('MUTABAKAT FORMU') && sv.includes('maps.app.goo.gl/abc'));
  assert.equal((await call('own', '/shares/' + sh.token, null, 'DELETE')).s, 200); assert.equal((await getRaw(`${ROOT}/s/${sh.token}`)).s, 404, 'iptal edilen bağlantı açılmaz');
  // geçmiş çekimler (profil sekmesi): tarihli + tarihsiz hepsi
  const hist = (await call('own', `/shoots?influencer_id=${inf0.id}&any_date=1&desc=1`)).d.rows; assert.ok(hist.some((r) => r.date === null) && hist.some((r) => r.plan_title === 'Aralık çekimleri'));
  { const cv0 = (await call('own', `/shares/canva?kind=shoot_plan&ref_id=${pid}`)).d; assert.equal(cv0.connected, false); assert.equal(cv0.designs.length, 0); assert.equal((await call('own', '/shares/canva', { kind: 'shoot_plan', ref_id: pid })).s, 400); }
  const del2 = await call('own', '/shoot-plans/' + pid2, null, 'DELETE'); assert.equal(del2.d.shoots_removed, 1);
  assert.equal((await call('own', '/shoot-plans/' + pid2)).s, 404);
  // teklif sunum listesi: üç fiyat görünümü, alış asla yok
  assert.equal((await call('own', `/quotes/${qid}/presentation`, { pres_campaign: 'Kış Menüsü', pres_location: 'Kadıköy Şube', pres_maps_url: 'https://maps.app.goo.gl/q', pres_price_mode: 'satir' }, 'PUT')).s, 200);
  assert.equal((await call('own', `/quotes/${qid}/presentation`, { pres_maps_url: 'http://x' }, 'PUT')).s, 400);
  const qd = (await call('own', '/quotes/' + qid)).d; const costs = (qd.lines || []).map((l) => l.unit_cost).filter((x) => x > 0);
  const ql = (m) => call('own', `/quotes/${qid}/list/preview${m ? '?mode=' + m : ''}`).then((r) => r.d);
  const both = await ql('satir_toplam'), rowsOnly = await ql(), totOnly = await ql('toplam');
  assert.ok(both.includes('Fiyat (KDV hariç)') && both.includes('Genel toplam') && both.includes('Kış Menüsü') && both.includes('href="https://maps.app.goo.gl/q"'));
  assert.ok(rowsOnly.includes('Fiyat (KDV hariç)') && !rowsOnly.includes('Genel toplam'), 'kayıtlı görünüm: yalnızca influencer başına');
  assert.ok(!totOnly.includes('Fiyat (KDV hariç)') && totOnly.includes('Genel toplam'));
  for (const h of [both, rowsOnly, totOnly]) assert.ok(!/unit_cost|internal_notes|alış/i.test(h));
  const fmt0 = (n) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: qd.currency || 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
  for (const c of costs) { const sells = (qd.lines || []).map((l) => l.unit_price); if (!sells.includes(c)) assert.ok(!both.includes(fmt0(c)), 'alış fiyatı sunumda yok: ' + c); }
  assert.equal((await getRaw(`${B}/quotes/${qid}/list/pdf?mode=toplam`, 'own')).b.subarray(0, 4).toString(), '%PDF');
  { const ir = (await call('own', '/users', { name: 'IR Plan', email: 'irplan@infy.local', role: 'ir' })).d; await call('irp', '/login', { email: 'irplan@infy.local', password: ir.temp_password }); await call('irp', '/me/password', { current: ir.temp_password, new: 'IrPlanSifre2026' });
    assert.equal((await call('irp', '/shares', { kind: 'quote_list', ref_id: qid })).s, 403, 'teklif yetkisi olmayan bağlantı açamaz'); assert.equal((await call('irp', '/legal/templates')).s, 200, 'influencer ilişkileri hukuk alanını görür'); }
  const qs1 = (await call('own', '/shares', { kind: 'quote_list', ref_id: qid, opts: { mode: 'toplam' } })).d; const qs2 = (await call('own', '/shares', { kind: 'quote_list', ref_id: qid, opts: { mode: 'satir_toplam' } })).d;
  assert.notEqual(qs1.token, qs2.token, 'farklı fiyat görünümü ayrı bağlantı');
  const qv = (await getRaw(`${ROOT}/s/${qs1.token}`)).b.toString(); assert.ok(qv.includes('Genel toplam') && !qv.includes('Fiyat (KDV hariç)') && !/unit_cost|alış/i.test(qv));
  // Markaya teklif linki (web sayfası): başlık, son geçerlilik, influencer istatistikleri, yaş/cinsiyet, fiyat görünümü, koşullar; alış/iç not yok
  { const qwd = (await call('own', `/quotes/${qid}/web/defaults`)).d; assert.ok(qwd.title && /^\d{4}-\d{2}-\d{2}$/.test(qwd.valid_until)); assert.equal(qwd.terms.length, 8); assert.match(qwd.terms[0], /KDV oranı %20/);
    assert.equal((await call('irp', `/quotes/${qid}/web/defaults`)).s, 403); assert.equal((await call('irp', '/shares', { kind: 'quote_web', ref_id: qid })).s, 403);
    const wl = await call('own', '/shares', { kind: 'quote_web', ref_id: qid, opts: { title: 'Kış Menüsü İş Birliği Teklifi', valid_until: '2027-01-15', mode: 'satir', terms: qwd.terms } }); assert.equal(wl.s, 200, JSON.stringify(wl.d));
    const wt = await call('own', '/shares', { kind: 'quote_web', ref_id: qid, opts: { title: 'Kış Menüsü İş Birliği Teklifi', valid_until: '2027-01-15', mode: 'toplam', terms: ['Özel koşul'] } });
    const wv = (await getRaw(`${ROOT}/s/${wl.d.token}`)).b.toString(), wv2 = (await getRaw(`${ROOT}/s/${wt.d.token}`)).b.toString();
    assert.ok(wv.includes('Kış Menüsü İş Birliği Teklifi') && wv.includes('Son geçerlilik: 15 Ocak 2027') && wv.includes('/infy-logo.png') && wv.includes('Ort. Reels izlenme') && wv.includes('Etkileşim oranı') && wv.includes('Cinsiyet') && wv.includes('Yaş'));
    assert.ok(wv.includes('href="https://www.instagram.com/') && wv.includes('KDV hariç') && wv.includes('Proje boyunca Infy istatistik takibi'), 'Instagram bağlantısı, fiyat ve koşullar');
    assert.ok(!/unit_cost|internal_notes|alış|GIZLI/i.test(wv + wv2), 'alış/iç not yok');
    const qd2 = (await call('own', '/quotes/' + qid)).d; const fmtq = (n) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: qd2.currency || 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
    for (const c of costs) { const sells = (qd2.lines || []).map((l) => l.unit_price); if (!sells.includes(c)) assert.ok(!wv.includes(fmtq(c)), 'alış fiyatı linkte yok: ' + c); }
    assert.ok(wv2.includes('Toplu satış bütçesi') && !wv2.includes('<small>KDV hariç</small></div>') && wv2.includes('Özel koşul') && !wv2.includes('Proje boyunca'), 'toplu görünümde influencer fiyatı yok, toplu bütçe ve kendi koşulları');
    assert.ok(!/<script/i.test(wv));
    // Açılma takibi: ilk açılış bildirim düşer; WhatsApp önizleme botu ve panelden ?onizle=1 sayılmaz; PDF indirme ayrı sayılır
    const vw0 = (await call('own', `/shares/${wl.d.token}/views`)).d; assert.equal(vw0.views, 1); assert.equal(vw0.rows[0].what, 'web');
    const nb = (await call('own', '/notifications')).d.items.filter((n) => n.kind === 'bag_acildi' && n.ref_id === qid); assert.ok(nb.length >= 1 && nb[0].link === '#/quote/' + qid && /Teklif linki açıldı/.test(nb[0].title), JSON.stringify(nb[0]));
    await fetch(`${ROOT}/s/${wl.d.token}`, { headers: { 'user-agent': 'WhatsApp/2.23.20.0' } }); await getRaw(`${ROOT}/s/${wl.d.token}?onizle=1`); await getRaw(`${ROOT}/s/${wl.d.token}`);
    const vw1 = (await call('own', `/shares/${wl.d.token}/views`)).d; assert.equal(vw1.views, 2, 'bot ve iç önizleme sayılmaz'); assert.equal(vw1.previews, 1);
    assert.equal((await call('own', '/notifications')).d.items.filter((n) => n.kind === 'bag_acildi' && n.ref_id === qid).length, nb.length, 'aynı kişinin 2 saat içindeki tekrar açılışı yeni bildirim üretmez');
    const sl = (await call('own', `/shares?kind=quote_web&ref_id=${qid}`)).d.find((x) => x.token === wl.d.token); assert.equal(sl.views, 2); }
  { // Influencer sırası: satırlar seçilen ölçüte göre yeniden yazılır; teklif linki ve sunum listesi aynı sırayı izler, kayıtta korunur
    const names = async () => { const L = (await call('own', '/quotes/' + qid)).d.lines; return [...new Set(L.filter((l) => l.influencer_id).map((l) => l.influencer_id))]; };
    const infAll = (await call('own', '/influencers')).d; const nm = (id) => infAll.find((x) => x.id === id).name; const fol = (id) => { const ac = infAll.find((x) => x.id === id).accounts; const ig = ac.filter((a) => a.platform === 'instagram'); return Math.max(...(ig.length ? ig : ac).map((a) => a.followers || 0)); }; // sıralama Instagram hesabını esas alır
    assert.equal((await call('irp', `/quotes/${qid}/sort`, { mode: 'alpha' }, 'PUT')).s, 403);
    assert.equal((await call('own', `/quotes/${qid}/sort`, { mode: 'followers' }, 'PUT')).s, 200);
    const byF = await names(); for (let k = 1; k < byF.length; k++) assert.ok(fol(byF[k - 1]) >= fol(byF[k]), 'takipçiye göre azalan');
    const wl2 = (await call('own', '/shares', { kind: 'quote_web', ref_id: qid, opts: { title: 'Sıra testi', valid_until: '2027-01-20', mode: 'satir', terms: ['x'] } })).d;
    const page = (await getRaw(`${ROOT}/s/${wl2.token}`)).b.toString(); const pos = byF.map((id) => page.indexOf(`>${nm(id)}<`)); assert.ok(pos.every((x, k) => x > 0 && (k === 0 || x > pos[k - 1])), 'teklif linki aynı sırada: ' + pos);
    const list = await call('own', `/quotes/${qid}/list/preview?mode=satir`).then((r) => r.d); const lp = byF.map((id) => list.indexOf(nm(id))); assert.ok(lp.every((x, k) => x > 0 && (k === 0 || x > lp[k - 1])), 'sunum listesi aynı sırada');
    assert.equal((await call('own', `/quotes/${qid}/sort`, { mode: 'followers_asc' }, 'PUT')).d.mode, 'followers_asc');
    { const up = await names(); const has = up.filter((x) => fol(x) > 0); for (let k = 1; k < has.length; k++) assert.ok(fol(has[k - 1]) <= fol(has[k]), 'takipçiye göre artan'); assert.deepEqual(up.slice(0, has.length), has, 'verisi olmayan en sonda'); }
    assert.equal((await call('own', `/quotes/${qid}/sort`, { mode: 'alpha_desc' }, 'PUT')).d.mode, 'alpha_desc');
    { const za = await names(); assert.deepEqual(za.map(nm), [...za.map(nm)].sort((a, b) => b.localeCompare(a, 'tr', { sensitivity: 'base' }))); }
    assert.equal((await call('own', `/quotes/${qid}/sort`, { mode: 'alpha' }, 'PUT')).d.mode, 'alpha');
    const byA = await names(); assert.deepEqual(byA.map(nm), [...byA.map(nm)].sort((a, b) => a.localeCompare(b, 'tr', { sensitivity: 'base' })));
    assert.equal((await call('own', '/quotes/' + qid)).d.inf_sort, 'alpha');
    assert.equal((await call('own', `/quotes/${qid}/sort`, { mode: '' }, 'PUT')).d.mode, null); assert.deepEqual(await names(), byA, 'eklenme sırasına dönünce mevcut sıra kalır');
  }
  // Hukuk: metin ve Word şablonu, panel verisiyle doldurma, alış ücreti yalnızca inf.cost
  const { trWords, docxFields } = await import('../lib/legal.js'); const { writeZip, readZip } = await import('../lib/zip.js');
  assert.equal(trWords(20500), 'yirmi bin beş yüz'); assert.equal(trWords(1000), 'bin'); assert.equal(trWords(1250000), 'bir milyon iki yüz elli bin'); assert.equal(trWords(111), 'yüz on bir');
  assert.equal((await call('fin', '/legal/templates')).s, 403, 'finans rolü hukuk alanını görmez');
  const camp = (await call('own', '/campaigns')).d.find((c) => c.quote_id) || (await call('own', '/campaigns')).d[0];
  const cq = (await call('own', '/quotes/' + camp.quote_id)).d; const cinf = (cq.lines || []).find((l) => l.influencer_id && l.unit_cost > 0)?.influencer_id;
  const tt = await call('own', '/legal/templates', { name: 'Influencer Sözleşmesi', party: 'influencer', body: 'İŞ BİRLİĞİ SÖZLEŞMESİ\n{{ajans_unvani}} ile {{ Influencer Adı }} ({{influencer_kullanici_adi}}) arasında {{kampanya_adi}} için.\nÜcret: {{ucret}} ({{ucret_yazi}})\nTCKN: {{tckn}}' });
  assert.equal(tt.s, 200, JSON.stringify(tt.d)); const tkeys = tt.d.fields.map((f) => f.key);
  for (const k of ['ajans_unvani', 'influencer_adi', 'ucret', 'tckn']) assert.ok(tkeys.includes(k), k);
  assert.equal(tt.d.fields.find((f) => f.key === 'tckn').auto, false);
  const pre = (who) => call(who, '/legal/prefill', { template_id: tt.d.id, influencer_id: cinf, campaign_id: camp.id }).then((r) => r.d.fields);
  const fOwn = await pre('own'), fPm = await pre('pm');
  if (cinf) { assert.ok(fOwn.find((f) => f.key === 'ucret').value.endsWith('TL')); assert.ok(fOwn.find((f) => f.key === 'ucret_yazi').value.includes('Türk lirası')); }
  assert.equal(fPm.find((f) => f.key === 'ucret').value, ''); assert.equal(fPm.find((f) => f.key === 'ucret').locked, true, 'alış ücreti maliyet yetkisi olmayana dolmaz');
  const co = await call('own', '/legal/contracts', { template_id: tt.d.id, influencer_id: cinf, campaign_id: camp.id, values: { tckn: '12345678901' } }); assert.equal(co.s, 200, JSON.stringify(co.d));
  const dx = await getRaw(`${B}/legal/contracts/${co.d.id}/docx`, 'own'); assert.equal(dx.s, 200); assert.equal(dx.b.subarray(0, 2).toString(), 'PK');
  const dxml = readZip(dx.b).find((f) => f.name === 'word/document.xml').data.toString(); assert.ok(dxml.includes('12345678901') && dxml.includes('Fameboosters') && !dxml.includes('{{'));
  assert.equal((await getRaw(`${B}/legal/contracts/${co.d.id}/pdf`, 'own')).b.subarray(0, 4).toString(), '%PDF');
  if (cinf) { assert.equal((await getRaw(`${B}/legal/contracts/${co.d.id}/docx`, 'pm')).s, 403, 'ücretli sözleşme yalnızca inf.cost'); assert.ok((await call('pm', '/legal/contracts')).d.find((c) => c.id === co.d.id).locked); }
  const cp = await call('pm', '/legal/contracts', { template_id: tt.d.id, influencer_id: inf0.id, values: { ucret: '99.999 TL', tckn: '1' } }); assert.equal(cp.s, 200);
  const pmx = readZip((await getRaw(`${B}/legal/contracts/${cp.d.id}/docx`, 'pm')).b).find((f) => f.name === 'word/document.xml').data.toString(); assert.ok(!pmx.includes('99.999'), 'pm alış ücretini yazamaz');
  // Word şablonu: Word'ün parçaladığı alan ({{marka_ + unvani}}) da doldurulur
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const docXml = `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body><w:p><w:r><w:t>Taraf: {{marka_</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>unvani}}</w:t></w:r><w:r><w:t xml:space="preserve"> VKN {{marka_vergi_no}} &amp; {{Özel Şart}}</w:t></w:r></w:p></w:body></w:document>`;
  const dbuf = writeZip([{ name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>' }, { name: 'word/document.xml', data: docXml }]);
  assert.deepEqual(docxFields(dbuf).map((f) => f.key), ['marka_unvani', 'marka_vergi_no', 'ozel_sart']);
  assert.equal((await call('own', '/legal/templates', { name: 'Bozuk', data: Buffer.from('merhaba').toString('base64'), filename: 'x.docx' })).s, 400);
  const wt = (await call('own', '/legal/templates', { name: 'Marka Sözleşmesi', party: 'marka', data: dbuf.toString('base64'), filename: 'marka.docx' })).d; assert.equal(wt.format, 'docx');
  await call('own', `/brands/${br0.id}`, { legal_name: 'Deneme Gıda A.Ş.', tax_number: '1234567890' }, 'PUT');
  const wc = (await call('own', '/legal/contracts', { template_id: wt.id, brand_id: br0.id, values: { ozel_sart: 'Münhasırlık <3 ay>' } })).d;
  const wx = readZip((await getRaw(`${B}/legal/contracts/${wc.id}/docx`, 'own')).b).find((f) => f.name === 'word/document.xml').data.toString();
  assert.ok(!wx.includes('{{') && wx.includes('Münhasırlık &lt;3 ay&gt;') && (wx.includes('Deneme Gıda A.Ş.') || wx.includes(br0.name)), wx);
  { // Hazır sözleşme şablonları: Infy temel influencer + marka sözleşmesi (Türk mevzuatı), metin şablonu, alanlar dolar, ücret yalnızca inf.cost
    const tl = (await call('own', '/legal/templates')).d; const pi = tl.find((t) => t.preset && t.party === 'influencer'), pb = tl.find((t) => t.preset && t.party === 'marka');
    assert.ok(pi && pb, 'iki hazır şablon olmalı'); assert.ok(/FSEK|Fikir ve Sanat/.test(pi.body) && /23\/A/.test(pi.body) && /TBK md\. 179/.test(pi.body) && /6698/.test(pi.body));
    assert.ok(pi.fields.some((f) => f.key === 'influencer_tckn_vkn' && f.label.includes('T.C.')) && pi.fields.some((f) => f.key === 'ucret' && f.cost));
    const kc = await call('own', '/legal/contracts', { template_id: pi.id, influencer_id: cinf, campaign_id: camp.id, values: { influencer_tckn_vkn: '—', odeme_vadesi: '15' } }); assert.equal(kc.s, 200, JSON.stringify(kc.d));
    const kh = (await call('own', `/legal/contracts/${kc.d.id}/preview`)).d; assert.ok(kh.includes('INFLUENCER İŞ BİRLİĞİ') && !kh.includes('{{ajans_unvani}}') && kh.includes('15 gün'));
    await call('own', '/legal/templates/' + pb.id, null, 'DELETE'); await call('own', '/legal/presets/restore', {}); assert.equal((await call('own', '/legal/templates')).d.filter((t) => t.preset).length, 2, 'silinen hazır şablon geri yüklenebilir');
    await call('own', '/legal/contracts/' + kc.d.id, null, 'DELETE');
  }
  assert.equal((await getRaw(`${B}/legal/contracts/${wc.id}/pdf`, 'own')).s, 400, 'Word sözleşmesi Word olarak iner');
}
ok('Çekim planları: marka bazlı liste, markalar karışmaz, plana ekleme/taşıma kuralları, mekan yayılımı; çekim bilgisi (mutabakat + brief + tıklanabilir konum) ve plan sunumu PDF; markaya özel bağlantı (betiksiz sayfa, PDF indir, iptal); teklif sunum listesi üç fiyat görünümü ve alış yok; hukuk: metin/Word şablonu doldurma, parçalı alan, alış ücreti yalnızca inf.cost');
// 9c. Paraşüt OAuth2 + PKCE (S256) + mükerrer fatura/gelir engeli
assert.equal(integ.parasut.env, 'staging');
assert.ok(integ.parasut.redirect_uri.endsWith('/api/integrations/parasut/callback'));
assert.equal((await call('pm', '/integrations/parasut/connect', {})).s, 403);
const pconn = await call('fin', '/integrations/parasut/connect', {});
assert.equal(pconn.s, 200);
assert.ok(pconn.d.url.includes('id-staging.parasut.com') && pconn.d.url.includes('code_challenge_method=S256') && pconn.d.url.includes('code_challenge=') && pconn.d.url.includes('offline_access') && pconn.d.url.includes('state='));
// Eşitlenmiş örnek Paraşüt faturasını kampanyaya iki kez eşleştir — ikinci kayıt veya çift gelir oluşmamalı
{
  const tdb = new DatabaseSync(DB);
  tdb.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,description,issue_date,due_date,currency,net_total,gross_total,remaining,contact_name,synced_at) VALUES(1,'p_inv_42','INF2026001','Gastronomi kampanyası','2026-11-20','2026-12-20','TRY',200000,240000,150000,'Anadolu Sofrası A.Ş.','2026-11-25T10:00:00Z')").run();
  tdb.close();
}
const m1 = await call('fin', '/parasut/invoices/p_inv_42/match', { brand_id: brand, campaign_id: camp });
assert.equal(m1.s, 200); assert.equal(m1.d.updated, false);
const m2 = await call('fin', '/parasut/invoices/p_inv_42/match', { brand_id: brand, campaign_id: camp });
assert.equal(m2.s, 200); assert.equal(m2.d.updated, true); assert.equal(m2.d.finance_entry_id, m1.d.finance_entry_id);
const cAfterMatch = (await call('fin', '/campaigns/' + camp)).d;
assert.equal(cAfterMatch.finance.approved, 200000);
assert.equal(cAfterMatch.finance.gross_profit, 60000);
const pdata = (await call('fin', '/parasut/data')).d;
assert.equal((await call('fin', '/parasut/brand-import')).s, 403); // marka yazma yetkisi gerekir
{ // Finans yorumu (yapay zekâsız): kodla hesaplanan göstergeler ve bulgular, rol ayrımı
  const fi = await call('fin', '/finance/insights?months=12'); assert.equal(fi.s, 200, JSON.stringify(fi.d));
  assert.equal(fi.d.monthly.length, 12); assert.equal(fi.d.ai, false); assert.equal(fi.d.comment, null);
  assert.equal(Math.round(fi.d.monthly.reduce((a, m) => a + m.revenue, 0)), Math.round(fi.d.kpi.revenue_12m));
  assert.ok(fi.d.kpi.revenue_12m >= 200000 && fi.d.kpi.open_receivable >= 150000, 'Paraşüt faturası ciro ve açık alacağa girmeli');
  assert.equal(fi.d.top_customers.filter((x) => x.name === 'Anadolu Sofrası').length, 1, 'kampanyaya eşlenmiş Paraşüt faturası finans kaydıyla çift sayılmamalı');
  assert.ok(Array.isArray(fi.d.findings) && fi.d.findings.length > 0 && fi.d.findings.every((f) => ['risk', 'dikkat', 'firsat', 'iyi', 'bilgi'].includes(f.level)));
  assert.ok(fi.d.payables, 'inf.cost rolü influencer ödemelerini görür');
  const fpm = await call('pm', '/finance/insights?months=6'); assert.equal(fpm.s, 200); assert.equal(fpm.d.payables, null, 'alış/ödeme yalnızca inf.cost'); assert.equal(fpm.d.period.months, 6);
  assert.equal((await call('fin', '/finance/insights/comment', { months: 12 })).s, 503);
  assert.match((await call('fin', '/assistant', { question: 'Nakit durumum nasıl?' })).d.answer, /yapay zekâ anahtarı/);
}
assert.equal((await call('pm', '/parasut/brand-import')).s, 200);
assert.ok(Array.isArray((await call('fin', '/brands/' + brand)).d.billing.invoices));
assert.equal(pdata.invoices.find((x) => x.external_id === 'p_inv_42').campaign_id, camp);
ok('Paraşüt: staging OAuth2+PKCE (S256) + offline_access, yetki kontrolü ve mükerrer fatura/gelir engeli doğrulandı');
// 9d. Infy Asistan — Mailden teklif hazırla (5 Reels + 6 aylık Meta reklam kullanım hakkı, 2 eksik bedel)
{
  const pool = (await call('own', '/influencers')).d;
  const byName = (n) => pool.find((i) => i.name === n).id;
  await call('own', `/influencers/${byName('Okan Şef')}/prices`, { item_type: 'reels', buy_price: 20000, sell_price: 30000 });
  for (const n of ['Ayşe Fırın', 'Kemal Izgara', 'Şule Vegan']) await call('own', `/influencers/${byName(n)}/prices`, { item_type: 'reklam_hakki', buy_price: 7777, sell_price: 11111 });
  const brief = 'Merhaba, yeni menümüz için 5 Reels ve 6 aylık Meta reklam kullanım hakkı istiyoruz. Bütçemiz 250.000 TL.';
  const an = (await call('own', '/assistant/mail-to-quote/analyze', { brand_id: brand, brief_text: brief })).d;
  assert.equal(an.brief.deliverables.find((d) => d.item_type === 'reels').qty, 5);
  assert.equal(an.brief.ad_usage_requested, true); assert.equal(an.brief.ad_usage_months, 6); assert.equal(an.brief.ad_usage_platform, 'Meta');
  assert.equal(an.selected_ids.length, 5);
  const adMissing = an.price_confirmations.filter((x) => x.item_type === 'reklam_hakki');
  assert.equal(adMissing.length, 2);
  assert.deepEqual(adMissing.map((x) => x.influencer_name).sort(), ['Ali Kahve', 'Okan Şef']);
  assert.equal(an.quote_status, 'Fiyat teyidi bekliyor');
  assert.ok(an.candidates.every((c) => c.services.every((s) => 'price_date' in s)));
  // PM alış fiyatını göremez
  const anPm = JSON.stringify((await call('pm', '/assistant/mail-to-quote/analyze', { brand_id: brand, brief_text: brief })).d);
  assert.ok(!/buy_price|unit_cost|gross_profit/.test(anPm));
  // Aday değiştirme ve yeniden hesap
  const rc = (await call('own', '/assistant/mail-to-quote/recalc', { brand_id: brand, brief: an.brief, selected_influencer_ids: an.selected_ids.filter((id) => id !== byName('Okan Şef')) })).d;
  assert.equal(rc.price_confirmations.filter((x) => x.item_type === 'reklam_hakki').length, 1);
  // Teklif taslağı: durum + düzenlenebilirlik + müşteri çıktısında alış fiyatı yok
  const sv = (await call('own', '/assistant/mail-to-quote/save-quote', { brand_id: brand, brief: an.brief, selected_influencer_ids: an.selected_ids })).d;
  assert.equal(sv.status, 'Fiyat teyidi bekliyor');
  const sq = (await call('own', '/quotes/' + sv.quote_id)).d;
  assert.equal(sq.status, 'Fiyat teyidi bekliyor');
  assert.ok(/FİYAT TEYİDİ/.test(sq.internal_notes));
  assert.equal((await call('own', '/quotes/' + sv.quote_id, { ...sq, lines: sq.lines }, 'PUT')).s, 200);
  const exp = (await call('own', `/quotes/${sv.quote_id}/export`)).d;
  assert.ok(!exp.includes('7.777') && !exp.includes('20.000') && !/FİYAT TEYİDİ|alış|marj/i.test(exp));
  assert.ok(exp.includes('11.111'));
  const rd = (await call('own', '/assistant/mail-to-quote/reply-draft', { brand_id: brand, brief: an.brief, price_confirmations: an.price_confirmations })).d;
  assert.equal(rd.requires_user_approval, true); assert.ok(!/7\.?777/.test(rd.body));
  const ft = (await call('own', '/assistant/mail-to-quote/followup-task', { brand_id: brand, price_confirmations: an.price_confirmations, questions_for_brand: an.questions_for_brand })).d;
  assert.ok(ft.task_id && ft.subitems_created >= 2);
  assert.equal((await call('anon', '/assistant/mail-to-quote/analyze', { brand_id: brand, brief_text: brief })).s, 401);
  // Brief analiz et (resmi OpenAI SDK + Responses API): oturum kontrolü, boş girdi kontrolü ve anahtar yokken anlaşılır Türkçe hata
  assert.equal((await call('anon', '/assistant/analyze-brief', { brief_text: brief })).s, 401);
  assert.equal((await call('fin', '/assistant/analyze-brief', { brief_text: '' })).s, 400);
  const ba = await call('fin', '/assistant/analyze-brief', { brief_text: brief });
  if (!integ.ai.configured) {
    assert.equal(ba.s, 503);
    assert.ok(ba.d.error.includes('Claude API anahtarını'));
  }
}
ok('Infy Asistan: 5 Reels + 6 ay Meta hakkı çıkarıldı, 2 eksik bedel teyit listesinde, durum "Fiyat teyidi bekliyor", taslak düzenlenebilir, müşteri çıktısında alış fiyatı yok');
// 9e. Teklifi kontrol et: 6 aylık Meta kullanım hakkı istenmiş ama teklifte yok → eksik tespiti + yeni sürümde düzeltme (önceki sürüm korunur)
{
  const qv1Id = (await call('own', '/quotes', { shortlist_id: sl, package_name: 'Kontrol Paketi', item_types: ['reels'] })).d.id;
  let qv1 = (await call('own', '/quotes/' + qv1Id)).d;
  // Teklifte 5 Reels var ama reklam kullanım hakkı YOK (ad_usage_months: null, reklam_hakki satırı yok)
  await call('own', '/quotes/' + qv1Id, { ...qv1, ad_usage_months: null, payment_term: '30 gün', client_notes: '', lines: qv1.lines }, 'PUT');
  qv1 = (await call('own', '/quotes/' + qv1Id)).d;
  assert.equal(qv1.ad_usage_months, null);
  const v1LineCount = qv1.lines.length;
  const briefChk = 'Merhaba, 5 Reels ve 6 aylık Meta reklam kullanım hakkı istiyoruz. Ödeme vadesi 30 gün.';
  const chk = (await call('own', `/quotes/${qv1Id}/check`, { brief_text: briefChk })).d;
  assert.equal(chk.checked_quote.id, qv1Id);
  assert.equal(chk.findings.length, 7);
  const fAd = chk.findings.find((f) => f.key === 'reklam_kullanim');
  assert.equal(fAd.status, 'Teklifte eksik');
  // İki tarafta da geçmeyen koşullar (Collab, Münhasırlık) eksik uyarısı üretmemeli
  assert.equal(chk.findings.find((f) => f.key === 'collab').status, 'Uyumlu');
  assert.equal(chk.findings.find((f) => f.key === 'munhasirlik').status, 'Uyumlu');
  assert.equal(chk.proposed_changes.has_changes, true);
  assert.equal(chk.proposed_changes.ad_usage_months, 6);
  assert.ok(chk.proposed_changes.add_lines.some((l) => l.item_type === 'reklam_hakki'));
  // Kullanıcı onayıyla yeni sürümde uygula — v1 korunmalı, v2'ye eklenmeli
  const fx = (await call('own', `/quotes/${qv1Id}/apply-check-fix`, { proposed_changes: chk.proposed_changes })).d;
  assert.equal(fx.version, 2);
  assert.equal(fx.previous_quote_id, qv1Id);
  const qv1After = (await call('own', '/quotes/' + qv1Id)).d;
  const qv2 = (await call('own', '/quotes/' + fx.new_quote_id)).d;
  assert.equal(qv1After.ad_usage_months, null);
  assert.equal(qv1After.lines.length, v1LineCount);
  assert.equal(qv2.version, 2);
  assert.equal(qv2.ad_usage_months, 6);
  assert.ok(qv2.lines.some((l) => l.item_type === 'reklam_hakki'));
}
ok('Teklifi kontrol et: 6 aylık Meta kullanım hakkı eksik bulundu, iki tarafta da olmayan koşullar uyarı üretmedi, düzeltme v2 olarak uygulanıp v1 korundu');
// 9f. Canva şablonları, kampanya Canva dosyaları ve sunum metni (alış fiyatı / iç not hariç)
{
  const tmpl = (await call('own', '/canva/templates', {
    presentation: 'https://www.canva.com/design/tmpl-sunum/edit',
    quote: 'https://www.canva.com/design/tmpl-teklif/edit',
    report: 'https://www.canva.com/design/tmpl-rapor/edit',
  }, 'PUT')).d;
  assert.equal(tmpl.presentation.url, 'https://www.canva.com/design/tmpl-sunum/edit');
  await call('own', `/campaigns/${camp}/canva`, { doc_type: 'presentation', url: 'https://www.canva.com/design/kampanya-kopyasi/edit' }, 'PUT');
  const campCanva = (await call('own', '/campaigns/' + camp)).d;
  assert.equal(campCanva.canva_files.presentation.url, 'https://www.canva.com/design/kampanya-kopyasi/edit');
  assert.equal(campCanva.canva_templates.report.url, 'https://www.canva.com/design/tmpl-rapor/edit');
  // Bir üreticiye gizli iç not ekle ve sunum metnini üret — alış fiyatı ve iç not kesinlikle çıkmamalı
  const inf0 = (await call('own', '/influencers/' + five[0])).d;
  await call('own', '/influencers/' + five[0], { ...inf0, notes: 'GIZLI_IC_NOT_ASLA_CIKMA' }, 'PUT');
  const cc = (await call('own', `/campaigns/${camp}/canva-copy`, {})).d;
  assert.ok(cc.slide_count >= 7 && cc.text.includes('SLAYT 1') && cc.text.includes('INFLUENCER PROFİLİ') && cc.text.includes('Markaya Uygunluk Gerekçesi') && cc.text.includes('İçerik Fikri'));
  assert.ok(!cc.text.includes('GIZLI_IC_NOT_ASLA_CIKMA') && !cc.text.includes('24.000') && !cc.text.includes('18.000') && !cc.text.includes('120.000'));
}
ok('Canva: şablonlar, kampanya dosyası bağlantısı ve slayt sırasıyla sunum metni (alış fiyatı ve iç notlar hariç) doğrulandı');
// 9g. Influencer Teklifi Oluştur (16:9 şablon, 3 influencer, 3 Reels + 2 Story, yeni marka/logo/bütçe/tarih, PDF + sürümleme)
{
  const svgLogo = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80"><rect width="200" height="80" rx="16" fill="#0b4f6c"/><text x="100" y="50" text-anchor="middle" fill="#fff" font-size="28" font-family="sans-serif">MAVİ DALGA</text></svg>');
  const logoUrl = (await call('own', '/uploads', { filename: 'mavidalga.svg', data: svgLogo.toString('base64') })).d.url;
  const pBrand = (await call('own', '/brands', { name: 'Mavi Dalga Kozmetik', sector: 'Kozmetik', currency: 'TRY' })).d.id;
  const lgPut = (await call('own', '/brands/' + pBrand, { logo_url: logoUrl }, 'PUT')).d;
  assert.match(lgPut.logo_url, /^\/uploads\/[\w-]+\.png$/, 'SVG logo PNG olarak saklanır'); assert.notEqual(lgPut.logo_url, logoUrl);
  { const lr = await fetch(`http://localhost:${PORT}${lgPut.logo_url}`); const lb = Buffer.from(await lr.arrayBuffer()); assert.equal(lb.subarray(1, 4).toString(), 'PNG'); assert.equal(lb.readUInt32BE(16), 1200, 'SVG 1200 px genişlikte'); }
  const p1 = (await call('own', '/influencers', {
    name: 'Defne Arslan', city: 'İstanbul', categories: 'Güzellik & Bakım', handle: 'defnearslan',
    followers: 145000, avg_views: 280000, er: 4.12,
    demographics: { gender: { female: 82, male: 18 }, age: { u18: 5, '18_24': 44, '25_34': 36, '35_44': 11, '45p': 4 } },
  })).d.id;
  const p2 = (await call('own', '/influencers', {
    name: 'Kerem Yıldız', city: 'İzmir', categories: 'Lifestyle', handle: 'keremyildiz',
    followers: 88000, avg_views: 152000, er: 2.75,
    demographics: { gender: { female: 41, male: 59 }, age: { u18: 2, '18_24': 28, '25_34': 47, '35_44': 17, '45p': 6 } },
  })).d.id;
  const p3 = (await call('own', '/influencers', {
    name: 'Nilay Kaya', city: 'Ankara', categories: 'Moda', handle: 'nilaykaya',
    followers: 62000, avg_views: 94000, er: 3.4,
    // Yaş verisi özellikle boş bırakıldı — eski profilden değer taşınmamalı ve uyarı üretmeli
    demographics: { gender: { female: 74, male: 26 }, age: null },
  })).d.id;

  const pr1 = (await call('own', '/proposals', {
    brand_id: pBrand, brand_name: 'Mavi Dalga Kozmetik', brand_logo_url: logoUrl,
    title: 'Mavi Dalga Yaz Kampanyası', subtitle: 'Sunum Dosyası',
    currency: 'TRY', vat_mode: 'excluded', vat_pct: 20, service_fee_pct: 20, service_fee_included: true,
    valid_until: '2027-02-14',
    items: [
      { influencer_id: p1, reels: 1, story: 1, sell_price: 55000, buy_price: 32000 },
      { influencer_id: p2, reels: 1, story: 1, sell_price: 45000, buy_price: 26000 },
      { influencer_id: p3, reels: 1, story: 0, sell_price: 35000, buy_price: 22000 },
    ],
  })).d;
  assert.equal(pr1.version, 1);
  assert.equal(pr1.summary.unique_influencers, 3);
  assert.equal(pr1.summary.counts.reels, 3);
  assert.equal(pr1.summary.counts.story, 2);
  // Hizmet bedeli satış fiyatına dahil olduğu için ikinci kez eklenmemeli (135.000 TL kalmalı)
  assert.equal(pr1.summary.net_total, 135000);
  assert.equal(pr1.summary.buy_total, 80000);
  assert.equal(pr1.summary.gross_profit, 55000);
  assert.ok(pr1.summary.warnings.some((w) => w.influencer_id === p3 && w.missing.includes('Yaş dağılımı')));
  // Revizyon v2 ayrı sürüm olarak saklanır, v1 bozulmaz
  const pr2 = (await call('own', '/proposals', {
    group_id: pr1.group_id, brand_id: pBrand, brand_name: 'Mavi Dalga Kozmetik', brand_logo_url: logoUrl,
    title: 'Mavi Dalga Yaz Kampanyası', currency: 'TRY', vat_mode: 'excluded', vat_pct: 20,
    service_fee_pct: 20, service_fee_included: true, valid_until: '2027-02-20', target_budget: 145000,
    items: [
      { influencer_id: p1, reels: 1, story: 1, sell_price: 60000, buy_price: 32000 },
      { influencer_id: p2, reels: 1, story: 1, sell_price: 50000, buy_price: 26000 },
      { influencer_id: p3, reels: 1, story: 0, sell_price: 35000, buy_price: 22000 },
    ],
  })).d;
  assert.equal(pr2.version, 2);
  assert.equal(pr2.target_budget, 145000); assert.equal((await call('own', '/proposals')).d.find((x) => x.id === pr2.id).target_budget, 145000); assert.equal(pr1.target_budget ?? null, null);
  { // Bağımsız PDF sunum durumu: Bekliyor başlar, Onaylandı/Reddedildi; tüm sürümler aynı durumda, yeni sürüm durumu taşır
    const L = async () => (await call('own', '/proposals')).d.filter((x) => x.group_id === pr1.group_id);
    assert.ok((await L()).every((x) => x.status === 'bekliyor'));
    const pa = (await call('own', `/proposals/${pr2.id}/status`, { status: 'onaylandı' })).d; assert.equal(pa.status, 'onaylandi');
    assert.ok((await L()).every((x) => x.status === 'onaylandi'));
    // Onaylanan bağımsız sunum: sunumdaki influencerlarla taslak çekim planı (tarihsiz) ve taslak rapor (verisiz); kampanya açılmaz, tekrar etmez
    assert.ok(pa.shoot_plan?.created && pa.shoot_plan.n === 3, 'sunum onayında taslak çekim planı açılmalı'); assert.ok(pa.report?.created && pa.report.n >= 1);
    { const sp = (await call('own', '/shoot-plans/' + pa.shoot_plan.id)).d; assert.equal(sp.plan.brand_id, pBrand); assert.equal(sp.plan.campaign_id, null); assert.ok(sp.rows.every((r) => !r.date)); assert.match(sp.plan.title, /Mavi Dalga Yaz Kampanyası Çekim Planı/);
      const rp = (await call('own', '/reports/' + pa.report.id)).d; assert.equal(rp.status, 'taslak'); assert.ok(rp.posts.every((x) => x.views == null));
      const g = (await call('own', '/proposals/' + pr1.id)).d; assert.equal(g.shoot_plan.id, pa.shoot_plan.id); assert.equal(g.report.id, pa.report.id);
      const again = (await call('own', `/proposals/${pr1.id}/drafts`, {})).d; assert.equal(again.shoot_plan.created, false); assert.equal(again.shoot_plan.id, pa.shoot_plan.id); assert.equal(again.report.created, false); }
    ok('Onaylanan PDF sunumdan taslak çekim planı ve taslak rapor açıldı (tekrar etmez)');
    assert.equal((await call('own', `/proposals/${pr2.id}/status`, { status: 'x' })).s, 400);
    assert.equal((await call('fin', `/proposals/${pr2.id}/status`, { status: 'reddedildi' })).s, 403);
    assert.equal((await call('own', `/proposals/${pr2.id}/status`, { status: 'bekliyor' })).d.status, 'bekliyor');
  }
  assert.equal((await call('own', '/proposals/' + pr1.id)).d.summary.net_total, 135000);
  assert.equal((await call('own', '/proposals/' + pr2.id)).d.summary.net_total, 145000);
  // HTML önizleme kontrolü: tam 3 profil sayfası, doğru kişi grafikleri, eski Roastory verisi veya alış fiyatı YOK
  const prevHtml = (await call('own', `/proposals/${pr1.id}/preview`)).d;
  const profSlides = prevHtml.match(/<section class="slide slide-profile"[\s\S]*?<\/section>/g) || [];
  assert.equal(profSlides.length, 3);
  assert.ok(profSlides[0].includes('defnearslan') && profSlides[0].includes('4.12%') && profSlides[0].includes('82%') && profSlides[0].includes('18%') && !profSlides[0].includes('41%'));
  assert.ok(profSlides[1].includes('keremyildiz') && profSlides[1].includes('2.75%') && profSlides[1].includes('41%') && profSlides[1].includes('59%') && !profSlides[1].includes('82%'));
  assert.ok(profSlides[2].includes('nilaykaya') && profSlides[2].includes('3.40%') && profSlides[2].includes('74%') && profSlides[2].includes('Veri eksik') && !profSlides[2].includes('47%'));
  assert.ok(prevHtml.includes('Mavi Dalga Yaz Kampanyası') && prevHtml.includes('Toplam 3 Influencer') && prevHtml.includes('3 Reels, 2 Story') && prevHtml.includes('135.000 TL + KDV') && prevHtml.includes('14.02.2027'));
  assert.ok(!/Roastory|200\.000|30\.11\.2026|selinnozhan|burcusoysal|80\.000|32\.000|55\.000 TL/i.test(prevHtml));
  // Gerçek PDF indir ve sayfa sayısını (3 profil + 6 sabit = 9 sayfa) doğrula
  const pdfRes = await fetch(B + `/proposals/${pr1.id}/pdf`, { headers: { cookie: jar.own } });
  assert.equal(pdfRes.status, 200);
  assert.ok(pdfRes.headers.get('content-type').includes('application/pdf'));
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  const pageCount = (pdfBuf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
  assert.equal(pageCount, 9);
  fs.writeFileSync('/tmp/infy-test-proposal.pdf', pdfBuf);
}
ok('Influencer Teklifi Oluştur: yeni marka/logo, 3 influencer (3 Reels, 2 Story), tam 3 profil sayfası (toplam 9 sayfa PDF), doğru grafikler, eksik veri koruması, hizmet bedeli çift eklenmedi, v1/v2 revizyonları doğrulandı');

// 11. Kampanya sonrası: kullanım hakkı, geciken içerik, takvim
{
  const iso = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28'); assert.equal(addMonths('2026-03-15', 6), '2026-09-15');
  const cc = (await call('own', '/campaigns/' + camp)).d;
  const fd = cc.deliverables.filter((d) => d.influencer_id === five[0]);
  const reels = fd.find((d) => d.type === 'reels'); const stories = fd.filter((d) => d.type === 'story');
  const endTarget = iso(10); const pub = addMonths(endTarget, -6);
  const up = (await call('own', '/deliverables/' + reels.id, { publish_date: pub, usage_months: 6, paid_ad_permission: true, status: 'yayinda' }, 'PUT')).d;
  assert.equal(up.usage_start, pub); assert.equal(up.usage_end, addMonths(pub, 6));
  const rights = (await call('own', '/rights')).d; const rr = rights.rows.find((r) => r.id === reels.id);
  assert.equal(rr.state, 'bitiyor'); assert.ok(rr.days_left >= 0 && rr.days_left <= 15);
  await call('own', '/rights');
  let tl = (await call('own', '/tasks?scope=team')).d; const all1 = [...tl.todo, ...tl.in_progress, ...tl.done];
  const rTasks = all1.filter((x) => x.source_key === `rights:${reels.id}:${up.usage_end}`);
  assert.equal(rTasks.length, 1); assert.ok(rTasks[0].title.includes('uzatma teklifi'));
  // Geciken teslim: dün teslim edilmesi gereken story; zamanında teslim: yarın teslim edilecek story erken geldi
  await call('own', '/deliverables/' + stories[1].id, { due_date: iso(-1) }, 'PUT');
  const cal = (await call('own', '/calendar?month=' + iso(-1).slice(0, 7))).d;
  assert.ok(cal.late.some((x) => x.id === stories[1].id && x.late_delivery));
  assert.ok(cal.items.some((x) => x.id === stories[1].id));
  { // Paylaşım takvimi: toplu planlama, doğrulama, rol; içerik takviminde çekim + paylaşım gündemi; Bugün sayfası
    const inf = stories[1].influencer_id; const d0 = iso(0); const d2 = iso(2);
    assert.equal((await call('fin', '/posts', { date: d0, influencer_id: inf })).s, 403, 'finans rolü paylaşım planlayamaz');
    assert.equal((await call('own', '/posts', { date: d0, influencer_id: inf, content_type: 'kotu' })).s, 400);
    assert.equal((await call('own', '/posts', { date: d0, influencer_id: inf, link: 'http://x.com/a' })).s, 400);
    assert.equal((await call('own', '/posts', { date: d0, time: '25:00', influencer_id: inf })).s, 400);
    assert.equal((await call('own', '/posts/bulk', { items: [] })).s, 400);
    const bad = await call('own', '/posts/bulk', { campaign_id: camp, items: [{ deliverable_id: stories[1].id, date: d0 }, { influencer_id: inf, date: 'yarın' }] });
    assert.equal(bad.s, 400); assert.match(bad.d.error, /2\. satır/);
    assert.equal((await call('own', '/posts', { date: d0 })).s, 400, 'influencer ya da başlık gerekli');
    const bulk = await call('own', '/posts/bulk', { campaign_id: camp, platform: 'instagram', items: [{ deliverable_id: stories[1].id, date: d0, time: '19:00' }, { influencer_id: inf, content_type: 'reels', date: d2 }] });
    assert.equal(bulk.s, 200, JSON.stringify(bulk.d)); assert.equal(bulk.d.created, 2);
    const pl = (await call('pm', `/posts?from=${d0}&to=${d2}&campaign_id=${camp}`)).d.rows;
    assert.equal(pl.length, 2); assert.equal(pl[0].content_type, 'story', 'içerik türü kampanya içeriğinden gelir'); assert.equal(pl[0].type_tr, 'Story'); assert.ok(pl[0].brand); assert.equal(pl[0].time, '19:00');
    assert.equal(pl[1].platform, 'instagram');
    const cand = (await call('own', `/campaigns/${camp}/post-candidates`)).d.rows.find((r) => r.deliverable_id === stories[1].id); assert.equal(cand.planned, d0);
    const sh = (await call('own', '/shoots', { date: d2, start_time: '14:00', influencer_id: inf, campaign_id: camp, location: 'Kadıköy' })).d.id;
    const cal2 = (await call('own', '/calendar?month=' + d0.slice(0, 7))).d;
    assert.ok(cal2.posts.some((x) => x.id === pl[0].id));
    const agP = cal2.agenda.find((x) => x.kind === 'post' && x.id === pl[0].id); assert.ok(agP && agP.date === d0 && agP.time === '19:00');
    const agS = cal2.agenda.find((x) => x.kind === 'shoot' && x.id === sh); assert.ok(agS && agS.location === 'Kadıköy' && agS.date === d2);
    assert.ok(!cal2.agenda.some((x) => x.kind === 'publish' && x.id === stories[1].id), 'paylaşıma bağlı içeriğin yayın tarihi ikinci kez gösterilmez');
    const calF = (await call('own', `/calendar?month=${d0.slice(0, 7)}&influencer_id=999999`)).d; assert.equal(calF.agenda.length, 0, 'süzgeç gündemi de süzer');
    let tdp = (await call('own', '/today?scope=team')).d.posts; assert.ok(tdp.some((x) => x.id === pl[0].id));
    assert.equal((await call('own', '/posts/' + pl[0].id, { status: 'paylasildi', link: 'https://www.instagram.com/p/abc/' }, 'PUT')).s, 200);
    tdp = (await call('own', '/today?scope=team')).d.posts; assert.ok(!tdp.some((x) => x.id === pl[0].id), 'paylaşılan, yaklaşanlarda görünmez');
    for (const x of pl) assert.equal((await call('own', '/posts/' + x.id, null, 'DELETE')).s, 200);
    assert.equal((await call('own', '/shoots/' + sh, null, 'DELETE')).s, 200);
  }
  ok('Paylaşım takvimi: toplu planlama (kampanya içeriği + havuz), doğrulama ve rol; içerik takviminde çekim + paylaşım gündemi, bağlı içeriğin yayını tekrar edilmez, süzgeç; Bugün sayfasında yaklaşan paylaşımlar');
  tl = (await call('own', '/tasks?scope=team')).d;
  assert.equal([...tl.todo, ...tl.in_progress, ...tl.done].filter((x) => x.source_key === `late:${stories[1].id}:${iso(-1)}`).length, 1);
  await call('own', '/deliverables/' + stories[1].id, { file_url: 'https://ornek/story2.mp4' }, 'PUT');
  await call('own', '/deliverables/' + reels.id, { due_date: iso(1), file_url: 'https://ornek/reels.mp4' }, 'PUT');
  const td = (await call('own', '/today?scope=team')).d; assert.ok(Array.isArray(td.late_deliverables) && Array.isArray(td.payables_due));
  // Elle girilen bitiş tarihi korunur
  await call('own', '/deliverables/' + stories[0].id, { usage_months: 3, publish_date: iso(-5), usage_end: '2027-12-31', status: 'yayinda' }, 'PUT');
  assert.equal((await call('own', '/campaigns/' + camp)).d.deliverables.find((d) => d.id === stories[0].id).usage_end, '2027-12-31');
  ok('Kullanım hakkı: yayın + 6 ay otomatik bitiş, 15 gün kala tek uzatma görevi; geciken içerik takvimde ve görevde; elle bitiş korunuyor');

  // 12. Influencer ödemeleri
  assert.equal((await call('pm', '/payables')).s, 403);
  const gen = (await call('fin', `/campaigns/${camp}/payables/generate`, { due_days: 30 })).d; assert.equal(gen.created, 0); assert.equal(gen.skipped, 5); // teklif onayında zaten oluştu
  assert.equal((await call('fin', `/campaigns/${camp}/payables/generate`, {})).d.created, 0);
  let pay = (await call('fin', '/payables')).d; assert.equal(pay.totals.TRY.bekliyor, 120000); assert.equal(pay.doc_missing, 5);
  const p0 = pay.rows.find((x) => x.influencer_id === five[0]); assert.equal(p0.amount, 24000);
  assert.equal((await call('fin', `/payables/${p0.id}/pay`, {})).s, 409);
  assert.equal((await call('fin', '/payables/' + p0.id, { doc_received: true, doc_no: 'SMM-2026-17', doc_type: 'smm' }, 'PUT')).s, 200);
  assert.equal((await call('fin', `/payables/${p0.id}/pay`, {})).s, 200);
  assert.equal((await call('fin', `/payables/${p0.id}/pay`, {})).s, 409);
  assert.equal((await call('fin', '/payables', { campaign_id: camp, influencer_id: five[1], amount: 100, currency: 'EUR' })).s, 400);
  const cf = (await call('fin', '/campaigns/' + camp)).d.finance; assert.equal(cf.gross_profit, 60000); assert.equal(cf.paid_out, 24000);
  pay = (await call('fin', '/payables')).d; assert.equal(pay.totals.TRY.odendi, 24000); assert.equal(pay.totals.TRY.bekliyor, 96000);
  { // Haftalık ödeme listesi: vadeye göre gruplar, belge eksik / ödeme yöntemi yok uyarıları ve süzgeçleri
    assert.equal((await call('pm', '/payables/weekly')).s, 403);
    const wk = (await call('fin', '/payables/weekly')).d; assert.equal(wk.groups.length, 5); assert.equal(wk.pending, pay.rows.filter((r) => r.status === 'bekliyor').length);
    assert.equal(wk.groups.reduce((a, g) => a + g.rows.length, 0), wk.pending); assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(wk.week.start) && new Date(wk.week.start + 'T00:00:00Z').getUTCDay() === 1, 'hafta pazartesi başlar');
    assert.equal(wk.doc_missing, wk.groups.reduce((a, g) => a + g.doc_missing, 0)); assert.equal(wk.pm_missing, pay.rows.filter((r) => r.pm_missing).length);
    const fb = (await call('fin', '/payables?warn=belge')).d; assert.ok(fb.rows.length && fb.rows.every((r) => r.doc_missing));
    const fy = (await call('fin', '/payables?warn=yontem')).d; assert.ok(fy.rows.every((r) => r.pm_missing)); }
  ok('Influencer ödemeleri: tekliften 5 kayıt (120.000 TL), tekrar üretimde mükerrer yok, belgesiz ödeme engellendi, ödeme sonrası brüt kâr 60.000 TL kaldı, PM göremiyor; haftalık liste ve uyarılar');

  // 12b. Ödeme yöntemi ve vergi hesabı (net tutardan brütleştirme)
  { let b = payBreakdown('istisna', 20000); assert.equal(b.gross, 23529.41); assert.equal(b.stopaj, 3529.41); assert.equal(b.to_influencer, 20000); assert.equal(b.cost, 23529.41); assert.equal(b.bank_out, 23529.41); assert.equal(b.to_state, 0);
    assert.equal(+(b.gross * 0.85).toFixed(2), 20000);
    b = payBreakdown('gider_pusulasi', 18000); assert.equal(b.gross, 20000); assert.equal(b.stopaj, 2000); assert.equal(b.to_state, 2000);
    b = payBreakdown('fatura', 10000); assert.equal(b.kdv, 2000); assert.equal(b.to_influencer, 12000); assert.equal(b.to_state, 0); assert.equal(b.cost, 10000);
    b = payBreakdown('tevkifatli', 10000); assert.equal(b.kdv, 2000); assert.equal(b.tevkifat, 600); assert.equal(b.to_influencer, 11400); assert.equal(b.to_state, 600); assert.equal(b.cost, 10000);
    b = payBreakdown(null, 5000); assert.equal(b.to_influencer, 5000); assert.equal(b.to_state, 0);
    assert.equal(methodFromTaxStatus('ARTI %20 KDV'), 'fatura'); assert.equal(methodFromTaxStatus('ARTI %15 STOPAJ'), 'istisna'); assert.equal(methodFromTaxStatus('Tevkifatlı fatura'), 'tevkifatli');
    b = payBreakdown('elden', 15000); assert.equal(b.bank_out, 15000); assert.equal(b.cost, 15000); assert.equal(b.kdv + b.stopaj + b.to_state, 0); assert.equal(extraCost('elden', 15000), 0);
    assert.equal(methodFromTaxStatus('Elden'), 'elden'); assert.equal(methodFromTaxStatus('nakit ödeme'), 'elden');
    assert.equal(methodFromTaxStatus('gider pusulası'), 'gider_pusulasi'); assert.equal(methodFromTaxStatus('ARTI %20 KDV , ARTI 15 STOPAJ'), null); assert.equal(methodFromTaxStatus(''), null); }
  { // e-tablo ayrıştırıcı: 2026 aylık düzen, "İşlem Kayıtları", 2025 eski düzen (Stopaj/KDV ayrı satır)
    assert.equal(ledMoney('₺15.174,00'), 15174); assert.equal(ledMoney('18.000TL'), 18000); assert.equal(ledMoney('=SUM(A1)'), null); assert.equal(xDate('46359'), '2026-12-03'); assert.equal(xDate('03.12.2026'), '2026-12-03');
    const { rows, report } = parseLedgerWorkbook([
      { name: 'Aralık 2026', rows: [['', 'GİDER', '', '', '', '', '', '', 'GELİR'], ['TARİH', 'TÜR', 'KALEM', 'TUTAR', 'KDV', 'STOPAJ', 'RESMİYET', 'TARİH', 'TÜR', 'KALEM', 'TUTAR', 'KDV', 'RESMİYET'],
        ['46359', 'İM', 'Esraco - Tavuk Dünyası', '18000', '', '3200', 'İstisna', '46357', 'IM', 'Çardak Döner', '75000', '15000', 'Fatura Tevkifatlı'], ['', 'Genel', 'Multisport', '100', '20', '', 'Fatura', '', '', '', '1234', '', '']] },
      { name: 'İşlem Kayıtları', rows: [['Tarih', 'Tür (Gelir/Gider)', 'Alt Tür', 'Tutar', 'Müşteri / Influencer', 'Açıklama', 'KDV 1', 'KDV 2', 'Stopaj', ' ', 'Belge (Fatura / İstisna / Yok)', 'Resmi / Gayriresmi'],
        ['45809', 'Gelir', 'Kasa Açılış', '27310', '', 'Haziran Kasa Açılış', '0', '0', '0', 'Enpara', 'Yok', ''], ['45813', 'Gelir', 'IM', '40000', 'The Hunger MOİ', '', '8000', '0', '0', 'Enpara', 'Fatura', 'Resmi']] },
      { name: 'MART 2025', rows: [['GİDER', '', '', '', 'GELİR'], ['TÜR', 'KALEM', 'TARİH', 'TUTAR', 'TÜR', 'KALEM', 'TARİH', 'TUTAR'], ['Influencer', 'gezyedoy', '45723', '35000', 'IM', 'Tencere Ankara', '45722', '65000'], ['Stopaj', 'gezyedoy', '45723', '5000', 'KDV', 'Tencere Ankara', '45722', '13000']] },
      { name: 'P&L', rows: [['Kategori', 'Ocak']] }]);
    assert.equal(report.length, 3); assert.equal(rows.length, 6, 'toplam satırı, kasa açılışı ve P&L alınmaz; Stopaj/KDV satırları üstteki kaleme katlanır');
    const es = rows.find((r) => r.item === 'Esraco - Tavuk Dünyası'); assert.deepEqual([es.date, es.side, es.kind, es.amount, es.stopaj, es.formality], ['2026-12-03', 'gider', 'İM', 18000, 3200, 'İstisna']);
    assert.equal(rows.find((r) => r.item === 'Multisport').date, '2026-12-03', 'tarihsiz satır önceki tarihi alır');
    assert.equal(rows.find((r) => r.item === 'The Hunger MOİ').kdv, 8000);
    const gz = rows.find((r) => r.item === 'gezyedoy'); assert.equal(gz.stopaj, 5000); assert.equal(rows.find((r) => r.item === 'Tencere Ankara').kdv, 13000); }
  assert.equal((await call('own', '/influencers/' + five[1], { payment_method: 'nakit' }, 'PUT')).s, 400);
  assert.equal((await call('own', '/influencers/' + five[1], { payment_method: 'elden' }, 'PUT')).s, 200, 'Elden ödeme yöntemi');
  assert.equal((await call('own', '/influencers/' + five[1], { payment_method: 'istisna' }, 'PUT')).s, 200);
  assert.equal((await call('pm', '/influencers/' + five[1])).d.payment_method, 'istisna');
  { const fcw = (await call('fin', '/campaigns/' + camp)).d.finance; assert.equal(fcw.cost_breakdown['Stopaj (vergi dairesi)'], 4235.29); assert.equal(fcw.gross_profit, 55764.71);
    const qOwn = (await call('own', '/quotes/' + (await call('own', '/campaigns/' + camp)).d.quote_id)).d; assert.equal(qOwn.totals.withholding, 4235.29);
    const qPm = (await call('pm', '/quotes/' + qOwn.id)).d; assert.ok(!('withholding' in qPm.totals) && !('margin' in qPm.totals)); }
  { const p1 = (await call('fin', '/payables')).d.rows.find((x) => x.influencer_id === five[1]);
    assert.equal((await call('fin', '/payables/' + p1.id, { payment_method: 'yanlis' }, 'PUT')).s, 400);
    assert.equal((await call('fin', '/payables/' + p1.id, { payment_method: 'istisna' }, 'PUT')).s, 200);
    const pl = (await call('fin', '/payables')).d; const p1b = pl.rows.find((x) => x.id === p1.id);
    assert.equal(p1b.breakdown.to_influencer, 24000); assert.equal(p1b.breakdown.bank_out, 28235.29); assert.equal(p1b.breakdown.bank_withholding, 4235.29); assert.equal(p1b.breakdown.to_state, 0); assert.equal(pl.totals.TRY.vergi_bekliyor, 0);
    const pr = (await call('fin', `/payables/${p1.id}/pay`, { confirm_no_doc: true })).d; assert.equal(pr.tax_entry_id, null, 'istisnada stopajı banka keser; ayrı vergi kaydı yok');
    const fes = (await call('fin', '/campaigns/' + camp)).d.finance.entries.filter((e) => e.note && e.note.includes('#' + p1.id));
    assert.deepEqual(fes.map((e) => [e.category, e.amount]), [['Influencer', 28235.29]]);
    assert.equal((await call('fin', '/payables/' + p1.id, { payment_method: 'fatura' }, 'PUT')).s, 409); }
  assert.equal((await call('own', '/influencers/' + five[1], { payment_method: '' }, 'PUT')).s, 200);
  assert.equal((await call('fin', '/campaigns/' + camp)).d.finance.gross_profit, 60000);
  ok('Ödeme yöntemi: istisna 20.000 net → istisna hesabına 23.529,41 brüt (3.529,41 stopajı banka keser); gider pusulası %10; fatura +%20 KDV; tevkifat 3/10; stopaj kampanya marjına gider olarak yansır, ödemede vergi dairesi kaydı ayrı, PM stopaj/marj göremez');

  // 12c. Influencer belgeleri (istisna belgesi): özel klasör, yetkili indirme, dosya adından eşleştirme
  { const inf2 = (await call('own', '/influencers/' + five[2])).d; const h2 = inf2.accounts[0].handle; assert.ok(!inf2.payment_method && Array.isArray(inf2.files) && inf2.files.length === 0);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    const fname = `Ayşe Örnek - ${h2} İstisna Belgesi.pdf`;
    const mt = (await call('own', '/influencer-files/match', { names: [fname, 'Kimse Yok İstisna Belgesi.pdf'] })).d.matches;
    assert.equal(mt[0].influencer_id, five[2]); assert.equal(mt[0].score, 100); assert.equal(mt[1].influencer_id, null);
    assert.equal((await call('own', `/influencers/${five[2]}/files`, { filename: 'x.pdf', data: Buffer.from('<html><script>alert(1)</script>').toString('base64'), kind: 'istisna_belgesi' })).s, 400);
    assert.equal((await call('own', `/influencers/${five[2]}/files`, { filename: 'x.exe', data: pdf.toString('base64') })).s, 400);
    // e-imzalı GİB belgesi: .pdf uzantılı PKCS#7 zarfı (0x30 0x82 … %PDF- …) kabul edilir
    const p7 = Buffer.concat([Buffer.from([0x30, 0x82, 0x10, 0x00, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02]), Buffer.alloc(40), pdf]);
    const up7 = (await call('own', `/influencers/${five[2]}/files`, { filename: 'imzali.pdf', data: p7.toString('base64'), kind: 'diger' })).d; assert.ok(up7.id);
    assert.equal((await call('own', '/influencer-files/' + up7.id, null, 'DELETE')).s, 200);
    { const { matchDocName } = await import('../lib/influencer_files.js');
      const L = [{ id: 1, name: 'geztopya', handles: ['geztopya'], emails: ['hazallkutlu'] }, { id: 2, name: 'esraco', handles: ['esraco'], emails: [] }, { id: 3, name: 'emirstour', handles: ['emirstour'] }];
      assert.equal(matchDocName('Esra Bozkurt (esraco) istisna belgesi.pdf', L).influencer_id, 2);
      assert.equal(matchDocName('Ali Emir Kaymaz - Emirstours İstisna Belgesi.jpeg', L).influencer_id, 3);
      const hz = matchDocName('Hazal Kutlu İstisna Belgesi.pdf', L); assert.equal(hz.influencer_id, 1); assert.equal(hz.score, 60); }
    const up = (await call('own', `/influencers/${five[2]}/files`, { filename: fname, data: pdf.toString('base64'), kind: 'istisna_belgesi' })).d;
    assert.ok(up.id && !up.duplicate && up.method_set); assert.equal((await call('own', '/influencers/' + five[2])).d.payment_method, 'istisna');
    assert.ok((await call('own', `/influencers/${five[2]}/files`, { filename: 'kopya.pdf', data: pdf.toString('base64'), kind: 'istisna_belgesi' })).d.duplicate);
    const fl = (await call('fin', `/influencers/${five[2]}/files`)).d; assert.equal(fl.length, 1); assert.equal(fl[0].name, fname); assert.ok(!('stored_name' in fl[0]));
    const dl = await fetch(B + '/influencer-files/' + up.id, { headers: { cookie: jar.fin } }); assert.equal(dl.status, 200); assert.ok(Buffer.from(await dl.arrayBuffer()).equals(pdf)); assert.match(dl.headers.get('content-disposition'), /attachment/);
    assert.equal((await fetch(B + '/influencer-files/' + up.id)).status, 401);
    assert.equal((await call('pm', '/influencer-files/' + up.id, null, 'DELETE')).s, 200);
    assert.equal((await call('own', `/influencers/${five[2]}/files`)).d.length, 0);
    assert.equal((await call('own', '/influencers/' + five[2], { payment_method: '' }, 'PUT')).s, 200); }
  ok('Influencer belgeleri: dosya adındaki kullanıcı adından eşleşme, PDF imza denetimi, tekrar yükleme engeli, istisna belgesiyle ödeme yöntemi İstisna, oturumsuz indirme 401, silme');

  // 13. Sonuç raporu (CPM / etkileşim başı maliyet; müşteri çıktısında alış yok)
  await call('own', '/deliverables/' + reels.id, { metrics: { izlenme: 100000, 'erişim': 80000, 'beğeni': 4000, yorum: 300, kaydetme: 500, 'gönderme': 200, 'tıklama': 1200, 'dönüşüm': null } }, 'PUT');
  const rep = (await call('own', `/campaigns/${camp}/report`)).d; const rd = rep.deliverables.find((d) => d.id === reels.id);
  assert.equal(rd.engagement, 5000); assert.equal(rd.er, 6.25); assert.equal(rd.spend, 30000); assert.equal(rd.cpm, 300); assert.equal(rd.cpe, 6); assert.equal(rd.cost, 18000); assert.equal(rd.cost_cpe, 3.6);
  assert.equal(rep.totals.views, 100000); assert.equal(rep.totals.contents_with_data, 1); assert.equal(rep.totals.investment, 200000);
  const pmRep = (await call('pm', `/campaigns/${camp}/report`)).d; assert.ok(!('cost' in pmRep.deliverables[0]) && !('cost_cpe' in pmRep.totals));
  const repHtml = (await call('own', `/campaigns/${camp}/report/export`)).d;
  assert.ok(repHtml.includes('Kampanya Sonuç Raporu') && repHtml.includes('100.000') && !/18\.000|3,60|alış|marj/i.test(repHtml));
  const cRep = await call('anon', `/client/${share}/report`); assert.equal(cRep.s, 200);
  assert.ok(!/"cost|cost_cpe|unit_cost|buy_price/.test(JSON.stringify(cRep.d))); assert.equal(cRep.d.deliverables.find((d) => d.id === reels.id).cpe, 6);
  const rpdf = await fetch(B + `/campaigns/${camp}/report/pdf`, { headers: { cookie: jar.own } }); assert.equal(rpdf.status, 200);
  assert.equal(Buffer.from(await rpdf.arrayBuffer()).subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal((await call('own', `/deliverables/${reels.id}/metrics/read`, { image: 'data:text/plain;base64,aGVsbG8=' })).s, 400);
  const aiOn = (await call('own', '/integrations')).d.ai.configured;
  if (!aiOn) assert.equal((await call('own', `/deliverables/${reels.id}/metrics/read`, { image: 'data:image/png;base64,iVBORw0KGgo=' })).s, 503);
  ok('Sonuç raporu: ER %6,25, CPM 300 TL, etkileşim başı 6 TL; iç görünümde alış bazlı 3,60 TL; müşteri HTML/PDF/portal raporunda alış yok; ekran görüntüsü doğrulaması çalışıyor');

  // 14. Influencer karnesi + bütçeye göre öneri
  const sc = (await call('own', `/influencers/${five[0]}/scorecard`)).d;
  assert.equal(sc.deliverables, 3); assert.equal(sc.avg_er, 6.25); assert.equal(sc.on_time.measured, 2); assert.equal(sc.on_time.on_time, 1); assert.equal(sc.on_time.rate, 50);
  assert.ok(sc.score > 0 && sc.score <= 100); assert.equal(sc.cpe_client, 6); assert.equal(sc.cpe_cost, 3.6);
  assert.ok(!('cpe_cost' in (await call('pm', `/influencers/${five[0]}/scorecard`)).d));
  const rec = (await call('pm', '/recommend?budget=100000&n=3&item_type=reels')).d;
  assert.ok(rec.picked.length >= 1 && rec.picked.length <= 3 && rec.total <= 100000);
  assert.ok(!/buy_price|unit_cost/.test(JSON.stringify(rec)));
  ok(`Influencer karnesi: 3 içerik, %50 zamanında teslim, ER %6,25, puan ${sc.score}; öneri bütçe içinde ${rec.picked.length} isim seçti, alış fiyatı yok`);

  // 15. Meta Ads harcama eşitleme (sahte API)
  assert.equal((await call('own', `/campaigns/${camp}/meta`, { meta_campaign_ids: 'abc' }, 'PUT')).s, 400);
  assert.equal((await call('pm', `/campaigns/${camp}/meta/sync`, {})).s, 403);
  await call('fin', `/campaigns/${camp}/meta`, { meta_campaign_ids: '1234567890', billing: 'ajans' }, 'PUT');
  let ms = (await call('fin', `/campaigns/${camp}/meta/sync`, {})).d; assert.equal(ms.totals.spend, 1500.5); assert.equal(ms.finance_entries, 1);
  assert.equal((await call('fin', '/campaigns/' + camp)).d.finance.gross_profit, 58499.5);
  await call('fin', `/campaigns/${camp}/meta/sync`, {});
  let fc = (await call('fin', '/campaigns/' + camp)).d.finance; assert.equal(fc.gross_profit, 58499.5); assert.equal(fc.cost_breakdown['Meta reklam'], 1500.5);
  await call('fin', `/campaigns/${camp}/meta`, { meta_campaign_ids: '1234567890', billing: 'musteri' }, 'PUT');
  ms = (await call('fin', `/campaigns/${camp}/meta/sync`, {})).d; assert.equal(ms.finance_entries, -1);
  assert.equal((await call('fin', '/campaigns/' + camp)).d.finance.gross_profit, 60000);
  assert.equal((await call('own', `/campaigns/${camp}/report`)).d.meta_ads.impressions, 200000);
  await call('fin', `/campaigns/${camp}/meta`, { meta_campaign_ids: '999999999', billing: 'musteri' }, 'PUT');
  const bad = await call('fin', `/campaigns/${camp}/meta/sync`, {}); assert.equal(bad.s, 502); assert.ok(bad.d.error.includes('Meta API hatası'));
  assert.ok((await call('fin', `/campaigns/${camp}/meta`)).d.link.last_error.includes('Unsupported'));
  await call('fin', `/campaigns/${camp}/meta`, { meta_campaign_ids: '1234567890', billing: 'musteri' }, 'PUT');
  ok('Meta Ads: harcama 1.500,50 TL doğrudan maliyete düştü (brüt kâr 58.499,50), tekrar eşitlemede mükerrer yok, müşteri öderse maliyet iptal edildi, API hatası kaydedildi');

  // 16. Brief ve sözleşme (sürümlü; müşteri fiyatı ve marj yok)
  const b1 = (await call('own', `/campaigns/${camp}/docs`, { kind: 'brief', influencer_id: five[0], key_messages: 'Ev yapımı lezzet\nHafta sonu brunch', hashtags: '#AnadoluSofrası #reklam' })).d;
  const b2 = (await call('pm', `/campaigns/${camp}/docs`, { kind: 'brief', influencer_id: five[0], key_messages: 'Ev yapımı lezzet' })).d;
  assert.equal(b1.version, 1); assert.equal(b2.version, 2);
  assert.equal((await call('pm', `/campaigns/${camp}/docs`, { kind: 'sozlesme', influencer_id: five[0] })).s, 403);
  const s1d = (await call('own', `/campaigns/${camp}/docs`, { kind: 'sozlesme', influencer_id: five[0], payment_days: 45, influencer_legal_name: 'Test Üretici' })).d; assert.equal(s1d.version, 1);
  const sHtml = (await call('own', `/docs/${s1d.id}/html`)).d;
  assert.ok(sHtml.includes('24.000') && sHtml.includes('45 gün') && sHtml.includes('Test Üretici') && sHtml.includes('6 ay'));
  assert.ok(!/30\.000|40\.000|200\.000|marj|hizmet bedeli/i.test(sHtml));
  const bHtml = (await call('own', `/docs/${b1.id}/html`)).d; assert.ok(bHtml.includes('Hafta sonu brunch') && !/24\.000|30\.000/.test(bHtml));
  assert.equal((await call('pm', `/docs/${s1d.id}/html`)).s, 403);
  assert.ok(!(await call('pm', `/campaigns/${camp}/docs`)).d.some((d) => d.kind === 'sozlesme'));
  assert.equal((await call('own', `/campaigns/${camp}/docs`)).d.length, 3);
  const bpdf = await fetch(B + `/docs/${b1.id}/pdf`, { headers: { cookie: jar.own } }); assert.equal(bpdf.status, 200);
  ok('Brief v1/v2 ayrı sürüm; sözleşmede influencer ücreti (24.000 TL) var, müşteri fiyatı/marj yok; PM sözleşme göremiyor');

  // 17. Güvenlik: iki adımlı doğrulama, deneme sınırı, şifre sıfırlama, yedek, işlem geçmişi
  const b32d = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, v = 0; const o = []; for (const ch of s) { v = (v << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } v &= (1 << bits) - 1; } return Buffer.from(o); };
  const totp = (secret, step) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', b32d(secret)).update(b).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
  const setup = (await call('own', '/me/2fa/setup', {})).d; assert.ok(setup.otpauth.startsWith('otpauth://totp/'));
  const step = Math.floor(Date.now() / 30000);
  assert.equal((await call('own', '/me/2fa/enable', { code: '000000' === totp(setup.secret, step) ? '111111' : '000000' })).s, 400);
  assert.equal((await call('own', '/me/2fa/enable', { code: totp(setup.secret, step) })).s, 200);
  const l1 = await call('own2', '/login', { email: 'sahip@infy.local', password: 'GucluSifre2026' }); assert.equal(l1.s, 401); assert.equal(l1.d.need_2fa, true);
  assert.equal((await call('own2', '/login', { email: 'sahip@infy.local', password: 'GucluSifre2026', code: totp(setup.secret, step) })).s, 401); // aynı kod tekrar kullanılamaz
  assert.equal((await call('own2', '/login', { email: 'sahip@infy.local', password: 'GucluSifre2026', code: totp(setup.secret, step + 1) })).s, 200);
  assert.equal((await call('own2', '/me')).d.user.totp_enabled, true);
  for (let k = 0; k < 8; k++) await call('x', '/login', { email: 'yok@infy.local', password: 'deneme' + k });
  assert.equal((await call('x', '/login', { email: 'yok@infy.local', password: 'deneme' })).s, 429);
  const users = (await call('own', '/users')).d; const pmUser = users.find((x) => x.email === 'pm@infy.local');
  assert.equal((await call('pm', '/users')).s, 403);
  const reset = (await call('own', `/users/${pmUser.id}/reset`, {})).d; assert.ok(reset.temp_password.length >= 12);
  assert.equal((await call('pm', '/brands')).s, 401); // eski oturum kapandı
  await call('pm', '/login', { email: 'pm@infy.local', password: reset.temp_password });
  assert.equal((await call('pm', '/brands')).s, 403);
  await call('pm', '/me/password', { current: reset.temp_password, new: 'YeniPmSifre2026' });
  assert.equal((await call('pm', '/brands')).s, 200);
  { // İki adımlı doğrulama zorunluluğu: yalnız sahip açar (önce kendisinde açık olmalı), 2FA'sız kullanıcı yalnız kurulum uçlarına erişir
    assert.equal((await call('pm', '/admin/security', { require_2fa: true }, 'PUT')).s, 403);
    assert.equal((await call('own', '/admin/security', { require_2fa: true }, 'PUT')).s, 200);
    assert.ok((await call('own', '/admin/security')).d.users_without_2fa.some((x) => x.email === 'pm@infy.local'));
    const blk = await call('pm', '/brands'); assert.equal(blk.s, 403); assert.equal(blk.d.must_setup_2fa, true);
    assert.equal((await call('pm', '/me')).d.user.must_setup_2fa, true); assert.equal((await call('own', '/brands')).s, 200, 'sahipte 2FA açık');
    const ps = (await call('pm', '/me/2fa/setup', {})).d; const st2 = Math.floor(Date.now() / 30000);
    assert.equal((await call('pm', '/me/2fa/enable', { code: totp(ps.secret, st2) })).s, 200);
    assert.equal((await call('pm', '/brands')).s, 200);
    assert.equal((await call('own', '/admin/security', { require_2fa: false }, 'PUT')).s, 200); }
  const bk = (await call('own', '/admin/backups', {})).d; assert.ok(bk.name.startsWith('infy-'));
  const bl = (await call('own', '/admin/backups')).d; assert.ok(bl.backups.length >= 2); // açılıştaki günlük + manuel
  assert.equal((await call('pm', '/admin/backups')).s, 403);
  const dl = await fetch(B + '/admin/backups/' + bk.name, { headers: { cookie: jar.own } }); const dlb = Buffer.from(await dl.arrayBuffer());
  assert.equal(dlb.subarray(0, 15).toString('latin1'), 'SQLite format 3');
  fs.writeFileSync('/tmp/infy-backup-check.db', dlb); const bdb = new DatabaseSync('/tmp/infy-backup-check.db');
  assert.equal(bdb.prepare('SELECT COUNT(*) n FROM users').get().n, 5); assert.ok(bdb.prepare('SELECT COUNT(*) n FROM influencer_payables').get().n === 5); bdb.close();
  assert.equal((await call('own', '/admin/backups/..%2Finfy.db')).s, 400);
  const au = (await call('own', '/audit?entity=' + encodeURIComponent('influencer ödemesi'))).d; assert.ok(au.some((a) => a.action === 'influencer ödemesi yapıldı'));
  assert.ok((await call('own', '/audit?q=' + encodeURIComponent('giriş'))).d.length >= 1);
  assert.ok((await call('own', '/audit?entity=' + encodeURIComponent('içerik'))).d.some((a) => a.action === 'güncelle'));
  ok('Güvenlik: iki adımlı doğrulama (tekrar kullanılan kod reddedildi), 8 hatalı denemede kilit, sahip şifre sıfırladı ve eski oturum kapandı, günlük+manuel yedek indirilip doğrulandı, işlem geçmişi filtreleniyor');
}

// 18. Claude bağlantısı (lib/ai.js) — sahte Claude API ile
{
  const base = 'http://localhost:3997';
  // Şema temizliği: desteklenmeyen sınırlar kalkar, nesnelere additionalProperties:false eklenir
  const sch = sanitizeSchema({ type: 'object', properties: { a: { type: 'number', minimum: 0, maximum: 10 }, b: { type: 'object', properties: { c: { type: 'string', maxLength: 5 } }, required: ['c'] } }, required: ['a', 'b'] });
  assert.ok(!('minimum' in sch.properties.a) && !('maxLength' in sch.properties.b.properties.c) && sch.additionalProperties === false && sch.properties.b.additionalProperties === false);
  // Görsel girdi Claude biçimine çevrilir
  const msgs = toClaudeMessages([{ role: 'user', content: [{ type: 'input_text', text: 'oku' }, { type: 'input_image', image_url: 'data:image/jpg;base64,QUJD' }] }]);
  assert.deepEqual(msgs[0].content[1], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } });
  // JSON şemalı çağrı: istek biçimi ve yanıt ayrıştırma
  claudeReqs.length = 0;
  const r1 = await callClaude({ apiKey: 'test-claude-key', baseUrl: base, instructions: 'Sistem talimatı', input: 'metin', schema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] } });
  const q1 = claudeReqs[0];
  assert.equal(q1.url, '/v1/messages'); assert.equal(q1.headers['anthropic-version'], '2023-06-01'); assert.equal(q1.body.model, 'claude-sonnet-5-5');
  assert.equal(q1.body.system, 'Sistem talimatı'); assert.equal(q1.body.output_config.format.type, 'json_schema'); assert.equal(q1.body.messages[0].content, 'metin');
  assert.equal(r1.data.summary, 'Yeni sezon kampanyası.');
  // Düz metin çağrısı şema göndermez
  const r2 = await callClaude({ apiKey: 'test-claude-key', baseUrl: base, input: 'taslak yaz' });
  assert.equal(typeof r2.data, 'string'); assert.ok(!('output_config' in claudeReqs[1].body));
  // Hata eşleme: yanlış anahtar, yetersiz kredi, reddetme
  await assert.rejects(callClaude({ apiKey: 'yanlis', baseUrl: base, input: 'x' }), (e) => e.code === 502 && /anahtarı geçersiz/.test(e.message));
  await assert.rejects(callClaude({ apiKey: 'test-claude-key', baseUrl: base, model: 'kredisiz', input: 'x' }), (e) => e.code === 402 && /kredi/i.test(e.message));
  await assert.rejects(callClaude({ apiKey: 'test-claude-key', baseUrl: base, model: 'reddet', input: 'x', schema: { type: 'object', properties: {}, required: [] } }), (e) => e.code === 422);
  await assert.rejects(callClaude({ apiKey: 'k', baseUrl: 'http://localhost:1', input: 'x' }), (e) => e.code === 503);

  // Uçtan uca: Claude anahtarlı ikinci sunucu, Infy Asistan ve ekran görüntüsü okuma Claude'a gider
  const P2 = 3031, DB2 = '/tmp/infy-test-ai.db';
  for (const f of [DB2, DB2 + '-wal', DB2 + '-shm']) fs.rmSync(f, { force: true });
  const s2 = await new Promise((ok) => { const p = spawn('node', ['server.js'], { env: { ...process.env, PORT: P2, DB_FILE: DB2, AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test-claude-key', ANTHROPIC_BASE_URL: base, BACKUP_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p); }); });
  try {
    let ck = '';
    const c2 = async (path, body, method) => { const r = await fetch(`http://localhost:${P2}/api${path}`, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', cookie: ck }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; return { s: r.status, d: await r.json().catch(() => null) }; };
    await c2('/login', { email: 'sahip@infy.local', password: 'infy2026' });
    await c2('/me/password', { current: 'infy2026', new: 'GucluSifre2026' });
    const integ = (await c2('/integrations')).d.ai;
    assert.equal(integ.provider, 'anthropic'); assert.equal(integ.model, 'claude-sonnet-5-5'); assert.equal(integ.fast_model, 'claude-haiku-5-5');
    claudeReqs.length = 0;
    const ba = await c2('/assistant/analyze-brief', { brief_text: 'Merhaba, 5 Reels ve 3 Story istiyoruz. 6 ay Meta kullanım hakkı olsun.' });
    assert.equal(ba.s, 200); assert.equal(ba.d.engine, 'claude'); assert.equal(ba.d.provider, 'Claude'); assert.deepEqual(ba.d.analysis.requested_contents, ['5 Instagram Reels', '3 Story']);
    assert.ok(claudeReqs[0].body.system.includes('Infy Asistan') && claudeReqs[0].body.messages[0].content.includes('<EXTERNAL_BRIEF_CONTENT>'));
    // Ekran görüntüsü okuma hızlı modele (Haiku) gider
    // Demo alanında tekliften kampanya oluştur
    await c2('/workspace', { ws: 2 });
    const br2 = (await c2('/brands')).d[0]; const inf2 = (await c2('/influencers')).d.slice(0, 2).map((i) => i.id);
    const sl2 = (await c2('/shortlists', { brand_id: br2.id, influencer_ids: inf2 })).d;
    const q2 = (await c2('/quotes', { shortlist_id: sl2.id, item_types: ['reels'] })).d;
    const cid2 = (await c2(`/quotes/${q2.id}/approve`, {})).d.campaign_id;
    {
      const dl = (await c2('/campaigns/' + cid2)).d.deliverables[0];
      claudeReqs.length = 0;
      const mr = await c2(`/deliverables/${dl.id}/metrics/read`, { image: 'data:image/png;base64,iVBORw0KGgo=' });
      assert.equal(mr.s, 200); assert.equal(mr.d.proposed.izlenme, 1200); assert.equal(claudeReqs[0].body.model, 'claude-haiku-5-5');
      assert.equal(claudeReqs[0].body.messages[0].content[1].type, 'image');
    }
  } finally { s2.kill(); }
  ok('Claude: şema temizliği, görsel dönüşümü, istek biçimi, Türkçe hata mesajları (anahtar/kredi/ret/bağlantı); uçtan uca Infy Asistan Claude Sonnet 5.5, ekran görüntüsü okuma Claude Haiku 5.5 ile çalıştı');
}

// 19. Canva Connect: OAuth + PKCE, şablon eşleme, otomatik sunum, fotoğraf, token yenileme, PDF'i panele alma
{
  assert.equal((await call('pm', '/integrations/canva/connect', {})).s, 403);
  const cn = (await call('own', '/integrations/canva/connect', {})).d;
  const au = new URL(cn.url);
  assert.equal(au.searchParams.get('code_challenge_method'), 's256'); assert.equal(au.searchParams.get('response_type'), 'code');
  assert.ok(cn.url.includes('brandtemplate%3Acontent%3Aread') && !cn.url.includes('+') && au.searchParams.get('scope').split(' ').length === 8);
  assert.equal(au.searchParams.get('redirect_uri'), `http://127.0.0.1:${PORT}/api/integrations/canva/callback`);
  assert.ok(au.searchParams.get('code_challenge').length >= 43);
  CV.challenge = au.searchParams.get('code_challenge');
  const cb = (qs) => fetch(`http://127.0.0.1:${PORT}/api/integrations/canva/callback?${qs}`, { redirect: 'manual' });
  let r = await cb('code=good-code&state=yanlis'); assert.ok(r.headers.get('location').includes('canva=error'));
  r = await cb(`code=good-code&state=${encodeURIComponent(au.searchParams.get('state'))}`);
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), `http://localhost:${PORT}/#/integrations?canva=connected`);
  r = await cb(`code=good-code&state=${encodeURIComponent(au.searchParams.get('state'))}`); assert.ok(r.headers.get('location').includes('canva=error')); // state tek kullanımlık
  let st = (await call('own', '/integrations')).d.canva; assert.equal(st.connected, true); assert.equal(st.display_name, 'Infy Ajans');
  const rawDb = new DatabaseSync(DB); const row = rawDb.prepare('SELECT access_token_enc, refresh_token_enc FROM canva_connections').get(); rawDb.close();
  assert.ok(!row.access_token_enc.includes('acc') && !row.refresh_token_enc.includes('ref'));
  // Şablon ve otomatik eşleme
  assert.equal((await call('own', '/canva/brand-templates')).d.items[0].id, 'BT1');
  const ds = (await call('own', '/canva/brand-templates/BT1/dataset')).d;
  assert.equal(ds.mapping.marka, 'marka'); assert.equal(ds.mapping.Kampanya, 'kampanya'); assert.equal(ds.mapping['inf1_takipçi'], 'inf1.takipci'); assert.equal(ds.mapping.inf1_foto, 'inf1.foto'); assert.equal(ds.mapping.logo, 'logo'); assert.equal(ds.mapping.grafik, null);
  assert.equal((await call('own', '/canva/settings', { brand_template_id: 'BT1', template_title: 'Infy Teklif Sunumu', mapping: { ...ds.mapping, kotu: 'unit_cost' } }, 'PUT')).s, 400);
  assert.equal((await call('own', '/canva/settings', { brand_template_id: 'BT1', template_title: 'Infy Teklif Sunumu', mapping: ds.mapping }, 'PUT')).d.slots, 2);
  // Fotoğraf: ilk influencer'a görsel yükle
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const up = (await call('own', '/uploads', { filename: 'foto.png', data: png.toString('base64') })).d;
  await call('own', '/influencers/' + five[0], { photo_url: up.url }, 'PUT');
  // Kampanyadan otomatik sunum: 5 üretici, şablonda 2 slot → 3 tasarım
  const af = (await call('own', `/campaigns/${camp}/canva/autofill`, {})).d;
  assert.equal(af.designs.length, 3); assert.ok(af.designs.every((x) => x.status === 'success' && x.edit_url.startsWith('https://www.canva.com/design/')));
  const all3 = JSON.stringify(CV.autofills);
  assert.ok(!/18\.000|24\.000|unit_cost|buy_price|marj|internal/i.test(all3)); // alış fiyatı ve iç veri Canva'ya gitmez
  const first = CV.autofills.find((b) => b.data.inf1_ad?.text === 'Burak Lezzet Avcısı' || b.data.inf2_ad?.text === 'Burak Lezzet Avcısı') || CV.autofills[0];
  assert.equal(CV.autofills[0].brand_template_id, 'BT1'); assert.ok(CV.autofills[0].title.includes('(1/3)'));
  assert.ok(Object.values(CV.autofills.flatMap((b) => Object.values(b.data))).some((v) => v.type === 'image' && v.asset_id === 'AS1'));
  assert.equal(CV.assetUploads, 1);
  assert.ok(CV.autofills.some((b) => b.data.inf1_fiyat?.text === '₺40.000,00' || b.data.inf2_fiyat?.text === '₺40.000,00' || b.data.inf1_fiyat?.text?.includes('40.000')));
  assert.equal(CV.autofills[0].data.marka.text.length > 0, true);
  { // Toplu bütçe teklifi alanları: kapsam özeti, "… TL + KDV", koşullar paragrafı, kısa takipçi/izlenme, kategori etiketi
    const a0 = CV.autofills[0].data;
    assert.equal(ds.mapping.kapsam_ozet, 'kapsam_ozet'); assert.equal(ds.mapping.inf1_takipci_kisa, 'inf1.takipci_kisa'); assert.equal(ds.mapping.inf1_etiket, 'inf1.etiket');
    assert.match(a0.kapsam_ozet.text, /^Toplam 5 Influencer,\n.+ paylaşımı$/);
    assert.match(a0.toplam_metin.text, /^[\d.]+(,\d+)? TL \+ KDV$/);
    assert.match(a0.kosullar.text, /tarihine kadar geçerlidir\.\nFiyata KDV dahil değildir! KDV oranı %20’dir\./);
    assert.match(a0.inf1_takipci_kisa.text, /^(\d+ K|[\d,]+ M|\d+|—)$/); assert.ok(a0.inf1_etiket.text.startsWith('► ') && a0.inf1_etiket.text.endsWith('İçerik Üreticisi'));
    assert.ok(!/18\.000|24\.000/.test(a0.toplam_metin.text + a0.kosullar.text), 'alış tutarı teklif metnine girmez');
  } assert.ok(!('logo' in CV.autofills[0].data) && !('grafik' in CV.autofills[0].data));
  // Token süresi dolmuş gibi davran: erişim tokenını geçersiz kıl → panel yeniler, tek kullanımlık yenileme tokenı döner
  CV.access.clear();
  const af2 = (await call('own', `/campaigns/${camp}/canva/autofill`, {})).d; assert.equal(af2.designs.length, 3);
  assert.equal(CV.assetUploads, 1); // aynı fotoğraf tekrar yüklenmez
  assert.ok(CV.seq >= 2 && !CV.refresh.has('ref1'));
  // Tasarım listesi ve PDF'i kampanyaya alma
  const designs = (await call('own', `/campaigns/${camp}/canva/designs`)).d; assert.equal(designs.length, 6); assert.ok(!('job_id' in designs[0]));
  const ex = (await call('own', `/canva/designs/${designs[0].id}/export`, { format: 'pdf' })).d;
  assert.equal(ex.attached_to_campaign, true); assert.equal(CV.lastExport.format.type, 'pdf');
  const pdfRes = await fetch(`http://localhost:${PORT}${ex.files[0].url}`); assert.equal((await pdfRes.text()).slice(0, 5), '%PDF-');
  assert.ok((await call('own', '/campaigns/' + camp)).d.files.some((f) => f.url === ex.files[0].url));
  // Kısa listeden de oluşturulabiliyor
  const slId = (await call('own', '/shortlists')).d[0].id;
  assert.ok((await call('own', `/shortlists/${slId}/canva/autofill`, {})).d.designs.length >= 1);
  { // Çekim planı: kendi Canva marka şablonuyla (Autofill) — otomatik eşleme, gruplama, fiyat/iç not gitmez
    const br = (await call('own', '/brands')).d[0]; const inf = (await call('own', '/influencers')).d[0];
    assert.equal((await call('own', '/shoots/canva/template')).d.template, null);
    assert.equal((await call('own', '/shoots/plan/canva-template', { brand_id: br.id })).s, 400, 'şablon seçilmeden olmaz');
    const sd = (await call('own', '/shoots/canva/templates/BT2/dataset')).d;
    assert.equal(sd.mapping.Marka, 'marka'); assert.equal(sd.mapping.donem, 'donem'); assert.equal(sd.mapping.logo, 'logo');
    assert.equal(sd.mapping.cekim1_tarih, 'cekim1.tarih'); assert.equal(sd.mapping.cekim1_foto, 'cekim1.foto'); assert.equal(sd.mapping['Cekim 2 Kullanıcı adı'], 'cekim2.kullanici');
    assert.equal(sd.mapping.tarih3, 'cekim3.tarih'); assert.equal(sd.mapping.fiyat1, null, 'fiyat alanı eşlenmez');
    assert.equal((await call('fin', '/shoots/canva/template', { brand_template_id: 'BT2', mapping: sd.mapping }, 'PUT')).s, 403);
    assert.equal((await call('own', '/shoots/canva/template', { brand_template_id: 'BT2', mapping: { x: 'unit_cost' } }, 'PUT')).s, 400);
    assert.equal((await call('own', '/shoots/canva/template', { brand_template_id: 'BT2', template_title: 'Infy Çekim Planı', mapping: sd.mapping }, 'PUT')).d.slots, 3);
    const tp = (await call('own', '/shoots/canva/template')).d; assert.equal(tp.connected, true); assert.equal(tp.template.slots, 3);
    const ids = []; for (const [i, dd] of ['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'].entries()) ids.push((await call('own', '/shoots', { date: dd, start_time: `1${i}:00`, end_time: `1${i}:30`, influencer_id: inf.id, brand_id: br.id, location: 'Moda', notes: 'GİZLİ NOT' })).d.id);
    const n0 = CV.autofills.length;
    const r = await call('own', '/shoots/plan/canva-template', { brand_id: br.id, from: '2027-01-01', to: '2027-01-31' });
    assert.equal(r.s, 200, JSON.stringify(r.d)); assert.equal(r.d.rows, 4); assert.equal(r.d.designs.length, 2, '3 çekimlik şablonda 4 çekim → 2 tasarım');
    const sent = CV.autofills.slice(n0);
    assert.equal(sent[0].brand_template_id, 'BT2'); assert.ok(sent[0].title.includes('Çekim Planı (1/2)'));
    assert.equal(sent[0].data.Marka.text, br.name); assert.equal(sent[0].data.cekim1_saat.text, '10:00–10:30'); assert.equal(sent[0].data.cekim1_mekan.text, 'Moda');
    assert.ok(sent[0].data.cekim1_tarih.text.includes('Ocak')); assert.ok(sent[0].data.donem.text.includes('10 Ocak') && sent[0].data.donem.text.includes('13 Ocak'));
    assert.equal(sent[1].data.tarih3.text, ' ', 'ikinci tasarımda boş satır temizlenir'); assert.ok(!('fiyat1' in sent[0].data));
    assert.ok(!/GİZLİ NOT|unit_cost|buy_price/.test(JSON.stringify(sent)), 'iç not / alış Canva’ya gitmez');
    const des = (await call('own', '/shoots/canva/designs')).d; assert.equal(des.length, 2); assert.ok(des[0].edit_url && !('job_id' in des[0]));
    for (const id of ids) assert.equal((await call('own', '/shoots/' + id, null, 'DELETE')).s, 200);
  }
  // Teklifler ekranından tek adımda teklif + Canva sunumu
  const brands = (await call('own', '/brands')).d; const br = brands[0];
  assert.equal((await call('pm', '/quotes/compose', { brand_id: br.id, influencer_ids: [], lines: [] })).s, 400);
  assert.equal((await call('pm', '/quotes/compose', { brand_id: br.id, influencer_ids: [five[0]], lines: [{ influencer_id: five[1], item_type: 'reels', qty: 1, unit_price: 100 }] })).s, 400); // seçilmemiş üretici
  assert.equal((await call('pm', '/quotes/compose', { brand_id: br.id, influencer_ids: [five[0]], target_budget: -5, lines: [{ influencer_id: five[0], item_type: 'reels', qty: 1, unit_price: 100 }] })).s, 400); // negatif toplu bütçe
  const comp = await call('pm', '/quotes/compose', { brand_id: br.id, influencer_ids: [five[0], five[2]], package_name: 'Kış Paketi', service_fee_pct: 10, discount: 1000, vat_pct: 20, target_budget: 90000,
    lines: [{ influencer_id: five[0], item_type: 'reels', qty: 2, unit_price: 35000, unit_cost: 1 }, { influencer_id: five[2], item_type: 'story', qty: 3, unit_price: 0 }, { influencer_id: null, item_type: 'reklam_hakki', qty: 1, unit_price: 5000 }] });
  assert.equal(comp.s, 200); assert.equal(comp.d.version, 1); assert.equal(comp.d.warnings.length, 1);
  const cq = (await call('own', '/quotes/' + comp.d.id)).d;
  { const lqO = (await call('own', '/influencer-quote-prices')).d, lqP = (await call('pm', '/influencer-quote-prices')).d; // teklif oluşturucu: son teklifteki fiyatlar
    assert.equal(lqO[five[0]].reels.sale, 35000); assert.equal(lqO[five[0]].reels.quote_id, comp.d.id); assert.ok('cost' in lqO[five[0]].reels, 'sahip alışı görür');
    assert.equal(lqP[five[0]].reels.sale, 35000); assert.ok(!('cost' in lqP[five[0]].reels) && !('min' in lqP[five[0]].reels), 'alış yetkisi olmayana alış dönmez'); }
  assert.equal(cq.package_name, 'Kış Paketi'); assert.equal(cq.lines.length, 3); assert.equal(cq.totals.subtotal, 75000); assert.equal(cq.totals.net, 81500); // 75.000 + %10 − 1.000
  const listBuy = (await call('own', '/influencers/' + five[0])).d.prices.find((x) => x.item_type === 'reels').buy_price;
  assert.ok(listBuy > 1); assert.equal(cq.lines[0].unit_cost, listBuy); // PM'in gönderdiği alış (1) yok sayıldı, fiyat listesindeki güncel alış kullanıldı
  assert.ok(!('unit_cost' in (await call('pm', '/quotes/' + comp.d.id)).d.lines[0]));
  assert.ok(!('influencer_pm' in (await call('pm', '/quotes/' + comp.d.id)).d.lines[0]), 'ödeme yöntemi alış görmeyen role gitmez'); assert.ok('influencer_pm' in (await call('own', '/quotes/' + comp.d.id)).d.lines[0]);
  assert.ok('opportunity_id' in (await call('own', '/quotes')).d[0], 'liste gruplama için fırsat kimliği');
  const csl = (await call('own', '/shortlists/' + comp.d.shortlist_id)).d; assert.equal(csl.items.length, 2);
  // Bütçe revizyonu (taslakta) ve tekliften Canva sunumu
  await call('own', '/quotes/' + comp.d.id, { ...cq, lines: cq.lines.map((l) => ({ ...l, unit_price: l.item_type === 'story' ? 4000 : l.unit_price })) }, 'PUT');
  assert.equal((await call('own', '/quotes/' + comp.d.id)).d.totals.subtotal, 87000);
  { // Toplu satış bütçesi teklifle saklanır; teklif sayfasında değişir, listede görünür, yeni sürüme taşınır
    const q1 = (await call('own', '/quotes/' + comp.d.id)).d; assert.equal(q1.target_budget, 90000);
    assert.equal((await call('own', '/quotes/' + comp.d.id, { ...q1, target_budget: 95000 }, 'PUT')).s, 200);
    assert.equal((await call('own', '/quotes/' + comp.d.id)).d.target_budget, 95000); assert.equal((await call('own', '/quotes/' + comp.d.id)).d.totals.subtotal, 87000, 'bütçe alanı satırları değiştirmez');
    assert.equal((await call('own', '/quotes')).d.find((x) => x.id === comp.d.id).target_budget, 95000);
    assert.equal((await call('own', '/quotes/' + comp.d.id, { ...q1, target_budget: 'abc' }, 'PUT')).s, 400);
    const v2 = (await call('own', `/quotes/${comp.d.id}/version`, {})).d.id; assert.equal((await call('own', '/quotes/' + v2)).d.target_budget, 95000);
    await call('own', '/bulk-delete', { items: [{ kind: 'quote', id: v2 }] }); }
  { // Sade müşteri çıktısı: tutar = satış (hizmet bedeli + indirim orantılı dahil), birim fiyat / ara toplam / ayrı ajans bedeli satırı yok; kullanıcı adı Instagram profiline bağlı
    const ex = (await call('own', `/quotes/${comp.d.id}/export`)).d; const t = (await call('own', '/quotes/' + comp.d.id)).d.totals;
    assert.ok(!/Birim|Ara toplam|hizmet bedeli|Sürüm/i.test(ex), 'birim fiyat, ara toplam, ajans bedeli satırı ve sürüm yazılmaz');
    assert.match(ex, /href="https:\/\/www\.instagram\.com\/[^"]+\/"[^>]*>@/, 'kullanıcı adı Instagram profil bağlantısı');
    const amts = [...ex.matchAll(/<td class=n>([^<]+)<\/td><\/tr>/g)].map((m) => m[1]); const parse = (x) => Number(x.replace(/[^\d,]/g, '').replace(',', '.'));
    const lineSum = amts.slice(0, -3).reduce((a, x) => a + parse(x), 0); assert.equal(Math.round(lineSum * 100) / 100, t.net, 'satır tutarları KDV hariç toplama eşit');
    assert.equal(parse(amts.at(-3)), t.net); }
  CV.autofills.length = 0;
  const qaf = (await call('own', `/quotes/${comp.d.id}/canva/autofill`, {})).d; assert.equal(qaf.designs.length, 1); assert.equal(qaf.designs[0].status, 'success');
  assert.ok(CV.autofills[0].title.includes('Kış Paketi') && !/\bv\d/.test(CV.autofills[0].title), 'sürüm eki yok'); assert.ok(!/unit_cost|buy_price/.test(JSON.stringify(CV.autofills)) && !JSON.stringify(CV.autofills).includes(listBuy.toLocaleString('tr-TR') + ','));
  assert.ok(JSON.stringify(CV.autofills[0].data).includes('70.000')); // 2 × 35.000 satış fiyatı
  // Tekli bütçe şablonu: ayrı şablon, kişi başı bedel (hizmet bedeli + indirim orantılı, KDV hariç)
  { const ds3 = (await call('own', '/canva/brand-templates/BT3/dataset?kind=tekli')).d; assert.equal(ds3.mapping.inf1_fiyat_kisa, 'inf1.fiyat_kisa');
    assert.equal((await call('own', '/canva/settings', { brand_template_id: 'BT3', template_title: 'Infy Tekli', mapping: ds3.mapping, kind: 'tekli' }, 'PUT')).d.slots, 2);
    const st = (await call('own', '/integrations/canva')).d; assert.equal(st.template.id, 'BT1'); assert.equal(st.template_tekli.id, 'BT3');
    CV.autofills.length = 0; const t1 = (await call('own', `/quotes/${comp.d.id}/canva/autofill`, { tpl: 'tekli' })).d; assert.equal(t1.tpl, 'tekli'); assert.equal(t1.designs.length, 1);
    assert.ok(t1.warnings.some((w) => /logo yok/.test(w)), 'logosu olmayan marka için uyarı döner');
    assert.equal(CV.autofills[0].brand_template_id, 'BT3'); const prices = [CV.autofills[0].data.inf1_fiyat_kisa.text, CV.autofills[0].data.inf2_fiyat_kisa.text].sort();
    assert.deepEqual(prices, ['13.062₺', '76.195₺']); // 70.000 ve 12.000 satış × 94.700 / 87.000
    assert.ok(!JSON.stringify(CV.autofills[0]).includes(listBuy.toLocaleString('tr-TR')), 'alış tekli sunuma girmez');
    CV.autofills.length = 0; await call('own', `/quotes/${comp.d.id}/canva/autofill`, {}); assert.equal(CV.autofills[0].brand_template_id, 'BT1'); // varsayılan toplu
  }
  assert.equal((await call('own', `/quotes/${comp.d.id}/canva/designs`)).d.length, 3); // toplu + tekli + toplu
  assert.ok(!('logo' in CV.autofills[0].data)); // markanın logosu yokken alan boş bırakılır
  // Marka logosu: yükle, doğrula, Canva sunumuna taşı
  const lg = (await call('own', '/uploads', { filename: 'logo.png', data: png.toString('base64') })).d.url;
  const lgRes = await fetch(`http://localhost:${PORT}${lg}`); assert.match(lgRes.headers.get('content-security-policy') || '', /sandbox/);
  assert.equal((await call('own', '/brands', { name: 'Logolu Kafe', logo_url: 'javascript:alert(1)' })).s, 400);
  const nbr = await call('own', '/brands', { name: 'Logolu Kafe', sector: 'Kafe', logo_url: lg }); assert.equal(nbr.s, 200);
  assert.equal((await call('own', '/brands/' + nbr.d.id)).d.logo_url, lg);
  assert.equal((await call('pm', '/brands/' + br.id, { logo_url: 'data:image/svg+xml,<svg onload=alert(1)>' }, 'PUT')).s, 400);
  await call('pm', '/brands/' + br.id, { logo_url: lg }, 'PUT'); const brAfter = (await call('own', '/brands/' + br.id)).d;
  assert.equal(brAfter.logo_url, lg); assert.equal(brAfter.name, br.name); assert.equal(brAfter.est_budget, br.est_budget); // diğer alanlar korunur
  CV.autofills.length = 0; const upBefore = CV.assetUploads;
  await call('own', `/quotes/${comp.d.id}/canva/autofill`, {});
  assert.equal(CV.autofills[0].data.logo?.type, 'image'); assert.ok(CV.assetUploads >= upBefore); // aynı görsel daha önce yüklendiyse önbellekten
  await call('own', '/brands/' + br.id, { logo_url: '' }, 'PUT'); assert.equal((await call('own', '/brands/' + br.id)).d.logo_url, null);
  // Çekim planını Canva'ya düzenlenebilir tasarım olarak aktar (marka şablonu gerekmez)
  { const infx = (await call('own', '/influencers')).d[0]; const sx = (await call('own', '/shoots', { date: '2026-12-20', start_time: '11:00', influencer_id: infx.id, brand_id: br.id })).d.id;
    const imp = await call('own', '/shoots/plan/canva', { brand_id: br.id, from: '2026-12-01', to: '2026-12-31' }); assert.equal(imp.s, 200, JSON.stringify(imp.d));
    assert.equal(imp.d.edit_url, 'https://www.canva.com/d/imp1/edit'); assert.equal(CV.importPdf, '%PDF-'); assert.equal(CV.importMeta.mime_type, 'application/pdf');
    assert.ok(Buffer.from(CV.importMeta.title_base64, 'base64').toString().includes('Çekim Planı'));
    await call('own', '/shoots/' + sx, null, 'DELETE'); }
  // Belgeler Canva'ya otomatik kaydedilir: indirince arka planda kopya; içerik aynıysa yeni kopya açılmaz, değişince açılır
  { const infx = (await call('own', '/influencers')).d[0];
    const pidC = (await call('own', '/shoots/bulk', { brand_id: br.id, plan_title: 'Canva oto', items: [{ influencer_id: infx.id, date: '2027-05-01' }] })).d.plan_id;
    const waitCv = async (kind) => { for (let i = 0; i < 40; i++) { const d = (await call('own', `/shares/canva?kind=${kind}&ref_id=${pidC}`)).d; if (d.designs[0] && d.designs[0].status !== 'in_progress') return d; await new Promise((r) => setTimeout(r, 150)); } throw new Error('canva kaydı bitmedi'); };
    const n0 = CV.imports;
    const dl = await fetch(`${B}/shoot-plans/${pidC}/pdf`, { headers: { cookie: jar.own } }); assert.equal(dl.status, 200); await dl.arrayBuffer();
    let cv = await waitCv('shoot_plan'); assert.equal(cv.connected, true); assert.equal(cv.designs[0].status, 'success'); assert.equal(cv.designs[0].current, true); assert.equal(cv.designs[0].edit_url, 'https://www.canva.com/d/imp1/edit'); assert.equal(CV.imports, n0 + 1);
    await (await fetch(`${B}/shoot-plans/${pidC}/pdf`, { headers: { cookie: jar.own } })).arrayBuffer();
    assert.equal((await call('own', '/shares', { kind: 'shoot_plan', ref_id: pidC })).s, 200); await new Promise((r) => setTimeout(r, 400));
    assert.equal(CV.imports, n0 + 1, 'içerik aynıysa Canva’ya ikinci kopya açılmaz');
    await call('own', '/shoot-plans/' + pidC, { title: 'Canva oto 2' }, 'PUT');
    assert.equal((await call('own', `/shares/canva?kind=shoot_plan&ref_id=${pidC}`)).d.designs[0].current, false, 'panelde değişiklik var');
    const cn = await call('own', '/shares/canva', { kind: 'shoot_plan', ref_id: pidC }); assert.equal(cn.s, 200); assert.equal(CV.imports, n0 + 2); assert.equal((await call('own', `/shares/canva?kind=shoot_plan&ref_id=${pidC}`)).d.designs[0].current, true);
    assert.equal((await call('own', '/shares/canva', { kind: 'shoot_info', ref_id: pidC })).s, 200); assert.equal(CV.imports, n0 + 3);
    assert.equal((await call('fin', '/shares/canva', { kind: 'shoot_info', ref_id: pidC })).s, 403);
    await call('own', '/shoot-plans/' + pidC, null, 'DELETE'); }
  // Bağlantıyı kes
  await call('own', '/integrations/canva/disconnect', {});
  assert.equal((await call('own', '/integrations')).d.canva.connected, false);
  assert.equal((await call('own', `/campaigns/${camp}/canva/autofill`, {})).s, 400);
  ok('Canva: OAuth + PKCE (s256, 127.0.0.1 dönüşü, tek kullanımlık state), şifreli token, şablon alanları otomatik eşlendi, 5 üretici 3 tasarıma bölündü, fotoğraf bir kez yüklendi, alış fiyatı gönderilmedi, süresi dolan token yenilendi, PDF kampanya dosyalarına eklendi; Teklifler ekranından marka+üretici seçimiyle bütçeli teklif (alış fiyatı sunucudan) ve tekliften Canva sunumu oluşturuldu; marka logosu yüklendi, güvensiz adresler reddedildi, logo Canva şablonuna taşındı');
}
// Onaylı teklifi revize et: influencer/bütçe sonradan değişir; yeni sürüm onaylı, kampanya + içerik + ödemeler + çekim planı + rapor + teklif linki güncellenir
{
  const brR = (await call('own', '/brands')).d.at(-1);
  const cR = await call('own', '/quotes/compose', { brand_id: brR.id, influencer_ids: [five[3], five[4]], package_name: 'Revize Paketi', vat_pct: 20,
    lines: [{ influencer_id: five[3], item_type: 'reels', qty: 1, unit_price: 30000, unit_cost: 20000 }, { influencer_id: five[4], item_type: 'reels', qty: 2, unit_price: 20000, unit_cost: 12000 }] });
  assert.equal(cR.s, 200, JSON.stringify(cR.d)); const q1 = cR.d.id;
  assert.equal((await call('own', `/quotes/${q1}/revise`, { lines: [] })).s, 409, 'bekleyen teklif revize edilmez (doğrudan düzenlenir)');
  const ap = (await call('own', `/quotes/${q1}/approve`, {})).d; const cmp = ap.campaign_id; assert.ok(cmp && ap.shoot_plan?.id && ap.report?.id);
  const wsh = (await call('own', '/shares', { kind: 'quote_web', ref_id: q1, opts: { title: 'Revize testi', valid_until: '2027-02-01', mode: 'satir', terms: ['x'] } })).d;
  let cd = (await call('own', '/campaigns/' + cmp)).d; const d4 = cd.deliverables.filter((d) => d.influencer_id === five[4]); assert.equal(d4.length, 2);
  assert.equal((await call('own', '/deliverables/' + d4[0].id, { status: 'yayinda', link: 'https://www.instagram.com/reel/YAYIN1/' }, 'PUT')).s, 200); // biri yayında: silinmez
  assert.equal((await call('fin', `/quotes/${q1}/revise`, { lines: [] })).s, 403);
  // five[4] çıkar, five[0] ekle, five[3] alış/satış değişti
  const rv = await call('own', `/quotes/${q1}/revise`, { target_budget: 80000, lines: [{ influencer_id: five[3], item_type: 'reels', qty: 1, unit_price: 35000, unit_cost: 22000 }, { influencer_id: five[0], item_type: 'reels', qty: 1, unit_price: 45000, unit_cost: 25000 }, { influencer_id: five[0], item_type: 'story', qty: 2, unit_price: 0, unit_cost: 0 }] });
  assert.equal(rv.s, 200, JSON.stringify(rv.d)); const q2 = rv.d.id; assert.equal(rv.d.version, 2); assert.equal(rv.d.net_after, 80000); assert.equal(rv.d.net_before, 70000);
  assert.ok(rv.d.warnings.some((w) => /yayınlandığı/.test(w)), JSON.stringify(rv.d.warnings));
  const o1 = (await call('own', '/quotes/' + q1)).d, n2 = (await call('own', '/quotes/' + q2)).d;
  assert.equal(o1.status, 'revize edildi'); assert.equal(o1.revised_to, q2); assert.equal(o1.lines.length, 2, 'eski sürüm korunur');
  assert.equal(n2.status, 'onaylandı'); assert.equal(n2.campaign.id, cmp); assert.equal(n2.target_budget, 80000); assert.equal(n2.shoot_plan.id, ap.shoot_plan.id); assert.equal(n2.report.id, ap.report.id);
  cd = (await call('own', '/campaigns/' + cmp)).d; assert.equal(cd.quote_id, q2); assert.equal(cd.budget, 80000);
  assert.equal(cd.deliverables.filter((d) => d.influencer_id === five[4]).length, 1, 'yayındaki içerik kaldı, taslak silindi');
  assert.equal(cd.deliverables.filter((d) => d.influencer_id === five[0] && d.type === 'reels').length, 1); assert.equal(cd.deliverables.filter((d) => d.influencer_id === five[0] && d.type === 'story').length, 2);
  const pays = ((await call('own', '/payables')).d.rows || (await call('own', '/payables')).d).filter((x) => x.campaign_id === cmp && x.source === 'teklif');
  assert.equal(pays.find((x) => x.influencer_id === five[3]).amount, 22000); assert.equal(pays.find((x) => x.influencer_id === five[4]).status, 'iptal'); assert.equal(pays.find((x) => x.influencer_id === five[0]).amount, 25000);
  const sp = (await call('own', '/shoot-plans/' + ap.shoot_plan.id)).d; const spInf = new Set(sp.rows.concat(sp.undated || []).map((r) => r.influencer_id));
  assert.ok(spInf.has(five[0]) && !spInf.has(five[4]) && spInf.has(five[3]), 'çekim planı eşitlendi');
  const rp = (await call('own', '/reports/' + ap.report.id)).d; assert.ok(rp.posts.some((x) => x.influencer_id === five[0]) && !rp.posts.some((x) => x.influencer_id === five[4]));
  assert.ok((await call('own', `/shares?kind=quote_web&ref_id=${q2}`)).d.some((x) => x.token === wsh.token), 'teklif linki yeni sürüme taşındı');
  const wv = await fetch(`http://localhost:${PORT}/s/${wsh.token}`).then((r) => r.text()); assert.ok(wv.includes("35.000") && wv.includes("45.000"), "link yeni fiyatı gösterir");
  assert.equal((await call('own', `/quotes/${q1}/revise`, { lines: [{ influencer_id: five[3], item_type: 'reels', qty: 1, unit_price: 1 }] })).s, 409, 'eski sürüm tekrar revize edilmez');
  assert.equal((await call('own', `/quotes/${q1}/status`, { status: 'bekliyor' })).s, 409); assert.equal((await call('own', `/quotes/${q1}/approve`, {})).s, 409);
  const rv2 = await call('own', `/quotes/${q2}/revise`, { lines: [{ influencer_id: five[3], item_type: 'reels', qty: 1, unit_price: 35000 }, { influencer_id: five[0], item_type: 'reels', qty: 1, unit_price: 50000 }] }); assert.equal(rv2.s, 200);
  assert.equal((await call('own', '/campaigns/' + cmp)).d.quote_id, rv2.d.id); assert.equal(((await call('own', '/quotes/' + rv2.d.id)).d.lines.find((l) => l.influencer_id === five[0])).unit_cost, 25000, 'alış girilmezse önceki sürümün alışı korunur');
  assert.equal((await call('own', '/campaigns/' + cmp)).d.deliverables.filter((d) => d.influencer_id === five[0] && d.type === 'story').length, 0, 'çıkarılan taslak içerikler silinir');
}
{ // Onaylı sürümden sonra açılan bekleyen sürüm onaylanınca onun yerine geçer (409 değil)
  const brR = (await call('own', '/brands', { name: 'Sürüm Test Markası' })).d; assert.ok(brR.id, JSON.stringify(brR));
  const c1 = (await call('own', '/quotes/compose', { brand_id: brR.id, influencer_ids: [five[1], five[2]], package_name: 'Sürüm Paketi', lines: [{ influencer_id: five[1], item_type: 'reels', qty: 1, unit_price: 10000, unit_cost: 6000 }, { influencer_id: five[2], item_type: 'reels', qty: 1, unit_price: 10000, unit_cost: 6000 }] })).d;
  const a1 = (await call('own', `/quotes/${c1.id}/approve`, {})).d;
  const v2 = (await call('own', `/quotes/${c1.id}/version`, {})).d.id;
  assert.equal((await call('own', '/quotes/' + v2, { currency: 'TRY', vat_pct: 20, service_fee_pct: 0, discount: 0, payment_term: '30 gün', valid_until: '2027-02-01', ad_usage_months: '', client_notes: '', internal_notes: '', lines: [{ influencer_id: five[1], item_type: 'reels', qty: 1, unit_price: 12000, unit_cost: 5000 }] }, 'PUT')).s, 200);
  const a2 = await call('own', `/quotes/${v2}/status`, { status: 'onaylandı' }); assert.equal(a2.s, 200, JSON.stringify(a2.d)); assert.equal(a2.d.replaced.id, c1.id);
  assert.equal((await call('own', '/quotes/' + c1.id)).d.status, 'revize edildi');
  { const v3 = (await call('own', `/quotes/${v2}/version`, {})).d.id; const v4 = (await call('own', `/quotes/${v3}/version`, {})).d.id; assert.equal((await call('own', `/quotes/${v4}/approve`, {})).s, 200);
    assert.equal((await call('own', '/quotes/' + v3)).d.status, 'revize edildi', 'eski bekleyen kopya kapanır'); assert.equal((await call('own', '/quotes/' + v3)).d.revised_to, v4); }
  const n2 = (await call('own', '/quotes/' + v2)).d; assert.equal(n2.status, 'revize edildi'); assert.ok(n2.revised_to); const n4 = (await call('own', '/quotes/' + n2.revised_to)).d; assert.equal(n4.status, 'onaylandı'); assert.equal(n4.campaign.id, a1.campaign_id);
  assert.equal((await call('own', '/campaigns/' + a1.campaign_id)).d.budget, 12000);
  const ps = ((await call('own', '/payables')).d.rows || (await call('own', '/payables')).d).filter((x) => x.campaign_id === a1.campaign_id);
  assert.equal(ps.find((x) => x.influencer_id === five[1]).amount, 5000); assert.equal(ps.find((x) => x.influencer_id === five[2]).status, 'iptal');
}
{ // Sistem durumu: yalnız sahip; arka plan işleri ve hata kaydı
  const sy = await call('own', '/admin/system'); assert.equal(sy.s, 200, JSON.stringify(sy.d)); assert.ok(Array.isArray(sy.d.errors) && sy.d.jobs.some((j) => j.name === 'Günlük yedek'));
  assert.equal((await call('pm', '/admin/system')).s, 403); assert.equal((await call('pm', '/admin/system/errors', {}, 'DELETE')).s, 403);
  assert.equal((await call('own', '/admin/system/errors', {}, 'DELETE')).s, 200);
}
{ // Havuz listesi toplu sorgularla: hesaplar/fiyatlar/belgeler profil uç noktasıyla aynı (meta_data yerine yalnız `meta: 1`), alış yetkisizde yok
  const L = (await call('own', '/influencers')).d; assert.ok(L.length >= 5);
  for (const li of L.filter((x) => five.includes(x.id) || x.accounts.some((a) => a.meta)).slice(0, 8)) {
    const d = (await call('own', '/influencers/' + li.id)).d;
    const accD = d.accounts.map(({ meta_data, ...a }) => ({ ...a, ...(meta_data ? { meta: 1 } : {}) }));
    assert.deepEqual(li.accounts.map((a) => ({ ...a })).sort((a, b) => a.id - b.id), accD.sort((a, b) => a.id - b.id), 'hesaplar aynı: ' + li.name);
    assert.deepEqual(li.prices, d.prices, 'fiyatlar aynı'); assert.deepEqual(li.files, d.files, 'belgeler aynı');
    assert.ok(!li.accounts.some((a) => 'meta_data' in a));
  }
  const Lp = (await call('pm', '/influencers')).d; assert.ok(Lp.length && Lp.every((i) => !('list_budget' in i) && i.prices.every((p) => !('buy_price' in p))), 'alış görmeyen rolde bütçe/alış yok');
}
{ // “Stopaj dahil” alış: girilen tutar brüttür; net = brüt × (1 − oran) saklanır, stopaj ayrı hesaplanır; kayıtta işaret korunur
  const brS = (await call('own', '/brands', { name: 'Stopaj Test Markası' })).d;
  const before2 = (await call('own', '/influencers/' + five[2])).d.payment_method; assert.equal((await call('own', '/influencers/' + five[2], { payment_method: 'gider_pusulasi' }, 'PUT')).s, 200);
  const before1 = (await call('own', '/influencers/' + five[1])).d.payment_method; assert.equal((await call('own', '/influencers/' + five[1], { payment_method: 'istisna' }, 'PUT')).s, 200);
  const cS = await call('own', '/quotes/compose', { brand_id: brS.id, influencer_ids: [five[1], five[2], five[3]], package_name: 'Stopaj Paketi', lines: [
    { influencer_id: five[1], item_type: 'reels', qty: 1, unit_price: 30000, unit_cost: 20000, cost_incl_wh: 1 },
    { influencer_id: five[2], item_type: 'reels', qty: 2, unit_price: 20000, unit_cost: 10000, cost_incl_wh: 1 },
    { influencer_id: five[3], item_type: 'reels', qty: 1, unit_price: 10000, unit_cost: 5000, cost_incl_wh: 1 }] });
  assert.equal(cS.s, 200, JSON.stringify(cS.d));
  let qs = (await call('own', '/quotes/' + cS.d.id)).d; const L = (iid) => qs.lines.find((l) => l.influencer_id === iid);
  assert.equal(L(five[1]).unit_cost, 17000); assert.equal(L(five[1]).cost_incl_wh, 1, 'istisna: 20.000 stopaj dahil → net 17.000');
  assert.equal(L(five[2]).unit_cost, 9000); assert.equal(L(five[2]).cost_incl_wh, 1, 'gider pusulası: 10.000 → net 9.000');
  const pm3 = (await call('own', '/influencers/' + five[3])).d.payment_method;
  if (!['istisna', 'gider_pusulasi'].includes(pm3)) { assert.equal(L(five[3]).unit_cost, 5000); assert.equal(L(five[3]).cost_incl_wh, 0, 'stopajsız yöntemde işaret yok sayılır'); }
  assert.equal(qs.totals.withholding, 3000 + 2 * 1000 + (L(five[3]).cost_incl_wh ? 0 : qs.totals.withholding - 5000), 'stopaj = brüt − net: 3.000 + 2×1.000');
  assert.equal(qs.totals.cost, 17000 + 18000 + L(five[3]).unit_cost);
  // Kaydet: istemci stopaj dahil tutarı yine brüt gönderir; işaretsiz gönderirse net kabul edilir
  const put = (lines) => call('own', '/quotes/' + cS.d.id, { currency: 'TRY', vat_pct: 20, service_fee_pct: 0, discount: 0, payment_term: '30 gün', valid_until: '2027-02-01', ad_usage_months: '', client_notes: '', internal_notes: '', lines }, 'PUT');
  assert.equal((await put([{ influencer_id: five[1], item_type: 'reels', qty: 1, unit_price: 30000, unit_cost: 23530, cost_incl_wh: 1 }, { influencer_id: five[2], item_type: 'reels', qty: 2, unit_price: 20000 }])).s, 200);
  qs = (await call('own', '/quotes/' + cS.d.id)).d; assert.equal(L(five[1]).unit_cost, 20000.5); assert.equal(L(five[2]).unit_cost, 9000); assert.equal(L(five[2]).cost_incl_wh, 1, 'alış gönderilmezse önceki alış ve işaret korunur');
  assert.equal((await put([{ influencer_id: five[1], item_type: 'reels', qty: 1, unit_price: 30000, unit_cost: 20000, cost_incl_wh: 0 }])).s, 200);
  qs = (await call('own', '/quotes/' + cS.d.id)).d; assert.equal(L(five[1]).unit_cost, 20000); assert.equal(L(five[1]).cost_incl_wh, 0); assert.equal(qs.totals.withholding, 3529.41);
  assert.equal((await call('own', '/influencers/' + five[1], { payment_method: before1 || '' }, 'PUT')).s, 200); assert.equal((await call('own', '/influencers/' + five[2], { payment_method: before2 || '' }, 'PUT')).s, 200);
}
ok('Onaylı teklif revizyonu: yeni sürüm onaylı, eski sürüm korunur; kampanya, içerikler (yayındaki kalır), influencer ödemeleri (bekleyen güncellenir/iptal/yeni), taslak çekim planı, taslak rapor ve teklif linki güncellendi; yetki ve eski sürüm engelleri');
// 20. Raporlar: Instagram video linkleri, herkese açık veri, sıralamalar, geçmiş karşılaştırma, yapay zekâ yorumu
{
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const infAll = (await call('own', '/influencers')).d;
  const hOf = (id) => infAll.find((i) => i.id === id).accounts.find((a) => a.platform === 'instagram').handle.replace(/^@/, '').toLowerCase();
  const [h0, h1, h2] = [hOf(five[0]), hOf(five[1]), hOf(five[2])];
  const pm = (code, views, likes, comments, ts) => ({ id: 'M' + code, permalink: `https://www.instagram.com/reel/${code}/`, media_type: 'VIDEO', media_product_type: 'REELS', timestamp: ts || '2026-11-10T10:00:00+0000', view_count: views, ...(likes == null ? {} : { like_count: likes }), comments_count: comments });
  IGDATA[h0] = { followers: 190000, media: [pm('ZZZ000zz', 1, 1, 1), pm('AAA111aa', 50000, 2500, 120), pm('YYY000yy', 1, 1, 1), pm('CCC333cc', 30000, 1500, 60)] }; // CCC 2. sayfada
  IGDATA[h1] = { followers: 520000, media: [pm('BBB222bb', 90000, 3000, 200, '2026-11-12T10:00:00+0000')] };
  IGDATA[h2] = { followers: 98000, media: [pm('HID444dd', 20000, null, 40)] };
  const brandsR = (await call('own', '/brands')).d; const rb = brandsR.find((b) => b.name === 'Logolu Kafe') || brandsR[0];
  // Influencer profilinden Instagram güncelle: takipçi Meta'dan yazılır; fotoğraf yoksa anlaşılır hata; yetkisiz rol yazamaz; bilinmeyen hesap 422
  {
    assert.equal((await call('fin', `/influencers/${five[1]}/instagram-refresh`, { what: 'followers' })).s, 403);
    const rf = await call('own', `/influencers/${five[1]}/instagram-refresh`, { what: 'followers' }); assert.equal(rf.s, 200, JSON.stringify(rf.d));
    assert.equal(rf.d.accounts[0].followers, 520000);
    const acc1 = (await call('own', '/influencers/' + five[1])).d.accounts.find((a) => a.platform === 'instagram');
    assert.equal(acc1.followers, 520000); assert.equal(acc1.metric_source, 'Instagram (Meta)');
    const rp = await call('own', `/influencers/${five[1]}/instagram-refresh`, { what: 'photo' }); assert.equal(rp.s, 422); assert.match(rp.d.error, /fotoğraf/);
    const nobody = (await call('own', '/influencers', { name: 'IG Yok Kişi', handle: 'olmayanhesap_xyz', platform: 'instagram' })).d.id;
    const rn = await call('own', `/influencers/${nobody}/instagram-refresh`, {}); assert.equal(rn.s, 422); assert.match(rn.d.error, /işletme\/içerik üreticisi/);
    assert.equal((await call('own', '/instagram/status')).d.configured, true);
    await call('own', '/bulk-delete', { items: [{ kind: 'influencer', id: nobody }] });
    // Adı kullanıcı adıyla aynı olan kayıt Instagram'daki görünen adı alır; elle girilmiş ad ezilmez
    IGDATA.adsizhesap = { followers: 41000, name: 'Sude Ilgın Şak', media: [] };
    const ad = (await call('own', '/influencers', { name: 'adsizhesap', handle: 'adsizhesap', platform: 'instagram', categories: 'Lifestyle' })).d.id;
    const ra = await call('own', `/influencers/${ad}/instagram-refresh`, { what: 'followers' }); assert.equal(ra.s, 200, JSON.stringify(ra.d)); assert.equal(ra.d.name, 'Sude Ilgın Şak');
    assert.equal((await call('own', '/influencers/' + ad)).d.name, 'Sude Ilgın Şak');
    IGDATA.adsizhesap.name = 'Başka Ad'; await call('own', `/influencers/${ad}/instagram-refresh`, { what: 'followers' }); assert.equal((await call('own', '/influencers/' + ad)).d.name, 'Sude Ilgın Şak');
    const cats = (await call('own', '/influencer-categories')).d; assert.ok(cats.some((c) => c.name === 'Lifestyle' && c.n >= 1));
    await call('own', '/bulk-delete', { items: [{ kind: 'influencer', id: ad }] });
    ok('Instagram güncelle: kullanıcı adıyla kayıtlı influencer görünen adını alır (elle girilen ad korunur); kategori listesi');
  }
  // Doğrulama
  assert.equal((await call('pm', '/reports', { posts: [{ url: 'https://www.instagram.com/reel/AAA111aa/' }] })).s, 400); // marka yok
  assert.equal((await call('pm', '/reports', { brand_id: rb.id, posts: [] })).s, 400);
  assert.equal((await call('pm', '/reports', { brand_id: rb.id, posts: [{ url: 'https://www.instagram.com/explore/tags/kahve/' }] })).s, 400); // video kodu yok, profil de değil
  assert.equal((await call('pm', '/reports', { brand_id: rb.id, posts: [{ handle: 'gecersiz kullanici!' }] })).s, 400);
  assert.equal((await call('pm', '/reports', { brand_id: rb.id, posts: [{ url: 'javascript:alert(1)' }] })).s, 400);
  assert.equal((await call('pm', '/reports', { brand_id: rb.id, posts: [{ url: 'https://www.instagram.com/reel/AAA111aa/' }, { url: 'https://instagram.com/reels/AAA111aa/?igsh=x' }] })).s, 400); // aynı video
  assert.equal((await call('fin', '/reports', { brand_id: rb.id, posts: [{ url: 'https://www.instagram.com/reel/AAA111aa/' }] })).s, 403);
  // Geçmiş: aynı markayla daha önceki bir rapor (elle girilmiş değerler)
  const old = await call('pm', '/reports', { brand_id: rb.id, title: 'Ekim', period_start: '2026-10-01', period_end: '2026-10-31', fetch: false, posts: [{ url: 'https://www.instagram.com/reel/OLD555ee/', influencer_id: five[0], views: 10000, likes: 400, comments: 20 }] });
  assert.equal(old.s, 200); assert.equal(old.d.fetch, null);
  // Yeni rapor: 1. satır + "video linki ekle" ile eklenen satırlar
  IGCALLS.length = 0;
  const rep = await call('pm', '/reports', { brand_id: rb.id, title: 'Kasım lansmanı', period_start: '2026-11-01', period_end: '2026-11-30', notes: 'GIZLI-IC-NOT',
    posts: [{ url: 'https://www.instagram.com/reel/AAA111aa/?igsh=abc', influencer_id: five[0] }, { url: `https://www.instagram.com/${h1}/reel/BBB222bb/` }, { url: 'https://www.instagram.com/reel/CCC333cc/', handle: '@' + h0 },
      { url: 'https://www.instagram.com/p/HID444dd/', influencer_id: five[2] }, { url: 'https://www.instagram.com/reel/GGG666gg/', handle: 'gizlihesap' }] });
  assert.equal(rep.s, 200); assert.equal(rep.d.fetch.configured, true); assert.equal(rep.d.fetch.updated, 4); assert.equal(rep.d.fetch.errors.length, 1);
  assert.equal(IGCALLS.filter((c) => c.handle === h0).length, 2); // ikinci sayfaya geçildi, aynı hesap için tek arama zinciri
  let v = (await call('own', '/reports/' + rep.d.id)).d;
  const P = Object.fromEntries(v.posts.map((p) => [p.shortcode, p]));
  assert.equal(P.BBB222bb.influencer_id, five[1]); assert.equal(P.CCC333cc.influencer_id, five[0]); // bağlantıdaki ve elle yazılan kullanıcı adından eşleşti
  assert.equal(P.AAA111aa.views, 50000); assert.equal(P.AAA111aa.likes, 2500); assert.equal(P.AAA111aa.sources.views, 'instagram'); assert.equal(P.AAA111aa.posted_at, '2026-11-10');
  assert.equal(P.AAA111aa.url, 'https://www.instagram.com/reel/AAA111aa/'); // izleme parametresi atıldı
  assert.equal(P.HID444dd.likes, null); assert.match(P.HID444dd.fetch_error, /gizlenmiş/);
  assert.match(P.GGG666gg.fetch_error, /bulunamadı|işletme/); assert.equal(P.GGG666gg.views, null);
  assert.equal(infAll.length > 0 && (await call('own', '/influencers/' + five[1])).d.accounts.find((a) => a.platform === 'instagram').followers, 520000);
  // Sıralamalar (kişi bazında toplam) ve toplu sonuçlar
  assert.deepEqual(v.rankings.views.filter((x) => x.value != null).map((x) => [x.influencer_id, x.value]), [[five[1], 90000], [five[0], 80000], [five[2], 20000]]);
  assert.equal(v.rankings.views.find((x) => x.influencer_id === five[0]).posts, 2);
  assert.equal(v.rankings.saves.every((x) => x.value == null), true); // kaydetme herkese açık değil
  assert.equal(v.totals.views, 190000); assert.equal(v.totals.likes, 7000); assert.equal(v.gaps.no_saves_shares, 5); assert.equal(v.gaps.unmatched, 1);
  // Geçmişle karşılaştırma: five[0] önceki işte 10.000 izlenme → şimdi video başına 40.000
  const c0 = v.comparison.find((x) => x.influencer_id === five[0]);
  assert.equal(c0.current.avg_views, 40000); assert.equal(c0.same_brand.posts, 1); assert.equal(c0.same_brand.delta_views, 300); assert.equal(c0.same_brand.status.key, 'ustunde');
  assert.equal(c0.history.posts, 2); assert.equal(c0.history.delta_views, -27.27); assert.equal(c0.status.key, 'ortalama'); // kampanyadaki 100.000 izlenmeli içerik genel ortalamayı yükseltiyor
  assert.equal(v.comparison.find((x) => x.influencer_id === five[1]).same_brand.status.key, 'yok'); // bu markayla ilk iş
  assert.equal(v.brand_comparison.past_posts, 1); assert.equal(v.brand_comparison.delta_views, 375); // 47.500 / 10.000
  // Kaydetme/gönderme elle; değiştirilen değer "elle" olur, yeni satır eklenir, silinen satır kalkar
  { // hesabı bulunamayan videoda hesap değiştirilince eski hata temizlenir (kayıt sonrası arayüz yeniden çeker); diğer satırın hatası kalır
    const rows = v.posts.map((p) => ({ id: p.id, url: p.url, influencer_id: p.influencer_id, handle: p.shortcode === 'GGG666gg' ? 'baskahesap' : p.handle, ...Object.fromEntries(['views', 'likes', 'comments', 'saves', 'shares'].map((k) => [k, p[k]])) }));
    const v2 = (await call('pm', '/reports/' + rep.d.id, { posts: rows }, 'PUT')).d; const P2 = Object.fromEntries(v2.posts.map((p) => [p.shortcode, p]));
    assert.equal(P2.GGG666gg.handle, 'baskahesap'); assert.equal(P2.GGG666gg.fetch_error, null); assert.match(P2.HID444dd.fetch_error, /gizlenmiş/); }
  const edited = v.posts.filter((p) => p.shortcode !== 'GGG666gg').map((p) => ({ id: p.id, url: p.url, influencer_id: p.influencer_id, handle: p.handle, ...Object.fromEntries(['views', 'likes', 'comments', 'saves', 'shares'].map((k) => [k, p[k]])), ...(p.shortcode === 'AAA111aa' ? { saves: 900, shares: 450 } : {}) }));
  edited.push({ url: 'https://www.instagram.com/reel/NEW777hh/', influencer_id: five[1] });
  v = (await call('pm', '/reports/' + rep.d.id, { posts: edited }, 'PUT')).d;
  assert.equal(v.posts.length, 5); assert.ok(!v.posts.some((p) => p.shortcode === 'GGG666gg'));
  const A1 = v.posts.find((p) => p.shortcode === 'AAA111aa'); assert.equal(A1.saves, 900); assert.equal(A1.sources.saves, 'elle'); assert.equal(A1.sources.views, 'instagram'); assert.equal(A1.views, 50000);
  assert.equal(v.rankings.saves[0].influencer_id, five[0]); assert.equal(v.totals.saves, 900); assert.ok(A1.er_full > 0);
  // Yeniden çekme kaydetme/göndermeyi ezmez
  IGDATA[h0].media[1].view_count = 55000;
  const rf = (await call('pm', `/reports/${rep.d.id}/fetch`, {})).d; assert.equal(rf.report.posts.find((p) => p.shortcode === 'AAA111aa').views, 55000); assert.equal(rf.report.posts.find((p) => p.shortcode === 'AAA111aa').saves, 900);
  // Yetki ve yapay zekâ anahtarı yokken
  assert.equal((await call('fin', '/reports/' + rep.d.id)).s, 200);
  assert.equal((await call('fin', '/reports/' + rep.d.id, { title: 'x' }, 'PUT')).s, 403);
  assert.equal((await call('pm', `/reports/${rep.d.id}/ai`, {})).s, 503);
  assert.equal((await call('pm', `/report-posts/${A1.id}/read`, { image: 'data:image/png;base64,' + png.toString('base64') })).s, 503);
  // Müşteri çıktısı: iç not ve diğer markaların geçmişi yok
  const exp = await fetch(`${B}/reports/${rep.d.id}/export`, { headers: { cookie: jar.own } }); const eh = await exp.text();
  assert.equal(exp.status, 200); assert.ok(eh.includes('Kasım lansmanı') && eh.includes('Kaydetme')); assert.ok(!eh.includes('GIZLI-IC-NOT'));
  // Raporlar ana sayfası: geçmiş analiz
  const ov = (await call('own', '/insights')).d; const o0 = ov.influencers.find((x) => x.influencer_id === five[0]);
  assert.ok(o0.posts >= 3 && o0.works >= 2); assert.ok(ov.brands.some((b) => b.brand_id === rb.id));
  assert.equal((await call('own', '/reports?brand_id=' + rb.id)).d.length, 2);
  // Claude ile yorum: aynı veritabanında Claude anahtarlı sunucu
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  srv = await new Promise((ok) => { const p2 = spawn('node', ['server.js'], { env: { ...process.env, PORT, DB_FILE: DB, AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test-claude-key', ANTHROPIC_BASE_URL: 'http://localhost:3997', META_ACCESS_TOKEN: META_TOKEN, META_GRAPH_BASE: 'http://localhost:3998', META_IG_USER_ID: '17841400000000000', BACKUP_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); p2.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p2); }); });
  claudeReqs.length = 0;
  const ai = (await call('pm', `/reports/${rep.d.id}/ai`, {})); assert.equal(ai.s, 200); assert.match(ai.d.ai.ozet, /ortalamasının/); assert.equal(ai.d.ai_engine, 'claude');
  const sent = JSON.stringify(claudeReqs[0].body); assert.ok(!/buy_price|unit_cost|GIZLI-IC-NOT/.test(sent)); assert.ok(sent.includes('55000') || sent.includes('55.000') || sent.includes('105000'));
  const shot = (await call('pm', `/report-posts/${A1.id}/read`, { image: 'data:image/png;base64,' + png.toString('base64') })).d; assert.equal(shot.proposed.saves, 640); assert.equal(shot.saved, false);
  assert.equal((await call('own', '/reports/' + rep.d.id)).d.posts.find((p) => p.id === A1.id).saves, 900); // okuma kaydetmez
  const ins = (await call('pm', '/insights/ai', {})).d; assert.equal(ins.insight.genel, 'Üreticilerin çoğu istikrarlı.'); assert.equal((await call('own', '/insights')).d.insight.engine, 'claude');
  srv.kill(); await new Promise((r) => setTimeout(r, 300)); srv = await start();
  // Video bağlantısı olmayan sonuç (e-tablodan): kullanıcı adı ya da profil bağlantısı + hikâye görüntülenme + takipçi; profil › Rapor sonuçları
  { const rb2 = (await call('own', '/brands', { name: 'Elle Rapor Markası' })).d.id;
    const m1 = await call('pm', '/reports', { brand_id: rb2, title: 'Elle sonuçlar', fetch: false, posts: [
      { handle: '@' + h0, views: 300000, likes: 9000, comments: 100, saves: 4000, shares: 11000, story_views: 40000, followers: 200000 },
      { url: 'https://www.instagram.com/' + h1 + '/', views: 100000, likes: 1000, comments: 50, story_views: 20000, followers: 100000 },
      { influencer_id: five[2], views: 50000, likes: 500, comments: 10 }] });
    assert.equal(m1.s, 200, JSON.stringify(m1.d)); const mv = (await call('own', '/reports/' + m1.d.id)).d;
    assert.equal(mv.posts.length, 3); assert.ok(mv.posts.every((p) => !p.shortcode && p.influencer_id)); assert.equal(mv.posts[0].story_views, 40000); assert.equal(mv.posts[0].followers, 200000); assert.equal(mv.totals.story_views, 60000);
    assert.equal(mv.gaps.not_fetched, 0, 'elle satırlar Instagram’dan çekilmeyi beklemez'); assert.ok(mv.rankings.story_views[0].value === 40000);
    const up2 = await call('pm', '/reports/' + m1.d.id, { posts: mv.posts.map((p) => ({ id: p.id, url: p.url, influencer_id: p.influencer_id, views: p.views, likes: p.likes, comments: p.comments, saves: p.saves, shares: p.shares, story_views: p.story_views })) }, 'PUT');
    assert.equal(up2.s, 200, JSON.stringify(up2.d)); assert.equal(up2.d.posts.length, 3); assert.equal(up2.d.posts[0].followers, 200000, 'düzenlemede takipçi korunur');
    const rr = (await call('own', `/influencers/${five[0]}/report-results`)).d; const mine = rr.rows.find((x) => x.report_id === m1.d.id);
    assert.ok(mine.views_index > 100 && mine.verdict === 'guclu'); assert.equal(mine.view_rate, 150); assert.equal(mine.story_rate, 20); assert.equal(mine.rank, 1); assert.equal(mine.creators, 3);
    assert.ok(rr.brands.some((b) => b.brand_id === rb2 && b.verdict === 'guclu'));
    const weak = (await call('own', `/influencers/${five[2]}/report-results`)).d.rows.find((x) => x.report_id === m1.d.id); assert.equal(weak.verdict, 'zayif');
    assert.equal((await call('pm', `/influencers/${five[0]}/report-results`)).d.rows[0].cost, undefined, 'maliyet yalnızca inf.cost');
    assert.equal((await call('pm', '/reports/' + m1.d.id, null, 'DELETE')).s, 200); }
  { // Havuz araması: @kullanıcı, profil bağlantısı, ad soyad (boşluk/Türkçe karakter önemsiz), birden çok kelime
    const ci = await call('own', '/influencers', { name: 'sudeilginsak', handle: 'sudeilginsak', platform: 'instagram', city: 'İstanbul', categories: 'Lifestyle' }); assert.equal(ci.s, 200, JSON.stringify(ci.d));
    const S = async (q) => (await call('own', '/influencers?q=' + encodeURIComponent(q))).d.map((x) => x.id);
    for (const q of ['sudeilginsak', '@sudeilginsak', 'https://www.instagram.com/sudeilginsak/', 'instagram.com/sudeilginsak?igsh=abc', 'Sude Ilgın Şak', 'SUDE', 'sude istanbul', 'lifestyle sude'])
      assert.ok((await S(q)).includes(ci.d.id), 'bulunamadı: ' + q);
    assert.ok(!(await S('sude ankara')).includes(ci.d.id));
    await call('own', '/influencers/' + ci.d.id, null, 'DELETE');
    ok('Havuz araması: @kullanıcı adı, profil bağlantısı, boşluklu ad soyad ve birden çok kelimeyle bulur');
  }
  // Yalnızca video bağlantısı (kullanıcı adı yok): hesap markanın çalıştığı üreticilerin son paylaşımlarında bulunur; taslak → güncel veri → markaya gönder
  {
    IGDATA[h1].media.unshift(pm('LNK777ll', 41000, 900, 30, '2026-12-01T10:00:00+0000'));
    const lr = await call('pm', '/reports', { brand_id: rb.id, title: 'Sadece link', fetch: false, posts: [{ url: 'https://www.instagram.com/reel/LNK777ll/?igsh=q' }] }); assert.equal(lr.s, 200, JSON.stringify(lr.d));
    assert.equal(lr.d.fetch?.resolved, 1, 'taslak kaydında da hesap bulunur'); assert.equal(lr.d.fetch?.updated, 0);
    let lv = (await call('pm', '/reports/' + lr.d.id)).d; assert.equal(lv.status, 'taslak'); assert.ok(!lv.fetched_at); assert.equal(lv.posts[0].handle, h1, 'taslakta hesap videodan bulundu'); assert.equal(lv.posts[0].views, null);
    assert.ok((await call('pm', '/reports')).d.find((x) => x.id === lr.d.id).status === 'taslak');
    { const L = (await call('pm', '/reports')).d; const firstSent = L.findIndex((x) => x.status === 'gonderildi'); assert.ok(firstSent === -1 || L.slice(firstSent).every((x) => x.status === 'gonderildi'), 'taslak raporlar listenin başında');
      assert.equal(L[0].id, lr.d.id, 'en yeni taslak en üstte'); assert.ok(L.some((x) => x.quote_id && x.status === 'taslak'), 'tekliften açılan taslak rapor listede'); }
    const lf = await call('pm', `/reports/${lr.d.id}/fetch`, {}); assert.equal(lf.s, 200, JSON.stringify(lf.d)); assert.equal(lf.d.updated, 1);
    lv = (await call('pm', '/reports/' + lr.d.id)).d; const lp = lv.posts[0]; assert.equal(lp.handle, h1); assert.equal(lp.influencer_id, five[1]); assert.equal(lp.views, 41000); assert.ok(lv.fetched_at);
    const sh = await call('pm', '/shares', { kind: 'report', ref_id: lr.d.id }); assert.equal(sh.s, 200, JSON.stringify(sh.d));
    lv = (await call('pm', '/reports/' + lr.d.id)).d; assert.equal(lv.status, 'gonderildi'); assert.ok(lv.sent_at);
    { const L = (await call('pm', '/reports')).d; const i = L.findIndex((x) => x.id === lr.d.id); assert.ok(i > 0 && L.slice(0, i).some((x) => x.status === 'taslak') && L.slice(i).every((x) => x.status === 'gonderildi'), 'gönderilen rapor taslakların altına iner'); }
    const pubHtml = await (await fetch(`http://localhost:${PORT}/s/${sh.d.token}`)).text(); assert.ok(pubHtml.includes('Sadece link') && !/GIZLI|alış|marj/i.test(pubHtml), 'markaya giden bağlantı raporu gösterir, iç bilgi yok');
    assert.equal((await call('pm', `/reports/${lr.d.id}/status`, { status: 'taslak' })).d.status, 'taslak'); assert.equal((await call('fin', `/reports/${lr.d.id}/status`, { status: 'gonderildi' })).s, 403);
    const csvB = Buffer.from(await (await fetch(`${B}/io/reports/export?format=csv&report_id=${lr.d.id}`, { headers: { cookie: jar.pm } })).arrayBuffer()); const csv = csvB.toString('utf8'); assert.ok(csvB[0] === 0xef && csvB[1] === 0xbb && csv.includes('LNK777ll') && csv.includes('41000') && csv.includes(';'));
    assert.equal((await call('pm', '/reports/' + lr.d.id, null, 'DELETE')).s, 200);
    ok('Raporlar: yalnızca video bağlantısıyla taslak rapor, “güncel verileri çek” hesabı markanın üreticileri arasında buldu, markaya web bağlantısı → “gönderildi”, rapor CSV indirildi');
  }
  // Tekliften açılan taslak rapor: üreticinin satırına yalnızca video bağlantısı yapıştırılır; satır aynı kalır, veri çekilir; geri boşaltılabilir
  {
    const qr = (await call('pm', '/reports')).d.find((x) => x.quote_id && x.status === 'taslak'); assert.ok(qr, 'tekliften açılan taslak rapor var');
    let v = (await call('pm', '/reports/' + qr.id)).d; const row = v.posts.find((x) => x.influencer_id === five[0]) || v.posts.find((x) => [h0, h1, h2].includes(x.handle)); assert.ok(row && !row.shortcode);
    const hh = row.handle; IGDATA[hh].media.unshift(pm('DRF888dr', 12345, 600, 15, '2026-12-05T10:00:00+0000'));
    const body = (code) => ({ posts: v.posts.map((x) => ({ id: x.id, url: x.id === row.id && code ? `https://www.instagram.com/reel/${code}/?igsh=abc` : x.shortcode ? x.url : '', influencer_id: x.influencer_id, handle: x.handle ? '@' + x.handle : '' })) });
    const pu = await call('pm', '/reports/' + qr.id, body('DRF888dr'), 'PUT'); assert.equal(pu.s, 200, JSON.stringify(pu.d));
    const nr = pu.d.posts.find((x) => x.id === row.id); assert.equal(nr.shortcode, 'DRF888dr', 'aynı satıra video bağlandı'); assert.equal(nr.handle, hh); assert.equal(nr.influencer_id, row.influencer_id);
    assert.equal(pu.d.posts.length, v.posts.length, 'satır sayısı değişmedi'); assert.ok(pu.d.posts.filter((x) => x.id !== row.id).every((x) => !x.shortcode), 'diğer üreticiler bağlantı bekliyor');
    const fx = await call('pm', `/reports/${qr.id}/fetch`, { post_ids: [row.id] }); assert.equal(fx.d.updated, 1, JSON.stringify(fx.d)); assert.equal(fx.d.report.posts.find((x) => x.id === row.id).views, 12345);
    v = fx.d.report; const back = await call('pm', '/reports/' + qr.id, { posts: v.posts.map((x) => ({ id: x.id, url: x.id === row.id ? '' : x.shortcode ? x.url : '', influencer_id: x.influencer_id, handle: x.handle ? '@' + x.handle : '' })) }, 'PUT');
    assert.equal(back.s, 200, JSON.stringify(back.d)); const br = back.d.posts.find((x) => x.id === row.id); assert.ok(!br.shortcode && br.views == null && br.handle === hh, 'bağlantı kaldırılınca satır üreticiyle boş kalır');
    IGDATA[hh].media.shift();
    ok('Tekliften açılan taslak raporda üreticinin satırına yalnızca video bağlantısı yapıştırıldı; aynı satır videoya bağlandı, veri çekildi');
  }
  // Bölüm altı Excel/CSV: dışa aktarma (alış yalnızca inf.cost) ve içe aktarma (kuru çalıştırma, hatalı satır atlama, mevcut uçların kuralları)
  {
    const raw = async (who, path) => { const r = await fetch(B + path, { headers: { cookie: jar[who] } }); return { s: r.status, ct: r.headers.get('content-type'), cd: r.headers.get('content-disposition'), buf: Buffer.from(await r.arrayBuffer()) }; };
    const x1 = await raw('own', '/io/influencers/export?format=xlsx'); assert.equal(x1.s, 200); assert.ok(x1.ct.includes('spreadsheetml') && x1.buf.slice(0, 2).toString() === 'PK' && /attachment/.test(x1.cd));
    const qOwn = (await raw('own', '/io/quotes/export?format=csv')).buf.toString(); const qPm = (await raw('pm', '/io/quotes/export?format=csv')).buf.toString();
    assert.ok(qOwn.includes('Birim alış') && !qPm.includes('Birim alış') && !qPm.includes('Alış toplamı'), 'alış yalnızca inf.cost rolüne');
    assert.equal((await raw('irp', '/io/finance/export?format=csv')).s, 403); assert.ok(!(await raw('pm', '/io/finance/export?format=csv')).buf.toString().includes('Influencer;'), 'inf.cost olmayan finans dökümünde influencer sütunu yok');
    const iPm = (await raw('pm', '/io/influencers/export?format=csv')).buf.toString(); assert.ok(!iPm.includes('alış') && iPm.includes('Reels satış'));
    const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');
    // Çekim planı
    const shootCsv = `Marka;Plan;Tarih;Başlangıç;Bitiş;Kullanıcı adı\n${rb.name};IO Planı;2026-12-24;10:00;11:00;@${h0}\n${rb.name};IO Planı;24.12.2026;12:00;13:00;@${h1}\nYok Böyle Marka;X;2026-12-24;;;@${h0}\n`;
    const sd = await call('own', '/io/shoots/import', { filename: 'cekim.csv', data: b64(shootCsv), dry: true }); assert.equal(sd.s, 200, JSON.stringify(sd.d)); assert.equal(sd.d.rows, 3); assert.equal(sd.d.groups, 1); assert.equal(sd.d.errors.length, 1);
    assert.equal((await call('own', '/io/shoots/import', { filename: 'cekim.csv', data: b64(shootCsv) })).s, 400, 'hatalı satır varken onaysız yüklenmez');
    const sc = await call('own', '/io/shoots/import', { filename: 'cekim.csv', data: b64(shootCsv), skip_errors: true }); assert.equal(sc.d.done, 1, JSON.stringify(sc.d));
    const plan = (await call('own', '/shoot-plans?brand_id=' + rb.id)).d.find((x) => x.title === 'IO Planı'); assert.ok(plan && plan.n === 2, JSON.stringify(plan));
    const sx = (await raw('own', `/io/shoots/export?format=csv&plan_id=${plan.id}`)).buf.toString(); assert.ok(sx.includes('IO Planı') && sx.includes('2026-12-24') && sx.includes('12:00'));
    // Teklif: aynı marka + paket tek teklif, "Bekliyor" (taslak); durum Reddedildi / Bekliyor
    const qCsv = `Marka;Paket;Kullanıcı adı;İçerik;Adet;Birim satış;KDV %\n${rb.name};IO Paket;@${h0};Reels;2;10.000;20\n${rb.name};IO Paket;@${h1};Post;1;5000;20\n`;
    const qi = await call('pm', '/io/quotes/import', { filename: 'teklif.csv', data: b64(qCsv) }); assert.equal(qi.s, 200, JSON.stringify(qi.d)); assert.equal(qi.d.done, 1);
    const qn = (await call('own', '/quotes/' + qi.d.created[0])).d; assert.equal(qn.status, 'taslak'); assert.equal(qn.lines.length, 2); assert.equal(qn.totals.subtotal, 25000); assert.ok(qn.lines.some((l) => l.item_type === 'post'), 'Post içerik türü');
    assert.equal((await call('fin', `/quotes/${qn.id}/status`, { status: 'reddedildi' })).s, 403);
    assert.equal((await call('pm', `/quotes/${qn.id}/status`, { status: 'reddedildi' })).d.status, 'reddedildi');
    assert.equal((await call('pm', '/quotes')).d.find((x) => x.id === qn.id).status, 'reddedildi');
    assert.equal((await call('pm', `/quotes/${qn.id}/status`, { status: 'bekliyor' })).d.status, 'taslak');
    assert.equal((await call('irp', `/quotes/${qn.id}/status`, { status: 'onaylandı' })).s, 403, 'onay yetkisi olmayan onaylayamaz');
    // Finans
    const fCsv = `Tarih;Tür;Kategori;Tutar;Para birimi\n01.12.2026;Genel gider;IO Ofis;1.234,50;TL\n2026-12-02;Bilinmeyen;X;10;TRY\n`;
    assert.equal((await call('pm', '/io/finance/import', { filename: 'f.csv', data: b64(fCsv), dry: true })).s, 403);
    const fi = await call('fin', '/io/finance/import', { filename: 'f.csv', data: b64(fCsv), skip_errors: true }); assert.equal(fi.d.done, 1, JSON.stringify(fi.d)); assert.equal(fi.d.skipped.length, 1);
    const fx = (await raw('fin', '/io/finance/export?format=csv&from=2026-12-01&to=2026-12-01')).buf.toString(); assert.ok(fx.includes('IO Ofis') && fx.includes('1234,5'));
    // Rapor: aynı marka + rapor adı tek taslak rapor; elle girilen izlenme
    const rCsv = `Marka;Rapor;Video;İzlenme;Beğeni\n${rb.name};IO Raporu;https://www.instagram.com/reel/IOX111aa/;1500;80\n${rb.name};IO Raporu;https://www.instagram.com/reel/IOX222bb/;2500;90\n`;
    const ri = await call('pm', '/io/reports/import', { filename: 'r.csv', data: b64(rCsv) }); assert.equal(ri.d.done, 1, JSON.stringify(ri.d));
    const rv = (await call('pm', '/reports/' + ri.d.created[0])).d; assert.equal(rv.status, 'taslak'); assert.equal(rv.totals.views, 4000);
    await call('pm', '/reports/' + rv.id, null, 'DELETE');
    // Excel (.xlsx) gidiş-dönüş: dışa aktarılan teklif satırları içe aktarma şablonu olarak da okunur
    const tx = await raw('own', '/io/shoots/template?format=xlsx'); assert.equal(tx.s, 200); assert.equal(tx.buf.slice(0, 2).toString(), 'PK');
    assert.equal((await call('own', '/io/quotes/import', { filename: 'q.xlsx', data: (await raw('own', '/io/quotes/export?format=xlsx&quote_id=' + qn.id)).buf.toString('base64'), dry: true })).d.groups, 1);
    assert.equal((await call('own', '/io/shoots/import', { filename: 'x.pdf', data: b64('x'), dry: true })).s, 400);
    ok('Excel/CSV: bölüm bazında indirme (Türkçe Excel uyumlu CSV, .xlsx, alış yalnızca inf.cost), çekim/teklif/finans/rapor yükleme (önizleme, hatalı satırı atlama, yetki), teklif durumu Bekliyor/Reddedildi');
  }
  // Silme
  assert.equal((await call('pm', '/reports/' + old.d.id, null, 'DELETE')).s, 200); assert.equal((await call('own', '/reports/' + old.d.id)).s, 404);
  ok('Raporlar: Instagram linkleri (1. satır + eklenen satırlar), herkese açık izlenme/beğeni/yorum çekildi (sayfalama, gizli beğeni, bulunamayan hesap), kişi bazında 5 ayrı sıralama, toplu sonuçlar, marka ve üretici geçmişine göre performans durumu, kaydetme/gönderme elle ve ekran görüntüsünden, müşteri çıktısında iç not yok, Claude yorumu ve geçmiş analizi');
}
// 21. Teklif + PDF sunum birleşimi, Claude bağlantısı (API anahtarı + MCP), Infy Asistan özellikleri
{
  const brandsX = (await call('own', '/brands')).d; const bx = brandsX[0];
  const cq = await call('pm', '/quotes/compose', { brand_id: bx.id, influencer_ids: [five[0], five[1]], package_name: 'Birleşik Paket', service_fee_pct: 15, discount: 500, vat_pct: 20,
    lines: [{ influencer_id: five[0], item_type: 'reels', qty: 2, unit_price: 30000 }, { influencer_id: five[0], item_type: 'story', qty: 3, unit_price: 5000 }, { influencer_id: five[1], item_type: 'reels', qty: 1, unit_price: 70000 }, { influencer_id: null, item_type: 'reklam_hakki', qty: 1, unit_price: 8000 }] });
  assert.equal(cq.s, 200);
  const ql = (await call('pm', '/quotes')).d.find((q) => q.id === cq.d.id); assert.equal(ql.net, Math.round(((60000 + 15000 + 70000 + 8000) * 1.15 - 500) * 100) / 100); assert.equal(ql.influencers, 2); assert.deepEqual(ql.proposals, []);
  const pr1 = await call('pm', `/quotes/${cq.d.id}/proposal`, {}); assert.equal(pr1.s, 200); assert.equal(pr1.d.version, 1);
  assert.ok(pr1.d.warnings.some((w) => /bağlı olmayan/.test(w)) && pr1.d.warnings.some((w) => /İndirim/.test(w)));
  const prO = (await call('own', '/proposals/' + pr1.d.id)).d; assert.equal(prO.quote_id, cq.d.id);
  const it0 = prO.items.find((x) => x.influencer_id === five[0]); assert.equal(it0.reels, 2); assert.equal(it0.story, 3); assert.equal(it0.sell_price, 75000); assert.ok(it0.buy_price > 0);
  assert.equal(prO.service_fee_included, false); assert.equal(prO.service_fee_pct, 15);
  assert.ok(!('buy_price' in (await call('pm', '/proposals/' + pr1.d.id)).d.items[0]));
  // PM revize eder (alış görmez) → alış ve teklif bağlantısı korunur, yeni sürüm
  const prPm = (await call('pm', '/proposals/' + pr1.d.id)).d;
  const rev = await call('pm', '/proposals', { ...prPm, group_id: prPm.group_id, brand_id: bx.id, items: prPm.items.map((x) => ({ ...x, sell_price: x.sell_price + 1000 })) }); assert.equal(rev.s, 200);
  const revO = (await call('own', '/proposals/' + rev.d.id)).d; assert.equal(revO.version, 2); assert.equal(revO.quote_id, cq.d.id); assert.equal(revO.items.find((x) => x.influencer_id === five[0]).buy_price, it0.buy_price);
  assert.equal((await call('pm', `/quotes/${cq.d.id}/proposal`, {})).d.version, 3);
  assert.equal((await call('own', '/quotes/' + cq.d.id)).d.proposals.length, 3);
  assert.equal((await call('own', '/proposals')).d.filter((x) => x.quote_id === cq.d.id).length, 3);
  assert.ok((await call('own', '/proposals')).d.filter((x) => x.quote_id === cq.d.id).every((x) => x.quote_status === 'taslak'), 'tekliften üretilen sunum teklifin durumunu taşır');
  assert.equal((await call('pm', `/proposals/${pr1.d.id}/status`, { status: 'reddedildi' })).s, 409);
  // Kişisel API anahtarı: okuma + görev ekleme; yazma ve anahtar yönetimi kapalı
  const tk = (await call('pm', '/me/tokens', { name: 'Test Claude' })).d; assert.match(tk.token, /^infy_/); assert.equal(tk.config.mcpServers['infy-panel'].env.INFY_TOKEN, tk.token);
  const bt = (path, opts = {}) => fetch(B + path, { method: opts.method || 'GET', headers: { Authorization: 'Bearer ' + tk.token, 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined }).then(async (r) => ({ s: r.status, d: await r.json().catch(() => null) }));
  assert.equal((await bt('/brands')).s, 200);
  assert.ok((await bt('/influencers')).d.every((i) => i.prices.every((x) => x.buy_price === undefined || x.buy_price === null))); // PM anahtarı alış görmez
  assert.equal((await bt('/brands', { method: 'POST', body: { name: 'X' } })).s, 403);
  assert.equal((await bt('/me/tokens')).s, 403);
  assert.equal((await bt('/tasks', { method: 'POST', body: { title: 'Claude’dan görev' } })).s, 200);
  assert.ok(!JSON.stringify((await call('pm', '/me/tokens')).d).includes(tk.token)); // anahtar tekrar gösterilmez
  // MCP sunucusu (stdio JSON-RPC)
  const mcp = spawn('node', ['mcp/infy-mcp.mjs'], { env: { ...process.env, INFY_URL: `http://localhost:${PORT}`, INFY_TOKEN: tk.token }, stdio: ['pipe', 'pipe', 'ignore'] });
  const pending = new Map(); let buf = '';
  mcp.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); pending.get(m.id)?.(m); } });
  let rid = 0; const rpc = (method, params) => new Promise((ok) => { const id = ++rid; pending.set(id, ok); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const ini = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }); assert.equal(ini.result.serverInfo.name, 'infy-panel');
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const tl = await rpc('tools/list', {}); const names = tl.result.tools.map((x) => x.name); assert.ok(['bugun_ozeti', 'influencer_ara', 'rapor_detayi', 'gorev_ekle', 'teklifleri_listele'].every((n) => names.includes(n)));
  const ia = await rpc('tools/call', { name: 'influencer_ara', arguments: { min_takipci: 100000, limit: 3 } }); const iad = JSON.parse(ia.result.content[0].text); assert.ok(iad.sonuclar.length >= 1 && iad.sonuclar.length <= 3);
  const bo = await rpc('tools/call', { name: 'bugun_ozeti', arguments: {} }); assert.ok(JSON.parse(bo.result.content[0].text).sayilar);
  const tq = await rpc('tools/call', { name: 'teklifleri_listele', arguments: { marka_id: bx.id } }); assert.ok(JSON.parse(tq.result.content[0].text).pdf_sunumlar.some((x) => x.quote_id === cq.d.id));
  const bad = await rpc('tools/call', { name: 'marka_detayi', arguments: { marka_id: 999999 } }); assert.equal(bad.result.isError, true);
  assert.equal((await rpc('bilinmeyen/yontem', {})).error.code, -32601);
  mcp.kill();
  await call('pm', '/me/tokens/' + tk.id, null, 'DELETE'); assert.equal((await bt('/brands')).s, 401);
  // Sabah özeti verisi (yapay zekâ yokken) ve anahtar gerektiren uçlar
  const br0 = (await call('own', '/briefing')).d; assert.ok('geciken_icerikler' in br0 && br0.ai_available === false && br0.ai === null);
  assert.ok(!('influencer_odemeleri' in (await call('pm', '/briefing')).d)); assert.ok('influencer_odemeleri' in br0);
  for (const [path, body] of [['/briefing/ai', {}], ['/ask', { soru: 'x' }], [`/campaigns/${camp}/ideas`, {}], [`/brands/${bx.id}/digests`, {}], ['/gmail/triage', { thread_ids: ['abcdef123'] }]]) assert.equal((await call('own', path, body)).s, 503, path);
  // Claude ile: sabah notu (günde bir, önbellekli), panelde sor, içerik fikirleri, haftalık özet
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  srv = await new Promise((ok) => { const p2 = spawn('node', ['server.js'], { env: { ...process.env, PORT, DB_FILE: DB, AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test-claude-key', ANTHROPIC_BASE_URL: 'http://localhost:3997', BACKUP_DISABLED: '1', AUTO_DIGEST: '0' }, stdio: ['ignore', 'pipe', 'inherit'] }); p2.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p2); }); });
  claudeReqs.length = 0;
  const bn = (await call('own', '/briefing/ai', {})).d; assert.match(bn.baslik, /Günaydın/); assert.equal(claudeReqs.at(-1).body.model, 'claude-haiku-5-5');
  const n1 = claudeReqs.length; await call('own', '/briefing/ai', {}); assert.equal(claudeReqs.length, n1); // aynı gün tekrar istenmez
  assert.equal((await call('own', '/briefing')).d.ai.baslik, bn.baslik);
  claudeReqs.length = 0;
  const ask = (await call('pm', '/ask', { soru: 'En çok izlenen üretici kim?', gecmis: [{ rol: 'kullanici', metin: 'merhaba' }] })).d; assert.match(ask.cevap, /Ali Kahve/); assert.equal(ask.engine, 'claude');
  const askSent = JSON.stringify(claudeReqs[0].body); assert.ok(!askSent.includes('buy_price') && !askSent.includes('maliyet')); assert.ok(askSent.includes('PANEL VERİSİ') && askSent.includes('merhaba'));
  claudeReqs.length = 0;
  const own2 = (await call('own', '/ask', { soru: 'Ödemeler?' })).d; void own2; assert.ok(JSON.stringify(claudeReqs[0].body).includes('buy_price'));
  const idea = (await call('pm', `/campaigns/${camp}/ideas`, { not: 'kış menüsü' })).d; assert.equal(idea.data.fikirler[0].kanca.length > 5, true);
  assert.equal((await call('own', `/campaigns/${camp}/ideas`)).d.length, 1);
  const rbId = (await call('own', '/reports')).d[0].brand_id;
  claudeReqs.length = 0;
  const dg = await call('pm', `/brands/${rbId}/digests`, {}); assert.equal(dg.s, 200); assert.match(dg.d.body, /Merhaba/);
  const dgSent = JSON.stringify(claudeReqs[0].body.messages); assert.ok(!/buy_price|unit_cost|maliyet|GIZLI-IC-NOT/.test(dgSent));
  assert.equal((await call('own', `/brands/${rbId}/digests`)).d.length, 1);
  claudeReqs.length = 0;
  const fc = await call('own', '/finance/insights/comment', { months: 12 }); assert.equal(fc.s, 200, JSON.stringify(fc.d)); assert.match(fc.d.ozet, /tahsilat/); assert.equal(fc.d.oneriler[0].baslik, 'Tahsilat araması');
  const fcSent = JSON.stringify(claudeReqs[0].body); assert.ok(fcSent.includes('kpi') && !/internal_notes|GIZLI-IC-NOT|unit_cost/.test(fcSent));
  const fg = (await call('own', '/finance/insights?months=12')).d; assert.equal(fg.comment.ozet, fc.d.ozet); assert.equal(fg.comment.stale, false); assert.equal(fg.ai, true);
  assert.equal((await call('pm', '/finance/insights?months=12')).d.comment, null, 'influencer ödemesi içeren yorum inf.cost olmayan role gösterilmez');
  const fq = (await call('own', '/assistant', { question: 'Nakit durumum nasıl?' })).d; assert.ok(fq.answer.length > 3); assert.equal(fq.engine, 'claude');
  const trg = await call('own', '/gmail/triage', { thread_ids: ['abcdef123'] }); assert.equal(trg.s, 400); assert.match(trg.d.error, /Gmail/); // Gmail bağlı değil
  // Sanal Yönetim: CEO yönlendirir → ajan çalışır → CEO denetler → onay kutusu
  assert.equal(AGENTS.length, 21); assert.ok(isInvoiceAsk('Dufy’ye fatura keselim') && !isInvoiceAsk('faturaları listele'));
  assert.equal(costOf('claude-sonnet-5-5', 1e6, 1e5), 3); assert.equal(costOf('claude-haiku-5-5', 2e6, 0), 0.2); assert.equal(costOf('bilinmeyen', 10, 10), null);
  assert.equal((await call('pm', '/agents')).s, 403, 'Sanal Yönetim yalnızca ajans sahibine açık');
  claudeReqs.length = 0;
  const cmd = await call('own', '/agents/commands', { text: 'Roastory için yeni sezon stratejisi kur' }); assert.equal(cmd.s, 200, JSON.stringify(cmd.d));
  let cd; for (let k = 0; k < 60; k++) { cd = (await call('own', '/agents/commands/' + cmd.d.id)).d; if (['tamam', 'hata'].includes(cd.status)) break; await new Promise((r) => setTimeout(r, 200)); }
  assert.equal(cd.status, 'tamam', JSON.stringify(cd));
  assert.equal(cd.plan.gorevler.length, 1, 'CEO kendine görev veremez'); assert.equal(cd.review.ajan_notlari[0].puan, 70);
  const at = cd.tasks.find((t) => t.agent === 'aras'); assert.equal(at.status, 'onay_bekliyor'); assert.equal(at.score, 70); assert.ok(at.tokens > 0 && at.cost_usd > 0);
  assert.deepEqual(cd.tasks.map((t) => t.kind), ['yonlendirme', 'is', 'denetim']);
  const arasIn = JSON.stringify(claudeReqs.find((q) => q.body.output_config?.format?.schema?.required?.includes('oz_degerlendirme')).body.messages);
  assert.ok(arasIn.includes('PANEL VERİSİ') && !/buy_price|\\"maliyet\\"|brut_kar|unit_cost/.test(arasIn), 'Pazarlama Direktörü alış/maliyet görmez');
  assert.equal(claudeReqs.find((q) => q.body.output_config?.format?.schema?.required?.includes('anlasilan')).body.model, 'claude-sonnet-5-5');
  const ag = (await call('own', '/agents')).d; assert.equal(ag.approvals.length, 3); assert.equal(ag.agents.find((a) => a.key === 'aras').status, 'onay');
  const apG = ag.approvals.find((a) => a.kind === 'gorev'), apT = ag.approvals.find((a) => a.kind === 'taslak'), apS = ag.approvals.find((a) => a.kind === 'soru');
  const okG = await call('own', `/agents/approvals/${apG.id}/approve`, { due_date: '2027-01-06' }); assert.equal(okG.s, 200); assert.ok(okG.d.result.task_id);
  assert.equal((await call('own', `/agents/approvals/${apG.id}/approve`, {})).s, 409, 'aynı öneri iki kez onaylanmaz');
  assert.equal((await call('own', `/agents/approvals/${apT.id}/reject`, { reason: 'Çok resmi' })).s, 200);
  assert.equal((await call('own', `/agents/approvals/${apS.id}/approve`, {})).s, 400);
  const ans = await call('own', `/agents/approvals/${apS.id}/answer`, { answer: 'Bütçe yüksek bulundu' }); assert.equal(ans.s, 200); assert.ok(ans.d.follow_task);
  for (let k = 0; k < 60; k++) { if ((await call('own', '/agents/tasks/' + ans.d.follow_task)).d.status !== 'calisiyor' && (await call('own', '/agents/tasks/' + ans.d.follow_task)).d.status !== 'sirada') break; await new Promise((r) => setTimeout(r, 200)); }
  const prof = (await call('own', '/agents/aras')).d; assert.equal(prof.stats.rejected, 1); assert.ok(prof.lessons.some((l) => l.source === 'ceo') && prof.lessons.some((l) => l.source === 'kullanici'));
  assert.ok(prof.eksik.some((x) => x.kaynak === 'senin reddin')); assert.ok(prof.guclu.length >= 1);
  assert.ok(claudeReqs.at(-1).body.system.includes('Hedefe bütçe aralığı ekle.'), 'öğrenilen kural sonraki işte uygulanır');
  assert.equal((await call('own', '/agents/ceo')).d.audits.length >= 1, true);
  assert.equal((await call('own', '/agents/commands', { text: 'x', agent: 'ceo' })).s, 400);
  srv.kill(); await new Promise((r) => setTimeout(r, 300)); srv = await start();
  ok('Teklif + PDF sunum birleşti (tekliften PDF sürümleri, alış korunarak revize, listede bir arada); Claude bağlantısı: kişisel API anahtarı (okuma + görev ekleme, iptal), MCP sunucusu araçları; sabah notu (günde bir), finans yorumu ve serbest finans sorusu, panelde sor (rol yetkisine göre veri), içerik fikirleri, haftalık marka özeti (maliyetsiz)');
}
// 22. Güvenlik: CSRF, bağlantı şemaları, yükleme imzası, yol geçişi, oturum özeti, hata sızıntısı, başlıklar, portal, SSRF, canlı varsayılan şifre
{
  const H = BASE => BASE; void H;
  const raw = (path, { method = 'POST', body, headers = {} } = {}) => fetch(B + path, { method, headers: { 'Content-Type': 'application/json', cookie: jar.own, ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }).then(async (r) => ({ s: r.status, h: r.headers, d: await r.json().catch(() => null) }));
  // CSRF: başka siteden gelen yazma isteği reddedilir, aynı köken çalışır
  assert.equal((await raw('/brands', { body: { name: 'CSRF' }, headers: { Origin: 'https://evil.example' } })).s, 403);
  assert.equal((await raw('/brands', { body: { name: 'CSRF' }, headers: { 'Sec-Fetch-Site': 'cross-site' } })).s, 403);
  assert.equal((await raw('/brands', { body: { name: 'Aynı köken' }, headers: { Origin: `http://localhost:${PORT}`, 'Sec-Fetch-Site': 'same-origin' } })).s, 200);
  // Bozuk JSON → 400, ayrıntı sızmaz
  const bad = await raw('/brands', { body: '{"name": ' }); assert.equal(bad.s, 400); assert.match(bad.d.error, /JSON/);
  // Bağlantı alanları: javascript: reddedilir, şemasız alan adı https olur
  const dl = (await call('own', '/campaigns/' + camp)).d.deliverables[0];
  assert.equal((await call('own', '/deliverables/' + dl.id, { link: 'javascript:alert(document.cookie)' }, 'PUT')).s, 400);
  assert.equal((await call('own', '/deliverables/' + dl.id, { link: 'instagram.com/p/ABCDE123' }, 'PUT')).s, 200);
  assert.equal((await call('own', '/campaigns/' + camp)).d.deliverables.find((x) => x.id === dl.id).link, 'https://instagram.com/p/ABCDE123');
  assert.throws(() => cleanLink('data:text/html,<script>1</script>'));
  // Yükleme: uzantıyla uyuşmayan içerik ve betikli SVG reddedilir
  assert.equal((await call('own', '/uploads', { filename: 'x.png', data: Buffer.from('<html><script>alert(1)</script>').toString('base64') })).s, 400);
  assert.equal((await call('own', '/uploads', { filename: 'x.svg', data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64') })).s, 400);
  assert.ok(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>'), '.svg'));
  // Statik dosyalarda yol geçişi ve gizli dosyalar
  for (const pth of ['/..%2fserver.js', '/%2e%2e/server.js', '/..%2f.env.local', '/.env', '/%2e%2e%2fdata%2finfy.db']) assert.equal((await fetch(`http://localhost:${PORT}${pth}`)).status, 404, pth);
  const idx = await fetch(`http://localhost:${PORT}/`); assert.match(idx.headers.get('content-security-policy') || '', /frame-ancestors 'none'/); assert.equal(idx.headers.get('x-frame-options'), 'DENY');
  // Oturum anahtarı veritabanında açık durmaz
  const sidVal = jar.own.split('=')[1]; const dbx = new DatabaseSync(DB); assert.equal(dbx.prepare('SELECT COUNT(*) n FROM sessions WHERE token=?').get(sidVal).n, 0); dbx.close();
  // Geçersiz çalışma alanı, yetkisiz Canva şablonu / kısa liste sunumu
  assert.equal((await call('own', '/workspace', { ws: 999 })).s, 404);
  await call('ir', '/login', { email: 'ir@infy.local', password: 'infy2026' }); await call('ir', '/me/password', { current: 'infy2026', new: 'IrSifre2026x' });
  assert.equal((await call('ir', '/canva/templates', { teklif: 'https://canva.com/x' }, 'PUT')).s, 403);
  const sl0 = (await call('own', '/shortlists')).d[0]; assert.equal((await call('fin', `/shortlists/${sl0.id}/canva/autofill`, {})).s, 403);
  // Belge çıktıları ayrı kökende (sandbox) ve betiksiz
  const ex = await fetch(`${B}/quotes/${qid}/export`, { headers: { cookie: jar.own } }); assert.match(ex.headers.get('content-security-policy') || '', /sandbox/); assert.match(ex.headers.get('content-security-policy') || '', /default-src 'none'/);
  // Müşteri portalı: biçimsiz anahtar, iptal edilen bağlantı
  assert.equal((await fetch(`${B}/client/' OR 1=1 --`)).status, 404);
  const sh = (await call('own', `/campaigns/${camp}/share`, {})).d; assert.equal(sh.expires_days, 90);
  assert.equal((await fetch(`${B}/client/${sh.token}`)).status, 200);
  assert.equal((await call('own', `/campaigns/${camp}/share`, null, 'DELETE')).d.revoked >= 1, true);
  assert.equal((await fetch(`${B}/client/${sh.token}`)).status, 404);
  // SSRF: iç ağ ve http adresleri reddedilir
  for (const u of ['https://127.0.0.1/x.png', 'http://example.com/x.png', 'https://localhost/x.png', 'https://169.254.169.254/latest', 'https://[::1]/a', 'https://user:pw@example.com/a']) await assert.rejects(assertPublicHttps(u), u);
  // Canlı mod: varsayılan şifreyle giriş kapalı, başlangıç şifresi ortam değişkeninden; IP başına deneme sınırı
  const PDB = '/tmp/infy-prod.db'; for (const sx of ['', '-wal', '-shm']) fs.rmSync(PDB + sx, { force: true });
  const prod = await new Promise((okp) => { const p3 = spawn('node', ['server.js'], { env: { ...process.env, PORT: 3994, DB_FILE: PDB, NODE_ENV: 'production', INITIAL_OWNER_PASSWORD: 'CanliBaslangic2026!', AI_PROVIDER: 'none', BACKUP_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); p3.stdout.on('data', (c) => { if (String(c).includes('http://')) okp(p3); }); });
  try {
    const pl = (body) => fetch('http://localhost:3994/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ s: r.status, d: await r.json() }));
    const dflt = await pl({ email: 'pm@infy.local', password: 'infy2026' }); assert.equal(dflt.s, 403); assert.match(dflt.d.error, /varsayılan/);
    assert.equal((await pl({ email: 'sahip@infy.local', password: 'infy2026' })).s, 401);
    const own2 = await pl({ email: 'sahip@infy.local', password: 'CanliBaslangic2026!' }); assert.equal(own2.s, 200); assert.equal(own2.d.must_change_pw, true);
    let last; for (let i = 0; i < 31; i++) last = await pl({ email: `yok${i}@x.com`, password: 'x' }); assert.equal(last.s, 429);
  } finally { prod.kill(); }
  ok('Güvenlik: başka siteden yazma (CSRF) engellendi, javascript: bağlantılar ve sahte/betikli görseller reddedildi, yol geçişi yok, oturum anahtarı özetli, hata ayrıntısı sızmıyor, güvenlik başlıkları ve belge sandbox’ı, portal bağlantısı süreli ve iptal edilebilir, iç ağa istek (SSRF) yok, canlıda varsayılan şifre kapalı ve IP başına deneme sınırı');
}
// 23. Kullanıcı yönetimi ve taşıma paketi (bilgisayardaki paneli canlıya aktarma)
{
  assert.equal((await call('own', '/users', { name: 'Deniz', email: 'gecersiz', role: 'pm' })).s, 400);
  assert.equal((await call('own', '/users', { name: 'Deniz', email: 'pm@infy.local', role: 'pm' })).s, 409);
  assert.equal((await call('pm', '/users', { name: 'X', email: 'x@infy.local', role: 'owner' })).s, 403);
  const nu = await call('own', '/users', { name: 'Deniz Kaya', email: 'Deniz@Infy.com.tr', role: 'ir' }); assert.equal(nu.s, 200); assert.match(nu.d.temp_password, /^Infy-/);
  const dl = await call('deniz', '/login', { email: 'deniz@infy.com.tr', password: nu.d.temp_password }); assert.equal(dl.s, 200); assert.equal(dl.d.must_change_pw, true);
  assert.equal((await call('deniz', '/me/password', { current: nu.d.temp_password, new: 'DenizSifre2026' })).s, 200);
  assert.equal((await call('deniz', '/me')).d.user.role, 'ir');
  assert.equal((await call('own', `/users/${nu.d.id}`, { role: 'finance' }, 'PUT')).s, 200);
  assert.equal((await call('deniz', '/me')).s, 401); // rol değişince oturum kapanır
  await call('deniz', '/login', { email: 'deniz@infy.com.tr', password: 'DenizSifre2026' }); assert.equal((await call('deniz', '/me')).d.user.role, 'finance');
  assert.equal((await call('own', `/users/${nu.d.id}`, { disabled: true }, 'PUT')).s, 200);
  assert.equal((await call('deniz', '/me')).s, 401);
  assert.equal((await call('deniz', '/login', { email: 'deniz@infy.com.tr', password: 'DenizSifre2026' })).s, 401);
  const me0 = (await call('own', '/me')).d.user;
  assert.equal((await call('own', `/users/${me0.id}`, { disabled: true }, 'PUT')).s, 400);
  assert.equal((await call('own', `/users/${me0.id}`, { role: 'pm' }, 'PUT')).s, 400);
  assert.equal((await call('own', '/users')).d.find((x) => x.id === nu.d.id).disabled, 1);

  // Taşıma paketi: yalnızca sahip indirir
  assert.equal((await fetch(`${B}/admin/export`, { headers: { cookie: jar.pm } })).status, 403);
  const exp = await fetch(`${B}/admin/export`, { headers: { cookie: jar.own } }); assert.equal(exp.status, 200);
  assert.match(exp.headers.get('content-disposition'), /infy-tasima-.*\.infy/);
  const pkgBuf = Buffer.from(await exp.arrayBuffer());
  const pkg = JSON.parse(zlib.gunzipSync(pkgBuf).toString('utf8')); assert.equal(pkg.format, 'infy-tasima-1');
  const srcCounts = { brands: (await call('own', '/brands')).d.length, influencers: (await call('own', '/influencers')).d.length };

  // Canlı benzeri boş sunucuya içe aktar
  const MD = '/tmp/infy-mig'; fs.rmSync(MD, { recursive: true, force: true }); fs.mkdirSync(MD);
  const P5 = 3993, MB = `http://localhost:${P5}/api`;
  const live = await new Promise((okp) => { const p5 = spawn('node', ['server.js'], { env: { ...process.env, PORT: P5, DB_FILE: MD + '/infy.db', APP_URL: 'https://panel.example.com', INITIAL_OWNER_PASSWORD: 'CanliBaslangic2026!', BACKUP_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); p5.stdout.on('data', (d) => { if (String(d).includes('http')) okp(p5); }); });
  try {
    let ck = '';
    const c5 = async (path, body, method, extra = {}) => { const r = await fetch(MB + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', cookie: ck, ...extra }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; const tx = await r.text(); let d; try { d = JSON.parse(tx); } catch { d = tx; } return { s: r.status, d }; };
    const imp = (cookie, pw, confirm = 'TASI', body = pkgBuf) => fetch(MB + '/admin/import', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', cookie, 'X-Infy-Password': encodeURIComponent(pw), 'X-Infy-Confirm': confirm }, body }).then(async (r) => ({ s: r.status, d: await r.json() }));
    assert.equal((await imp('', 'x')).s, 401); // oturumsuz büyük gövde okunmaz
    await c5('/login', { email: 'sahip@infy.local', password: 'CanliBaslangic2026!' });
    await c5('/me/password', { current: 'CanliBaslangic2026!', new: 'CanliSahip2026x' });
    const tk = (await c5('/me/tokens', { name: 'Claude' })).d; assert.equal(tk.remote, true);
    assert.equal(tk.config.mcpServers['infy-panel'].env.INFY_URL, 'https://panel.example.com');
    assert.equal((await imp(ck, 'yanlis')).s, 400);
    assert.equal((await imp(ck, 'CanliSahip2026x', 'evet')).s, 400);
    assert.equal((await imp(ck, 'CanliSahip2026x', 'TASI', Buffer.from('bozuk'))).s, 400);
    const done = await imp(ck, 'CanliSahip2026x'); assert.equal(done.s, 200, JSON.stringify(done.d)); assert.ok(done.d.backup_before);
    assert.equal(done.d.counts.sessions, undefined); assert.equal(done.d.uploads, Object.keys(pkg.uploads).length + Object.keys(pkg.private_docs || {}).length); assert.ok(Object.keys(pkg.private_docs || {}).some((n) => n.startsWith('legal-')), 'sözleşme dosyaları taşınır');
    assert.equal((await c5('/me')).s, 401); // tüm oturumlar kapandı
    ck = '';
    assert.equal((await c5('/login', { email: 'sahip@infy.local', password: 'CanliSahip2026x' })).s, 401); // canlıdaki eski şifre geçersiz
    const lg = await c5('/login', { email: 'sahip@infy.local', password: 'GucluSifre2026' }); assert.equal(lg.s, 200); assert.ok(!lg.d.need_2fa); // 2FA yeniden kurulacak
    assert.equal((await c5('/brands')).d.length, srcCounts.brands); assert.equal((await c5('/influencers')).d.length, srcCounts.influencers);
    assert.equal((await c5('/me/tokens')).d.tokens.length, 0);
    assert.equal((await c5('/login', { email: 'deniz@infy.com.tr', password: 'DenizSifre2026' }, null)).s, 401); // kapalı kullanıcı kapalı kalır
    for (const f of Object.keys(pkg.uploads)) assert.ok(fs.existsSync(`${MD}/uploads/${f}`));
  } finally { live.kill(); }
  ok('Kullanıcı yönetimi (ekle, rol değiştir, erişimi kapat) ve taşıma paketi: sahip indirir, canlıya şifre + onayla aktarılır, tokenlar/oturumlar/2FA taşınmaz, canlıda Claude bağlantısı canlı adresi kullanır');
}
// 24. Paraşüt tüm geçmişi çekme: sayfalama, 429'da yeniden deneme, tekrar çalıştırmada çift kayıt yok
{
  const PCALLS = [], POSTED = [];
  let first429 = true;
  let LEDX = false, PNOTX = false; // Gelir / Gider tahsilat testi: ek cari tahsilatı hareketleri
  const PCANCEL = new Set(), PDELETED = new Set(), PCREATED = {}, PRECHECK = []; // Paraşüt'te iptal edilen / silinen / panelden açılan faturalar, tek tek sorgulananlar
  const pmock = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); PCALLS.push(u.pathname + u.search);
    assert.equal(req.headers.authorization, u.pathname.startsWith('/gmail/') ? 'Bearer g-access' : 'Bearer test-access');
    const page = Number(u.searchParams.get('page[number]') || 1), size = Number(u.searchParams.get('page[size]'));
    if (req.method === 'GET' && !u.pathname.startsWith('/gmail/') && !/\/sales_invoices\/[\w-]+$/.test(u.pathname)) assert.equal(size, 25); // tek fatura sorgusu sayfalanmaz
    const send = (code, obj, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(obj)); };
    if (u.pathname === '/v4/777/contacts') {
      const total = 60, pages = Math.ceil(total / 25);
      const data = Array.from({ length: Math.max(0, Math.min(25, total - (page - 1) * 25)) }, (_, i) => ({ id: String((page - 1) * 25 + i + 1), type: 'contacts', attributes: { name: `Cari ${(page - 1) * 25 + i + 1}`, email: '', contact_type: 'company' } }));
      return send(200, { data, meta: { total_pages: pages, current_page: page } });
    }
    if (u.pathname === '/v4/777/sales_invoices' && req.method === 'POST') {
      let raw = ''; req.on('data', (c) => (raw += c)); req.on('end', () => {
        const b = JSON.parse(raw); POSTED.push(b);
        const det = b.data.relationships.details.data.map((x) => x.attributes);
        const base = det.reduce((a, x) => a + x.quantity * x.unit_price * (1 - (x.discount_value || 0) / 100), 0);
        const vat = base * det[0].vat_rate / 100;
        const created = { id: 'new' + POSTED.length, type: 'sales_invoices', attributes: { item_type: 'invoice', issue_date: b.data.attributes.issue_date, gross_total: String(base), before_taxes_total: String(Math.round(base * 100) / 100), net_total: String(Math.round((base + vat) * 100) / 100), remaining: String(Math.round((base + vat) * 100) / 100), currency: b.data.attributes.currency } };
        PCREATED[created.id] = created; send(201, { data: created });
      });
      return;
    }
    if (u.pathname === '/gmail/v1/users/me/settings/sendAs') return send(200, { sendAs: [{ sendAsEmail: 'esref@infy.com.tr', isDefault: true, signature: '<div>Eşref Tosun<br>Infy Ajans</div><script>alert(1)</script><img src="x" onerror="alert(2)">' }] });
    if (u.pathname === '/gmail/send' && req.method === 'POST') { assert.equal(req.headers['content-type'], 'message/rfc822'); const ch = []; req.on('data', (c) => ch.push(c)); req.on('end', () => { POSTED.push({ gmail: Buffer.concat(ch).toString('utf8') }); send(200, { id: 'gm1' }); }); return; }
    if (u.pathname === '/v4/777/accounts') return send(200, { data: [
      { id: 'a1', type: 'accounts', attributes: { name: 'Garanti TL', account_type: 'bank', currency: 'TRL', balance: '50000.0', bank_name: 'Garanti', iban: 'TR12 0006 2000 0000 0000 1234 56', archived: false } },
      { id: 'a2', type: 'accounts', attributes: { name: 'Merkez Kasa', account_type: 'cash', currency: 'TRL', balance: '1500.0', archived: false } },
      { id: 'a3', type: 'accounts', attributes: { name: 'Eski Hesap', account_type: 'bank', currency: 'TRL', balance: '0', archived: true } }], meta: { total_pages: 1 } });
    if (u.pathname === '/v4/777/accounts/a1/transactions') return send(200, { data: [
      { id: 't1', type: 'transactions', attributes: { date: '2026-12-03', transaction_type: 'account_debit', description: 'EFT CARI 7 GIDA LTD STI FATURA', debit_amount: '11880.0', credit_amount: '0.0', debit_currency: 'TRL' }, relationships: { debit_account: { data: { id: 'a1', type: 'accounts' } } } },
      { id: 't2', type: 'transactions', attributes: { date: '2026-12-04', transaction_type: 'account_credit', description: 'Havale AYSE YEMEK reklam bedeli', debit_amount: '0.0', credit_amount: '12000.0', credit_currency: 'TRL' }, relationships: { credit_account: { data: { id: 'a1', type: 'accounts' } } } },
      { id: 't4', type: 'transactions', attributes: { date: '2026-12-02', transaction_type: 'money_transfer', description: null, auto_description: 'Garanti TL > Merkez Kasa', debit_amount: '500.0', credit_amount: '500.0', debit_currency: 'TRL', credit_currency: 'TRL' }, relationships: { debit_account: {}, credit_account: {} } },
      { id: 't3', type: 'transactions', attributes: { date: '2026-12-04', transaction_type: 'bank_fee', description: 'EFT masrafı', debit_amount: null, credit_amount: '15.5', credit_currency: 'TRL' }, relationships: {} },
      ...(LEDX ? [ // açıklamasız cari tahsilatları: t6 faturaya bağlı kısmi ödeme, t7 tevkifatlı fatura tutarında, t8 faturası yok
        { id: 't6', type: 'transactions', attributes: { date: '2026-12-06', transaction_type: 'contact_credit', description: '', debit_amount: '600.0', credit_amount: '0.0', debit_currency: 'TRL' }, relationships: {} },
        { id: 't7', type: 'transactions', attributes: { date: '2026-12-11', transaction_type: 'contact_credit', description: '', debit_amount: '13680.0', credit_amount: '0.0', debit_currency: 'TRL' }, relationships: {} },
        { id: 't8', type: 'transactions', attributes: { date: '2026-12-12', transaction_type: 'contact_credit', description: '', debit_amount: '6000.0', credit_amount: '0.0', debit_currency: 'TRL' }, relationships: {} }] : [])], meta: { total_pages: 1 } });
    if (u.pathname === '/v4/777/accounts/a2/transactions') return send(200, { data: [], meta: { total_pages: 1 } });
    if (u.pathname === '/v4/777/accounts/a1/credit_transactions' && req.method === 'POST') {
      let raw = ''; req.on('data', (c) => (raw += c)); req.on('end', () => { const b = JSON.parse(raw); POSTED.push({ credit: b }); send(201, { data: { id: 'ct' + POSTED.length, type: 'transactions', attributes: { ...b.data.attributes, transaction_type: 'account_credit', credit_amount: String(b.data.attributes.amount) } } }); });
      return;
    }
    // Gerçek Paraşüt gibi: liste iptal/silinmiş faturayı döndürmez; tek fatura sorgusu iptali item_type=cancelled ile, silineni 404 ile bildirir
    const mkInv = (n) => ({ id: `inv${n}`, type: 'sales_invoices', attributes: { item_type: PCANCEL.has(`inv${n}`) ? 'cancelled' : 'invoice', invoice_series: 'INF', invoice_id: n, issue_date: `2025-${String(1 + (n % 12)).padStart(2, '0')}-10`, currency: 'TRL', gross_total: '1000.0', before_taxes_total: '1000.0', net_total: '1200.0', remaining: n % 2 ? '0.0' : '1200.0' }, relationships: { contact: { data: { id: '1', type: 'contacts' } }, ...(n === 2 ? { payments: { data: [{ id: 'pay1', type: 'payments' }] } } : {}) } });
    const PAYINC = { id: 'pay1', type: 'payments', attributes: { date: '2026-12-06', amount: '600.0', currency: 'TRL' }, relationships: { transaction: { data: { id: 't6', type: 'transactions' } } } };
    const one1 = /^\/v4\/777\/sales_invoices\/([\w-]+)$/.exec(u.pathname);
    if (one1 && req.method === 'GET') {
      PRECHECK.push(one1[1]); const id = one1[1];
      if (PDELETED.has(id)) return send(404, { errors: [{ title: 'Not found' }] });
      if (PCREATED[id]) return send(200, { data: PCREATED[id] });
      const n = /^inv(\d+)$/.exec(id); if (n && +n[1] <= 30) return send(200, { data: mkInv(+n[1]), included: [{ id: '1', type: 'contacts', attributes: { name: 'Cari 1' } }] });
      return send(503, { errors: [{ title: 'Geçici hata' }] }); // testte elle eklenen kayıtlar: hata → panel kaydı olduğu gibi bırakır
    }
    if (u.pathname === '/v4/777/sales_invoices') {
      if (first429 && page === 2) { first429 = false; return send(429, { errors: [{ title: 'Too many' }] }, { 'Retry-After': '1' }); }
      const pages = 2;
      const data = Array.from({ length: page === 1 ? 25 : 5 }, (_, i) => mkInv((page - 1) * 25 + i + 1)).filter((x) => !PCANCEL.has(x.id) && !PDELETED.has(x.id));
      const inc = u.searchParams.get('include') || '';
      if (inc.includes('payments.transaction') && PNOTX) return send(400, { errors: [{ title: 'Invalid include' }] }); // Paraşüt include’u reddederse bir alt seçeneğe düşülür
      const pinc = inc.includes('payments') ? [inc.includes('payments.transaction') ? PAYINC : { ...PAYINC, relationships: {} }] : [];
      return send(200, { data, included: [{ id: '1', type: 'contacts', attributes: { name: 'Cari 1' } }, ...(page === 1 ? pinc : [])], meta: { total_pages: pages, current_page: page } });
    }
    send(404, {});
  });
  await new Promise((ok) => pmock.listen(3991, ok));
  const PD = '/tmp/infy-parasut-test'; fs.rmSync(PD, { recursive: true, force: true }); fs.mkdirSync(PD);
  const KEY = 'test-token-key-24';
  const ps = await new Promise((ok) => { const p6 = spawn('node', ['server.js'], { env: { ...process.env, PORT: 3992, DB_FILE: PD + '/infy.db', TOKEN_ENCRYPTION_KEY: KEY, PARASUT_ENV: 'production', PARASUT_API_BASE: 'http://localhost:3991/v4', GMAIL_SEND_URL: 'http://localhost:3991/gmail/send', GMAIL_API_BASE: 'http://localhost:3991/gmail/v1', PARASUT_GAP_MS: '0', BACKUP_DISABLED: '1', AUTO_DIGEST: '0' }, stdio: ['ignore', 'pipe', 'inherit'] }); p6.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p6); }); });
  try {
    const enc = (plain) => { const k = crypto.createHash('sha256').update(KEY).digest(); const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', k, iv); const e = Buffer.concat([c.update(plain, 'utf8'), c.final()]); return `${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${e.toString('base64')}`; };
    const pdb = new DatabaseSync(PD + '/infy.db');
    pdb.prepare("INSERT INTO parasut_connections(ws,env,company_id,access_token_enc,expires_at,connected_at,updated_at) VALUES(1,'production','777',?,?,?,?)").run(enc('test-access'), Date.now() + 3600e3, new Date().toISOString(), new Date().toISOString());
    pdb.close();
    let ck = '';
    const c6 = async (path, body) => { const r = await fetch('http://localhost:3992/api' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', cookie: ck }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; return { s: r.status, d: await r.json().catch(() => ({})) }; };
    await c6('/login', { email: 'sahip@infy.local', password: 'infy2026' });
    await c6('/me/password', { current: 'infy2026', new: 'ParasutTest2026' });
    const quick = await c6('/parasut/sync', {}); assert.equal(quick.s, 200, JSON.stringify(quick.d));
    assert.equal(quick.d.contacts, 25); assert.equal(quick.d.invoices, 25); assert.equal(quick.d.full, false);
    PCALLS.length = 0;
    const t0 = Date.now();
    const full = await c6('/parasut/sync', { full: true }); assert.equal(full.s, 200, JSON.stringify(full.d));
    assert.equal(full.d.contacts, 60); assert.equal(full.d.invoices, 30); assert.equal(full.d.truncated, false);
    assert.ok(Date.now() - t0 >= 900, '429 sonrası beklenmeli');
    assert.equal(PCALLS.filter((c) => c.includes('sales_invoices') && c.includes('page[number]=2')).length, 2); // 429 + yeniden deneme
    const again = await c6('/parasut/sync', { full: true }); assert.equal(again.s, 200);
    const data = (await c6('/parasut/data')).d;
    assert.equal(data.contacts.length, 60); assert.equal(data.invoices.length, 30); // tekrar çalıştırma çift kayıt üretmez
    assert.ok(data.invoices.some((i) => i.invoice_no === 'INF30' && i.contact_name === 'Cari 1'));
    assert.ok(data.invoices.every((i) => i.net_total === 1000 && i.gross_total === 1200), 'KDV hariç tutar Paraşüt before_taxes_total/gross_total alanından, toplam net_total alanından gelmeli');
    // Taslak satış faturası: onaylı teklifin satış fiyatları, hizmet bedeli kalemi, indirim yüzdesi; alış/iç not gönderilmez
    const tdb2 = new DatabaseSync(PD + '/infy.db');
    const bid = tdb2.prepare("INSERT INTO brands(ws,name,notes) VALUES(1,'Cari 7 Gıda','iç not gizli')").run().lastInsertRowid;
    const i1 = tdb2.prepare("INSERT INTO influencers(ws,name,notes) VALUES(1,'Ayşe Yemek','iç not')").run().lastInsertRowid;
    const i2 = tdb2.prepare("INSERT INTO influencers(ws,name) VALUES(1,'Mehmet Lezzet')").run().lastInsertRowid;
    const qid = tdb2.prepare("INSERT INTO quotes(ws,brand_id,package_name,version,currency,service_fee_pct,discount,vat_pct,internal_notes,status) VALUES(1,?,'Paket A',2,'TRY',10,1100,20,'GİZLİ MARJ NOTU','onaylandı')").run(bid).lastInsertRowid;
    tdb2.prepare("INSERT INTO quote_lines(quote_id,influencer_id,item_type,qty,unit_price,unit_cost) VALUES(?,?,'reels',2,3000,1777)").run(qid, i1);
    tdb2.prepare("INSERT INTO quote_lines(quote_id,influencer_id,item_type,qty,unit_price,unit_cost) VALUES(?,?,'story',4,1000,555)").run(qid, i2);
    const cid = tdb2.prepare("INSERT INTO campaigns(ws,brand_id,quote_id,name,currency,status) VALUES(1,?,?,'Kış Kampanyası','TRY','yürütülüyor')").run(bid, qid).lastInsertRowid;
    tdb2.close();
    const pv = await c6(`/campaigns/${cid}/parasut/invoice`); assert.equal(pv.s, 200, JSON.stringify(pv.d));
    assert.equal(pv.d.plan.net, 9900); assert.equal(pv.d.plan.vat, 1980); assert.equal(pv.d.plan.total, 11880); assert.equal(pv.d.plan.items.length, 3);
    assert.equal(pv.d.suggested_contact, '7', 'marka adına benzeyen cari önerilmeli');
    assert.ok(!JSON.stringify(pv.d.plan).match(/1777|555|GİZLİ|unit_cost/));
    const bad = await c6(`/campaigns/${cid}/parasut/invoice`, { contact_external_id: 'yok' }); assert.equal(bad.s, 400);
    const mk = await c6(`/campaigns/${cid}/parasut/invoice`, { contact_external_id: '7', issue_date: '2026-12-02', due_date: '2026-12-30' }); assert.equal(mk.s, 200, JSON.stringify(mk.d));
    assert.equal(mk.d.net_total, 9900); assert.equal(mk.d.warning, null);
    const sent = POSTED.at(-1); const sj = JSON.stringify(sent);
    assert.ok(!sj.match(/1777|555|GİZLİ|iç not|unit_cost|buy_price/), 'alış/iç not Paraşüt’e gitmemeli');
    assert.equal(sent.data.attributes.item_type, 'invoice'); assert.equal(sent.data.attributes.currency, 'TRL'); assert.equal(sent.data.attributes.due_date, '2026-12-30');
    assert.equal(sent.data.relationships.contact.data.id, '7');
    const dets = sent.data.relationships.details.data.map((x) => x.attributes);
    assert.deepEqual(dets.map((x) => [x.quantity, x.unit_price, x.vat_rate]), [[2, 3000, 20], [4, 1000, 20], [1, 1000, 20]]);
    assert.ok(dets.every((x) => x.discount_type === 'percentage' && x.discount_value === 10));
    assert.match(dets[0].description, /Ayşe Yemek – Reels/); assert.match(dets[2].description, /hizmet bedeli/);
    const fin = (await c6(`/campaigns/${cid}`)).d.finance;
    assert.equal(fin.invoiced, 9900, 'faturalanan KDV hariç tutar olmalı');
    const dup = await c6(`/campaigns/${cid}/parasut/invoice`, { contact_external_id: '7' }); assert.equal(dup.s, 409); assert.equal(dup.d.duplicate, true);
    assert.equal(POSTED.length, 1, 'onaysız ikinci fatura Paraşüt’e gitmemeli');
    const again2 = await c6(`/campaigns/${cid}/parasut/invoice`, { contact_external_id: '7', force: true }); assert.equal(again2.s, 200); assert.equal(POSTED.length, 2);
    assert.equal((await c6(`/campaigns/${cid}/parasut/invoice`)).d.drafts.length, 2);
    // Sanal Yönetim › Finans Direktörü: komuttan fatura (teklif seç, açıklama, tevkifat 3/10 – 625, taslak → onay → Paraşüt)
    assert.equal((await c6('/agents/commands', { text: 'Strateji kur' })).s, 503, 'anahtarsız yalnız fatura akışı');
    const fcmd = await c6('/agents/commands', { text: 'Cari 7 Gıda firmasına fatura keselim' }); assert.equal(fcmd.s, 200, JSON.stringify(fcmd.d));
    await new Promise((r) => setTimeout(r, 300));
    const fst = (await c6('/agents')).d; const wt = fst.waiting.find((w) => w.kind === 'fatura'); assert.ok(wt, 'fatura işi bilgi bekliyor'); assert.equal(fst.agents.find((a) => a.key === 'felix').status, 'bilgi');
    const fo = (await c6(`/agents/invoice/${wt.id}/options`)).d; assert.equal(fo.brand_id, bid); const fq = fo.quotes.find((x) => x.id === qid); assert.equal(fq.net, 9900); assert.ok(fq.faturali >= 1);
    const fpv = (await c6(`/agents/invoice/${wt.id}/preview?quote_id=${qid}&withholding=30`)).d;
    assert.equal(fpv.plan.vat, 1980); assert.equal(fpv.plan.vat_withheld, 594); assert.equal(fpv.plan.payable, 11286); assert.equal(fpv.plan.withholding_code, '625'); assert.equal(fpv.parasut.suggested_contact, '7');
    assert.ok(!JSON.stringify(fpv).match(/1777|555|GİZLİ|unit_cost/));
    assert.equal((await c6(`/agents/invoice/${wt.id}/draft`, { quote_id: qid, description: 'Kış', contact_external_id: '7' })).s, 400, 'tevkifat sorulmalı');
    assert.equal((await c6(`/agents/invoice/${wt.id}/draft`, { quote_id: qid, description: '', withholding: true, contact_external_id: '7' })).s, 400, 'açıklama sorulmalı');
    const fdr = await c6(`/agents/invoice/${wt.id}/draft`, { quote_id: qid, description: 'Kış kampanyası influencer hizmeti', withholding: true, contact_external_id: '7', issue_date: '2026-12-29' }); assert.equal(fdr.s, 200, JSON.stringify(fdr.d));
    const nPosted = POSTED.length;
    const fdup = await c6(`/agents/approvals/${fdr.d.approval_id}/approve`, {}); assert.equal(fdup.s, 409); assert.equal(fdup.d.duplicate, true); assert.equal(POSTED.length, nPosted, 'onaysız fatura gitmez');
    const fok = await c6(`/agents/approvals/${fdr.d.approval_id}/approve`, { force: true }); assert.equal(fok.s, 200, JSON.stringify(fok.d)); assert.equal(POSTED.length, nPosted + 1);
    const fsent = POSTED.at(-1); assert.equal(fsent.data.attributes.description, 'Kış kampanyası influencer hizmeti');
    assert.ok(fsent.data.relationships.details.data.every((x) => x.attributes.vat_withholding_rate === 30 && x.attributes.vat_rate === 20));
    assert.ok(!JSON.stringify(fsent).match(/1777|555|GİZLİ|unit_cost|buy_price/));
    assert.equal((await c6('/agents/tasks/' + wt.id)).d.status, 'tamam');
    assert.equal((await c6(`/agents/approvals/${fdr.d.approval_id}/approve`, { force: true })).s, 409, 'aynı taslak ikinci kez kesilmez');
    // Paraşüt carilerini markalara aktarma (fatura geçmişiyle)
    const tdb3 = new DatabaseSync(PD + '/infy.db');
    tdb3.prepare("INSERT INTO parasut_contacts(ws,external_id,name,tax_number,contact_type,raw) VALUES(1,'99','ANADOLU SOFRASI GIDA SANAYİ VE TİCARET LİMİTED ŞİRKETİ','1234567890','company',?)").run(JSON.stringify({ attributes: { account_type: 'customer', tax_office: 'Kadıköy', address: 'Moda Cad. 1', district: 'Kadıköy', city: 'İstanbul', email: 'muhasebe@anadolu.test', phone: '0216 000 00 00' } }));
    tdb3.prepare("INSERT INTO parasut_contacts(ws,external_id,name,contact_type,raw) VALUES(1,'98','Kırtasiye Tedarik Ltd','company',?)").run(JSON.stringify({ attributes: { account_type: 'supplier' } }));
    const pinv = tdb3.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,description,issue_date,currency,net_total,gross_total,remaining,contact_external_id,contact_name) VALUES(1,?,?,?,?,'TRY',1000,1200,0,'99','ANADOLU')");
    pinv.run('d1', 'D1', 'Swivel - Merkez / Galata Çalışma Faturası', '2026-06-01'); pinv.run('d2', 'D2', 'Swivel - Kadıköy', '2026-07-01'); pinv.run('d3', 'D3', 'Ayşe Yemek', '2026-08-01'); pinv.run('d4', 'D4', 'Swivel Coffee Haziran Ayı Hizmet Faturası', '2026-09-01');
    tdb3.close();
    const bi = await c6('/parasut/brand-import'); assert.equal(bi.s, 200, JSON.stringify(bi.d));
    const cand = (id) => bi.d.candidates.find((x) => x.external_id === id);
    assert.ok(!cand('98'), 'faturasız tedarikçi marka adayı olmamalı');
    assert.equal(bi.d.candidates[0].external_id, '1'); assert.equal(cand('1').invoices, 30); assert.deepEqual(cand('1').totals, [{ currency: 'TRY', net: 30000, gross: 36000, remaining: 18000 }]);
    assert.deepEqual(cand('1').suggestion, { action: 'new', name: 'Cari 1', source: 'ticari unvan' });
    assert.deepEqual(cand('99').suggestion, { action: 'new', name: 'Swivel', source: 'fatura açıklaması' }, 'marka adı fatura açıklamasından önerilmeli (influencer adı elenir)');
    assert.equal(cand('99').descriptions.length, 4);
    assert.ok(!cand('7'), 'markaya bağlı cari yeniden aday olarak gösterilmemeli'); assert.ok(bi.d.linked.some((x) => x.brand_id === bid && x.contacts.length));
    const imp = await c6('/parasut/brand-import', { items: [{ external_id: '1', action: 'new', name: 'Birinci Marka' }, { external_id: '99', action: 'new', name: 'Anadolu Sofrası' }, { external_id: '2', action: 'link', brand_id: bid }, { external_id: '3', action: 'skip' }] });
    assert.equal(imp.s, 200, JSON.stringify(imp.d)); assert.equal(imp.d.created, 2); assert.equal(imp.d.linked, 1); assert.equal(imp.d.invoices, 34);
    const b1 = imp.d.items.find((x) => x.external_id === '1').brand_id, b99 = imp.d.items.find((x) => x.external_id === '99').brand_id;
    const bl = (await c6('/brands')).d; const bl1 = bl.find((x) => x.id === b1);
    assert.deepEqual(bl1.billed, [{ currency: 'TRY', net: 30000, remaining: 18000, count: 30, last: bl1.billed[0].last }]);
    const bd = (await c6('/brands/' + b1)).d; assert.equal(bd.billing.invoices.length, 30); assert.equal(bd.billing.totals[0].gross, 36000); assert.equal(bd.legal_name, 'Cari 1');
    const bd99 = (await c6('/brands/' + b99)).d;
    assert.equal(bd99.tax_number, '1234567890'); assert.equal(bd99.tax_office, 'Kadıköy'); assert.match(bd99.billing_address, /Moda Cad\. 1, Kadıköy, İstanbul/); assert.equal(bd99.contacts[0].email, 'muhasebe@anadolu.test');
    assert.equal((await c6('/finance')).d.campaigns.find((x) => x.id === cid).invoiced, 9900 * 3, 'fatura geçmişi aktarımı kampanya gelirini değiştirmemeli (2 kampanya + 1 Sanal Yönetim faturası)');
    // Sonradan gelen (markasız) fatura eşitlemede markaya bağlanır
    const tdb4 = new DatabaseSync(PD + '/infy.db'); tdb4.prepare("UPDATE parasut_invoices SET brand_id=NULL WHERE external_id='inv5'").run(); tdb4.close();
    assert.equal((await c6('/parasut/sync', {})).s, 200);
    assert.equal((await c6('/brands/' + b1)).d.billing.invoices.length, 30);
    assert.equal(new DatabaseSync(PD + '/infy.db').prepare("SELECT brand_id FROM parasut_invoices WHERE external_id='inv5'").get().brand_id, b1);
    const bad2 = await c6('/parasut/brand-import', { items: [{ external_id: 'yok', action: 'new', name: 'X' }] }); assert.equal(bad2.s, 404);
    // Aktarılmış cariler ve aynı şirketin (aynı VKN / aynı unvan) yeni carileri tekrar listelenmez, markaya kendiliğinden bağlanır; marka adı/logo korunur
    {
      const bi2 = (await c6('/parasut/brand-import')).d;
      assert.ok(!bi2.candidates.some((c) => ['1', '99', '2'].includes(c.external_id)), 'aktarılan cariler yeniden gösterilmemeli');
      assert.ok(bi2.linked.some((x) => x.brand_id === b1) && bi2.linked.some((x) => x.brand_id === b99));
      const putB = async (path, body) => (await fetch('http://localhost:3992/api' + path, { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie: ck }, body: JSON.stringify(body) })).status;
      assert.equal(await putB('/brands/' + b99, { name: 'Swivel Coffee', sector: 'Kafe' }), 200);
      const tdb5 = new DatabaseSync(PD + '/infy.db');
      tdb5.prepare("INSERT INTO parasut_contacts(ws,external_id,name,tax_number,contact_type,raw) VALUES(1,'97','Anadolu Şube Hesabı','1234567890','company',?)").run(JSON.stringify({ attributes: { account_type: 'customer' } }));
      tdb5.prepare("INSERT INTO parasut_contacts(ws,external_id,name,contact_type,raw) VALUES(1,'96','ANADOLU SOFRASI GIDA SAN. VE TİC. LTD. ŞTİ.','company',?)").run(JSON.stringify({ attributes: { account_type: 'customer' } }));
      tdb5.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,description,issue_date,currency,net_total,gross_total,remaining,contact_external_id,contact_name) VALUES(1,'d9','D9','Şube','2026-10-01','TRY',500,600,0,'97','Anadolu Şube')").run();
      tdb5.close();
      const bi3 = (await c6('/parasut/brand-import')).d;
      assert.equal(bi3.auto_linked, 2, 'aynı VKN ve aynı unvanlı yeni cariler otomatik bağlanmalı');
      assert.ok(!bi3.candidates.some((c) => ['96', '97'].includes(c.external_id)));
      const db5 = new DatabaseSync(PD + '/infy.db');
      assert.equal(db5.prepare("SELECT brand_id FROM parasut_contacts WHERE external_id='97'").get().brand_id, b99);
      assert.equal(db5.prepare("SELECT brand_id FROM parasut_contacts WHERE external_id='96'").get().brand_id, b99);
      assert.equal(db5.prepare("SELECT brand_id FROM parasut_invoices WHERE external_id='d9'").get().brand_id, b99);
      db5.close();
      const rf = await c6('/parasut/brand-refresh', {}); assert.equal(rf.s, 200, JSON.stringify(rf.d)); assert.ok(rf.d.brands >= 2);
      const b99d = (await c6('/brands/' + b99)).d; assert.equal(b99d.name, 'Swivel Coffee', 'Paraşüt güncellemesi panelde verilen marka adını ezmemeli'); assert.equal(b99d.sector, 'Kafe');
      const db6 = new DatabaseSync(PD + '/infy.db'); db6.exec("DELETE FROM parasut_invoices WHERE external_id='d9'; DELETE FROM parasut_contacts WHERE external_id IN ('96','97')"); db6.close();
      // Aynı şirketin tekrar eden markası: bulunur, birleştirilince kayıtları taşınır, boş alanlar tamamlanır, kopya silinir; ad değişmez
      const cp = (await c6('/brands', { name: 'Anadolu Kopya', sector: 'Restoran', logo_url: '' })).d.id;
      assert.equal(await putB('/brands/' + cp, { tax_number: '1234567890', legal_name: 'ANADOLU SOFRASI GIDA SANAYİ VE TİCARET LİMİTED ŞİRKETİ' }), 200);
      assert.equal((await c6('/opportunities', { brand_id: cp, title: 'Kopyadaki fırsat' })).s, 200);
      const dg = (await c6('/brand-duplicates')).d.groups.find((g) => g.items.some((b) => b.id === cp));
      assert.ok(dg, 'aynı VKN’li marka tekrar olarak bulunmalı'); assert.equal(dg.keep, b99, 'Paraşüt carisi olan marka kalmalı');
      assert.equal((await c6(`/brands/${cp}/merge`, { into: cp })).s, 400);
      const mg = await c6(`/brands/${cp}/merge`, { into: b99 }); assert.equal(mg.s, 200, JSON.stringify(mg.d)); assert.equal(mg.d.moved.opportunities, 1);
      assert.equal((await c6('/brands/' + cp)).s, 404);
      const kept = (await c6('/brands/' + b99)).d; assert.equal(kept.name, 'Swivel Coffee'); assert.equal(kept.sector, 'Kafe'); assert.ok(kept.opportunities.some((o) => o.title === 'Kopyadaki fırsat'));
      assert.ok(!(await c6('/brand-duplicates')).d.groups.some((g) => g.items.some((b) => b.id === b99)));
    }
    // Influencer listesi: Türkçe başlıklar, profil bağlantısı, 400K/oran/Barter, dosya içi tekrar, kara liste, tekrar aktarımda güncelleme
    const icsv = 'ŞEHİR;UYRUK;CİNSİYET;ALAN;TAKİPÇİ SAYISI;KULLANICI ADI;ORTALAMA İZLENMESİ;ETKİLEŞİM ORANI;BÜTÇESİ;RESMİYET DURUMU;AJANSI;MAİL ADRESİ\n'
      + 'İstanbul;Türk;Kadın;Lifestyle / Mekan;45000;https://www.instagram.com/Lezzet.Rota/?igshid=abc;400K;0,0199;3000;ARTI %20 KDV;YOK;a@b.test\n'
      + 'Ankara;Türk;Erkek;Mekan;1200;@kahveci_ali/;1,5K;;Barter;-;VAR;\n'
      + 'İstanbul;Türk;Kadın;Mekan;999;lezzet.rota;;;;;;\n'
      + 'İzmir;Türk;Çift;Seyahat;20000;https://www.tiktok.com/@gezenler;;;;;;\n';
    const ip = (await c6('/import/parse', { filename: 'liste.csv', data: Buffer.from(icsv).toString('base64') })).d;
    assert.equal(ip.guess.handle, 5); assert.equal(ip.guess.avg_views, 6); assert.equal(ip.guess.er, 7); assert.equal(ip.guess.list_budget, 8); assert.equal(ip.guess.categories, 3);
    const ipv = (await c6('/import/preview', { rows: ip.rows, map: ip.guess })).d;
    assert.deepEqual(ipv.map((x) => x.action), ['yeni', 'yeni', 'mükerrer', 'yeni']);
    assert.deepEqual(ipv.map((x) => x.url), ['https://www.instagram.com/lezzet.rota/', 'https://www.instagram.com/kahveci_ali/', 'https://www.instagram.com/lezzet.rota/', 'https://www.tiktok.com/@gezenler']);
    const icm = (await c6('/import/commit', { rows: ip.rows, map: ip.guess, blacklist: [{ handle: 'kahveci_ali', reason: 'BOT' }, { handle: 'https://www.instagram.com/botcu/', reason: 'BOT' }] })).d;
    assert.equal(icm.yeni, 3); assert.equal(icm.mükerrer, 1); assert.equal(icm.kara_liste, 2);
    const pool = (await c6('/influencers')).d; const lz = pool.find((i) => i.accounts.some((a) => a.handle === 'lezzet.rota'));
    assert.equal(lz.accounts[0].followers, 45000); assert.equal(lz.accounts[0].avg_views, 400000); assert.equal(lz.accounts[0].er, 1.99);
    assert.equal(lz.gender, 'Kadın'); assert.equal(lz.categories, 'Lifestyle, Mekan'); assert.equal(lz.agency, 'yok'); assert.equal(lz.tax_status, 'ARTI %20 KDV'); assert.equal(lz.list_budget, 3000);
    const ka = pool.find((i) => i.accounts.some((a) => a.handle === 'kahveci_ali')); assert.equal(ka.barter, 1); assert.equal(ka.accounts[0].avg_views, 1500); assert.equal(ka.blacklisted, 1); assert.equal(ka.agency, 'var');
    assert.equal(pool.find((i) => i.accounts.some((a) => a.handle === 'botcu')).blacklisted, 1);
    assert.equal(pool.find((i) => i.accounts.some((a) => a.platform === 'tiktok')).accounts[0].handle, 'gezenler');
    assert.equal((await c6('/influencers?bl=gizle')).d.filter((i) => i.blacklisted).length, 0);
    const icsv2 = icsv.replace(';45000;', ';52000;');
    const ip2 = (await c6('/import/parse', { filename: 'liste.csv', data: Buffer.from(icsv2).toString('base64') })).d;
    const ipv2 = (await c6('/import/preview', { rows: ip2.rows, map: ip2.guess })).d; assert.equal(ipv2[0].action, 'güncelle'); assert.equal(ipv2[1].action, 'mükerrer');
    assert.equal((await c6('/import/commit', { rows: ip2.rows, map: ip2.guess })).d.güncelle, 1);
    assert.equal((await c6('/influencers')).d.find((i) => i.id === lz.id).accounts[0].followers, 52000);
    // Seç ve sil: kampanyaya dönüşmüş teklif ve teklifte kullanılan influencer atlanır; diğerleri silinir
    const bcmp = (await c6('/campaigns/' + cid)).d; const bqid = bcmp.quote_id || bcmp.quote?.id; assert.ok(bqid);
    const bUsedInf = (await c6('/quotes/' + bqid)).d.lines.find((l) => l.influencer_id).influencer_id;
    const bsh = await c6('/shoots', { date: '2026-12-20', start_time: '10:00', influencer_id: lz.id, brand_id: b1 }); assert.equal(bsh.s, 200, JSON.stringify(bsh.d));
    let bdel = (await c6('/bulk-delete', { items: [{ kind: 'quote', id: bqid }, { kind: 'influencer', id: bUsedInf }, { kind: 'influencer', id: lz.id }, { kind: 'shoot', id: bsh.d.id }] })).d;
    assert.equal(bdel.deleted.shoot, 1); assert.equal(bdel.deleted.quote, 0); assert.equal(bdel.deleted.influencer, 1, 'çekimi aynı istekte silinen influencer da silinir');
    assert.ok(bdel.skipped.some((x) => x.kind === 'quote' && /Kampanya/.test(x.reason))); assert.ok(bdel.skipped.some((x) => x.id === bUsedInf && /teklifte/.test(x.reason)));
    assert.ok(!(await c6('/influencers')).d.some((i) => i.id === lz.id)); assert.ok((await c6('/quotes/' + bqid)).s === 200);
    assert.equal((await c6('/bulk-delete', { items: [{ kind: 'kampanya', id: cid }] })).s, 400);
    // Bağlantıdan görsel: iç ağ adresi indirilmez (SSRF), kayıt bağlantıyla yapılır ve uyarı döner
    const put6b = async (path, body) => { const r = await fetch('http://localhost:3992/api' + path, { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie: ck }, body: JSON.stringify(body) }); return { s: r.status, d: await r.json().catch(() => ({})) }; };
    const blg = await put6b('/brands/' + b1, { logo_url: 'https://127.0.0.1/logo.png' }); assert.equal(blg.s, 200); assert.match(blg.d.warning, /indirilemedi/); assert.equal(blg.d.logo_url, 'https://127.0.0.1/logo.png');
    const bmf = await c6('/media/fetch', { url: 'https://localhost/x.png' }); assert.equal(bmf.s, 422); assert.match(bmf.d.error, /görsel alınamadı/);
    assert.equal((await put6b('/brands/' + b1, { logo_url: '' })).s, 200);
    { const anyInf = (await c6('/influencers')).d.find((i) => i.accounts.some((a) => a.platform === 'instagram')); if (anyInf) { const nr = await c6(`/influencers/${anyInf.id}/instagram-refresh`, { what: 'followers' }); assert.equal(nr.s, 400); assert.match(nr.d.error, /Meta bağlantısı gerekli/); } }
    const igf = await c6('/media/fetch', { url: 'https://www.instagram.com/hilalbgc/' }); assert.equal(igf.s, 422); assert.match(igf.d.error, /giriş yapmadan/, 'Instagram giriş ekranının ikonu profil fotoğrafı sanılmamalı');
    // Aynı şirketin başka markası: tek faturayı taşı; yeniden aktarma ve eşitleme bunu ezmez; kampanyalı fatura taşınmaz
    const put6 = async (path, body) => { const r = await fetch('http://localhost:3992/api' + path, { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie: ck }, body: JSON.stringify(body) }); return { s: r.status, d: await r.json().catch(() => ({})) }; };
    assert.equal((await put6('/parasut/invoices/d4/brand', { brand_id: b1 })).s, 200);
    assert.equal((await c6('/brands/' + b99)).d.billing.invoices.length, 3); assert.equal((await c6('/brands/' + b1)).d.billing.invoices.length, 31);
    assert.equal((await c6('/parasut/brand-import', { items: [{ external_id: '99', action: 'link', brand_id: b99 }] })).s, 200);
    assert.equal((await c6('/parasut/sync', {})).s, 200);
    assert.equal((await c6('/brands/' + b1)).d.billing.invoices.length, 31, 'elle taşınan fatura korunmalı');
    assert.equal((await put6('/parasut/invoices/new1/brand', { brand_id: b1 })).s, 409);
    // Kasa ve bankalar: bakiyeler, hareketler, fatura/ödeme eşleştirmesi (Paraşüt'e yazma yok)
    {
      const tdc = new DatabaseSync(PD + '/infy.db');
      tdc.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,description,issue_date,currency,net_total,gross_total,remaining,contact_external_id,contact_name,campaign_id) VALUES(1,'cash1','INF900','Kış','2026-12-01','TRY',9900,11880,11880,'7','Cari 7',?)").run(cid);
      tdc.prepare("UPDATE influencers SET payment_method='fatura' WHERE id=?").run(i1);
      const pyid = tdc.prepare("INSERT INTO influencer_payables(ws,campaign_id,influencer_id,source,amount,currency,fx_rate,doc_type,doc_received,status,payment_method,created_at) VALUES(1,?,?,'manuel',10000,'TRY',1,'fatura',1,'bekliyor','fatura',?)").run(cid, i1, new Date().toISOString()).lastInsertRowid;
      tdc.close();
      const posts0 = POSTED.length;
      const sy = await c6('/cash/sync', {}); assert.equal(sy.s, 200, JSON.stringify(sy.d)); assert.equal(sy.d.accounts, 3); assert.equal(sy.d.transactions, 4);
      assert.ok(!PCALLS.some((c) => c.includes('/a3/transactions')), 'arşivli hesabın hareketleri çekilmez');
      const cs = (await c6('/cash')).d; assert.equal(cs.totals.TRY.toplam, 51500); assert.equal(cs.totals.TRY.banka, 50000); assert.equal(cs.totals.TRY.kasa, 1500);
      assert.equal(cs.accounts.find((a) => a.id === 'a1').iban, 'TR12 •••• 3456'); assert.ok([0, 3].includes(cs.unmatched), 'virman eşleşmemiş sayılmaz (son 90 gün)');
      let tx = (await c6('/cash/transactions')).d.rows; const T = (e) => tx.find((x) => x.description.includes(e));
      assert.equal(T('CARI 7').amount, 11880); assert.equal(T('AYSE').amount, -12000); assert.equal(T('masrafı').amount, -15.5); assert.equal(T('Garanti TL > Merkez Kasa').amount, -500);
      assert.equal(T('CARI 7').suggestions[0].kind, 'invoice'); assert.equal(T('CARI 7').suggestions[0].id, 'cash1');
      assert.equal(T('AYSE').suggestions[0].kind, 'payable'); assert.equal(+T('AYSE').suggestions[0].id, pyid);
      const col0 = (await c6('/campaigns/' + cid)).d.finance.collected;
      assert.equal((await c6(`/cash/transactions/${T('CARI 7').id}/match`, { kind: 'payable', target_id: pyid })).s, 400);
      const m1 = await c6(`/cash/transactions/${T('CARI 7').id}/match`, { kind: 'invoice', target_id: 'cash1' }); assert.equal(m1.s, 200, JSON.stringify(m1.d)); assert.equal(m1.d.campaign_id, cid);
      assert.equal((await c6('/campaigns/' + cid)).d.finance.collected, col0 + 11880);
      assert.equal((await c6(`/cash/transactions/${T('CARI 7').id}/match`, { kind: 'invoice', target_id: 'cash1' })).s, 409);
      assert.equal((await c6(`/cash/transactions/${T('CARI 7').id}/unmatch`, {})).s, 200); assert.equal((await c6('/campaigns/' + cid)).d.finance.collected, col0);
      assert.equal((await c6(`/cash/transactions/${T('CARI 7').id}/match`, { kind: 'invoice', target_id: 'cash1' })).s, 200); assert.equal((await c6('/campaigns/' + cid)).d.finance.collected, col0 + 11880);
      const m2 = await c6(`/cash/transactions/${T('AYSE').id}/match`, { kind: 'payable', target_id: pyid }); assert.equal(m2.s, 200, JSON.stringify(m2.d));
      const pdb6 = new DatabaseSync(PD + '/infy.db'); assert.equal(pdb6.prepare('SELECT status, paid_at FROM influencer_payables WHERE id=?').get(pyid).status, 'odendi');
      assert.equal(pdb6.prepare("SELECT amount FROM finance_entries WHERE kind='payment' AND note LIKE ?").get(`%#${pyid}%`).amount, 12000); pdb6.close();
      // Ödeme eşleşmesi geri alınabilir: ödeme "bekliyor"a döner, finans kayıtları iptal, hareket bir daha otomatik eşlenmez
      { const un = await c6(`/cash/transactions/${T('AYSE').id}/unmatch`, {}); assert.equal(un.s, 200); assert.equal(un.d.payable_reset, true);
        const pdbU = new DatabaseSync(PD + '/infy.db'); assert.equal(pdbU.prepare('SELECT status FROM influencer_payables WHERE id=?').get(pyid).status, 'bekliyor');
        assert.ok(pdbU.prepare("SELECT status FROM finance_entries WHERE kind='payment' AND note LIKE ?").all(`Influencer ödemesi #${pyid}%`).every((r) => r.status === 'iptal'));
        assert.equal(pdbU.prepare("SELECT match_auto FROM parasut_transactions WHERE external_id='t2'").get().match_auto, -1); pdbU.close();
        assert.equal((await c6(`/cash/transactions/${T('AYSE').id}/match`, { kind: 'payable', target_id: pyid })).s, 200, 'geri alınan hareket elle yeniden eşlenebilir'); }
      assert.equal((await c6(`/cash/transactions/${T('masrafı').id}/ignore`, { reason: 'Banka masrafı' })).s, 200); assert.equal((await c6(`/cash/transactions/${T('Garanti TL').id}/ignore`, { reason: 'Virman' })).s, 200);
      assert.equal((await c6('/cash/transactions?status=acik')).d.rows.length, 0); assert.equal((await c6('/cash/transactions?status=eslesti')).d.rows.length, 2);
      assert.equal((await c6('/cash/sync', {})).s, 200); tx = (await c6('/cash/transactions')).d.rows; assert.equal(tx.length, 4); assert.equal(tx.filter((x) => x.match_status === 'eslesti').length, 2, 'yeniden eşitleme eşleşmeleri korur');
      assert.equal(POSTED.length, posts0, 'eşitleme ve eşleştirme Paraşüt’e yazmaz');
      { // Finans sekmelerindeki ortak “Paraşüt’ten güncelle”: tek basışta faturalar + kasa/banka; bulunulan sekme önce; Paraşüt’e yazmaz
        const st0 = (await c6('/finance/refresh')).d; assert.equal(st0.connected, true); assert.equal(st0.can_run, true);
        const fr = await c6('/finance/refresh', { focus: 'cash' }); assert.equal(fr.s, 200, JSON.stringify(fr.d));
        assert.deepEqual(fr.d.steps.map((x) => x.key), ['cash', 'invoices']); assert.ok(fr.d.steps.every((x) => x.ok), JSON.stringify(fr.d.steps)); assert.equal(fr.d.steps[0].transactions, 4);
        const fr2 = (await c6('/finance/refresh', { focus: 'receivables' })).d; assert.deepEqual(fr2.steps.map((x) => x.key), ['invoices', 'cash']);
        const st1 = (await c6('/finance/refresh')).d; assert.ok(st1.last_at && st1.steps.length === 2 && !st1.busy);
        assert.equal(POSTED.length, posts0, 'finansı güncelle Paraşüt’e yazmaz');
        ok('Finans: tüm sekmelerde “Paraşüt’ten güncelle” tek basışta faturaları ve kasa/bankaları günceller, bulunulan sekmenin verisi önce çekilir, Paraşüt’e yazmaz');
      }
      // Otomatik ödeme eşleştirmesi: açıklamada kullanıcı adı birebir ya da ad soyad tam + tutar ±1 TL + tek aday; belge eksikse de ödendi (uyarıyla)
      { const ta = new DatabaseSync(PD + '/infy.db'); const nowI = new Date().toISOString(); const d0 = nowI.slice(0, 10);
        const mkInf = (name, handle, pm) => { const id = ta.prepare("INSERT INTO influencers(ws,name,payment_method) VALUES(1,?,?)").run(name, pm).lastInsertRowid; ta.prepare("INSERT INTO accounts(influencer_id,platform,handle,followers) VALUES(?,'instagram',?,1000)").run(id, handle); return id; };
        const mkPay = (inf, amount, pm, docType, docRec) => ta.prepare("INSERT INTO influencer_payables(ws,campaign_id,influencer_id,source,amount,currency,fx_rate,doc_type,doc_received,status,payment_method,created_at) VALUES(1,?,?,'manuel',?,'TRY',1,?,?,'bekliyor',?,?)").run(cid, inf, amount, docType, docRec, pm, nowI).lastInsertRowid;
        const mkTx = (ext, amount, desc) => ta.prepare("INSERT INTO parasut_transactions(ws,external_id,account_ext_id,date,amount,currency,description,tx_type,synced_at) VALUES(1,?,'a1',?,?,'TRL',?,'account_credit',?)").run(ext, d0, amount, desc, nowI).lastInsertRowid;
        const iD = mkInf('Dilara Kaya', 'dilara.kaya1', 'fatura'), iM = mkInf('Mert Yemek', 'mertyemek', 'fatura'), iZ = mkInf('Zeynep', 'zeynep_ck', 'fatura'), iA = mkInf('Ayşe Nur Demir', 'aysnr', 'fatura'), iE = mkInf('Ece', 'ece.yz', 'fatura');
        const pD = mkPay(iD, 5000, 'fatura', 'fatura', 1), pM = mkPay(iM, 3000, 'fatura', 'fatura', 0); mkPay(iZ, 1000, 'fatura', 'fatura', 1); mkPay(iZ, 1000, 'fatura', 'fatura', 1);
        const pA = mkPay(iA, 2000, 'fatura', 'fatura', 1); mkPay(iE, 700, 'fatura', 'fatura', 1);
        const tD = mkTx('x1', -6000, '@Dilara.Kaya1 - Kış kampanyası ödeme'), tN = mkTx('x2', -7000, 'DILARA KAYA havale'), tM = mkTx('x3', -3600, 'mertyemek odeme'), tZ = mkTx('x4', -1200, 'zeynep_ck');
        const tA = mkTx('x5', -2400, 'AYŞE NUR DEMİR EFT ödemesi'), tE = mkTx('x6', -840, 'ECE havale');
        ta.close();
        const am = await c6('/cash/auto-match', {}); assert.equal(am.s, 200, JSON.stringify(am.d));
        assert.equal(am.d.done, 3, JSON.stringify(am.d)); const itD = am.d.items.find((x) => x.tx_id === tD); assert.equal(itD.payable_id, pD);
        const itM = am.d.items.find((x) => x.tx_id === tM); assert.ok(itM && itM.payable_id === pM && itM.doc_missing, 'belge gelmemiş ödeme de ödendi olur, belge eksik işaretiyle');
        assert.equal(am.d.items.find((x) => x.tx_id === tA)?.payable_id, pA, 'ad soyadı tam geçen hareket eşleşir');
        assert.ok(am.d.skipped.some((x) => x.tx_id === tZ && /birden fazla/.test(x.reason)));
        assert.ok(!am.d.items.some((x) => x.tx_id === tN), 'tutarı tutmayan hareket işlenmez'); assert.ok(!am.d.items.some((x) => x.tx_id === tE), 'tek kelimelik ad yetmez');
        const tb = new DatabaseSync(PD + '/infy.db'); assert.equal(tb.prepare('SELECT status FROM influencer_payables WHERE id=?').get(pD).status, 'odendi');
        assert.equal(tb.prepare('SELECT match_auto, match_status FROM parasut_transactions WHERE id=?').get(tD).match_auto, 1);
        assert.equal(tb.prepare('SELECT status, doc_received FROM influencer_payables WHERE id=?').get(pM).status, 'odendi'); tb.close();
        assert.equal((await c6('/cash')).d.auto_count, 3); assert.equal((await c6('/cash/transactions?status=eslesti')).d.rows.find((x) => x.id === tD).match_auto, 1);
        assert.equal((await c6('/cash/auto-match', {})).d.done, 0, 'ikinci çalıştırma tekrar işlemez');
        assert.equal((await c6(`/cash/transactions/${tD}/unmatch`, {})).s, 200);
        assert.equal((await c6('/cash/auto-match', {})).d.done, 0, 'geri alınan hareket bir daha otomatik eşlenmez');
        assert.equal((await put6('/cash/settings', { auto_pay: false })).d.auto_pay, 0); assert.equal((await c6('/cash/auto-match', {})).d.off, true);
        assert.equal((await put6('/cash/settings', { auto_pay: true })).d.auto_pay, 1);
        assert.equal(POSTED.length, posts0, 'otomatik eşleştirme Paraşüt’e yazmaz');
        const tc = new DatabaseSync(PD + '/infy.db'); tc.prepare("DELETE FROM parasut_transactions WHERE external_id IN ('x1','x2','x3','x4','x5','x6')").run(); tc.close(); }
      // "Ödendi" + Paraşüt'e işle: istisna → hesaptan brüt çıkar, Paraşüt'e para çıkışı açılır; ikinci kez işlenmez
      const tdd = new DatabaseSync(PD + '/infy.db');
      const i3 = tdd.prepare("INSERT INTO influencers(ws,name,payment_method) VALUES(1,'esraco','istisna')").run().lastInsertRowid;
      const py2 = tdd.prepare("INSERT INTO influencer_payables(ws,campaign_id,influencer_id,source,amount,currency,fx_rate,doc_type,doc_received,status,payment_method,created_at) VALUES(1,?,?,'manuel',20000,'TRY',1,'yok',0,'bekliyor','istisna',?)").run(cid, i3, new Date().toISOString()).lastInsertRowid;
      const py3 = tdd.prepare("INSERT INTO influencer_payables(ws,campaign_id,influencer_id,source,amount,currency,fx_rate,doc_type,doc_received,status,payment_method,created_at) VALUES(1,?,?,'manuel',15.5,'TRY',1,'yok',0,'bekliyor',NULL,?)").run(cid, i3, new Date().toISOString()).lastInsertRowid;
      tdd.prepare("UPDATE parasut_transactions SET match_status=NULL, match_label=NULL WHERE external_id IN ('t3','t4')").run();
      tdd.close();
      const bad = await c6(`/payables/${py2}/pay`, { date: '2026-12-04', parasut: { account_id: 'yok', description: 'x' } }); assert.equal(bad.s, 400);
      const pp = await c6(`/payables/${py2}/pay`, { date: '2026-12-04', parasut: { account_id: 'a1', description: 'esraco - Cari 7 Gıda' } }); assert.equal(pp.s, 200, JSON.stringify(pp.d));
      assert.equal(pp.d.parasut.linked, false); const ct = POSTED.at(-1).credit.data.attributes; assert.deepEqual(ct, { date: '2026-12-04', amount: 23529.41, description: 'esraco - Cari 7 Gıda' });
      const pdb7 = new DatabaseSync(PD + '/infy.db'); const prow = pdb7.prepare('SELECT status, parasut_tx_ext FROM influencer_payables WHERE id=?').get(py2); assert.equal(prow.status, 'odendi'); assert.ok(prow.parasut_tx_ext);
      const ptx = pdb7.prepare('SELECT amount, match_status, match_kind FROM parasut_transactions WHERE external_id=?').get(prow.parasut_tx_ext); assert.equal(ptx.amount, -23529.41); assert.equal(ptx.match_status, 'eslesti'); assert.equal(ptx.match_kind, 'payable'); pdb7.close();
      assert.equal((await c6(`/payables/${py2}/pay`, { parasut: { account_id: 'a1' } })).s, 409);
      // Aynı tutarda elle girilmiş çıkış varsa (t3: 15,5 TL, 2026-12-04) yeni kayıt açılmaz, ona bağlanır; virman (t4) aday değildir
      const n0 = POSTED.length; const pl3 = await c6(`/payables/${py3}/pay`, { date: '2026-12-05', parasut: { account_id: 'a1', description: 'esraco' } }); assert.equal(pl3.s, 200, JSON.stringify(pl3.d));
      assert.equal(pl3.d.parasut.linked, true); assert.equal(POSTED.length, n0, 'mevcut çıkışa bağlanınca Paraşüt’e yazılmaz');
      // Gelir / Gider defteri: Paraşüt hareketlerinden kendiliğinden satır (eşleşmeden KDV/stopaj/resmiyet), elle ekle/düzelt/gizle
      { const lg = await c6('/ledger?month=2026-12'); assert.equal(lg.s, 200, JSON.stringify(lg.d)); const R = lg.d.rows;
        const gi = R.find((r) => r.side === 'gelir' && r.amount === 9900); assert.ok(gi, 'tahsilat fatura oranıyla KDV hariç'); assert.equal(gi.kdv, 1980); assert.equal(gi.formality, 'Fatura'); assert.equal(gi.source, 'parasut');
        const fa = R.find((r) => r.side === 'gider' && r.kind === 'İM' && r.amount === 10000); assert.ok(fa); assert.equal(fa.kdv, 2000); assert.equal(fa.formality, 'Fatura');
        const is = R.find((r) => r.side === 'gider' && r.formality === 'İstisna'); assert.ok(is); assert.equal(is.amount, 20000); assert.equal(is.stopaj, 3529.41);
        assert.ok(!R.some((r) => /Garanti TL > Merkez Kasa/.test(r.item)), 'virman deftere girmez');
        assert.equal((await c6('/ledger', { side: 'gider', date: '2026-12-04', kind: 'İM', item: 'oubai - çardak', amount: 9000, formality: 'Elden' })).s, 200);
        assert.equal((await c6('/ledger', { side: 'gider', date: 'dün', amount: 5 })).s, 400);
        const r2c = async (id, b, m) => { const r = await fetch('http://localhost:3992/api/ledger/' + id, { method: m, headers: { 'Content-Type': 'application/json', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); return r.status; };
        assert.equal(await r2c(is.id, { amount: 20000, stopaj: 3500, formality: 'İstisna' }, 'PUT'), 200);
        assert.equal(await r2c(fa.id, null, 'DELETE'), 200);
        const lg2 = (await c6('/ledger?month=2026-12')).d.rows; assert.equal(lg2.find((r) => r.id === is.id).stopaj, 3500, 'elle düzeltilen satır ezilmez'); assert.ok(!lg2.some((r) => r.id === fa.id), 'gizlenen Paraşüt satırı yeniden oluşmaz');
        assert.ok(lg2.some((r) => r.source === 'manuel' && r.formality === 'Elden'));
        const yr = (await c6('/ledger/year?year=2026')).d; assert.equal(yr.months.length, 12); assert.ok(yr.months[11].gelir >= 9900);
        assert.equal((await c6('/ledger/import', { filename: 'x.csv', data: 'YQ==' })).s, 400);
        // Muhasebe e-postası: istisna satırı seç → istisna belgesi otomatik ek, dekont yükle → .eml / Gmail
        const pdfB = Buffer.from('%PDF-1.4\n%%EOF\n');
        assert.equal((await c6(`/influencers/${i3}/files`, { filename: 'Esra Bozkurt (esraco) istisna belgesi.pdf', data: pdfB.toString('base64'), kind: 'istisna_belgesi' })).s, 200);
        const pre = await c6('/ledger/mail/prepare', { ids: [is.id], month: '2026-12' }); assert.equal(pre.s, 200, JSON.stringify(pre.d));
        assert.equal(pre.d.kind, 'istisna'); assert.equal(pre.d.subject, 'Aralık 2026 istisna belgeleri ve ödemeleri'); assert.equal(pre.d.docs.length, 1); assert.deepEqual(pre.d.missing, []);
        assert.match(pre.d.body, /Stopaj 3\.500,00 TL/); assert.equal(pre.d.gmail.connected, false);
        assert.ok(!/Ajans Sahibi/.test(pre.d.body) && /İyi çalışmalar,$/.test(pre.d.body), 'mesajda kullanıcı adı/ünvan yok'); assert.equal(pre.d.signature.source, null);
        // Gmail imzası yoksa imza görseli: gömülü (cid) resim olarak eklenir
        const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
        const sigUrl = (await c6('/uploads', { filename: 'imza.png', data: png })).d.url; assert.ok(sigUrl);
        const putSig = async (b) => (await fetch('http://localhost:3992/api/me/mail-signature', { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie: ck }, body: JSON.stringify(b) })).status;
        assert.equal(await putSig({ url: 'https://evil.example/x.png' }), 400); assert.equal(await putSig({ url: sigUrl }), 200);
        assert.equal((await c6('/ledger/mail/prepare', { ids: [is.id], month: '2026-12' })).d.signature.source, 'gorsel');
        const dek = { filename: 'Dekont Enpara 04.12.pdf', data: Buffer.from('%PDF-1.7 dekont\n%%EOF').toString('base64') };
        const eml = await fetch('http://localhost:3992/api/ledger/mail/send', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: ck }, body: JSON.stringify({ ids: [is.id], month: '2026-12', mode: 'eml', to: 'mm@ornek.com', subject: pre.d.subject, body: pre.d.body, file_ids: [pre.d.docs[0].id], uploads: [dek] }) });
        assert.equal(eml.status, 200); assert.equal(eml.headers.get('content-type'), 'message/rfc822'); const et = await eml.text();
        assert.match(et, /multipart\/related/); assert.match(et, /Content-ID: <imza@infy-panel>/);
                assert.match(et, /^From: /m); assert.match(et, /^To: mm@ornek\.com/m); assert.match(et, /Subject: =\?UTF-8\?B\?/); assert.ok(et.includes("filename*=UTF-8''Esra%20Bozkurt") && et.includes("filename*=UTF-8''Dekont%20Enpara"));
        assert.equal((await c6('/ledger/mail/send', { ids: [is.id], mode: 'gmail', to: 'mm@ornek.com' })).s, 409, 'Gmail bağlı değilken gönderilmez');
        assert.equal((await c6('/ledger/mail/send', { ids: [is.id], mode: 'eml', to: 'yanlis' })).s, 400);
        assert.equal((await c6('/ledger/mail/send', { ids: [is.id], mode: 'eml', to: 'mm@ornek.com', uploads: [{ filename: 'x.pdf', data: Buffer.from('<html>').toString('base64') }] })).s, 400);
        const gdb = new DatabaseSync(PD + '/infy.db'); const ownId = gdb.prepare("SELECT id FROM users WHERE email='sahip@infy.local'").get().id;
        gdb.prepare('INSERT INTO gmail_connections(user_id,email,access_token_enc,expires_at,scope,connected_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(ownId, 'esref@infy.com.tr', enc('g-access'), Date.now() + 3600e3, 'https://www.googleapis.com/auth/gmail.readonly', new Date().toISOString(), new Date().toISOString());
        assert.equal((await c6('/ledger/mail/send', { ids: [is.id], mode: 'gmail', to: 'mm@ornek.com' })).s, 409, 'gönderme izni yoksa 409');
        gdb.prepare('UPDATE gmail_connections SET scope=? WHERE user_id=?').run('https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send', ownId); gdb.close();
        const gs = await c6('/ledger/mail/send', { ids: [is.id], month: '2026-12', mode: 'gmail', to: 'mm@ornek.com', cc: 'esref@infy.com.tr', subject: pre.d.subject, body: pre.d.body, file_ids: [pre.d.docs[0].id], uploads: [dek] }); assert.equal(gs.s, 200, JSON.stringify(gs.d));
        const gm = POSTED.at(-1).gmail; assert.ok(gm && /^From: esref@infy\.com\.tr/m.test(gm) && /^Cc: esref@infy\.com\.tr/m.test(gm));
        const part = (mime, ct) => { const m = new RegExp(`Content-Type: ${ct}; charset=UTF-8\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([A-Za-z0-9+/=\\r\\n]+)`).exec(mime); return m ? Buffer.from(m[1].replace(/\s/g, ''), 'base64').toString('utf8') : ''; };
        const gh = part(gm, 'text/html'), gt = part(gm, 'text/plain');
        assert.ok(gh.includes('gmail_signature') && gh.includes('Eşref Tosun') && !/<script|onerror/i.test(gh), 'Gmail imzası eklenir, betik temizlenir'); assert.ok(gt.includes('Eşref Tosun') && !gm.includes('imza@infy-panel'), 'Gmail imzası varken imza görseli eklenmez');
        assert.ok((await c6('/ledger?month=2026-12')).d.rows.find((r) => r.id === is.id).mailed_at, 'gönderilen satır işaretlenir');
        assert.equal((await c6('/ledger/mail/prepare', { ids: [is.id], month: '2026-12' })).d.sent.length, 2); }
      { // Cari tahsilatları Gelir / Gider’e KDV hariç girer: fatura (Paraşüt ödeme bağı → tutar) bulunur, tevkifatlıda yalnız tahsil edilen KDV ayrılır
        const tdb = new DatabaseSync(PD + '/infy.db');
        tdb.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,issue_date,currency,net_total,gross_total,remaining,contact_name,raw) VALUES(1,'tev1','FM0034','2026-12-01','TRL',12000,13680,13680,'Tevkifatlı Cari',?)")
          .run(JSON.stringify({ attributes: { before_taxes_total: '12000.0', total_vat: '2400.0', total_vat_withholding: '720.0', net_total: '13680.0' } })); tdb.close();
        LEDX = true; assert.equal((await c6('/parasut/sync', {})).s, 200); assert.equal((await c6('/cash/sync', {})).s, 200);
        assert.ok(PCALLS.some((c) => c.includes('sales_invoices') && c.includes('include=contact,payments.transaction')), 'faturalar tahsilatlarıyla çekilir');
        const R = (await c6('/ledger?month=2026-12')).d.rows;
        const r6 = R.find((r) => r.side === 'gelir' && r.date === '2026-12-06'); assert.ok(r6, JSON.stringify(R.filter((r) => r.side === 'gelir')));
        assert.equal(r6.amount, 500); assert.equal(r6.kdv, 100); assert.equal(r6.formality, 'Fatura'); assert.match(r6.note, /INF2 · faturaya bağlı tahsilat · kısmi tahsilat %50/);
        const r7 = R.find((r) => r.side === 'gelir' && r.date === '2026-12-11'); assert.equal(r7.amount, 12000); assert.equal(r7.kdv, 1680, 'tevkifatlıda tahsil edilen KDV = 2400 − 720');
        assert.equal(r7.formality, 'Tevkifatlı'); assert.equal(r7.item, 'Tevkifatlı Cari'); assert.match(r7.note, /tevkifat 720 TL/);
        const r8 = R.find((r) => r.side === 'gelir' && r.date === '2026-12-12'); assert.equal(r8.amount, 5000); assert.equal(r8.kdv, 1000); assert.match(r8.note, /Faturası bulunamadı/);
        { // hareket bağı gelmezse (include reddedildi): ödeme tarihi + tutarıyla bağlanır
          const tdb = new DatabaseSync(PD + '/infy.db'); tdb.prepare('DELETE FROM parasut_invoice_payments').run(); tdb.prepare("DELETE FROM ledger_entries WHERE source='parasut' AND side='gelir'").run(); tdb.close();
          PNOTX = true; assert.equal((await c6('/parasut/sync', {})).s, 200); PNOTX = false;
          assert.ok(PCALLS.some((c) => c.includes('include=contact,payments&')), 'alt seçenek');
          const g6 = (await c6('/ledger?month=2026-12')).d.rows.find((r) => r.side === 'gelir' && r.date === '2026-12-06'); assert.equal(g6.amount, 500); assert.match(g6.note, /faturaya bağlı tahsilat/); }
        LEDX = false; }
      ok('Gelir / Gider: cari tahsilatları faturasına bağlanıp KDV hariç yazılır; tevkifatlı faturada yalnız tahsil edilen KDV ayrılır, tevkifat notta');
      // Tahsilat hatırlatma: vadesi geçmiş fatura cari bazında, düzenlenebilir taslak, gönderim yalnızca istekle; ikinci hatırlatma daha net
      { const rdb = new DatabaseSync(PD + '/infy.db');
        rdb.prepare("INSERT INTO parasut_contacts(ws,external_id,name,email) VALUES(1,'rc1','Gecikme Gıda Ltd','muhasebe@gecikme.com') ON CONFLICT(ws,external_id) DO UPDATE SET email=excluded.email").run();
        rdb.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,issue_date,due_date,currency,net_total,gross_total,remaining,contact_external_id,contact_name) VALUES(1,'od1','INF701','2026-09-01','2026-09-30','TRL',10000,12000,12000,'rc1','Gecikme Gıda Ltd')").run();
        rdb.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,issue_date,due_date,currency,net_total,gross_total,remaining,contact_external_id,contact_name) VALUES(1,'od2','INF702','2026-10-01','2026-10-15','TRL',5000,6000,2500,'rc1','Gecikme Gıda Ltd')").run();
        rdb.prepare("INSERT INTO parasut_invoices(ws,external_id,invoice_no,issue_date,due_date,currency,net_total,gross_total,remaining,contact_external_id,contact_name) VALUES(1,'od3','INF703','2026-11-01','2099-01-01','TRL',5000,6000,6000,'rc1','Gecikme Gıda Ltd')").run(); rdb.close();
        const ov = (await c6('/receivables/overdue')).d.rows.find((g) => g.contact_ext === 'rc1');
        assert.ok(ov); assert.deepEqual(ov.invoices.map((v) => v.no), ['INF701', 'INF702'], 'vadesi gelmeyen fatura listelenmez'); assert.equal(ov.total.TRY, 14500); assert.deepEqual(ov.emails, ['muhasebe@gecikme.com']); assert.equal(ov.reminders, 0);
        const dr = (await c6('/receivables/draft', { contact_ext: 'rc1' })).d;
        assert.equal(dr.to, 'muhasebe@gecikme.com'); assert.match(dr.subject, /^Vadesi geçen faturalar/); assert.ok(dr.body.includes('INF701') && dr.body.includes('INF702') && dr.body.includes('14.500,00 TL'));
        assert.ok(!/alış fiyat|marj|unit_cost|buy_price/i.test(dr.body));
        const n0 = POSTED.length;
        assert.equal((await c6('/receivables/send', { contact_ext: 'rc1', mode: 'gmail', to: 'bozuk-adres' })).s, 400); assert.equal(POSTED.length, n0);
        const sg = await c6('/receivables/send', { contact_ext: 'rc1', mode: 'gmail', to: dr.to, subject: dr.subject, body: dr.body }); assert.equal(sg.s, 200, JSON.stringify(sg.d)); assert.equal(sg.d.via, 'gmail');
        assert.equal(POSTED.length, n0 + 1); assert.ok(/^To: muhasebe@gecikme\.com/m.test(POSTED.at(-1).gmail));
        const dr2 = (await c6('/receivables/draft', { contact_ext: 'rc1' })).d; assert.match(dr2.subject, /^Tekrar hatırlatma/); assert.equal(dr2.history.length, 1); assert.equal(dr2.reminders, 1);
        assert.equal((await c6('/receivables/send', { contact_ext: 'rc1', mode: 'manual' })).d.via, 'elle'); assert.equal(POSTED.length, n0 + 1, 'elle işaretleme e-posta göndermez');
        assert.equal((await c6('/receivables/send', { contact_ext: 'yok', mode: 'manual' })).s, 404); }
      // Paraşüt'te iptal edilen fatura (item_type=cancelled): listede ayrı işaretli, marka toplamına/alacaklara/eşleştirmeye girmez; geri alınınca döner
      { const bl0 = (await c6('/brands')).d; const before = bl0.find((x) => x.billed?.some((b) => b.count >= 25)); assert.ok(before, 'Cari 1 faturaları bir markada');
        const ov0 = (await c6('/receivables/overdue')).d.rows.find((g) => g.contact_ext === '1');
        assert.ok(ov0.invoices.some((v) => v.no === 'INF2'));
        PCANCEL.add('inv2'); PRECHECK.length = 0; const sy = (await c6('/parasut/sync', {})).d; assert.equal(sy.ok, true);
        assert.ok(PRECHECK.includes('inv2') && !PRECHECK.includes('inv3'), 'listede olması gerekip gelmeyen fatura tek tek sorulur, gelenler sorulmaz'); assert.equal(sy.cancelled, 1);
        const pd = (await c6('/parasut/data')).d; assert.equal(pd.invoices.find((i) => i.external_id === 'inv2').cancelled, 1); assert.equal(pd.invoices.filter((i) => i.cancelled).length, 1);
        const after = (await c6('/brands')).d.find((x) => x.id === before.id).billed[0]; const b0 = before.billed[0];
        assert.equal(after.count, b0.count - 1); assert.equal(after.net, b0.net - 1000); assert.equal(after.remaining, b0.remaining - 1200, 'iptal faturanın kalanı alacağa girmez');
        assert.ok(!(await c6('/receivables/overdue')).d.rows.find((g) => g.contact_ext === '1').invoices.some((v) => v.no === 'INF2'), 'iptal fatura geciken alacakta yok');
        const mt = await c6('/parasut/invoices/inv2/match', { brand_id: before.id, campaign_id: 1 }); assert.equal(mt.s, 400); assert.match(mt.d.error, /iptal/);
        PCANCEL.delete('inv2'); await c6('/parasut/sync', {});
        assert.equal((await c6('/brands')).d.find((x) => x.id === before.id).billed[0].count, b0.count, 'iptal geri alınınca fatura döner');
        // Paraşüt'te silinen fatura (tek sorgu 404) da iptal sayılır; tüm geçmiş çekilince listedeki her eksik kayıt sorulur
        PDELETED.add('inv28'); PRECHECK.length = 0; const fs2 = (await c6('/parasut/sync', { full: true })).d; assert.equal(fs2.ok, true, JSON.stringify(fs2));
        assert.ok(PRECHECK.includes('inv28')); assert.equal(fs2.cancelled, 1);
        const d28 = (await c6('/parasut/data')).d.invoices.find((i) => i.external_id === 'inv28'); assert.equal(d28.cancelled, 1);
        assert.equal((await c6('/brands')).d.find((x) => x.id === before.id).billed[0].count, b0.count - 1); }
    }
  } finally { ps.kill(); pmock.close(); }
  ok('Paraşüt tüm geçmişi çekme (25’erli sayfalama, 429’da yeniden deneme, çift kayıt yok), kasa/banka bakiyeleri ve hareket eşleştirme (tahsilat ↔ fatura, çıkış ↔ influencer ödemesi, yok say, geri al), tekliften taslak satış faturası (satış fiyatları, hizmet bedeli, indirim; alış/iç not gönderilmez; tekrar için onay) ve carileri fatura geçmişiyle markalara aktarma; influencer listesi (bağlantılı kullanıcı adı, 400K/oran/Barter, kara liste, tekrar aktarımda güncelleme); seç ve sil (geçmişi bozan kayıtlar atlanır), bağlantıdan görsel (iç ağ engeli)');
}
// 25. Web sitesi başvuruları → panel: CORS, bot tuzağı, bildirim, markaya/havuza ekleme, eski site kayıtlarını aktarma
{
  const OLD = { brandSubmissions: [{ date: '2026-11-20T10:00:00.000Z', read: true, contactName: 'Eski Kişi', brandName: 'Eski Marka', position: 'CMO', web: 'eskimarka.com', phone: '0555 111 22 33', email: 'eski@marka.com', goals: 'Lansman' }],
    influencerSubmissions: [{ date: '2026-11-21T10:00:00.000Z', read: false, name: 'Eski Fenomen', social: 'https://www.tiktok.com/@eskifenomen', followers: '120K', category: 'Yemek', phone: '', email: 'f@x.com' }, { date: 'bozuk', name: '', email: '' }, { date: '2026-11-22T10:00:00.000Z', name: 'Hatalı Posta', social: '@hp', phone: '0555', email: 'hp@gmail' }] };
  const smock = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(OLD)); });
  await new Promise((ok) => smock.listen(3988, ok));
  const AD = '/tmp/infy-apply-test'; fs.rmSync(AD, { recursive: true, force: true }); fs.mkdirSync(AD);
  const as = await new Promise((ok) => { const p7 = spawn('node', ['server.js'], { env: { ...process.env, PORT: 3989, DB_FILE: AD + '/infy.db', PUBLIC_FORM_ORIGINS: 'https://infy.com.tr', SITE_APPLICATIONS_URL: 'http://localhost:3988/api.php?action=get_submissions', BACKUP_DISABLED: '1', AUTO_DIGEST: '0', AI_PROVIDER: 'none' }, stdio: ['ignore', 'pipe', 'inherit'] }); p7.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p7); }); });
  try {
    const B = 'http://localhost:3989/api';
    const pre = await fetch(B + '/public/apply/brand', { method: 'OPTIONS', headers: { Origin: 'https://infy.com.tr', 'Access-Control-Request-Method': 'POST' } });
    assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'https://infy.com.tr');
    assert.equal((await fetch(B + '/public/apply/brand', { method: 'OPTIONS', headers: { Origin: 'https://kotu.site' } })).status, 404);
    const post = (kind, body, origin = 'https://infy.com.tr') => fetch(B + '/public/apply/' + kind, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'Sec-Fetch-Site': 'cross-site' }, body: JSON.stringify(body) });
    const r1 = await post('brand', { contactName: 'Ayşe Kaya', brandName: 'Lezzet Evi', position: 'Pazarlama', web: 'lezzetevi.com', phone: '0532 000 00 00', email: 'ayse@lezzetevi.com', goals: 'Yeni şube açılışı için 5 influencer' });
    assert.equal(r1.status, 200, await r1.clone().text()); assert.equal(r1.headers.get('access-control-allow-origin'), 'https://infy.com.tr');
    assert.equal((await post('brand', { contactName: 'X', brandName: 'Y', email: 'x@y.com' }, 'https://kotu.site')).status, 403, 'izinsiz siteden başvuru reddedilmeli');
    assert.equal((await post('influencer', { name: '', email: '' })).status, 400);
    assert.equal((await post('influencer', { name: 'Bot', email: 'b@b.com', website: 'spam' })).status, 200);
    assert.equal((await post('influencer', { name: 'Mert Yılmaz', social: '@mertyemek', followers: '45.000', category: 'Gastronomi', phone: '0533 111 11 11', email: 'mert@x.com' })).status, 200);
    assert.equal((await post('brand', { contactName: 'Ayşe Kaya', brandName: 'Lezzet Evi', email: 'ayse@lezzetevi.com' })).status, 200);
    let ck = '';
    const c7 = async (path, body, method) => { const r = await fetch(B + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', cookie: ck }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; return { s: r.status, d: await r.json().catch(() => ({})) }; };
    await c7('/login', { email: 'sahip@infy.local', password: 'infy2026' }); await c7('/me/password', { current: 'infy2026', new: 'BasvuruTest2026' });
    const nt = (await c7('/notifications')).d;
    assert.equal(nt.unread, 2, 'bot ve aynı günkü tekrar başvuru bildirim üretmemeli'); assert.ok(nt.items.some((n) => /Lezzet Evi/.test(n.title) && n.link === '#/brands/applications'));
    assert.ok(nt.items.some((n) => /Mert Yılmaz/.test(n.title) && n.link === '#/influencers/applications'));
    assert.deepEqual((await c7('/applications/counts')).d, { brand: 1, influencer: 1 });
    const ba = (await c7('/applications?kind=brand')).d.rows; assert.equal(ba.length, 1); assert.equal(ba[0].message, 'Yeni şube açılışı için 5 influencer');
    const cb = await c7(`/applications/${ba[0].id}/convert`, {}); assert.equal(cb.s, 200);
    const brand = (await c7('/brands/' + cb.d.id)).d; assert.equal(brand.name, 'Lezzet Evi'); assert.equal(brand.contacts[0].email, 'ayse@lezzetevi.com');
    assert.equal((await c7(`/applications/${ba[0].id}/convert`, {})).s, 409);
    const ia = (await c7('/applications?kind=influencer')).d.rows[0];
    const ci = await c7(`/applications/${ia.id}/convert`, {}); assert.equal(ci.s, 200);
    const inf = (await c7('/influencers/' + ci.d.id)).d; assert.equal(inf.accounts[0].handle, 'mertyemek'); assert.equal(inf.accounts[0].followers, 45000);
    assert.equal((await c7('/notifications/read', { all: true })).s, 200); assert.equal((await c7('/notifications')).d.unread, 0);
    const imp = await c7('/applications/import-site', {}); assert.equal(imp.s, 200, JSON.stringify(imp.d));
    assert.equal(imp.d.brand, 1); assert.equal(imp.d.influencer, 2, 'e-posta biçimi hatalı eski kayıt da aktarılmalı'); assert.equal(imp.d.skipped, 1);
    const imp2 = await c7('/applications/import-site', {}); assert.equal(imp2.d.brand + imp2.d.influencer, 0, 'ikinci aktarım çift kayıt üretmemeli');
    const old = (await c7('/applications?kind=influencer')).d.rows.find((r) => r.name === 'Eski Fenomen');
    assert.equal(old.status, 'yeni'); assert.equal(old.created_at, '2026-11-21T10:00:00.000Z'); assert.equal(old.source, 'site-eski');
    const oi = await c7(`/applications/${old.id}/convert`, {}); const oinf = (await c7('/influencers/' + oi.d.id)).d;
    assert.equal(oinf.accounts[0].platform, 'tiktok'); assert.equal(oinf.accounts[0].handle, 'eskifenomen'); assert.equal(oinf.accounts[0].followers, 120000);
    assert.equal((await c7('/applications?kind=brand&status=incelendi')).d.rows[0].brand_name, 'Eski Marka');
    assert.equal((await c7('/applications/' + old.id, null, 'DELETE')).s, 200);
  } finally { as.kill(); smock.close(); }
  ok('Web sitesi başvuruları: CORS yalnızca infy.com.tr, bot tuzağı, bildirim, markaya/havuza ekleme (platform ve takipçi ayrıştırma), eski site kayıtlarını bir kez aktarma');
}
// 26. Kârlılık ve influencer performans puanı
{
  assert.equal((await call('pm', '/profit')).s, 403, 'alış görmeyen rol kârlılığı göremez');
  const pf = await call('own', '/profit?from=2020-01&to=2030-12'); assert.equal(pf.s, 200, JSON.stringify(pf.d));
  const T = pf.d.totals; assert.ok(T.campaigns >= 1 && T.revenue > 0);
  assert.equal(Math.round(pf.d.brands.reduce((a, b) => a + b.profit, 0)), Math.round(T.profit), 'marka toplamları genel toplama eşit');
  assert.equal(Math.round(T.revenue - T.influencer_cost - T.withholding - T.other_cost), Math.round(T.profit));
  const cf = (await call('own', '/campaigns/' + camp)).d.finance; const pc = pf.d.campaigns.find((c) => c.id === camp);
  assert.ok(pc); assert.equal(pc.profit, cf.gross_profit); assert.equal(pc.revenue, cf.approved);
  assert.ok(pf.d.influencers.length >= 1 && pf.d.influencers.every((i) => Math.abs(i.profit - (i.revenue - i.cost - i.withholding)) < 0.02));
  assert.equal(pf.d.months.length, 132);
  const perf = await call('own', '/influencer-performance'); assert.equal(perf.s, 200); const vals = Object.values(perf.d.rows);
  assert.ok(vals.some((r) => r.score !== null), 'en az bir üreticinin puanı var'); assert.ok(vals.every((r) => r.score === null || (r.score >= 0 && r.score <= 100)));
  assert.ok('cpm_cost' in vals[0]); const pp = (await call('pm', '/influencer-performance')).d.rows; assert.ok(!('cpm_cost' in Object.values(pp)[0]), 'alış CPM yalnızca inf.cost');
  assert.equal((await call('own', '/influencers/' + vals[0].id)).s, 200, 'yol çakışması yok');
}
ok('Kârlılık (marka/ay/influencer/kampanya, toplamlar tutarlı, yetki) ve influencer performans puanı (0–100, alış CPM yalnızca inf.cost)');
// 27. Meta üretici pazar yeri: OAuth, profil güncelleme (metrik + demografi), arama, havuza ekleme, toplu güncelleme
{
  const st0 = (await call('own', '/integrations/meta')).d; assert.equal(st0.configured, true); assert.equal(st0.connected, false);
  assert.equal((await call('own', '/meta/creators?q=x')).s, 400, 'bağlı değilken anlaşılır hata');
  assert.equal((await call('pm', '/integrations/meta/connect', {})).s, 403, 'bağlantı yalnızca integration.w');
  const cn = await call('own', '/integrations/meta/connect', {}); assert.equal(cn.s, 200);
  const au = new URL(cn.d.url); assert.equal(au.searchParams.get('client_id'), 'test-meta-app'); assert.ok(au.searchParams.get('scope').split(',').includes('instagram_creator_marketplace_discovery'));
  assert.equal(au.searchParams.get('redirect_uri'), `http://localhost:${PORT}/api/integrations/meta/callback`); assert.ok(!cn.d.url.includes('test-meta-secret'));
  const state = au.searchParams.get('state'); const cbr = (q) => fetch(`${B}/integrations/meta/callback?${q}`, { redirect: 'manual' });
  assert.match((await cbr('code=good&state=yanlis')).headers.get('location'), /meta=error/);
  const okr = await cbr(`code=good&state=${state}`); assert.equal(okr.status, 302); assert.match(okr.headers.get('location'), /meta=connected/);
  assert.match((await cbr(`code=good&state=${state}`)).headers.get('location'), /meta=error/, 'state tek kullanımlık');
  const st = (await call('own', '/integrations/meta')).d; assert.equal(st.ready, true); assert.equal(st.ig_username, 'infyagency'); assert.equal(st.page_name, 'Infy'); assert.deepEqual(st.missing, []);
  assert.ok(!/page-tok|long-user-tok|short-tok/.test(JSON.stringify(st)) && !/page-tok/.test(JSON.stringify((await call('own', '/integrations')).d)), 'tokenlar tarayıcıya gitmez');
  const tst = await call('own', '/integrations/meta/test', {}); assert.equal(tst.s, 200); assert.equal(tst.d.checks.length, 5); assert.ok(tst.d.checks.find((c) => c.perm === 'pages_show_list').ok);
  assert.equal((await call('pm', '/integrations/meta/test', {})).s, 403);
  const mi = (await call('own', '/influencers', { name: 'Meta Test', platform: 'instagram', handle: 'metatest' })).d.id;
  const rf = await call('own', `/influencers/${mi}/meta-refresh`, {}); assert.equal(rf.s, 200, JSON.stringify(rf.d)); assert.equal(rf.d.demographics, true);
  const pi = (await call('own', '/influencers/' + mi)).d; const pa = pi.accounts[0];
  assert.equal(pa.followers, 154000); assert.equal(pa.er, 4.2); assert.equal(pa.avg_views, 15000); assert.match(pa.metric_source, /^Meta/);
  const dm = JSON.parse(pi.demographics); assert.deepEqual(dm.gender, { female: 62, male: 38 }); assert.equal(dm.age['25_34'], 50); assert.equal(dm.age['45p'], 5); assert.equal(dm.age.u18, 0);
  assert.match(pi.audience, /%62 kadın/); assert.match(pi.audience, /Türkiye %88/); assert.match(pi.audience, /Istanbul %77/); assert.equal(pi.categories, 'Yemek');
  const md = JSON.parse(pa.meta_data); assert.equal(md.hook_rate, 31); assert.equal(md.views_month, 900000); assert.equal(md.cities[0].name, 'Istanbul'); assert.deepEqual(md.partners, ['markax']); assert.equal(md.recent.length, 3);
  // Tüm Meta verileri: paylaşımlar (açıklama, küçük görsel, paylaşım, etkileşim oranı), dönemler, günlük seri, kırılımlar, markalı içerik, geçmiş, e-posta
  assert.equal(md.media.length, 3); assert.equal(md.media[0].caption, 'Yeni kafe denedik'); assert.equal(md.media[0].thumb, 'https://cdn.example.com/t1.jpg'); assert.equal(md.media[0].shares, 80); assert.equal(md.media[0].er, 6, '(500+20+80)/10000');
  assert.equal(md.periods.week.views, 210000); assert.equal(md.periods.month.reach, 300000); assert.equal(md.daily.views.length, 3); assert.equal(md.daily.reach[2].value, 6000);
  assert.deepEqual(md.breakdowns.views_media, { reel_count: 800, story_count: 150, post_count: 50 }); assert.deepEqual(md.countries.map((c) => [c.name, c.pct]), [['Türkiye', 88], ['Almanya', 4]], 'Meta yüzdeleri yeniden ölçeklenmez'); assert.equal(md.breakdowns.reach_follow.NON_FOLLOWER, 700); assert.equal(md.breakdowns.engaged_follow.FOLLOWER, 300);
  assert.equal(md.branded.length, 1); assert.equal(md.branded[0].brand, 'markax'); assert.equal(md.partnership_ads[0].brand, 'markay'); assert.equal(md.median_views, 15000); assert.equal(md.reels_count, 2); assert.equal(md.media[1].comments, 9, 'paylaşım sayıları insights.metrics biçiminden de okunur');
  assert.equal(md.email, 'is@metatest.com'); assert.equal(md.creator_follows_brand, true); assert.equal(md.history.length, 1); assert.equal(md.history[0].followers, 154000); assert.ok(md.views_per_follower > 9 && md.views_per_follower < 10);
  assert.equal(pi.contact_email, 'is@metatest.com', 'boş iletişim e-postası Meta’dan doldurulur'); assert.equal(rf.d.email, true);
  // Değerlendirme: kural tabanlı sinyaller + puan (anahtarsız), yapay zekâ yorumu anahtar yokken 503
  const ev = await call('own', `/influencers/${mi}/meta-insight`); assert.equal(ev.s, 200); const ea = ev.d.accounts[0];
  assert.ok(ea.score >= 0 && ea.score <= 100 && ['verimli', 'dikkat', 'riskli'].includes(ea.verdict)); assert.equal(ev.d.ai, false); assert.equal(ea.ai, null);
  assert.ok(ea.signals.some((x) => x.code === 'ir' && x.level === 'iyi'), 'Reels etkileşimi %4,2 → iyi'); assert.ok(ea.signals.some((x) => x.code === 'geo'));
  assert.equal((await call('own', `/influencers/${mi}/meta-insight`, {})).s, 503, 'anahtarsız yapay zekâ yorumu 503');
  {
    const { metaSignals } = await import('../lib/meta_insight.js');
    // Gerçek hesaptan alınmış biçim: takipçinin %3,4’üne ulaşan, erişimi %98,8 takipçi dışı, tek günde sıçrama yapan hesap
    const sg = metaSignals({ followers: 179552, interaction_rate: 0.6, hook_rate: 60, avg_views: 76691, periods: { month: { engaged: 3439 } },
      breakdowns: { reach_follow: { follower_count: 6138, non_follower_count: 497226 }, views_follow: { follower_count: 151913, non_follower_count: 714371 } },
      daily: { views: [8192, 21897, 18519, 258016, 85936, 62968, 30000, 22000, 19000, 25000].map((v, n) => ({ date: `2026-12-${String(8 + n).padStart(2, '0')}`, value: v })) },
      countries: [{ name: 'Türkiye', pct: 92.7 }], media: Array.from({ length: 10 }, (_, n) => ({ date: `2026-12-${String(10 + n).padStart(2, '0')}`, views: 1000 })), branded: Array.from({ length: 5 }, (_, n) => ({ date: `2026-12-${String(10 + n).padStart(2, '0')}` })),
      history: [{ date: '2026-11-22', followers: 140000 }, { date: '2026-12-22', followers: 179552 }] }, '2026-12-22');
    const codes = Object.fromEntries(sg.signals.map((x) => [x.code, x.level]));
    assert.equal(codes.follower_reach, 'risk'); assert.equal(codes.engaged, 'risk'); assert.equal(codes.ir, 'risk'); assert.equal(codes.nonfol, 'dikkat'); assert.equal(codes.spike, 'dikkat');
    assert.equal(codes.adload, 'risk', '10 paylaşımın 5’i markalı'); assert.equal(codes.growth, 'dikkat'); assert.equal(codes.geo, 'iyi'); assert.equal(sg.verdict, 'riskli'); assert.equal(sg.metrics.follower_reach_pct, 3.4);
    const early = metaSignals({ followers: 1000, periods: { month: { engaged: 1 } }, breakdowns: { reach_follow: { follower_count: 1 } } }, '2026-12-03');
    assert.ok(!early.signals.some((x) => x.code === 'follower_reach') && early.signals.some((x) => x.code === 'early'), 'ay başında aylık sinyaller değerlendirilmez');
    // #reklam / #işbirliği etiketli paylaşımlar reklam sayılır (Meta markalı içerik listesinde olmasa da)
    const { isAdCaption } = await import('../lib/meta_insight.js');
    for (const c of ['Harika kahve #reklam', '#İşbirliği @marka', '#ISBIRLIGI', '#sponsorlu içerik', '(reklam) yeni menü', '#tanıtım']) assert.ok(isAdCaption(c), c);
    for (const c of ['#adana kebap', 'reklamcılık hakkında', '#reklamcilik', 'işbirliği yapalım mı?', null]) assert.ok(!isAdCaption(c), String(c));
    const hs = metaSignals({ followers: 50000, media: Array.from({ length: 8 }, (_, n) => ({ id: 'h' + n, date: `2026-12-${String(10 + n).padStart(2, '0')}`, views: n < 4 ? 2000 : 10000, caption: n < 4 ? 'Lezzet durağı #işbirliği' : 'Günlük vlog' })) }, '2026-12-22');
    const hc = Object.fromEntries(hs.signals.map((x) => [x.code, x])); assert.equal(hc.adload.level, 'risk', '8 paylaşımın 4’ü #işbirliği'); assert.equal(hs.metrics.hashtag_ads_90d, 4); assert.equal(hc.adperf.level, 'dikkat', 'reklamlar organiğin %20’si kadar izleniyor'); assert.equal(hs.metrics.ad_vs_organic_views_pct, 20);
  }
  assert.ok(!('meta_data' in (await call('own', '/influencers')).d.find((x) => x.id === mi).accounts[0]), 'liste ayrıntı taşımaz');
  await call('own', '/influencers/' + mi, { audience: 'Elle not', audience_source: 'Menajer' }, 'PUT');
  await call('own', `/influencers/${mi}/meta-refresh`, {}); const pi2 = (await call('own', '/influencers/' + mi)).d; assert.equal(pi2.audience, 'Elle not', 'elle yazılan kitle özeti ezilmez');
  assert.equal(JSON.parse(pi2.accounts[0].meta_data).history.length, 1, 'aynı gün ikinci güncelleme geçmişe yeni satır açmaz');
  const yi = (await call('own', '/influencers', { name: 'Yasak Hesap', platform: 'instagram', handle: 'yasak' })).d.id;
  const ye = await call('own', `/influencers/${yi}/meta-refresh`, {}); assert.equal(ye.s, 403); assert.match(ye.d.error, /App Review/);
  assert.equal((await call('fin', `/influencers/${mi}/meta-refresh`, {})).s, 403);
  const si = (await call('own', '/influencers', { name: 'Sahte Test', platform: 'instagram', handle: 'sahtehesap' })).d.id;
  const se = await call('own', `/influencers/${si}/meta-refresh`, {}); assert.equal(se.s, 409, 'Meta test verisi profile yazılmaz'); assert.match(se.d.error, /test verisi/);
  assert.equal((await call('own', '/influencers/' + si)).d.accounts[0].meta_data, null); assert.equal((await call('own', '/meta/creators/add', { username: 'mocked_username_2' })).s, 409);
  await call('own', '/bulk-delete', { items: [{ kind: 'influencer', id: si }] });
  const sr = await call('own', '/meta/creators?q=kahve&country=tr&min=10000&rec=high_ad_performance&similar='); assert.equal(sr.s, 200, JSON.stringify(sr.d));
  assert.equal(MCLAST.get('creator_countries'), '["TR"]'); assert.equal(MCLAST.get('creator_min_followers'), '10000'); assert.equal(MCLAST.get('query'), 'kahve'); assert.equal(MCLAST.get('recommendation_type'), 'high_ad_performance');
  assert.equal(sr.d.rows.find((x) => x.username === 'metatest').in_pool, mi); const yf = sr.d.rows.find((x) => x.username === 'yenifenomen'); assert.equal(yf.followers, 52000); assert.equal(yf.in_pool, null); assert.equal(sr.d.after, 'AF');
  assert.equal((await call('own', '/meta/creators?rec=uydurma')).s, 400); assert.equal((await call('own', '/meta/creators?min=500&max=100')).s, 400);
  assert.equal((await call('fin', '/meta/creators?q=x')).s, 403, 'arama inf.w ister');
  // Kategori (Meta ilgi alanı) çoklu seçim JSON dizi olarak gider
  await call('own', '/meta/creators?interests=TRAVEL_AND_LEISURE_ACTIVITIES,FOOD_AND_DRINK&country=TR'); assert.equal(MCLAST.get('creator_interests'), '["TRAVEL_AND_LEISURE_ACTIVITIES","FOOD_AND_DRINK"]');
  // Havuza eklemeden önizleme; “Havuza ekle” önizlemedeki veriyi Meta’ya yeniden gitmeden yazar
  const pv = await call('own', '/meta/creators/preview?username=YeniFenomen'); assert.equal(pv.s, 200, JSON.stringify(pv.d)); assert.equal(pv.d.data.username, 'yenifenomen'); assert.equal(pv.d.in_pool, null); assert.ok(pv.d.signals && pv.d.signals.score >= 0);
  assert.equal((await call('fin', '/meta/creators/preview?username=yenifenomen')).s, 403); assert.equal((await call('own', '/meta/creators/preview?username=a b')).s, 400);
  const c0 = MCCOUNT; await call('own', '/meta/creators/preview?username=yenifenomen'); assert.equal(MCCOUNT, c0, 'önizleme 30 dk bellekte');
  const ad = await call('own', '/meta/creators/add', { username: 'yenifenomen', category: 'Kahve' }); assert.equal(ad.s, 200); assert.equal(ad.d.existed, false); assert.equal(ad.d.from_preview, true, JSON.stringify(ad.d)); assert.equal(MCCOUNT, c0, 'havuza eklerken Meta’ya yeniden gidilmez');
  assert.ok((await call('own', '/influencers/' + ad.d.id)).d.accounts[0].meta_data, 'önizleme verisi profile yazıldı ' + JSON.stringify(ad.d));
  // Pazar yerinde görünmeyen hesap (“User not visible”): Business Discovery’den temel profil, havuza eklenebilir
  IGDATA.gorunmez = { name: 'Görünmez Kişi', followers: 727, bio: 'Kafe', media: [{ id: 'g1', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/G1/', timestamp: '2026-12-10T10:00:00+0000', like_count: 40, comments_count: 4 }, { id: 'g2', media_type: 'IMAGE', permalink: 'https://www.instagram.com/p/G2/', timestamp: '2026-12-01T10:00:00+0000', like_count: 20, comments_count: 2 }] };
  const gs = await call('own', '/meta/creators?username=gorunmez'); assert.equal(gs.s, 200, JSON.stringify(gs.d)); assert.equal(gs.d.rows[0].not_in_marketplace, true); assert.equal(gs.d.rows[0].followers, 727); assert.ok(/görünmüyor/.test(gs.d.notice));
  const c1 = MCCOUNT; const gp = await call('own', '/meta/creators/preview?username=gorunmez'); assert.equal(gp.s, 200, JSON.stringify(gp.d)); assert.equal(MCCOUNT, c1, 'aramadaki Business Discovery verisi önbellekte');
  assert.equal(gp.d.data.limited, true); assert.equal(gp.d.data.media.length, 2); assert.equal(gp.d.data.avg_likes, 30); assert.equal(gp.d.data.follower_er, 4.54); assert.equal(gp.d.signals.score, null);
  const ga = await call('own', '/meta/creators/add', { username: 'gorunmez' }); assert.equal(ga.s, 200); assert.equal(ga.d.from_preview, true);
  const gacc = (await call('own', '/influencers/' + ga.d.id)).d.accounts[0]; assert.equal(gacc.followers, 727, JSON.stringify(ga.d)); assert.equal(gacc.metric_source, 'Instagram (Meta)');
  assert.equal((await call('own', '/influencers/' + ga.d.id + '/meta-refresh', {})).s, 200, 'pazar yerinde görünmeyen hesap da güncellenir');
  { // Elle gir: Meta'nın vermediği istatistik korunur, verdiği güncellenir
    const gid = ga.d.id;
    assert.equal((await call('own', `/influencers/${gid}/manual-stats`, { account_id: gacc.id, er: '150' })).s, 400);
    assert.equal((await call('own', `/influencers/${gid}/manual-stats`, { gender: { female: 70, male: 50 } })).s, 400);
    assert.equal((await call('own', `/influencers/${gid}/manual-stats`, { age: { u18: 10, '18_24': 10 } })).s, 400, 'yaş toplamı 100 olmalı');
    assert.equal((await call('fin', `/influencers/${gid}/manual-stats`, { account_id: gacc.id, er: 3 })).s, 403);
    const ms = await call('own', `/influencers/${gid}/manual-stats`, { account_id: gacc.id, followers: '800', avg_views: '12.500', er: '6,25', gender: { female: 64 }, age: { u18: 5, '18_24': 35, '25_34': 40, '35_44': 15, '45p': 5 } });
    assert.equal(ms.s, 200, JSON.stringify(ms.d));
    let gi = (await call('own', '/influencers/' + gid)).d; let ga2 = gi.accounts[0];
    assert.equal(ga2.avg_views, 12500); assert.equal(ga2.er, 6.25); assert.equal(ga2.followers, 800); assert.deepEqual(Object.keys(JSON.parse(ga2.manual)).sort(), ['avg_views', 'er', 'followers']);
    let dmg = JSON.parse(gi.demographics); assert.deepEqual(dmg.gender, { female: 64, male: 36 }); assert.equal(dmg.age['25_34'], 40); assert.ok(dmg.manual.gender && dmg.manual.age);
    // Meta'dan güncelle: bu hesap pazar yerinde değil → izlenme, oran ve kitle Meta'dan gelmez, elle girilenler kalır; takipçi Meta'dan gelir
    assert.equal((await call('own', `/influencers/${gid}/meta-refresh`, {})).s, 200);
    gi = (await call('own', '/influencers/' + gid)).d; ga2 = gi.accounts[0];
    assert.equal(ga2.avg_views, 12500, 'elle izlenme korunur'); assert.equal(ga2.er, 6.25, 'elle oran takipçiye göre oranla ezilmez'); assert.equal(ga2.followers, 727, 'takipçi Meta’dan güncellenir');
    assert.deepEqual(Object.keys(JSON.parse(ga2.manual)).sort(), ['avg_views', 'er']);
    dmg = JSON.parse(gi.demographics); assert.deepEqual(dmg.gender, { female: 64, male: 36 }, 'elle kitle korunur');
    // Pazar yerindeki hesap: Meta verdiği için elle girilen yerine Meta'nınki yazılır
    assert.equal((await call('own', `/influencers/${mi}/manual-stats`, { account_id: (await call('own', '/influencers/' + mi)).d.accounts[0].id, er: 9.99, gender: { female: 1, male: 99 } })).s, 200);
    assert.equal((await call('own', `/influencers/${mi}/meta-refresh`, {})).s, 200);
    const mm = (await call('own', '/influencers/' + mi)).d; assert.notEqual(mm.accounts[0].er, 9.99, 'Meta oranı yazılır'); assert.equal(mm.accounts[0].manual, null);
    const mdm = JSON.parse(mm.demographics); assert.notDeepEqual(mdm.gender, { female: 1, male: 99 }); assert.ok(!mdm.manual?.gender);
  }

  // Satış › Marka / profil inceleme: marka eklenir, veri arka planda çekilir (Business Discovery), havuzdaki influencerların markayı etiketleyen içerikleri bulunur, puanlanır
  const dAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
  IGDATA.markax = { name: 'Marka X', followers: 20000, bio: 'Kahve markası', media: [
    { id: 'mx1', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/MX1/', timestamp: dAgo(2), caption: 'Yeni menü @yenifenomen ile #reklam', like_count: 300, comments_count: 20 },
    { id: 'mx2', media_type: 'IMAGE', permalink: 'https://www.instagram.com/p/MX2/', timestamp: dAgo(5), caption: 'Kahve keyfi', like_count: 150, comments_count: 5 },
    { id: 'mx3', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/MX3/', timestamp: dAgo(9), caption: 'Sabah kahvesi', like_count: 260, comments_count: 12 }] };
  const wa = await call('own', '/watch-profiles', { profile: 'https://www.instagram.com/markax/', kind: 'marka' }); assert.equal(wa.s, 200, JSON.stringify(wa.d)); assert.equal(wa.d.handle, 'markax');
  assert.equal((await call('own', '/watch-profiles', { profile: '@MarkaX' })).s, 409, 'aynı hesap iki kez eklenmez');
  assert.equal((await call('own', '/watch-profiles', { profile: 'bu bir hesap değil' })).s, 400); assert.equal((await call('own', '/watch-profiles', { profile: 'https://www.tiktok.com/@markax' })).s, 400, 'şimdilik yalnız Instagram');
  assert.equal((await call('own', '/watch-profiles')).d.profiles.find((x) => x.id === wa.d.id).meta_at, null);
  const wr = await call('own', `/watch-profiles/${wa.d.id}/refresh`, {}); assert.equal(wr.s, 200, JSON.stringify(wr.d)); assert.ok(wr.d.job);
  let wd; for (let n = 0; n < 60; n++) { wd = (await call('own', '/watch-profiles/' + wa.d.id)).d; if (wd.job?.state !== 'running') break; await new Promise((r) => setTimeout(r, 250)); }
  assert.equal(wd.job.state, 'done', JSON.stringify(wd.job)); assert.equal(wd.meta_data.limited, true); assert.equal(wd.meta_data.followers, 20000); assert.equal(wd.name, 'Marka X', 'ad Meta’dan doldurulur');
  assert.equal(wd.meta_data.media[0].ad, true, '#reklam etiketli paylaşım reklam');
  const tg = wd.meta_data.tagged; assert.ok(tg.influencers.some((x) => x.handle === 'metatest' && x.posts.length >= 1 && x.influencer_id === mi), 'havuzdaki influencerın markayı etiketleyen içeriği bulunur ' + JSON.stringify(tg).slice(0, 400));
  assert.ok(tg.influencers.some((x) => x.handle === 'yenifenomen'), 'markanın paylaşımında bahsedilen hesap taranır ' + JSON.stringify({ e: tg.errors, c: tg.candidates, h: tg.influencers.map((x) => x.handle) }));
  assert.ok(wd.signals.score >= 0 && ['guclu', 'gelistirilmeli', 'zayif'].includes(wd.signals.verdict)); assert.equal(wd.signals.metrics.posts_30d, 3); assert.equal(wd.signals.metrics.ad_posts, 1);
  assert.ok(wd.signals.signals.some((x) => x.code === 'collab'));
  assert.equal((await call('own', `/watch-profiles/${wa.d.id}/insight`, {})).s, 503, 'anahtarsız yapay zekâ yorumu 503');
  assert.equal((await call('own', '/watch-profiles/' + wa.d.id, { kind: 'profil' }, 'PUT')).s, 200); assert.equal((await call('own', '/watch-profiles/' + wa.d.id)).d.kind, 'profil');
  assert.equal((await call('own', '/watch-profiles/' + wa.d.id, { photo_url: '/uploads/yok.png' }, 'PUT')).s, 200);
  const wl = (await call('own', '/watch-profiles')).d.profiles.find((x) => x.id === wa.d.id); assert.equal(wl.followers, 20000); assert.equal(typeof wl.score, 'number');
  assert.equal((await call('own', '/watch-profiles/' + wa.d.id, null, 'DELETE')).s, 200); assert.equal((await call('own', '/watch-profiles/' + wa.d.id)).s, 404);
 assert.equal((await call('own', '/meta/creators/preview?username=yenifenomen')).d.in_pool, ad.d.id);
  assert.equal((await call('own', '/influencers/' + ad.d.id)).d.accounts[0].handle, 'yenifenomen');
  assert.equal((await call('own', '/meta/creators/add', { username: '@YeniFenomen' })).d.existed, true);
  const yacc = (await call('own', '/influencers/' + yi)).d.accounts[0].id; await call('own', '/accounts/' + yacc, { handle: 'bilinmeyenhesap' }, 'PUT');
  let after = 0, okN = 0; const failed = [];
  for (let g = 0; g < 100; g++) { const b = await call('own', '/meta/refresh-batch', { after_id: after }); assert.equal(b.s, 200, JSON.stringify(b.d)); okN += b.d.ok; failed.push(...b.d.failed); after = b.d.next_after; assert.ok(!b.d.stopped); if (b.d.done) break; }
  assert.ok(failed.some((f) => f.id === yi && /bulunamadı/.test(f.error)), 'pazar yerinde olmayan hesap nedeniyle döner'); assert.ok(!failed.some((f) => f.id === mi));
  const bf = await call('own', '/meta/refresh-batch', { after_id: mi - 1, force: true }); assert.ok(bf.d.ok >= 1);
  { // Teklifteki influencerlar: yalnız onlar, 7 gün kuralı olmadan; başka çalışma alanının teklifi 404
    const anyQ = (await call('own', '/quotes')).d.find((q) => q.id); const qInf = new Set(((await call('own', '/quotes/' + anyQ.id)).d.lines || []).map((l) => l.influencer_id).filter(Boolean));
    let qa = 0; const seenIds = [];
    for (let g = 0; g < 20; g++) { const b = await call('own', '/meta/refresh-batch', { quote_id: anyQ.id, after_id: qa }); assert.equal(b.s, 200, JSON.stringify(b.d)); seenIds.push(...b.d.ids); qa = b.d.next_after; if (b.d.done || b.d.stopped) break; }
    assert.ok(seenIds.length > 0 && seenIds.every((x) => qInf.has(x)), 'yalnız teklifteki influencerlar: ' + JSON.stringify(seenIds));
    assert.equal((await call('own', '/meta/refresh-batch', { quote_id: 999999 })).s, 404); assert.equal((await call('fin', '/meta/refresh-batch', { quote_id: anyQ.id })).s, 403); }
  { // Şehre göre kitle: havuz (kayıtlı Meta verisi, istek yok) + Meta pazar yeri (aday başına şehir/ülke kırılımı)
    assert.equal((await call('own', '/meta/audience-city?city=A')).s, 400); assert.equal((await call('fin', '/meta/audience-city?city=Ankara')).s, 403);
    const before = MCCOUNT;
    const pc = await call('own', '/meta/audience-city?city=Ankara'); assert.equal(pc.s, 200, JSON.stringify(pc.d)); assert.equal(MCCOUNT, before, 'havuz araması Meta’ya istek atmaz');
    const pm = pc.d.pool.rows.find((x) => x.id === mi); assert.ok(pm, JSON.stringify(pc.d.pool)); assert.ok(pm.sehir_payi > 20 && pm.sehir_payi < 25, String(pm.sehir_payi)); assert.equal(pc.d.market, null);
    assert.ok(!pc.d.pool.rows.some((x) => x.sehir_payi == null && !x.kendi_sehri), 'yalnız şehir payı ya da kendi şehri olanlar');
    const ist = (await call('own', '/meta/audience-city?city=istanbul')).d.pool.rows.find((x) => x.id === mi); assert.ok(ist.sehir_payi > 70, 'büyük/küçük harf ve İ önemsiz');
    const mc = await call('own', '/meta/audience-city?city=Ankara&meta=1&limit=5'); assert.equal(mc.s, 200, JSON.stringify(mc.d)); assert.ok(mc.d.market.checked >= 1);
    assert.ok(mc.d.market.rows.every((x) => x.sehir_payi == null || x.sehir_payi > 20)); assert.ok(mc.d.market.rows.some((x) => x.in_pool === mi || x.username === 'yenifenomen'));
    const { cityInText } = await import('../lib/agents.js');
    assert.equal(cityInText("Mersin'den influencer bul"), 'Mersin'); assert.equal(cityInText('mersinli içerik üreticisi'), 'Mersin'); assert.equal(cityInText('müşteri listesini çıkar'), null); assert.equal(cityInText('vanilyalı tatlı'), null); assert.equal(cityInText("İzmir'deki kafeler"), 'İzmir');
  }
  assert.equal((await call('own', '/integrations/meta/disconnect', {})).s, 200); assert.equal((await call('own', '/integrations/meta')).d.connected, false);
  assert.equal((await call('own', `/influencers/${mi}/meta-refresh`, {})).s, 400);
  assert.equal(JSON.parse((await call('own', '/influencers/' + mi)).d.accounts[0].meta_data).followers, 154000, 'bağlantı kesilince veriler kalır');
}
ok('Meta üretici pazar yeri: Facebook OAuth (state tek kullanımlık, tokenlar şifreli/tarayıcıya gitmez), profil güncelleme (takipçi, ER, izlenme, demografi, kitle özeti; elle özet korunur), izin hatası, arama filtreleri, havuza ekleme, toplu güncelleme');
// 10. Kalıcılık
srv.kill(); await new Promise((r) => setTimeout(r, 300)); srv = await start();
assert.equal((await call('fin', '/campaigns/' + camp)).d.finance.gross_profit, 60000);
ok('Sunucu yeniden başlatıldıktan sonra kayıtlar korundu');
// 28. Hızlı ekle: profil bağlantısı → platform/kullanıcı adı, Instagram'dan ad + takipçi (+ fotoğraf), havuz alanları ve fiyatlar
{
  IGDATA.hizliekle = { followers: 45678, media: [] };
  assert.equal((await call('own', '/influencer-link', { profile: 'https://www.instagram.com/p/abc123/' })).s, 400, 'gönderi bağlantısı profil değildir');
  const lk = await call('own', '/influencer-link', { profile: 'https://www.instagram.com/HizliEkle/?hl=tr' }); assert.equal(lk.s, 200, JSON.stringify(lk.d));
  assert.equal(lk.d.platform, 'instagram'); assert.equal(lk.d.handle, 'hizliekle'); assert.equal(lk.d.followers, 45678); assert.equal(lk.d.metric_source, 'Instagram (Meta)'); assert.match(lk.d.warning, /fotoğraf/);
  const tk = (await call('own', '/influencer-link', { profile: 'tiktok.com/@deneme.tt?lang=tr' })).d; assert.equal(tk.platform, 'tiktok'); assert.equal(tk.handle, 'deneme.tt');
  assert.equal((await call('own', '/influencer-link', { profile: '@HizliEkle' })).d.handle, 'hizliekle');
  assert.equal((await call('fin', '/influencer-link', { profile: '@x' })).s, 403);
  const body = { profile_url: 'https://instagram.com/hizliekle', dup_check: 1, gender: 'Kadın', agency: 'var', city: 'İstanbul', categories: 'Yemek', sell_reels: '10.000', buy_reels: '7000', sell_story: '3000', list_budget: '20000', list_budget_sell: '28.000', payment_method: 'istisna' };
  const cr = await call('ir', '/influencers', body); assert.equal(cr.s, 200, JSON.stringify(cr.d));
  const hi = (await call('own', '/influencers/' + cr.d.id)).d;
  assert.equal(hi.name, 'hizliekle'); assert.equal(hi.accounts[0].handle, 'hizliekle'); assert.equal(hi.accounts[0].followers, 45678); assert.equal(hi.accounts[0].metric_source, 'Instagram (Meta)');
  assert.equal(hi.gender, 'Kadın'); assert.equal(hi.agency, 'var'); assert.equal(hi.payment_method, 'istisna'); assert.equal(hi.list_budget, 20000); assert.equal(hi.list_budget_sell, 28000);
  assert.equal(hi.prices.find((x) => x.item_type === 'reels').buy_price, 7000); assert.equal(hi.prices.find((x) => x.item_type === 'reels').sell_price, 10000); assert.equal(hi.prices.length, 2);
  const dup = await call('own', '/influencers', { profile_url: 'instagram.com/HIZLIEKLE/', dup_check: 1 }); assert.equal(dup.s, 409); assert.equal(dup.d.existing_id, cr.d.id);
  assert.equal((await call('own', '/influencer-link', { profile: 'instagram.com/hizliekle' })).d.existing.id, cr.d.id, 'önizleme havuzdaki kaydı gösterir');
  const pmi = await call('pm', '/influencers', { name: 'PM Ekledi', handle: 'pmekledi', sell_reels: '5000', buy_reels: '4000', list_budget: '9000', list_budget_sell: '12000' }); assert.equal(pmi.s, 200);
  const pmr = (await call('own', '/influencers/' + pmi.d.id)).d; assert.equal(pmr.prices[0].buy_price, null, 'alış yalnızca inf.cost'); assert.equal(pmr.list_budget, null); assert.equal(pmr.list_budget_sell, 12000, 'satış bütçesi alış yetkisi gerektirmez');
  assert.equal((await call('pm', '/influencers/' + pmi.d.id, { list_budget_sell: '' }, 'PUT')).s, 200); assert.equal((await call('own', '/influencers/' + pmi.d.id)).d.list_budget_sell, null);
  // META_ACCESS_TOKEN yokken Facebook ile bağlanan sayfanın anahtarı kullanılır
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  srv = await new Promise((ok2) => { const env = { ...process.env, PORT, DB_FILE: DB, META_GRAPH_BASE: 'http://localhost:3998', META_APP_ID: 'test-meta-app', META_APP_SECRET: 'test-meta-secret', AI_PROVIDER: 'none', BACKUP_DISABLED: '1', APP_URL: '' }; delete env.META_ACCESS_TOKEN; delete env.META_IG_USER_ID;
    const p3 = spawn('node', ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); p3.stdout.on('data', (d) => { if (String(d).includes('http')) ok2(p3); }); });
  assert.equal((await call('own', '/instagram/status')).d.configured, false, 'bağlantı yokken Meta hazır değil');
  assert.match((await call('own', '/influencer-link', { profile: '@hizliekle2' })).d.warning, /Meta bağlantısı gerekli/);
  const cn = await call('own', '/integrations/meta/connect', {}); const state = new URL(cn.d.url).searchParams.get('state');
  assert.match((await fetch(`${B}/integrations/meta/callback?code=good&state=${state}`, { redirect: 'manual' })).headers.get('location'), /meta=connected/);
  assert.equal((await call('own', '/instagram/status')).d.configured, true);
  IGDATA.sayfaile = { followers: 1200, name: 'Sayfa İle', media: [] };
  const sp = await call('own', '/influencer-link', { profile: 'https://www.instagram.com/sayfaile/' }); assert.equal(sp.s, 200, JSON.stringify(sp.d)); assert.equal(sp.d.followers, 1200); assert.equal(sp.d.name, 'Sayfa İle');
  assert.ok(IGCALLS.some((c) => c.handle === 'sayfaile' && c.via === 'page'));
  const sr2 = (await call('own', '/influencers', { profile_url: '@sayfaile', dup_check: 1 })).d; const s2 = (await call('own', '/influencers/' + sr2.id)).d; assert.equal(s2.name, 'Sayfa İle'); assert.equal(s2.accounts[0].followers, 1200);
  // Raporlar da Facebook ile bağlanan sayfanın anahtarıyla çekilir (META_ACCESS_TOKEN gerekmez)
  IGDATA.raporkisi = { name: 'Rapor Kişi', followers: 5000, bio: 'kahve', media: [{ id: 'MRPT1', permalink: 'https://www.instagram.com/reel/RPT111aa/', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: '2026-12-01T10:00:00+0000', view_count: 7000, like_count: 300, comments_count: 12 }] };
  { const bl0 = (await call('own', '/brands')).d; const rbId = (Array.isArray(bl0) ? bl0 : bl0.rows)[0].id;
    const rp = await call('own', '/reports', { brand_id: rbId, posts: [{ url: 'https://www.instagram.com/raporkisi/reel/RPT111aa/' }] }); assert.equal(rp.s, 200, JSON.stringify(rp.d));
    assert.notEqual(rp.d.fetch.configured, false, JSON.stringify(rp.d.fetch)); assert.equal(rp.d.fetch.updated, 1, JSON.stringify(rp.d.fetch));
    const rv = (await call('own', '/reports/' + rp.d.id)).d; assert.equal(rv.ig.configured, true); assert.equal(rv.posts[0].views, 7000); assert.equal(rv.posts[0].likes, 300);
    assert.ok(IGCALLS.some((c) => c.handle === 'raporkisi' && c.via === 'page')); }
  // Meta Ads harcaması da META_ACCESS_TOKEN olmadan, Meta bağlantısının kullanıcı anahtarıyla eşitlenir
  { const mst = (await call('fin', `/campaigns/${camp}/meta`)).d; assert.equal(mst.configured, true); assert.equal(mst.via_connection, true);
    const msy = await call('fin', `/campaigns/${camp}/meta/sync`, {}); assert.equal(msy.s, 200, JSON.stringify(msy.d)); assert.equal(msy.d.totals.spend, 1500.5); }
  // Creator Marketplace mesajı: tek tek, açık onayla, İş ortaklığı klasörüne; 30 günde 2 mesaj sınırı; uygun olmayan üretici
  { const iid = sr2.id; const T1 = 'Merhaba, kampanyamız için seninle çalışmak isteriz.';
    const st = (await call('own', `/influencers/${iid}/cm-message`)).d; assert.equal(st.granted, true, JSON.stringify(st)); assert.equal(st.handle, 'sayfaile'); assert.equal(st.sent_30d, 0);
    assert.equal((await call('own', `/influencers/${iid}/cm-message`, { text: T1 })).s, 400, 'onaysız gönderilmez');
    assert.equal((await call('own', `/influencers/${iid}/cm-message/check`, {})).d.eligible, true);
    const n0 = IGSENT.length; const s1 = await call('own', `/influencers/${iid}/cm-message`, { text: T1, confirm: true }); assert.equal(s1.s, 200, JSON.stringify(s1.d));
    assert.equal(IGSENT[n0].folder, 'partnership'); assert.equal(IGSENT[n0].recipient.id, 'MSG_sayfaile'); assert.equal(IGSENT[n0].message.text, T1);
    assert.equal((await call('own', `/influencers/${iid}/cm-message`, { text: T1, confirm: true })).s, 409, 'aynı mesaj tekrar gitmez');
    assert.equal((await call('own', `/influencers/${iid}/cm-message`, { text: T1 + ' Fiyatını paylaşır mısın?', confirm: true })).s, 200);
    const s3 = await call('own', `/influencers/${iid}/cm-message`, { text: 'Üçüncü mesaj denemesi burada.', confirm: true }); assert.equal(s3.s, 409); assert.match(s3.d.error, /30 günde en çok 2/);
    assert.equal(IGSENT.length, n0 + 2);
    const th = (await call('own', `/influencers/${iid}/cm-thread`)).d; assert.equal(th.messages.length, 2); assert.equal(th.messages[1].from_me, false); assert.match(th.messages[1].text, /fiyatımı/);
    const ny = await call('own', '/influencers', { name: 'CM Yok', handle: 'cmyok' }); assert.equal(ny.s, 200, JSON.stringify(ny.d));
    assert.equal((await call('own', `/influencers/${ny.d.id}/cm-message/check`, {})).d.eligible, false);
    assert.equal((await call('own', `/influencers/${ny.d.id}/cm-message`, { text: T1, confirm: true })).s, 409);
    assert.equal(IGSENT.length, n0 + 2, 'uygun olmayana gönderilmez'); }
}
ok('Hızlı ekle: profil bağlantısından platform/kullanıcı adı, Instagram’dan ad ve takipçi (Meta: sunucu anahtarı ya da Facebook ile bağlanan sayfa), havuz alanları + fiyatlar (alış/bütçe yalnızca inf.cost), tekrar eden hesap uyarısı');
// 25b. Cloudflare Access ikinci kilidi: panele Cloudflare'i atlayarak gelen istek JWT olmadan 403; herkese açık yollar ve geçerli JWT geçer
{
  const AD = '/tmp/infy-cfa-test'; fs.rmSync(AD, { recursive: true, force: true }); fs.mkdirSync(AD);
  const env = { ...process.env, PORT: 3986, DB_FILE: AD + '/infy.db', BACKUP_DISABLED: '1', AUTO_DIGEST: '0', AI_PROVIDER: 'none', CF_ACCESS_TEAM_DOMAIN: 'deneme.cloudflareaccess.com', CF_ACCESS_AUD: 'aud-panel', CF_ACCESS_CERTS_URL: 'http://localhost:3998/cdn-cgi/access/certs' };
  const pc = await new Promise((ok2) => { const p9 = spawn('node', ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); p9.stdout.on('data', (d) => { if (String(d).includes('http')) ok2(p9); }); });
  try {
    const R0 = 'http://localhost:3986'; const now9 = Math.floor(Date.now() / 1000);
    const good = cfJwt({ aud: ['aud-panel'], email: 'esref@infy.com.tr', exp: now9 + 600, iat: now9, iss: 'https://deneme.cloudflareaccess.com' });
    const st = async (p, h = {}) => (await fetch(R0 + p, { headers: h })).status;
    assert.equal(await st('/'), 403, 'JWT yok'); assert.equal(await st('/api/me'), 403);
    assert.equal(await st('/', { 'cf-access-jwt-assertion': good }), 200); assert.equal(await st('/api/me', { 'cf-access-jwt-assertion': good }), 401, 'JWT geçti, panel oturumu ister');
    assert.equal(await st('/', { 'cf-access-jwt-assertion': cfJwt({ aud: ['baska'], exp: now9 + 600, iss: 'https://deneme.cloudflareaccess.com' }) }), 403, 'yanlış aud');
    assert.equal(await st('/', { 'cf-access-jwt-assertion': cfJwt({ aud: ['aud-panel'], exp: now9 - 3600, iss: 'https://deneme.cloudflareaccess.com' }) }), 403, 'süresi geçmiş');
    const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    assert.equal(await st('/', { 'cf-access-jwt-assertion': cfJwt({ aud: ['aud-panel'], exp: now9 + 600, iss: 'https://deneme.cloudflareaccess.com' }, other) }), 403, 'sahte imza');
    assert.equal(await st('/api/health'), 200); assert.equal(await st('/portal.html'), 200); assert.equal(await st('/infy-logo.png'), 200);
    assert.equal(await st('/s/' + 'x'.repeat(32)), 404, 'paylaşım yolu Access dışı (belge yok → 404)');
    assert.equal(await st('/api/client/abc'), 404);
    assert.equal(await st('/api/tasks', { authorization: 'Bearer infy_gecersiz' }), 401, 'API anahtarı kendi doğrulamasına gider');
  } finally { pc.kill(); }
}
{ const { cfAccess } = await import('./../lib/cf_access.js'); const now9 = Math.floor(Date.now() / 1000); process.env.CF_ACCESS_CERTS_URL = 'http://localhost:3998/cdn-cgi/access/certs';
  const c2 = cfAccess({ team: 'deneme.cloudflareaccess.com', aud: '' }); assert.equal(c2.enabled, true);
  assert.ok(await c2.verify(cfJwt({ aud: ['herhangi'], exp: now9 + 600, iss: 'https://deneme.cloudflareaccess.com' })), 'AUD yoksa takım imzası yeter');
  assert.equal(await c2.verify(cfJwt({ aud: ['herhangi'], exp: now9 + 600, iss: 'https://baska.cloudflareaccess.com' })), null, 'başka takım reddedilir');
  delete process.env.CF_ACCESS_CERTS_URL; }
ok('Cloudflare Access ikinci kilit: JWT yoksa/yanlış aud/süresi geçmiş/sahte imza → 403; geçerli JWT ve herkese açık yollar (paylaşım, portal, sağlık, logo) geçer');
// 26. Claude API anahtarını panelden girme (yalnızca sahip, şifre onayı, önce deneme isteği, şifreli saklama, tarayıcıya dönmez)
{
  const AD = '/tmp/infy-aikey-test'; fs.rmSync(AD, { recursive: true, force: true }); fs.mkdirSync(AD);
  const env = { ...process.env, PORT: 3987, DB_FILE: AD + '/infy.db', ANTHROPIC_BASE_URL: 'http://localhost:3997', BACKUP_DISABLED: '1', AUTO_DIGEST: '0' }; delete env.ANTHROPIC_API_KEY; delete env.AI_PROVIDER; delete env.OPENAI_API_KEY;
  let ps = await new Promise((ok) => { const p8 = spawn('node', ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); p8.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p8); }); });
  try {
    const B = 'http://localhost:3987/api'; const ck = {};
    const c8 = async (who, path, body, method) => { const r = await fetch(B + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', cookie: ck[who] || '' }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck[who] = sc.split(';')[0]; return { s: r.status, d: await r.json().catch(() => ({})), raw: r }; };
    await c8('o', '/login', { email: 'sahip@infy.local', password: 'infy2026' }); await c8('o', '/me/password', { current: 'infy2026', new: 'AiAnahtar2026' });
    await c8('p', '/login', { email: 'pm@infy.local', password: 'infy2026' }); await c8('p', '/me/password', { current: 'infy2026', new: 'PmAnahtar2026' });
    let ai = (await c8('o', '/integrations')).d.ai; assert.equal(ai.configured, false); assert.equal(ai.key_source, null);
    assert.equal((await c8('o', '/ask', { soru: 'Bugün ne var?' })).s >= 400, true, 'anahtarsız asistan çalışmaz');
    const KEY = 'sk-ant-test-panel-key-1234';
    assert.equal((await c8('p', '/settings/ai-key', { key: KEY, password: 'PmAnahtar2026' }, 'PUT')).s, 403, 'yalnızca sahip');
    assert.equal((await c8('o', '/settings/ai-key', { key: KEY, password: 'yanlis' }, 'PUT')).s >= 400, true, 'şifre onayı gerekir');
    assert.match((await c8('o', '/settings/ai-key', { key: 'merhaba', password: 'AiAnahtar2026' }, 'PUT')).d.error, /sk-ant-/);
    const bad = await c8('o', '/settings/ai-key', { key: 'sk-ant-gecersiz-anahtar-000', password: 'AiAnahtar2026' }, 'PUT'); assert.equal(bad.s, 400); assert.match(bad.d.error, /kabul etmedi/);
    assert.equal((await c8('o', '/integrations')).d.ai.configured, false, 'geçersiz anahtar kaydedilmez');
    const nocred = (await c8('o', '/settings/ai-key', { key: 'sk-ant-kredisiz-anahtar-0000', password: 'AiAnahtar2026' }, 'PUT')).d; assert.match(nocred.warning, /kredisi yetersiz/, 'kredisiz anahtar uyarıyla kaydedilir');
    const okr = await c8('o', '/settings/ai-key', { key: KEY, password: 'AiAnahtar2026' }, 'PUT'); assert.equal(okr.s, 200, JSON.stringify(okr.d)); assert.equal(okr.d.test.ok, true); assert.equal(okr.d.warning, null);
    const integ = await c8('o', '/integrations'); ai = integ.d.ai; const raw = JSON.stringify(integ.d);
    assert.equal(ai.configured, true); assert.equal(ai.provider, 'anthropic'); assert.equal(ai.key_source, 'panel'); assert.equal(ai.panel_key.last4, '1234'); assert.ok(!raw.includes(KEY) && !raw.includes('test-panel-key'), 'anahtar tarayıcıya dönmez');
    const pmView = JSON.stringify((await c8('p', '/integrations')).d); assert.ok(!pmView.includes('test-panel-key'));
    const sdb = new DatabaseSync(AD + '/infy.db'); const row = sdb.prepare("SELECT value_enc FROM app_secrets WHERE name='ANTHROPIC_API_KEY'").get(); sdb.close();
    assert.ok(row && !row.value_enc.includes('test-panel-key'), 'veritabanında şifreli');
    const t = await c8('p', '/settings/ai-test', {}); assert.ok(t.s === 200 || t.s === 403);
    const t2 = (await c8('o', '/settings/ai-test', {})).d; assert.equal(t2.ok, true); assert.equal(t2.source, 'panel');
    claudeReqs.length = 0; const ask = await c8('o', '/ask', { soru: 'Bugün ne var?' }); assert.equal(ask.s, 200, JSON.stringify(ask.d)); assert.equal(claudeReqs.at(-1).headers['x-api-key'], KEY, 'asistan panel anahtarıyla Claude’a gider');
    const aud = JSON.stringify((await c8('o', '/audit')).d); assert.ok(aud.includes('yapay zekâ anahtarı kaydet') && !aud.includes('test-panel-key'));
    // yeniden başlatınca anahtar kalır
    ps.kill(); await new Promise((r) => setTimeout(r, 300));
    ps = await new Promise((ok) => { const p8 = spawn('node', ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); p8.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p8); }); });
    assert.equal((await c8('o', '/integrations')).d.ai.key_source, 'panel');
    assert.equal((await c8('p', '/settings/ai-key', null, 'DELETE')).s, 403);
    assert.equal((await c8('o', '/settings/ai-key', null, 'DELETE')).s, 200); assert.equal((await c8('o', '/integrations')).d.ai.configured, false);
  } finally { ps.kill(); }
}
ok('Claude API anahtarı panelden: yalnızca sahip + şifre onayı, önce deneme isteği (geçersiz kaydedilmez, kredisiz uyarıyla kaydedilir), şifreli saklama, tarayıcıya/işlem geçmişine yazılmaz, asistan bu anahtarla çalışır, kaldırılabilir');
// Sanal Yönetim › Gelen kutusu (Instagram), Müşteri bulma, LinkedIn planı
{
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  srv = await new Promise((ok) => { const p9 = spawn('node', ['server.js'], { env: { ...process.env, PORT, DB_FILE: DB, META_GRAPH_BASE: 'http://localhost:3998', META_APP_ID: 'test-meta-app', META_APP_SECRET: 'test-meta-secret', META_WEBHOOK_VERIFY_TOKEN: 'dogrula-123', AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test-claude-key', ANTHROPIC_BASE_URL: 'http://localhost:3997', IG_POLL_MS: '0', IG_SYNC_GAP_MS: '3000', BACKUP_DISABLED: '1', AUTO_DIGEST: '0', APP_URL: '' }, stdio: ['ignore', 'pipe', 'inherit'] }); p9.stdout.on('data', (d) => { if (String(d).includes('http')) ok(p9); }); });
  assert.equal((await call('pm', '/social/inbox')).s, 403);
  const ib0 = (await call('own', '/social/inbox')).d; assert.equal(ib0.connected, true, JSON.stringify(ib0)); assert.deepEqual(ib0.missing, ['instagram_manage_messages', 'instagram_manage_comments']);
  claudeReqs.length = 0; IGSENT.length = 0;
  const sy = await call('own', '/social/inbox/sync', {}); assert.equal(sy.s, 200, JSON.stringify(sy.d));
  assert.equal(sy.d.threads, 3); assert.equal(sy.d.new_messages, 4); assert.equal(sy.d.comments, 2); assert.equal(sy.d.new_leads, 1); assert.ok(sy.d.drafted >= 2, JSON.stringify(sy.d));
  assert.equal(IGSENT.length, 0, 'eşitleme hiçbir mesaj göndermez');
  const ib = (await call('own', '/social/inbox')).d; const t1 = ib.threads.find((t) => t.username === 'kafeistanbul');
  assert.equal(t1.unread, 1); assert.equal(t1.label, 'marka_talebi'); assert.ok(t1.pending); assert.ok(t1.window.std_left_min > 0);
  assert.equal(ib.comments.find((k) => k.username === 'markay').lead, 1); assert.equal(ib.comments.find((k) => k.username === 'fan1').lead, 0);
  assert.equal((await call('own', '/social/inbox/sync', {})).s, 429, 'arka arkaya eşitleme sınırlı');
  // Ece taslağı Sanal Yönetim onay kutusunda; onaylayınca (düzenlenmiş metinle) Instagram'dan gider
  const ag = (await call('own', '/agents')).d; const ap = ag.approvals.find((a) => a.kind === 'ig_cevap' && a.payload.username === 'kafeistanbul'); assert.ok(ap);
  assert.equal((await call('own', '/agents/ece')).d.history.some((h) => h.kind === 'otomatik'), true, 'Ece’nin işi profilinde görünür');
  const sent = await call('own', `/agents/approvals/${ap.id}/approve`, { text: 'Merhaba, hemen dönüyoruz!' }); assert.equal(sent.s, 200, JSON.stringify(sent.d));
  assert.equal(IGSENT.length, 1); assert.deepEqual(IGSENT[0], { recipient: { id: 'IGSID1' }, message: { text: 'Merhaba, hemen dönüyoruz!' }, messaging_type: 'RESPONSE' });
  const th = (await call('own', '/social/inbox/' + t1.id)).d; assert.equal(th.messages.at(-1).from_me, 1); assert.equal(th.thread.unread, 0);
  // 24 saat geçmiş: insan temsilci etiketi; 7 gün geçmiş: gönderilmez
  const t3 = ib.threads.find((t) => t.username === 'dunkukisi'); assert.equal((await call('own', `/social/inbox/${t3.id}/send`, { text: 'Geç cevap için kusura bakma' })).s, 200);
  assert.equal(IGSENT.at(-1).tag, 'HUMAN_AGENT'); assert.equal(IGSENT.at(-1).messaging_type, 'MESSAGE_TAG');
  const t2 = ib.threads.find((t) => t.username === 'eskikisi'); const old = await call('own', `/social/inbox/${t2.id}/send`, { text: 'Selam' }); assert.equal(old.s, 409); assert.equal(IGSENT.length, 2);
  assert.equal((await call('own', `/social/inbox/${t1.id}/send`, { text: 'x'.repeat(1001) })).s, 400);
  // Yoruma özel cevap (bir kez)
  const cm = ib.comments.find((k) => k.username === 'markay'); assert.ok(cm.pending && cm.pending_text);
  assert.equal((await call('own', `/agents/approvals/${cm.pending}/approve`, {})).s, 200); assert.deepEqual(IGSENT.at(-1).recipient, { comment_id: 'cm1' });
  assert.equal((await call('own', `/social/comments/${cm.id}/reply`, { text: 'tekrar' })).s, 409);
  // Webhook: doğrulama ve imzalı bildirim
  const wv = await fetch(B + '/integrations/meta/webhook?hub.mode=subscribe&hub.verify_token=dogrula-123&hub.challenge=4242'); assert.equal(wv.status, 200); assert.equal(await wv.text(), '4242');
  assert.equal((await fetch(B + '/integrations/meta/webhook?hub.mode=subscribe&hub.verify_token=yanlis&hub.challenge=1')).status, 403);
  const whBody = JSON.stringify({ object: 'instagram', entry: [{ id: '17841499999', messaging: [] }] });
  const sig = 'sha256=' + crypto.createHmac('sha256', 'test-meta-secret').update(whBody).digest('hex');
  assert.equal((await fetch(B + '/integrations/meta/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig }, body: whBody })).status, 200);
  assert.equal((await fetch(B + '/integrations/meta/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=00' }, body: whBody })).status, 403);
  ok('Gelen kutusu: Instagram konuşmaları ve yorumları eşitlendi, Ece taslak hazırladı (gönderim yok), onayla düzenlenmiş metin gönderildi, 24 saat sonrası insan temsilci etiketiyle, 7 gün sonrası engellendi, yoruma bir kez özel cevap, imzalı webhook');

  // Müşteri bulma
  IGDATA.kafeistanbul = { name: 'Kafe İstanbul', followers: 12000, bio: 'Kadıköy specialty coffee ☕ iletisim@kafeist.com', media: [{ id: 'k1', timestamp: new Date().toISOString(), caption: '#işbirliği @metatest ile kış menüsü', like_count: 50, comments_count: 3 }, { id: 'k2', timestamp: new Date().toISOString(), caption: 'Yeni çekirdek', like_count: 40, comments_count: 1 }] };
  const pa = await call('own', '/social/prospects', { items: '@kafeistanbul\nhttps://www.instagram.com/metatest/\nKöşe Fırın https://kosefirin.com info@kosefirin.com' });
  assert.equal(pa.s, 200, JSON.stringify(pa.d)); assert.equal(pa.d.added, 2, 'havuzdaki influencer aday olmaz'); assert.equal(pa.d.enriched, 1);
  const pl = (await call('own', '/social/prospects')).d; const kp = pl.rows.find((x) => x.ig_handle === 'kafeistanbul');
  assert.equal(kp.email, 'iletisim@kafeist.com'); assert.equal(kp.followers, 12000); assert.equal(kp.collab_posts, 1); assert.ok(kp.score >= 70, kp.score_notes); assert.equal(pl.rows.find((x) => x.name === 'Köşe Fırın').website, 'https://kosefirin.com');
  assert.equal((await call('own', '/social/prospects', { items: '@kafeistanbul' })).d.added, 0, 'aynı aday iki kez eklenmez');
  claudeReqs.length = 0;
  const pm = await call('own', `/social/prospects/${kp.id}/message`, {}); assert.equal(pm.s, 200, JSON.stringify(pm.d)); assert.equal(pm.d.status, 'hazir');
  assert.ok(pm.d.mail_body.includes('listemizden çıkarırız'), 'e-postada ret hakkı satırı'); assert.ok(pm.d.dm_text.length > 20);
  assert.ok(!/buy_price|unit_cost|maliyet/.test(JSON.stringify(claudeReqs.at(-1).body.messages)));
  // Instagram'dan sen gönderdin → gönderildi; aday Instagram'dan yazınca → cevap
  assert.equal((await call('own', `/social/prospects/${kp.id}/sent`, {})).s, 200);
  await new Promise((r) => setTimeout(r, 3_100));
  assert.equal((await call('own', '/social/inbox/sync', {})).s, 200);
  assert.equal((await call('own', '/social/prospects')).d.rows.find((x) => x.id === kp.id).status, 'cevap', 'adayın Instagram mesajı cevap sayılır');
  assert.equal((await call('own', '/social/counts')).d.prospects_reply, 1);
  // E-posta: Gmail yoksa gitmez; iletişim istemeyene gitmez
  const fr = pl.rows.find((x) => x.name === 'Köşe Fırın');
  assert.equal((await call('own', `/social/prospects/${fr.id}/mail`, { to: 'info@kosefirin.com', subject: 'Merhaba', body: 'Deneme' })).s, 400);
  await call('own', '/social/prospects/' + fr.id, { status: 'istemiyor' }, 'PUT');
  assert.equal((await call('own', `/social/prospects/${fr.id}/mail`, { to: 'info@kosefirin.com', subject: 'Merhaba', body: 'Deneme' })).s, 409);
  assert.equal((await call('own', `/social/prospects/${fr.id}/message`, {})).s, 409);
  // Web'de ara (pause_turn devam ettirilir) → yapılandırılır → aday
  const wb = await call('own', '/social/prospects/web', { query: 'Kadıköy yeni kafeler', count: 5 }); assert.equal(wb.s, 200, JSON.stringify(wb.d)); assert.equal(wb.d.added, 1);
  const wreq = claudeReqs.filter((q) => q.body.tools); assert.equal(wreq.length, 2); assert.equal(wreq[1].body.messages.at(-1).role, 'assistant');
  const km = (await call('own', '/social/prospects')).d.rows.find((x) => x.ig_handle === 'kafemoda'); assert.equal(km.source, 'web'); assert.match(km.source_note, /ornek\.com/);
  assert.ok((await call('own', '/agents/aras')).d.stats.cost_usd > 0);
  // Panelden bul ve markaya ekle
  assert.equal((await call('own', '/social/prospects/discover', { source: 'havuz' })).s, 200);
  const tb = await call('own', `/social/prospects/${kp.id}/to-brand`, {}); assert.equal(tb.s, 200); assert.equal((await call('own', '/brands/' + tb.d.brand_id)).d.name, 'Kafe İstanbul');
  assert.equal((await call('own', '/social/prospects', { items: 'Kafe İstanbul' })).d.added, 0, 'markası olan aday yeniden eklenmez');
  ok('Müşteri bulma: elle/web/panelden aday, Instagram verisiyle zenginleştirme ve puan, Aras’ın kişiye özel DM + e-posta taslağı (ret hakkı satırı, maliyet yok), elle gönderildi işareti, Instagram cevabıyla “cevap geldi”, Gmail’siz ve iletişim istemeyene e-posta yok, markaya ekleme');

  // LinkedIn planı (Mia)
  const lg = await call('own', '/social/linkedin/generate', { count: 2, start: '2027-01-05' }); assert.equal(lg.s, 200, JSON.stringify(lg.d)); assert.equal(lg.d.added, 2);
  const lp = (await call('own', '/social/linkedin')).d.posts; assert.equal(lp.length, 2); assert.match(lp[1].note, /izn/);
  assert.equal((await call('own', '/social/linkedin/' + lp[0].id, { url: 'https://kotu.com/x' }, 'PUT')).s, 400);
  const ld = await call('own', '/social/linkedin/' + lp[0].id, { status: 'paylasildi', url: 'https://www.linkedin.com/posts/infy-1' }, 'PUT'); assert.equal(ld.d.status, 'paylasildi'); assert.ok(ld.d.shared_at);
  assert.equal((await call('own', '/agents/mia')).d.stats.tasks, 1);
  ok('LinkedIn planı: Mia panel verisinden paylaşım takvimi hazırladı, müşteri adı geçen vakada izin notu, paylaşıldı işareti');

  // Influencer başvurusuna otomatik cevap: kapalıyken gitmez; açılınca yalnız açıldıktan sonra ilk kez yazan influencera bir kez gider
  await new Promise((r) => setTimeout(r, 4_500)); // webhook eşitlemesi ve eşitleme aralığı geçsin
  const ibs = (await call('own', '/social/inbox')).d.settings; assert.equal(ibs.auto_reply_inf, false); assert.match(ibs.auto_reply_text, /infy\.com\.tr\/#apply/);
  const nowIso = () => new Date().toISOString();
  IGCONV.push({ id: 'conv4', updated_time: nowIso(), participants: { data: [{ username: 'infyagency', id: '17841499999' }, { username: 'onceyazan', id: 'IGSID4' }] }, msgs: [{ id: 'm40', message: 'Merhaba, içerik üreticisiyim, sizinle çalışmak istiyorum', from: { username: 'onceyazan', id: 'IGSID4' }, created_time: nowIso() }] });
  IGSENT.length = 0;
  assert.equal((await call('own', '/social/inbox/sync', {})).s, 200); assert.equal(IGSENT.length, 0, 'kapalıyken otomatik cevap yok');
  assert.equal((await call('own', '/social/settings', { auto_reply_text: 'kısa' }, 'PUT')).s, 400);
  assert.equal((await call('pm', '/social/settings', { auto_reply_inf: true }, 'PUT')).s, 403);
  assert.equal((await call('own', '/social/settings', { auto_reply_inf: true, auto_reply_text: 'Merhaba! Başvurunu https://infy.com.tr/#apply adresindeki formdan alıyoruz 🙌' }, 'PUT')).s, 200);
  await new Promise((r) => setTimeout(r, 50));
  IGCONV.push({ id: 'conv5', updated_time: nowIso(), participants: { data: [{ username: 'infyagency', id: '17841499999' }, { username: 'yenifenomen2', id: 'IGSID5' }] }, msgs: [{ id: 'm50', message: 'Selam! Lifestyle içerik üreticisiyim, ajansınızla çalışmak istiyorum', from: { username: 'yenifenomen2', id: 'IGSID5' }, created_time: nowIso() }] });
  IGCONV.push({ id: 'conv6', updated_time: nowIso(), participants: { data: [{ username: 'infyagency', id: '17841499999' }, { username: 'yenimarka', id: 'IGSID6' }] }, msgs: [{ id: 'm60', message: 'Markamız için influencer arıyoruz', from: { username: 'yenimarka', id: 'IGSID6' }, created_time: nowIso() }] });
  IGCONV[0].msgs.push({ id: 'm41', message: 'Dönüş yapabilir misiniz?', from: { username: 'onceyazan', id: 'IGSID4' }, created_time: nowIso() });
  await new Promise((r) => setTimeout(r, 3_100));
  const sa = await call('own', '/social/inbox/sync', {}); assert.equal(sa.s, 200, JSON.stringify(sa.d)); assert.equal(sa.d.auto_replied, 1, JSON.stringify(sa.d));
  assert.equal(IGSENT.length, 1); assert.deepEqual(IGSENT[0], { recipient: { id: 'IGSID5' }, message: { text: 'Merhaba! Başvurunu https://infy.com.tr/#apply adresindeki formdan alıyoruz 🙌' }, messaging_type: 'RESPONSE' });
  const ib5 = (await call('own', '/social/inbox')).d; const t5 = ib5.threads.find((t) => t.username === 'yenifenomen2');
  assert.ok(t5.auto_replied_at); assert.equal(t5.label, 'influencer_basvurusu'); assert.equal(t5.last_from_me, 1); assert.equal(t5.pending, null, 'otomatik cevaplanan konuşmaya taslak açılmaz');
  assert.ok(ib5.threads.find((t) => t.username === 'yenimarka').pending, 'marka mesajına yalnız taslak'); assert.equal(ib5.threads.find((t) => t.username === 'onceyazan').auto_replied_at, null, 'açılıştan önce yazana gitmez');
  assert.equal(ib5.settings.auto_replied, 1);
  IGCONV[1].msgs.push({ id: 'm51', message: 'Formu doldurdum, çalışmak istiyorum', from: { username: 'yenifenomen2', id: 'IGSID5' }, created_time: nowIso() });
  await new Promise((r) => setTimeout(r, 3_100));
  assert.equal((await call('own', '/social/inbox/sync', {})).d.auto_replied, 0); assert.equal(IGSENT.length, 1, 'kişi başına bir kez');
  assert.equal((await call('own', '/social/settings', { auto_reply_inf: false }, 'PUT')).s, 200); assert.equal((await call('own', '/social/inbox')).d.settings.auto_reply_inf, false);
  ok('Influencer başvurusu otomatik cevabı: varsayılan kapalı, yalnız sahip açar; açıldıktan sonra ilk kez yazan influencera (Ece sınıflar) başvuru formu bağlantısı bir kez gider, marka mesajına ve önceki konuşmalara gitmez');
}
// Markaya giden bağlantıların ayrı alan adı (SHARE_URL): bağlantı o adresle verilir; o adreste yalnız paylaşım sayfası/PDF/görsel açılır
{
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  srv = await new Promise((ok) => { const px = spawn('node', ['server.js'], { env: { ...process.env, PORT, DB_FILE: DB, SHARE_URL: 'https://teklif.infy.test', AI_PROVIDER: 'none', IG_POLL_MS: '0', BACKUP_DISABLED: '1', AUTO_DIGEST: '0', APP_URL: '' }, stdio: ['ignore', 'pipe', 'inherit'] }); px.stdout.on('data', (d) => { if (String(d).includes('http')) ok(px); }); });
  const hreq = (path, host, method = 'GET') => new Promise((ok, no) => { const r = http.request({ host: 'localhost', port: PORT, path, method, headers: { Host: host } }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => ok({ s: res.statusCode, h: res.headers, b })); }); r.on('error', no); r.end(); });
  const anyQ = (await call('own', '/quotes')).d[0].id;
  const sh = (await call('own', '/shares', { kind: 'quote_web', ref_id: anyQ, opts: { title: 'Alan adı testi', valid_until: '2027-03-01', mode: 'toplam', terms: ['x'] } })).d;
  assert.match(sh.url, /^https:\/\/teklif\.infy\.test\/s\/[A-Za-z0-9_-]{32}$/, 'bağlantı ayrı alan adıyla verilir');
  const tok = sh.token; const H = 'teklif.infy.test';
  const pg = await hreq('/s/' + tok, H); assert.equal(pg.s, 200); assert.ok(pg.b.includes('Alan adı testi')); assert.match(pg.h['x-robots-tag'] || '', /noindex/);
  assert.equal((await hreq('/infy-logo.png', H)).s, 200);
  for (const pth of ['/index.html', '/app.js', '/api/me', '/api/health', '/api/s/' + tok, '/portal.html', '/api/quotes']) assert.equal((await hreq(pth, H)).s, 404, 'paylaşım alan adında kapalı: ' + pth);
  assert.equal((await hreq('/api/login', H, 'POST')).s, 404, 'giriş paylaşım alan adında yok');
  assert.equal((await hreq('/s/' + tok, H, 'POST')).s, 404);
  const root = await hreq('/', H); assert.equal(root.s, 302); assert.equal(root.h.location, 'https://infy.com.tr');
  assert.match((await hreq('/robots.txt', H)).b, /Disallow: \//);
  // Panel adresi eskisi gibi çalışır; eski bağlantılar panel adresinden de açılır
  assert.equal((await hreq('/api/health', 'localhost')).s, 200); assert.equal((await hreq('/s/' + tok, 'localhost')).s, 200);
}
ok('Ayrı paylaşım alan adı (SHARE_URL): bağlantılar o adresle verilir; o adreste yalnız paylaşım sayfası, PDF ve görseller açılır, panel/giriş/API 404; panel adresi etkilenmez');
srv.kill(); metaMock.close(); claudeMock.close(); canvaMock.close(); console.log('\nTÜM KABUL TESTLERİ GEÇTİ');
