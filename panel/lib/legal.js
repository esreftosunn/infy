// Infy Ajans Paneli — Hukuk: sözleşme şablonları ve doldurulmuş sözleşmeler
// Şablon iki biçimde olabilir: Word (.docx, içinde {{marka_unvani}} gibi alanlar) ya da panelde yazılmış metin.
// Sözleşme oluştururken marka / influencer / kampanya seçilir; bilinen alanlar panel verisinden doldurulur, bilinmeyenler
// formda elle girilir. Word şablonu Word olarak, metin şablonu Word + PDF olarak iner.
// Kurallar: influencer ücreti (alış) yalnızca inf.cost rolüyle doldurulur ve o sözleşme yalnızca bu role açılır;
// müşteri fiyatı, hizmet bedeli ve marj hiçbir sözleşmeye otomatik girmez. Dosyalar private_docs'ta (herkese açık değil).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readZip, writeZip } from './zip.js';
import { PAY_METHODS } from './payment_methods.js';
import { LEGAL_PRESETS, PRESET_FIELD_LABELS } from './legal_presets.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const xmlEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fold = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const phKey = (s) => fold(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
const PH = /\{\{\s*([^{}]{1,60}?)\s*\}\}/g;

// Otomatik doldurulan alanlar (anahtar → etiket)
export const FIELDS = {
  tarih: 'Bugünün tarihi', yil: 'Yıl',
  ajans_unvani: 'Ajans ticari unvanı', ajans_adresi: 'Ajans adresi', ajans_eposta: 'Ajans e-postası', ajans_web: 'Ajans web adresi', ajans_vergi_dairesi: 'Ajans vergi dairesi', ajans_vergi_no: 'Ajans vergi no', ajans_mersis: 'Ajans MERSİS no',
  marka_adi: 'Marka adı', marka_unvani: 'Marka ticari unvanı', marka_vergi_dairesi: 'Marka vergi dairesi', marka_vergi_no: 'Marka vergi no', marka_adresi: 'Marka adresi (fatura)', marka_yetkili: 'Marka yetkilisi', marka_eposta: 'Marka e-postası', marka_telefon: 'Marka telefonu', marka_sektor: 'Marka sektörü',
  influencer_adi: 'Influencer adı soyadı', influencer_kullanici_adi: 'Influencer kullanıcı adı', influencer_profil: 'Influencer profil bağlantısı', influencer_takipci: 'Influencer takipçi sayısı', influencer_eposta: 'Influencer e-postası', influencer_telefon: 'Influencer telefonu', influencer_menajer: 'Influencer menajeri', influencer_ajansi: 'Influencer ajansı', influencer_sehir: 'Influencer şehri', odeme_yontemi: 'Ödeme yöntemi',
  kampanya_adi: 'Kampanya adı', kampanya_baslangic: 'Kampanya başlangıcı', kampanya_bitis: 'Kampanya bitişi', icerikler: 'İçerikler (adetler)', reklam_suresi: 'Reklam kullanım süresi (ay)',
  ucret: 'Influencer ücreti (alış, KDV hariç)', ucret_yazi: 'Influencer ücreti (yazıyla)',
};
const ALIAS = { marka: 'marka_adi', firma: 'marka_unvani', firma_unvani: 'marka_unvani', unvan: 'marka_unvani', vergi_no: 'marka_vergi_no', vergi_dairesi: 'marka_vergi_dairesi', adres: 'marka_adresi',
  influencer: 'influencer_adi', ad_soyad: 'influencer_adi', adi_soyadi: 'influencer_adi', icerik_ureticisi: 'influencer_adi', kullanici_adi: 'influencer_kullanici_adi', instagram: 'influencer_kullanici_adi',
  kampanya: 'kampanya_adi', bedel: 'ucret', ucret_rakam: 'ucret', ucret_tutari: 'ucret', ucret_yaziyla: 'ucret_yazi', bedel_yaziyla: 'ucret_yazi', sozlesme_tarihi: 'tarih', bugun: 'tarih' };
