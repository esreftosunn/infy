// Gelir / Gider › seçili ödemeler için mali müşavire e-posta: "Aralık 2026 istisna belgeleri ve ödemeleri".
// Ekler: seçili influencer'ların istisna belgeleri (private_docs, orijinal e-imzalı dosya) + kullanıcının yüklediği dekontlar.
// Gönderim: bağlı Gmail hesabından (gmail.send izni gerekir) ya da .eml dosyası olarak indirilir (Mail/Outlook ile açılıp gönderilir).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sniffDoc } from './influencer_files.js';
import { canonForm } from './ledger.js';

const GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';
const MAX_ATTACH = 24e6; // Gmail eki sınırı 25 MB
const KIND = {
  istisna: { form: 'İstisna', subject: 'istisna belgeleri ve ödemeleri', intro: 'istisna kapsamında yapılan influencer ödemelerinin listesi, istisna belgeleri ve ödeme dekontları ektedir.' },
  gider_pusulasi: { form: 'Gider Pusulası', subject: 'gider pusulası ödemeleri', intro: 'gider pusulası ile yapılan influencer ödemelerinin listesi ve ödeme dekontları ektedir.' },
  diger: { form: null, subject: 'ödemeleri', intro: 'yapılan ödemelerin listesi ve dekontları ektedir.' },
};
const TRM = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const monthName = (m) => `${TRM[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
const tl = (n) => n == null ? '' : Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' TL';
const trDate = (d) => d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
const MIME = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic' };

// RFC 2047 başlık ve RFC 2231 dosya adı (Türkçe karakterler için)
const encWord = (s) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
const b64lines = (buf) => buf.toString('base64').replace(/.{1,76}/g, '$&\r\n');
export function buildMime({ from, to, cc, subject, text, html, attachments, inline = [] }) {
  const b1 = 'mix_' + crypto.randomBytes(12).toString('hex'), b2 = 'alt_' + crypto.randomBytes(12).toString('hex'), b3 = 'rel_' + crypto.randomBytes(12).toString('hex');
  const head = [`From: ${from}`, `To: ${to.join(', ')}`, ...(cc.length ? [`Cc: ${cc.join(', ')}`] : []), `Subject: ${encWord(subject)}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@infy-panel>`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${b1}"`, '', ''].join('\r\n');
  const alt = `Content-Type: multipart/alternative; boundary="${b2}"\r\n\r\n`
    + `--${b2}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(Buffer.from(text, 'utf8'))}`
    + `--${b2}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(Buffer.from(html, 'utf8'))}--${b2}--\r\n`;
  // İmza görseli gibi gövdeye gömülü resimler: multipart/related + Content-ID (cid:)
  let body = !inline.length ? `--${b1}\r\n${alt}`
    : `--${b1}\r\nContent-Type: multipart/related; boundary="${b3}"\r\n\r\n--${b3}\r\n${alt}`
      + inline.map((im) => `--${b3}\r\nContent-Type: ${im.type}\r\nContent-ID: <${im.cid}>\r\nContent-Disposition: inline; filename="${im.filename}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(im.data)}`).join('') + `--${b3}--\r\n`;
  for (const a of attachments) {
    const fn = a.filename.replace(/["\r\n\\]/g, '_'); const ascii = fn.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '_');
    body += `--${b1}\r\nContent-Type: ${a.type}; name="${ascii}"\r\nContent-Disposition: attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fn)}\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(a.data)}`;
  }
  return Buffer.from(head + body + `--${b1}--\r\n`, 'utf8');
}

export function registerLedgerMail(ctx) {
  const { R, all, one, run, now, r2, need, audit, HttpErr, DOCS_DIR, UPLOADS_DIR, getGmailAccessToken, LEDGER } = ctx;
  const needW = (u) => { need(u, 'finance.w'); need(u, 'inf.cost'); };
  run(`CREATE TABLE IF NOT EXISTS ledger_mails(id INTEGER PRIMARY KEY, ws INTEGER NOT NULL, month TEXT, kind TEXT, to_addr TEXT, cc TEXT, subject TEXT, row_ids TEXT, attachments TEXT, via TEXT, gmail_id TEXT, sent_by INTEGER, sent_at TEXT)`);
  // Gmail API ile gönderilen iletiye Gmail imzası kendiliğinden eklenmez; imza Gmail ayarlarından okunur (sendAs, gmail.readonly yeterli)
  // ve iletinin sonuna eklenir. Gmail'de imza yoksa kullanıcının panelde yüklediği imza görseli kullanılır.
  const sigCache = new Map();
  const cleanSig = (h) => String(h || '').replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/javascript:/gi, '');
  const sigText = (h) => String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&quot;/g, (m) => (m === '&quot;' ? '"' : "'")).replace(/\n{3,}/g, '\n\n').trim();
  async function gmailSignature(u) {
    const g = one('SELECT email FROM gmail_connections WHERE user_id=?', u.id); if (!g) return null;
    const c = sigCache.get(u.id); if (c && c.t > Date.now() - 10 * 60e3) return c.v;
    let v = null;
    try {
      const { access } = await getGmailAccessToken(u.id);
      const r = await fetch((process.env.GMAIL_API_BASE || 'https://gmail.googleapis.com/gmail/v1') + '/users/me/settings/sendAs', { headers: { Authorization: 'Bearer ' + access } });
      const d = await r.json().catch(() => ({}));
      const sa = (d.sendAs || []).find((x) => x.sendAsEmail?.toLowerCase() === g.email.toLowerCase()) || (d.sendAs || []).find((x) => x.isDefault) || (d.sendAs || [])[0];
      if (r.ok && sa?.signature?.trim()) v = cleanSig(sa.signature);
    } catch { v = null; }
    sigCache.set(u.id, { t: Date.now(), v }); return v;
  }
  function signatureImg(u) {
    const p0 = one('SELECT mail_signature_img FROM users WHERE id=?', u.id)?.mail_signature_img; if (!p0 || !p0.startsWith('/uploads/')) return null;
    const f = path.join(UPLOADS_DIR, path.basename(p0)); if (!f.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(f)) return null;
    const ext = path.extname(f).toLowerCase(); return { url: p0, data: fs.readFileSync(f), type: MIME[ext] || 'image/png', filename: 'imza' + ext, cid: 'imza@infy-panel' };
  }
  async function signatureOf(u) { const html = await gmailSignature(u); if (html) return { source: 'gmail', html }; const img = signatureImg(u); return img ? { source: 'gorsel', img } : { source: null }; }
  R('PUT', '/api/me/mail-signature', ({ u, body }) => {
    const v = body.url ? String(body.url) : null; if (v && !/^\/uploads\/[\w.-]+\.(png|jpe?g|webp)$/i.test(v)) throw new HttpErr(400, 'İmza görseli PNG/JPG/WEBP olarak yüklenmeli');
    run('UPDATE users SET mail_signature_img=? WHERE id=?', v, u.id); return { ok: true, url: v };
  });
  const gmailInfo = (u) => { const g = one('SELECT email, scope FROM gmail_connections WHERE user_id=?', u.id); return { connected: !!g, email: g?.email || null, can_send: !!g && String(g.scope || '').includes(GMAIL_SEND) }; };

  function load(u, ws, body) {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter(Boolean).slice(0, 200);
    if (!ids.length) throw new HttpErr(400, 'Önce tablodan satır seçin');
    const raw = all(`SELECT * FROM ledger_entries WHERE ws=? AND hidden=0 AND id IN (${ids.map(() => '?').join(',')}) ORDER BY date, id`, ws, ...ids);
    if (raw.length !== ids.length) throw new HttpErr(404, 'Seçili satırlardan biri bulunamadı');
    LEDGER.resolveInfluencers(ws, raw);
    const rows = all(`SELECT l.*, i.name inf_name, (SELECT 1 FROM influencer_files f WHERE f.influencer_id=l.influencer_id AND f.kind='istisna_belgesi' LIMIT 1) ist_doc FROM ledger_entries l LEFT JOIN influencers i ON i.id=l.influencer_id WHERE l.id IN (${ids.map(() => '?').join(',')}) ORDER BY l.date, l.id`, ...ids).map(LEDGER.rowOut);
    const forms = [...new Set(rows.map((r) => canonForm(r.formality)))];
    const kind = KIND[body.kind] ? body.kind : forms.length === 1 && forms[0] === 'İstisna' ? 'istisna' : forms.length === 1 && forms[0] === 'Gider Pusulası' ? 'gider_pusulasi' : 'diger';
    const month = /^\d{4}-\d{2}$/.test(body.month || '') ? body.month : rows[0].date.slice(0, 7);
    const infIds = [...new Set(rows.map((r) => r.influencer_id).filter(Boolean))];
    const docs = kind === 'istisna' && infIds.length ? all(`SELECT f.id, f.influencer_id, f.name, f.size, f.mime, i.name inf FROM influencer_files f JOIN influencers i ON i.id=f.influencer_id WHERE f.ws=? AND f.kind='istisna_belgesi' AND f.influencer_id IN (${infIds.map(() => '?').join(',')}) ORDER BY i.name, f.created_at DESC`, ws, ...infIds) : [];
    const missing = kind === 'istisna' ? rows.filter((r) => !r.influencer_id || !docs.some((d) => d.influencer_id === r.influencer_id)).map((r) => r.influencer || r.item) : [];
    return { rows, kind, month, docs, missing: [...new Set(missing)], forms };
  }
  function compose(u, d) {
    const K = KIND[d.kind]; const mn = monthName(d.month);
    const subject = `${mn} ${K.subject}`;
    const lines = d.rows.map((r) => { const brut = r2((r.amount || 0) + (r.stopaj || 0)); return { date: trDate(r.date), item: r.item, net: r.amount, stopaj: r.stopaj, brut, form: canonForm(r.formality) }; });
    const tot = lines.reduce((a, l) => ({ net: a.net + (l.net || 0), stopaj: a.stopaj + (l.stopaj || 0), brut: a.brut + l.brut }), { net: 0, stopaj: 0, brut: 0 });
    const text = `Merhaba,\n\n${mn} ayında ${K.intro}\n\n${lines.map((l) => `${l.date} · ${l.item} · Net ${tl(l.net)}${l.stopaj ? ` · Stopaj ${tl(l.stopaj)} · Brüt ${tl(l.brut)}` : ''}${d.kind === 'diger' && l.form ? ` · ${l.form}` : ''}`).join('\n')}\n\nToplam: Net ${tl(tot.net)}${tot.stopaj ? ` · Stopaj ${tl(tot.stopaj)} · Brüt ${tl(tot.brut)}` : ''} (${lines.length} ödeme)\n\nİyi çalışmalar,`;
    return { subject, text, lines, total: { net: r2(tot.net), stopaj: r2(tot.stopaj), brut: r2(tot.brut) } };
  }
  const htmlOf = (text, c, sig) => `<div style="font-family:Arial,sans-serif;font-size:14px;color:#23131d">${esc(text.split('\n\n')[0])}<br><br>${esc(text.split('\n\n')[1] || '')}<br><br>
    <table cellpadding="6" style="border-collapse:collapse;font-size:13px"><tr style="background:#fde8f3"><th align="left">Tarih</th><th align="left">Kalem</th><th align="right">Net</th><th align="right">Stopaj</th><th align="right">Brüt</th></tr>
    ${c.lines.map((l) => `<tr style="border-top:1px solid #eee"><td>${esc(l.date)}</td><td>${esc(l.item)}</td><td align="right">${tl(l.net)}</td><td align="right">${l.stopaj ? tl(l.stopaj) : ''}</td><td align="right">${tl(l.brut)}</td></tr>`).join('')}
    <tr style="border-top:2px solid #db0175;font-weight:bold"><td colspan="2">Toplam (${c.lines.length} ödeme)</td><td align="right">${tl(c.total.net)}</td><td align="right">${c.total.stopaj ? tl(c.total.stopaj) : ''}</td><td align="right">${tl(c.total.brut)}</td></tr></table><br>
    ${esc(text.split('\n\n').slice(-1)[0]).replace(/\n/g, '<br>')}${sig?.source === 'gmail' ? `<br><br><div class="gmail_signature">${sig.html}</div>` : sig?.source === 'gorsel' ? `<br><br><img src="cid:${sig.img.cid}" alt="İmza" style="max-width:480px;height:auto">` : ''}</div>`;

  R('POST', '/api/ledger/mail/prepare', async ({ u, ws, body }) => {
    needW(u); const d = load(u, ws, body); const c = compose(u, d); const sig = await signatureOf(u);
    const recent = all('SELECT to_addr, MAX(sent_at) t FROM ledger_mails WHERE ws=? GROUP BY to_addr ORDER BY t DESC LIMIT 6', ws).map((x) => x.to_addr);
    const sent = all("SELECT subject, to_addr, sent_at, via FROM ledger_mails WHERE ws=? AND month=? AND kind=? ORDER BY sent_at DESC LIMIT 5", ws, d.month, d.kind);
    return { kind: d.kind, month: d.month, forms: d.forms, rows: d.rows, docs: d.docs.map((x) => ({ id: x.id, influencer: x.inf, name: x.name, size: x.size })), missing: d.missing, subject: c.subject, body: c.text, total: c.total, gmail: gmailInfo(u), recent, sent, signature: { source: sig.source, html: sig.source === 'gmail' ? sig.html : null, img: sig.source === 'gorsel' ? sig.img.url : one('SELECT mail_signature_img FROM users WHERE id=?', u.id)?.mail_signature_img || null } };
  });

  R('POST', '/api/ledger/mail/send', async ({ u, ws, body }) => {
    needW(u); const d = load(u, ws, body); const c = compose(u, d);
    const list = (v) => String(v || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    const to = list(body.to), cc = list(body.cc);
    if (!to.length) throw new HttpErr(400, 'Alıcı e-posta adresi gerekli');
    for (const e of [...to, ...cc]) if (!EMAIL.test(e)) throw new HttpErr(400, `Geçersiz e-posta adresi: ${e}`);
    if (to.length + cc.length > 10) throw new HttpErr(400, 'En çok 10 alıcı');
    const subject = String(body.subject || c.subject).replace(/[\r\n]+/g, ' ').slice(0, 200);
    const text = String(body.body || c.text).slice(0, 20000);
    const attachments = [];
    // Yalnızca seçili satırların influencer'larına ait istisna belgeleri eklenebilir
    const allowed = new Map(d.docs.map((x) => [x.id, x]));
    for (const fid of (Array.isArray(body.file_ids) ? body.file_ids : []).map(Number)) {
      const f = allowed.get(fid); if (!f) throw new HttpErr(400, 'Seçilen belge bu ödemelere ait değil');
      const st = one('SELECT stored_name FROM influencer_files WHERE id=?', fid); const fp = path.join(DOCS_DIR, path.basename(st.stored_name));
      if (!fp.startsWith(DOCS_DIR + path.sep) || !fs.existsSync(fp)) throw new HttpErr(404, `Belge dosyası bulunamadı: ${f.name}`);
      attachments.push({ filename: f.name, type: f.mime || 'application/octet-stream', data: fs.readFileSync(fp) });
    }
    for (const up of (Array.isArray(body.uploads) ? body.uploads : []).slice(0, 40)) {
      const fn = String(up.filename || '').replace(/[\u0000-\u001f\\/]/g, ' ').trim().slice(0, 150); const ext = path.extname(fn).toLowerCase();
      if (!MIME[ext]) throw new HttpErr(400, `Dekont yalnızca PDF/JPG/PNG/WEBP/HEIC olabilir: ${fn}`);
      const buf = Buffer.from(String(up.data || '').replace(/^data:[^,]*,/, ''), 'base64');
      if (!buf.length || !sniffDoc(buf, ext)) throw new HttpErr(400, `Dosya içeriği uzantısıyla uyuşmuyor: ${fn}`);
      attachments.push({ filename: fn, type: MIME[ext], data: buf });
    }
    const size = attachments.reduce((a, x) => a + x.data.length, 0);
    if (size > MAX_ATTACH) throw new HttpErr(400, `Ekler toplamı ${(size / 1e6).toFixed(1)} MB; Gmail sınırı 25 MB. Bazı dekontları ayrı e-postayla gönderin.`);
    const g = gmailInfo(u); const mode = body.mode === 'eml' ? 'eml' : 'gmail';
    const from = g.email || one('SELECT email FROM users WHERE id=?', u.id)?.email || 'panel@infy.com.tr';
    const sig = await signatureOf(u);
    const st = sig.source === 'gmail' ? sigText(sig.html) : ''; const textS = st ? `${text}\n\n-- \n${st}` : text; // görsel-only imzada düz metne bir şey eklenmez
    const mime = buildMime({ from, to, cc, subject, text: textS, html: htmlOf(text, c, sig), attachments, inline: sig.source === 'gorsel' ? [sig.img] : [] });
    const log = (via, gid) => run('INSERT INTO ledger_mails(ws,month,kind,to_addr,cc,subject,row_ids,attachments,via,gmail_id,sent_by,sent_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      ws, d.month, d.kind, to.join(', '), cc.join(', '), subject, JSON.stringify(d.rows.map((r) => r.id)), JSON.stringify(attachments.map((a) => a.filename)), via, gid, u.id, now());
    if (mode === 'eml') {
      log('eml', null); audit(u, ws, 'muhasebe e-postası (.eml) hazırla', 'finans', null, { month: d.month, kind: d.kind, to, rows: d.rows.length, attachments: attachments.length });
      return { __file: mime, filename: `${subject}.eml`, type: 'message/rfc822' };
    }
    if (!g.connected) throw new HttpErr(409, 'Gmail bağlı değil: Ayarlar › Entegrasyonlar’dan bağlayın ya da .eml olarak indirin');
    if (!g.can_send) throw new HttpErr(409, 'Gmail bağlantısının e-posta gönderme izni yok: Ayarlar › Entegrasyonlar’dan Gmail’i yeniden bağlayın (gönderme izni istenecek) ya da .eml olarak indirin');
    let access; try { ({ access } = await getGmailAccessToken(u.id)); } catch (e) { throw new HttpErr(409, e.message || 'Gmail oturumu yenilenemedi'); }
    const r = await fetch(process.env.GMAIL_SEND_URL || 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', { method: 'POST', headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'message/rfc822' }, body: mime });
    const rd = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpErr(502, `Gmail gönderemedi (${r.status})${rd?.error?.message ? ' — ' + rd.error.message : ''}`);
    log('gmail', rd.id || null);
    run(`UPDATE ledger_entries SET mailed_at=? WHERE id IN (${d.rows.map(() => '?').join(',')})`, now(), ...d.rows.map((x) => x.id));
    audit(u, ws, 'muhasebe e-postası gönder', 'finans', null, { month: d.month, kind: d.kind, to, cc, rows: d.rows.length, attachments: attachments.map((a) => a.filename), gmail_id: rd.id });
    return { ok: true, id: rd.id, from, to, attachments: attachments.length };
  }, { maxBody: 40e6 });

  // Diğer modüller (tahsilat hatırlatma) için: imza, MIME ve Gmail ile gönderme
  async function sendRaw(u, mime) {
    const g = gmailInfo(u);
    if (!g.connected) throw new HttpErr(409, 'Gmail bağlı değil: Ayarlar › Entegrasyonlar’dan bağlayın ya da .eml olarak indirin');
    if (!g.can_send) throw new HttpErr(409, 'Gmail bağlantısının e-posta gönderme izni yok: Ayarlar › Entegrasyonlar’dan Gmail’i yeniden bağlayın ya da .eml olarak indirin');
    let access; try { ({ access } = await getGmailAccessToken(u.id)); } catch (e) { throw new HttpErr(409, e.message || 'Gmail oturumu yenilenemedi'); }
    const r = await fetch(process.env.GMAIL_SEND_URL || 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', { method: 'POST', headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'message/rfc822' }, body: mime });
    const rd = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpErr(502, `Gmail gönderemedi (${r.status})${rd?.error?.message ? ' — ' + rd.error.message : ''}`);
    return rd.id || null;
  }
  return { gmailInfo, signatureOf, sigText, buildMime, sendRaw };
}
