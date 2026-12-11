// Infy Ajans Paneli — Tahsilat hatırlatma
// Vadesi geçmiş (Paraşüt) satış faturaları cari bazında listelenir; her cari için düzenlenebilir hatırlatma e-postası taslağı hazırlanır.
// Gönderim yalnızca kullanıcı taslağı görüp "Gönder"e bastığında yapılır (bağlı Gmail) ya da .eml indirilir / kullanıcı kendi gönderdiğini işaretler.
// İçerik: fatura no, tarih, vade, gecikme günü, kalan tutar (KDV dahil). Alış, marj, iç not girmez.

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
const trDate = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '');
const cur = (c) => (c === 'TRL' || !c ? 'TRY' : c);
const fmt = (n, c) => `${Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur(c) === 'TRY' ? 'TL' : cur(c)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayDiff = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);

export function registerReceivables(ctx) {
  const { R, all, one, run, now, today, need, audit, HttpErr, J, MAIL } = ctx;
  run(`CREATE TABLE IF NOT EXISTS receivable_reminders(id INTEGER PRIMARY KEY, ws INTEGER NOT NULL, contact_ext TEXT NOT NULL, invoice_ids TEXT, to_addr TEXT, cc TEXT, subject TEXT, via TEXT, gmail_id TEXT, sent_by INTEGER, sent_at TEXT)`);
  run('CREATE INDEX IF NOT EXISTS rr_ws_contact ON receivable_reminders(ws, contact_ext)');

  function overdue(ws) {
    const t = today();
    const rows = all(`SELECT pi.*, COALESCE(pi.brand_id, pc.brand_id) bid, b.name brand, pc.email contact_email, pc.name contact
      FROM parasut_invoices pi LEFT JOIN parasut_contacts pc ON pc.ws=pi.ws AND pc.external_id=pi.contact_external_id LEFT JOIN brands b ON b.id=COALESCE(pi.brand_id, pc.brand_id)
      WHERE pi.ws=? AND COALESCE(pi.cancelled,0)=0 AND COALESCE(pi.remaining,0) > 0.5 AND COALESCE(pi.due_date, pi.issue_date) < ? ORDER BY COALESCE(pi.due_date, pi.issue_date)`, ws, t);
    const by = {};
    for (const r of rows) {
      const k = r.contact_external_id || 'x' + r.external_id;
      const g = (by[k] ||= { contact_ext: k, contact: r.contact || r.contact_name || 'Bilinmeyen cari', brand: r.brand || null, brand_id: r.bid || null, emails: [], invoices: [], total: {}, max_days: 0 });
      const days = dayDiff(t, r.due_date || r.issue_date);
      g.invoices.push({ id: r.external_id, no: r.invoice_no || '—', issue_date: r.issue_date, due_date: r.due_date || r.issue_date, days, remaining: r.remaining, gross: r.gross_total, currency: cur(r.currency), description: r.description || '' });
      g.total[cur(r.currency)] = Math.round(((g.total[cur(r.currency)] || 0) + r.remaining) * 100) / 100;
      g.max_days = Math.max(g.max_days, days);
      if (r.contact_email && EMAIL.test(r.contact_email.trim())) g.emails.push(r.contact_email.trim());
      if (r.bid && !g._b) { g._b = 1; for (const c of J(one('SELECT contacts FROM brands WHERE id=?', r.bid)?.contacts, [])) if (c?.email && EMAIL.test(String(c.email).trim())) g.emails.push(String(c.email).trim()); }
    }
    const out = Object.values(by).map(({ _b, ...g }) => {
      const last = one('SELECT sent_at, via, to_addr FROM receivable_reminders WHERE ws=? AND contact_ext=? ORDER BY sent_at DESC LIMIT 1', ws, g.contact_ext);
      const count = one('SELECT COUNT(*) n FROM receivable_reminders WHERE ws=? AND contact_ext=?', ws, g.contact_ext).n;
      return { ...g, emails: [...new Set(g.emails.map((e) => e.toLowerCase()))], reminders: count, last_reminder: last || null };
    });
    return out.sort((a, b) => b.max_days - a.max_days);
  }

  function compose(g) {
    const firm = g.reminders > 0;
    const lines = g.invoices.map((v) => `• ${v.no} · ${trDate(v.issue_date)} tarihli · vade ${trDate(v.due_date)} (${v.days} gün geçti) · kalan ${fmt(v.remaining, v.currency)}`);
    const tot = Object.entries(g.total).map(([c, n]) => fmt(n, c)).join(' + ');
    const many = g.invoices.length > 1;
    const subject = `${firm ? 'Tekrar hatırlatma: ' : ''}Vadesi geçen ${many ? 'faturalar' : 'fatura'} – ${g.brand || g.contact}`;
    const intro = firm
      ? `${trDate(g.last_reminder.sent_at.slice(0, 10))} tarihinde hatırlattığımız ${many ? 'faturaların' : 'faturanın'} ödemesi hâlâ görünmüyor:`
      : `Aşağıdaki ${many ? 'faturaların' : 'faturanın'} ödeme vadesi geçmiş görünüyor:`;
    const text = `Merhaba,\n\n${intro}\n\n${lines.join('\n')}\n\nToplam kalan: ${tot} (KDV dahil)\n\n${firm ? 'Ödeme tarihini bizimle paylaşabilirseniz planlamamızı ona göre yapalım.' : 'Ödemeyi yaptıysanız bu e-postayı dikkate almayın; dekontu paylaşırsanız kayıtlarımızı güncelleriz.'} Ödemeyle ilgili bir sorun varsa bize yazmanız yeterli.\n\nİyi çalışmalar,`;
    return { subject, text };
  }
  const htmlOf = (text, sig) => `<div style="font-family:Arial,sans-serif;font-size:14px;color:#23131d">${esc(text).replace(/\n/g, '<br>')}${sig?.source === 'gmail' ? `<br><br><div class="gmail_signature">${sig.html}</div>` : sig?.source === 'gorsel' ? `<br><br><img src="cid:${sig.img.cid}" alt="İmza" style="max-width:480px;height:auto">` : ''}</div>`;
  const group = (ws, k) => { const g = overdue(ws).find((x) => x.contact_ext === String(k)); if (!g) throw new HttpErr(404, 'Bu carinin vadesi geçmiş faturası yok'); return g; };

  R('GET', '/api/receivables/overdue', ({ u, ws }) => { need(u, 'finance.r'); const rows = overdue(ws); return { rows, gmail: MAIL.gmailInfo(u) }; });
  R('POST', '/api/receivables/draft', async ({ u, ws, body }) => {
    need(u, 'finance.r'); const g = group(ws, body.contact_ext); const c = compose(g); const sig = await MAIL.signatureOf(u);
    const hist = all('SELECT sent_at, via, to_addr, subject FROM receivable_reminders WHERE ws=? AND contact_ext=? ORDER BY sent_at DESC LIMIT 5', ws, g.contact_ext);
    return { ...g, subject: c.subject, body: c.text, to: g.emails.join(', '), history: hist, gmail: MAIL.gmailInfo(u), signature: sig.source };
  });
  R('POST', '/api/receivables/send', async ({ u, ws, body }) => {
    need(u, 'finance.w'); const g = group(ws, body.contact_ext); const c = compose(g);
    const list = (v) => String(v || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    const to = list(body.to), cc = list(body.cc); const mode = ['gmail', 'eml', 'manual'].includes(body.mode) ? body.mode : 'gmail';
    if (mode !== 'manual') {
      if (!to.length) throw new HttpErr(400, 'Alıcı e-posta adresi gerekli');
      for (const e of [...to, ...cc]) if (!EMAIL.test(e)) throw new HttpErr(400, `Geçersiz e-posta adresi: ${e}`);
      if (to.length + cc.length > 10) throw new HttpErr(400, 'En çok 10 alıcı');
    }
    const subject = String(body.subject || c.subject).replace(/[\r\n]+/g, ' ').slice(0, 200);
    const text = String(body.body || c.text).slice(0, 20000);
    const log = (via, gid) => run('INSERT INTO receivable_reminders(ws,contact_ext,invoice_ids,to_addr,cc,subject,via,gmail_id,sent_by,sent_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      ws, g.contact_ext, JSON.stringify(g.invoices.map((v) => v.id)), to.join(', '), cc.join(', '), subject, via, gid, u.id, now());
    const aud = (via, extra = {}) => audit(u, ws, 'tahsilat hatırlatma', 'finans', null, { contact: g.contact, brand: g.brand, invoices: g.invoices.map((v) => v.no), to, cc, via, ...extra });
    if (mode === 'manual') { log('elle', null); aud('elle'); return { ok: true, via: 'elle' }; }
    const gi = MAIL.gmailInfo(u); const sig = await MAIL.signatureOf(u);
    const from = gi.email || one('SELECT email FROM users WHERE id=?', u.id)?.email || 'panel@infy.com.tr';
    const st = sig.source === 'gmail' ? MAIL.sigText(sig.html) : '';
    const mime = MAIL.buildMime({ from, to, cc, subject, text: st ? `${text}\n\n-- \n${st}` : text, html: htmlOf(text, sig), attachments: [], inline: sig.source === 'gorsel' ? [sig.img] : [] });
    if (mode === 'eml') { log('eml', null); aud('eml'); return { __file: mime, filename: `${subject}.eml`, type: 'message/rfc822' }; }
    const id = await MAIL.sendRaw(u, mime);
    log('gmail', id); aud('gmail', { gmail_id: id });
    return { ok: true, via: 'gmail', id, from, to };
  });
}