const COST_KEYS = new Set(['ucret', 'ucret_yazi']);
const canon = (k) => ALIAS[k] || k;

// Türkçe sayı → yazı (tam kısım), ör. 20500 → "yirmi bin beş yüz"
export function trWords(n) {
  n = Math.floor(Math.abs(+n || 0)); if (!n) return 'sıfır';
  const ones = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'], tens = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
  const three = (x) => [Math.floor(x / 100) ? (Math.floor(x / 100) > 1 ? ones[Math.floor(x / 100)] + ' ' : '') + 'yüz' : '', tens[Math.floor((x % 100) / 10)], ones[x % 10]].filter(Boolean).join(' ');
  const units = ['', 'bin', 'milyon', 'milyar', 'trilyon']; const parts = []; let i = 0;
  while (n > 0) { const c = n % 1000; if (c) parts.unshift([i === 1 && c === 1 ? '' : three(c), units[i]].filter(Boolean).join(' ')); n = Math.floor(n / 1000); i++; }
  return parts.join(' ');
}

// ---- Word (.docx) ----
const XML_PARTS = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;
const T_RE = /(<w:t(?:\s[^>]*[^/])?>)([\s\S]*?)(<\/w:t>)/g;
const P_RE = /<w:p[\s>][\s\S]*?<\/w:p>/g;
function paraFields(xml, out) { for (const p of xml.match(P_RE) || []) { const txt = [...p.matchAll(T_RE)].map((m) => m[2]).join(''); for (const m of txt.matchAll(PH)) out.set(canon(phKey(m[1])), m[1].trim()); } }
function fillPara(p, vals) {
  const nodes = [...p.matchAll(T_RE)]; if (!nodes.length) return p;
  const texts = nodes.map((m) => m[2]); const joined = texts.join(''); if (!joined.includes('{{')) return p;
  const starts = []; let acc = 0; for (const t of texts) { starts.push(acc); acc += t.length; }
  const at = (pos) => { let i = 0; while (i + 1 < starts.length && starts[i + 1] <= pos) i++; return i; };
  const out = texts.slice(); const touched = new Set();
  for (const m of [...joined.matchAll(PH)].reverse()) {
    const key = canon(phKey(m[1])); if (!(key in vals)) continue;
    const a = m.index, b = m.index + m[0].length, ni = at(a), nj = at(b - 1);
    const rep = xmlEsc(vals[key]).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
    if (ni === nj) out[ni] = out[ni].slice(0, a - starts[ni]) + rep + out[ni].slice(b - starts[ni]);
    else { out[ni] = out[ni].slice(0, a - starts[ni]) + rep; for (let k = ni + 1; k < nj; k++) { out[k] = ''; touched.add(k); } out[nj] = out[nj].slice(b - starts[nj]); touched.add(nj); }
    touched.add(ni);
  }
  let i = 0;
  return p.replace(T_RE, (all, open, _t, close) => { const k = i++; return (touched.has(k) ? '<w:t xml:space="preserve">' : open) + out[k] + close; });
}
export function docxFields(buf) {
  const out = new Map();
  for (const f of readZip(buf)) if (XML_PARTS.test(f.name)) paraFields(f.data.toString('utf8'), out);
  return [...out.entries()].map(([key, raw]) => ({ key, raw }));
}
export function docxFill(buf, vals) {
  return writeZip(readZip(buf).map((f) => XML_PARTS.test(f.name) ? { name: f.name, data: Buffer.from(f.data.toString('utf8').replace(P_RE, (p) => fillPara(p, vals)), 'utf8') } : f));
}
// Metin → basit Word belgesi (başlık satırları kalın)
const isHead = (l) => /^#{1,3}\s/.test(l) || (l.length <= 80 && l === l.toLocaleUpperCase('tr') && /[A-ZÇĞİÖŞÜ]/.test(l));
export function textToDocx(title, text) {
  const paras = String(text || '').split(/\r?\n/).map((l) => {
    const h = isHead(l.trim()); const t = l.trim().replace(/^#{1,3}\s*/, '');
    return `<w:p>${h ? '<w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>' : '<w:pPr><w:spacing w:after="120"/><w:jc w:val="both"/></w:pPr>'}${t ? `<w:r>${h ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xmlEsc(t)}</w:t></w:r>` : ''}</w:p>`;
  }).join('');
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${title ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${xmlEsc(title)}</w:t></w:r></w:p>` : ''}${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return writeZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', data: doc },
  ]);
}
export const textFields = (text) => { const out = new Map(); for (const m of String(text || '').matchAll(PH)) out.set(canon(phKey(m[1])), m[1].trim()); return [...out.entries()].map(([key, raw]) => ({ key, raw })); };
export const textFill = (text, vals) => String(text || '').replace(PH, (m, k) => { const key = canon(phKey(k)); return key in vals ? String(vals[key] ?? '') : m; });

export function registerLegal(ctx) {
  const { R, one, all, run, now, can, owned, audit, HttpErr, renderHtmlToPdf, DOCS_DIR } = ctx;
  const needL = (u) => { if (!(can(u, 'brand.w') || can(u, 'inf.w'))) throw new HttpErr(403, 'Hukuk alanı için yetkiniz yok'); };
  const DIR = DOCS_DIR; fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); // taşıma paketi private_docs'u (düz klasör) taşır
  const save = (buf) => { const name = 'legal-' + crypto.randomBytes(16).toString('hex') + '.docx'; fs.writeFileSync(path.join(DIR, name), buf, { mode: 0o600 }); return name; };
  const load = (name) => { const f = path.join(DIR, path.basename(String(name || ''))); if (!name || !fs.existsSync(f)) throw new HttpErr(404, 'Dosya bulunamadı'); return fs.readFileSync(f); };
  const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const fname = (s, ext) => `${String(s || 'Sozlesme').replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_ .-]+/g, '').trim().replace(/\s+/g, '_').slice(0, 90) || 'Sozlesme'}.${ext}`;
  const AG = { ajans_unvani: process.env.AGENCY_LEGAL_NAME || 'Fameboosters Pazarlama Reklam ve Danışmanlık A.Ş.', ajans_adresi: process.env.AGENCY_ADDRESS || 'Zühtüpaşa Mah. Şefikbey Sok. Archerson Köşkü No:3 Kadıköy / İstanbul',
    ajans_eposta: process.env.AGENCY_EMAIL || 'esref@infy.com.tr', ajans_web: process.env.AGENCY_WEB || 'www.infy.com.tr', ajans_vergi_dairesi: process.env.AGENCY_TAX_OFFICE || '', ajans_vergi_no: process.env.AGENCY_TAX_NUMBER || '', ajans_mersis: process.env.AGENCY_MERSIS || '' };
  const fieldList = (fields) => fields.map((f) => ({ key: f.key, raw: f.raw, label: FIELDS[f.key] || PRESET_FIELD_LABELS[f.key] || f.raw, auto: f.key in FIELDS, cost: COST_KEYS.has(f.key) }));
  const tplOut = (t) => ({ id: t.id, name: t.name, party: t.party, format: t.format, body: t.format === 'text' ? t.body : undefined, file_name: t.file_name, fields: fieldList(JSON.parse(t.fields || '[]')), created_at: t.created_at, updated_at: t.updated_at });

  // Hazır şablonlar (Infy temel influencer + marka sözleşmesi): her gerçek çalışma alanına bir kez; silinirse geri gelmez
  run('CREATE TABLE IF NOT EXISTS legal_preset_seed(ws INTEGER NOT NULL, key TEXT NOT NULL, template_id INTEGER, created_at TEXT, PRIMARY KEY(ws, key))');
  const seedPresets = (ws) => {
    for (const pr of LEGAL_PRESETS) {
      if (one('SELECT 1 FROM legal_preset_seed WHERE ws=? AND key=?', ws, pr.key)) continue;
      const id = run('INSERT INTO contract_templates(ws,name,party,format,body,fields,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', ws, pr.name, pr.party, 'text', pr.body, JSON.stringify(textFields(pr.body)), now(), now()).lastInsertRowid;
      run('INSERT INTO legal_preset_seed(ws,key,template_id,created_at) VALUES(?,?,?,?)', ws, pr.key, Number(id), now());
    }
  };
  try { for (const w of all('SELECT id FROM workspaces WHERE COALESCE(is_demo,0)=0')) seedPresets(w.id); } catch (e) { console.error('Hazır sözleşme şablonları eklenemedi:', e.message); }
  R('POST', '/api/legal/presets/restore', ({ u, ws }) => { needL(u); run('DELETE FROM legal_preset_seed WHERE ws=? AND template_id NOT IN (SELECT id FROM contract_templates WHERE ws=?)', ws, ws); seedPresets(ws); audit(u, ws, 'hazır şablonları geri yükle', 'sözleşme şablonu', null); return { ok: true }; });
  R('GET', '/api/legal/fields', ({ u }) => { needL(u); return { fields: Object.entries(FIELDS).map(([key, label]) => ({ key, label, cost: COST_KEYS.has(key) })) }; });
  R('GET', '/api/legal/templates', ({ u, ws }) => { needL(u); const pre = new Set(all('SELECT template_id FROM legal_preset_seed WHERE ws=?', ws).map((x) => x.template_id)); return all('SELECT * FROM contract_templates WHERE ws=? ORDER BY name', ws).map((t) => ({ ...tplOut(t), preset: pre.has(t.id) })); });
  const tplBody = (b, cur = {}) => {
    const name = String(b.name ?? cur.name ?? '').trim().slice(0, 160); if (!name) throw new HttpErr(400, 'Şablon adı yazın');
    const party = ['marka', 'influencer', 'ikisi'].includes(b.party) ? b.party : cur.party || 'ikisi';
    let format = cur.format || (b.data ? 'docx' : 'text'); let body = cur.body ?? null; let file_path = cur.file_path ?? null; let file_name = cur.file_name ?? null; let fields;
    if (b.data) {
      const buf = Buffer.from(String(b.data), 'base64'); if (buf.length > 8e6) throw new HttpErr(413, 'Word dosyası en çok 8 MB olabilir');
      let f; try { f = docxFields(buf); if (!readZip(buf).some((x) => x.name === 'word/document.xml')) throw new Error(); } catch { throw new HttpErr(400, 'Dosya okunamadı; Word (.docx) biçiminde olmalı (eski .doc desteklenmez)'); }
      format = 'docx'; file_path = save(buf); file_name = String(b.filename || 'sablon.docx').slice(0, 160); body = null; fields = f;
    } else if (b.body !== undefined || format === 'text') {
      if (format === 'docx' && b.body !== undefined && !b.data) throw new HttpErr(400, 'Word şablonunun metni panelde değiştirilemez; yeni dosya yükleyin');
      format = 'text'; body = String(b.body ?? cur.body ?? '').slice(0, 200000); if (!body.trim()) throw new HttpErr(400, 'Şablon metnini yazın ya da Word dosyası yükleyin'); fields = textFields(body);
    }
    return { name, party, format, body, file_path, file_name, fields: JSON.stringify(fields ?? JSON.parse(cur.fields || '[]')) };
  };
  R('POST', '/api/legal/templates', ({ u, ws, body }) => {
    needL(u); const d = tplBody(body || {});
    const id = run('INSERT INTO contract_templates(ws,name,party,format,body,file_name,file_path,fields,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ws, d.name, d.party, d.format, d.body, d.file_name, d.file_path, d.fields, u.id, now(), now()).lastInsertRowid;
    audit(u, ws, 'oluştur', 'sözleşme şablonu', id, { format: d.format }); return tplOut(one('SELECT * FROM contract_templates WHERE id=?', id));
  });
  R('PUT', '/api/legal/templates/:id', ({ u, ws, p, body }) => {
    needL(u); const cur = owned('contract_templates', p.id, ws); const d = tplBody(body || {}, cur);
    run('UPDATE contract_templates SET name=?, party=?, format=?, body=?, file_name=?, file_path=?, fields=?, updated_at=? WHERE id=?', d.name, d.party, d.format, d.body, d.file_name, d.file_path, d.fields, now(), cur.id);
    audit(u, ws, 'güncelle', 'sözleşme şablonu', cur.id); return tplOut(one('SELECT * FROM contract_templates WHERE id=?', cur.id));
  });
  R('DELETE', '/api/legal/templates/:id', ({ u, ws, p }) => { needL(u); const cur = owned('contract_templates', p.id, ws); run('DELETE FROM contract_templates WHERE id=?', cur.id); if (cur.file_path) try { fs.unlinkSync(path.join(DIR, path.basename(cur.file_path))); } catch { /* */ } audit(u, ws, 'sil', 'sözleşme şablonu', cur.id); return { ok: true }; });
  R('GET', '/api/legal/templates/:id/file', ({ u, ws, p }) => { needL(u); const t = owned('contract_templates', p.id, ws); if (t.format !== 'docx') throw new HttpErr(400, 'Bu şablon metin şablonu'); return { __file: load(t.file_path), type: DOCX_TYPE, filename: t.file_name || fname(t.name, 'docx') }; });

  // Panel verisinden alan değerleri
  function autoValues(u, ws, { brand_id, influencer_id, campaign_id }) {
    const v = { tarih: new Date().toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' }), yil: String(new Date().getFullYear()), ...AG };
    const c = campaign_id ? owned('campaigns', campaign_id, ws) : null;
    const bId = brand_id || c?.brand_id;
    if (bId) { const b = owned('brands', bId, ws); let ct = []; try { ct = JSON.parse(b.contacts || '[]'); } catch { /* */ }
      Object.assign(v, { marka_adi: b.name, marka_unvani: b.legal_name || b.name, marka_vergi_dairesi: b.tax_office || '', marka_vergi_no: b.tax_number || '', marka_adresi: b.billing_address || '', marka_sektor: b.sector || '',
        marka_yetkili: ct[0]?.name || '', marka_eposta: ct.find((x) => x.email)?.email || '', marka_telefon: ct.find((x) => x.phone)?.phone || '' }); }
    if (influencer_id) { const i = owned('influencers', influencer_id, ws); const a = one("SELECT platform, handle, url, followers FROM accounts WHERE influencer_id=? ORDER BY (platform='instagram') DESC, followers DESC LIMIT 1", i.id);
      Object.assign(v, { influencer_adi: i.name, influencer_kullanici_adi: a?.handle ? '@' + a.handle : '', influencer_profil: a?.url || '', influencer_takipci: a?.followers != null ? Number(a.followers).toLocaleString('tr-TR') : '',
        influencer_eposta: i.contact_email || '', influencer_telefon: i.contact_phone || '', influencer_menajer: i.manager || '', influencer_ajansi: i.agency && !['yok', 'var'].includes(i.agency) ? i.agency : '', influencer_sehir: i.city || '', odeme_yontemi: PAY_METHODS[i.payment_method]?.short || '' }); }
    if (c) {
      const d = (x) => x ? new Date(x + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : '';
      const q = c.quote_id ? one('SELECT ad_usage_months FROM quotes WHERE id=?', c.quote_id) : null;
      Object.assign(v, { kampanya_adi: c.name || '', kampanya_baslangic: d(c.start_date), kampanya_bitis: d(c.end_date), reklam_suresi: q?.ad_usage_months != null ? String(q.ad_usage_months) : '' });
      if (influencer_id && c.quote_id) {
        const ls = all('SELECT item_type, qty, unit_cost FROM quote_lines WHERE quote_id=? AND influencer_id=?', c.quote_id, influencer_id);
        const ITEM = { reels: 'Reels', story: 'Story', tiktok: 'TikTok video', youtube: 'YouTube video', collab: 'Collab paylaşım', etkinlik: 'Etkinlik katılımı' };
        v.icerikler = ls.filter((l) => ITEM[l.item_type]).map((l) => `${l.qty} ${ITEM[l.item_type]}`).join(', ');
        if (can(u, 'inf.cost')) { const cost = ls.reduce((s, l) => s + (+l.qty || 0) * (+l.unit_cost || 0), 0); if (cost > 0) { v.ucret = cost.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' TL'; v.ucret_yazi = trWords(cost) + ' Türk lirası'; } }
      }
    }
    return v;
  }
  R('POST', '/api/legal/prefill', ({ u, ws, body }) => {
    needL(u); const t = owned('contract_templates', body?.template_id, ws);
    const v = autoValues(u, ws, { brand_id: +body.brand_id || null, influencer_id: +body.influencer_id || null, campaign_id: +body.campaign_id || null });
    return { fields: fieldList(JSON.parse(t.fields || '[]')).map((f) => ({ ...f, value: f.cost && !can(u, 'inf.cost') ? '' : v[f.key] ?? '', locked: f.cost && !can(u, 'inf.cost') })) };
  });
  const cOut = (c, u) => ({ id: c.id, title: c.title, template_name: c.template_name, format: c.format, brand: c.brand, influencer: c.influencer, campaign: c.campaign, brand_id: c.brand_id, influencer_id: c.influencer_id, campaign_id: c.campaign_id,
    has_cost: !!c.has_cost, locked: !!c.has_cost && !can(u, 'inf.cost'), created_at: c.created_at, created_by_name: c.created_by_name });
  const C_SEL = 'SELECT k.*, b.name brand, i.name influencer, c.name campaign, us.name created_by_name FROM contracts k LEFT JOIN brands b ON b.id=k.brand_id LEFT JOIN influencers i ON i.id=k.influencer_id LEFT JOIN campaigns c ON c.id=k.campaign_id LEFT JOIN users us ON us.id=k.created_by';
  R('GET', '/api/legal/contracts', ({ u, ws, query: q }) => {
    needL(u); const where = ['k.ws=?']; const args = [ws];
    for (const k of ['brand_id', 'influencer_id', 'campaign_id']) if (q[k]) { where.push(`k.${k}=?`); args.push(+q[k]); }
    return all(`${C_SEL} WHERE ${where.join(' AND ')} ORDER BY k.id DESC LIMIT 300`, ...args).map((c) => cOut(c, u));
  });
  R('POST', '/api/legal/contracts', ({ u, ws, body }) => {
    needL(u); const t = owned('contract_templates', body?.template_id, ws);
    const ids = { brand_id: +body.brand_id || null, influencer_id: +body.influencer_id || null, campaign_id: +body.campaign_id || null };
    for (const [k, tb] of [['brand_id', 'brands'], ['influencer_id', 'influencers'], ['campaign_id', 'campaigns']]) if (ids[k]) owned(tb, ids[k], ws);
    if (!ids.brand_id && ids.campaign_id) ids.brand_id = one('SELECT brand_id FROM campaigns WHERE id=?', ids.campaign_id)?.brand_id || null;
    const fields = JSON.parse(t.fields || '[]');
    const auto = autoValues(u, ws, ids); const given = body.values && typeof body.values === 'object' ? body.values : {};
    const vals = {};
    for (const f of fields) {
      const costF = COST_KEYS.has(f.key);
      if (costF && !can(u, 'inf.cost')) { vals[f.key] = ''; continue; } // alış ücreti yalnızca inf.cost
      vals[f.key] = String(given[f.key] ?? auto[f.key] ?? '').slice(0, 4000);
    }
    const hasCost = fields.some((f) => COST_KEYS.has(f.key) && vals[f.key]) ? 1 : 0;
    const names = [ids.brand_id && one('SELECT name FROM brands WHERE id=?', ids.brand_id)?.name, ids.influencer_id && one('SELECT name FROM influencers WHERE id=?', ids.influencer_id)?.name].filter(Boolean);
    const title = String(body.title || `${t.name}${names.length ? ' — ' + names.join(' · ') : ''}`).trim().slice(0, 200);
    let file, filled = null;
    if (t.format === 'docx') file = save(docxFill(load(t.file_path), vals));
    else { filled = textFill(t.body, vals); file = save(textToDocx('', filled)); }
    const id = run('INSERT INTO contracts(ws,template_id,template_name,title,brand_id,influencer_id,campaign_id,vals,format,body,file_path,file_name,has_cost,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ws, t.id, t.name, title, ids.brand_id, ids.influencer_id, ids.campaign_id, JSON.stringify(vals), t.format, filled, file, fname(title, 'docx'), hasCost, u.id, now()).lastInsertRowid;
    audit(u, ws, 'oluştur', 'sözleşme', id, { template: t.id, brand_id: ids.brand_id, influencer_id: ids.influencer_id, campaign_id: ids.campaign_id });
    return { id, title, format: t.format, empty: fields.filter((f) => !vals[f.key]).map((f) => FIELDS[f.key] || f.raw) };
  });
  const contractOf = (u, ws, id) => { const c = one(`${C_SEL} WHERE k.id=? AND k.ws=?`, +id, ws); if (!c) throw new HttpErr(404, 'Sözleşme bulunamadı'); if (c.has_cost && !can(u, 'inf.cost')) throw new HttpErr(403, 'Bu sözleşmede influencer ücreti (alış) var; yalnızca maliyet görme yetkisi olan kullanıcılar açabilir'); return c; };
  const textHtml = (c) => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(c.title)}</title><link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&display=swap" rel="stylesheet">
<style>@page{size:A4;margin:22mm 20mm}body{font-family:Figtree,Arial,sans-serif;font-size:11pt;line-height:1.55;color:#1d1219;margin:0}@media screen{body{max-width:800px;margin:30px auto;padding:0 20px}}
.top{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #db0175;padding-bottom:10px;margin-bottom:22px}.top img{height:30px}.top span{font-size:9pt;color:#7a6a74}
h2{font-size:12pt;margin:18px 0 6px}p{margin:0 0 8px;text-align:justify}@media print{button{display:none}}</style></head><body>
<button onclick="print()">PDF olarak kaydet</button><div class="top"><img src="/infy-logo.png" alt="Infy"><span>${esc(c.created_at.slice(0, 10))}</span></div>
${String(c.body || '').split(/\r?\n/).map((l) => { const t = l.trim(); if (!t) return ''; return isHead(t) ? `<h2>${esc(t.replace(/^#{1,3}\s*/, ''))}</h2>` : `<p>${esc(t)}</p>`; }).join('\n')}</body></html>`;
  R('GET', '/api/legal/contracts/:id/docx', ({ u, ws, p }) => { needL(u); const c = contractOf(u, ws, p.id); audit(u, ws, 'indir', 'sözleşme', c.id, { format: 'docx' }); return { __file: load(c.file_path), type: DOCX_TYPE, filename: c.file_name || fname(c.title, 'docx') }; });
  R('GET', '/api/legal/contracts/:id/preview', ({ u, ws, p }) => { needL(u); const c = contractOf(u, ws, p.id); if (c.format !== 'text') throw new HttpErr(400, 'Word şablonundan oluşan sözleşme Word dosyası olarak iner'); return { __html: textHtml(c) }; });
  R('GET', '/api/legal/contracts/:id/pdf', async ({ u, ws, p }) => {
    needL(u); const c = contractOf(u, ws, p.id); if (c.format !== 'text') throw new HttpErr(400, 'Word şablonundan oluşan sözleşme Word dosyası olarak iner; PDF için Word’de “PDF olarak kaydet”i kullanın');
    const pdf = await renderHtmlToPdf(textHtml(c).replace('<button onclick="print()">PDF olarak kaydet</button>', '')); audit(u, ws, 'indir', 'sözleşme', c.id, { format: 'pdf' });
    return { __pdf: pdf, filename: fname(c.title, 'pdf') };
  });
  R('DELETE', '/api/legal/contracts/:id', ({ u, ws, p }) => { needL(u); const c = contractOf(u, ws, p.id); run('DELETE FROM contracts WHERE id=?', c.id); try { fs.unlinkSync(path.join(DIR, path.basename(c.file_path))); } catch { /* */ } audit(u, ws, 'sil', 'sözleşme', c.id); return { ok: true }; });
}
