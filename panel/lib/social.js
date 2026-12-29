// Infy Ajans Paneli — Sanal Yönetim › Gelen kutusu (Instagram), Müşteri bulma (Aras), LinkedIn planı (Mia)
// Instagram: Meta Messenger Platform (Instagram) yalnız kişi ÖNCE yazdıysa cevap verdirir (24 saat; insan temsilci etiketiyle 7 gün).
// İlk mesajı API ile atmak mümkün değildir; müşteri bulmada mesajı Eşref kendisi gönderir (Instagram) ya da tek tek onaylayıp Gmail'den yollar.
// Ajanlar hiçbir mesajı kendiliğinden göndermez: her gönderim Eşref'in tıklamasıyla olur.
import crypto from 'node:crypto';
import { isAdCaption } from './meta_insight.js';
import { costOf } from './agents.js';

const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const clip = (v, n) => String(v ?? '').slice(0, n);
const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '');
const H24 = 864e5, D7 = 7 * H24;
const HANDLE_RE = /^[a-z0-9._]{2,30}$/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
// Infy'nin odak sektörleri: kafe, restoran ve yakın alanlar (puanda sektör uyumu)
const SECTOR_RE = /(kafe|cafe|coffee|kahve|kahvalt|restoran|restaurant|lokanta|bistro|burger|pizza|steak|et lokantas|kebap|köfte|kofte|döner|doner|sushi|ramen|meyhane|bar\b|pub|brasserie|pastane|patisserie|bakery|fırın|firin|tatlı|tatli|dondurma|gelato|çikolata|cikolata|baklava|brunch|food|yemek|mutfak|chef|şef|sef|otel|hotel|beach|beach club|güzellik|guzellik|beauty|kuaför|kuafor|clinic|klinik|spa)/i;
const LEAD_RE = /(fiyat|ücret|ucret|kaç para|kac para|iletişim|iletisim|bilgi alabilir|dm|mail|e-?posta|teklif|iş birliği|isbirligi|iş birligi|reklam|çalışmak|calismak|ajans|kampanya|influencer|nasıl|nasil|\?)/i;
const OPT_OUT = 'Bu konuda yeniden e-posta almak istemezseniz bu iletiyi yanıtlamanız yeterli; sizi listemizden çıkarırız.';
// Influencer başvurusu otomatik cevabı (varsayılan kapalı; metin Ayarlar'dan değişir)
export const AUTO_REPLY_DEFAULT = 'Merhaba, ilgin için teşekkürler! 🙌 Influencer başvurularımızı web sitemizdeki formdan alıyoruz: https://infy.com.tr/#apply (“Influencer’lar İçin” sekmesi). Formu doldurduğunda başvurun ekibimize ulaşır, uygun bir iş birliği olduğunda seninle iletişime geçeriz.';
const INF_RE = /(influencer|içerik üretici|icerik uretici|content creator|ugc|blogger|vlogger|youtuber|tiktoker|menajer|portföy|portfoy|medya kit|media kit|ajansınızla|ajansinizla|ajansınıza|ajansiniza|sizinle çalışmak|sizinle calismak|birlikte çalışmak|birlikte calismak|başvur|basvur|takipçim|takipcim|hesabım|hesabim|kanalım|kanalim)/i;
const BRAND_RE = /(markam|markamız|markamiz|işletmem|isletmem|firmamız|firmamiz|şirketimiz|sirketimiz|restoranım|restoranımız|kafemiz|mekanımız|mekanimiz|reklam vermek|tanıtım yaptırmak|tanitim yaptirmak|influencer bul|influencer arıyoruz|influencer ariyoruz|kampanya yaptırmak|teklif almak|fiyat teklifi)/i;
export const PROSPECT_ST = ['yeni', 'hazir', 'gonderildi', 'cevap', 'olumlu', 'olumsuz', 'istemiyor', 'markaya_eklendi'];

export function registerSocial(ctx) {
  const { R, all, one, run, now, today, addDays, need, audit, HttpErr, callAI, aiProvider, METACM, AGENTX, MAIL, getGmailAccessToken, callClaudeWeb } = ctx;
  const owner = (u) => need(u, 'agents.use');
  const conn = (ws) => METACM.metaConn(ws);
  const settings = (ws) => { if (!one('SELECT 1 FROM social_settings WHERE ws=?', ws)) run('INSERT INTO social_settings(ws) VALUES(?)', ws); return one('SELECT * FROM social_settings WHERE ws=?', ws); };
  if (!all('PRAGMA table_info(social_settings)').some((c) => c.name === 'auto_reply_inf')) { run('ALTER TABLE social_settings ADD COLUMN auto_reply_inf INTEGER DEFAULT 0'); run('ALTER TABLE social_settings ADD COLUMN auto_reply_text TEXT'); run('ALTER TABLE social_settings ADD COLUMN auto_reply_since TEXT'); }
  if (!all('PRAGMA table_info(ig_threads)').some((c) => c.name === 'auto_replied_at')) run('ALTER TABLE ig_threads ADD COLUMN auto_replied_at TEXT');
  const ownerOf = (ws) => one('SELECT u.id, u.name, u.role FROM users u WHERE u.id=?', conn(ws)?.connected_by) || one("SELECT id, name, role FROM users WHERE role='owner' ORDER BY id LIMIT 1");

  // Meta hatalarını mesajlaşmaya özgü Türkçe açıklamaya çevirir
  const msgErr = (ws, e, what = 'mesajlar') => {
    if (e instanceof HttpErr) return e;
    const code = e.meta?.code, sub = e.meta?.error_subcode, msg = clip(e.message, 220);
    run('UPDATE social_settings SET last_error=? WHERE ws=?', `${code || e.status || ''} ${msg}`.trim(), ws);
    if (code === 190 || e.status === 401) return new HttpErr(401, 'Meta bağlantısının süresi dolmuş; Ayarlar › Entegrasyonlar’dan yeniden bağlan.');
    if (code === 10 && (sub === 2018278 || /outside of allowed window|allowed window/i.test(msg))) return new HttpErr(409, 'Instagram bu mesaja izin vermedi: kişinin son mesajının üzerinden izin verilen süre geçmiş. Instagram uygulamasından elle yazabilirsin.');
    if ([3, 10, 200, 230].includes(code) || e.status === 403) return new HttpErr(403, `Meta Instagram ${what} için izin vermedi. Meta uygulamasına instagram_manage_messages${what === 'yorumlar' ? ' ve instagram_manage_comments' : ''} izni eklenip incelemeden (App Review) geçmeli, Instagram’da da Ayarlar › Mesajlar › Bağlı araçlar açık olmalı.`);
    if ([4, 17, 32, 613, 80002, 80006].includes(code) || e.status === 429) return new HttpErr(429, 'Meta sorgu sınırına ulaşıldı; biraz sonra tekrar dene.');
    if (code === 100) return new HttpErr(400, 'Meta isteği reddetti: ' + msg);
    return new HttpErr(502, 'Meta hatası: ' + msg);
  };
  const G = (ws, path, opt) => METACM.metaGraph(ws, path, opt);

  // ---------- Instagram: eşitleme ----------
  const SYNCING = new Set();
  async function igSync(ws, { draft = true } = {}) {
    const c = conn(ws);
    if (!c?.page_token_enc || !c?.ig_user_id || !c?.page_id) throw new HttpErr(400, 'Meta bağlı değil ya da Instagram işletme hesabına bağlı sayfa seçilmedi (Ayarlar › Entegrasyonlar).');
    if (SYNCING.has(ws)) return { busy: true };
    SYNCING.add(ws); settings(ws);
    const out = { threads: 0, new_messages: 0, comments: 0, new_leads: 0, drafted: 0, auto_replied: 0, warnings: [] };
    try {
      let convs;
      try { convs = await G(ws, `/${encodeURIComponent(c.page_id)}/conversations`, { params: { platform: 'instagram', fields: 'id,updated_time,participants,messages.limit(15){id,message,from,to,created_time,attachments}', limit: 30 } }); }
      catch (e) { throw msgErr(ws, e); }
      const fresh = new Set();
      const me = (f) => f && (f.id === c.ig_user_id || (c.ig_username && f.username === c.ig_username));
      for (const cv of convs.data || []) {
        const parts = cv.participants?.data || [];
        const other = parts.find((p) => !me(p)) || {};
        run(`INSERT INTO ig_threads(ws,conv_id,igsid,username,name,updated_at) VALUES(?,?,?,?,?,?)
          ON CONFLICT(ws,conv_id) DO UPDATE SET igsid=COALESCE(excluded.igsid,igsid), username=COALESCE(excluded.username,username), name=COALESCE(excluded.name,name), updated_at=excluded.updated_at`,
          ws, cv.id, other.id || null, other.username || null, other.name || null, now());
        const th = one('SELECT * FROM ig_threads WHERE ws=? AND conv_id=?', ws, cv.id); out.threads++;
        const msgs = (cv.messages?.data || []).slice().sort((a, b) => String(a.created_time).localeCompare(String(b.created_time)));
        for (const m of msgs) {
          const mine = me(m.from) ? 1 : 0;
          const att = m.attachments?.data?.length ? JSON.stringify(m.attachments.data.map((a) => ({ type: a.mime_type || a.type || 'ek', url: a.image_data?.url || a.video_data?.url || a.file_url || null }))) : null;
          const r = run('INSERT OR IGNORE INTO ig_messages(ws,thread_id,mid,from_me,text,attachments,created_at) VALUES(?,?,?,?,?,?,?)', ws, th.id, m.id, mine, clip(m.message, 4000), att, m.created_time ? new Date(m.created_time).toISOString() : now());
          if (r.changes && !mine) { out.new_messages++; fresh.add(th.id); }
        }
        refreshThread(ws, th.id, fresh.has(th.id));
      }
      // Yorumlar: son paylaşımlar; iş/fiyat soran yorumlar "potansiyel" işaretlenir
      try {
        const media = await G(ws, `/${encodeURIComponent(c.ig_user_id)}/media`, { params: { fields: 'id,caption,permalink,timestamp', limit: 8 } });
        for (const md of media.data || []) {
          const cm = await G(ws, `/${encodeURIComponent(md.id)}/comments`, { params: { fields: 'id,text,username,timestamp', limit: 50 } });
          for (const k of cm.data || []) {
            if (c.ig_username && k.username === c.ig_username) continue;
            const lead = LEAD_RE.test(k.text || '') ? 1 : 0;
            const r = run('INSERT OR IGNORE INTO ig_comments(ws,comment_id,media_id,permalink,caption,username,text,created_at,lead) VALUES(?,?,?,?,?,?,?,?,?)', ws, k.id, md.id, md.permalink || null, clip(md.caption, 200), k.username || null, clip(k.text, 2000), k.timestamp ? new Date(k.timestamp).toISOString() : now(), lead);
            if (r.changes) { out.comments++; if (lead) out.new_leads++; }
          }
        }
      } catch (e) { out.warnings.push(msgErr(ws, e, 'yorumlar').message); }
      linkPeople(ws);
      run('UPDATE social_settings SET last_sync_at=?, last_ok_at=?, last_error=? WHERE ws=?', now(), now(), out.warnings[0] || null, ws);
      const st = settings(ws);
      // Influencer başvurusu: yeni konuşmaya sitedeki başvuru formunu gösteren otomatik cevap (açıksa)
      if (st.auto_reply_inf) {
        for (const id of [...fresh]) {
          if (out.auto_replied >= 10) break;
          try { if (await autoReply(ws, id, st)) { out.auto_replied = (out.auto_replied || 0) + 1; fresh.delete(id); } } catch (e) { out.warnings.push(e.message); break; }
        }
      }
      // Ece cevap taslağı (otomatik taslak açıksa, en çok 6 konuşma + 4 yorum)
      if (draft && st.auto_draft && aiProvider()) {
        const u = ownerOf(ws);
        for (const id of [...fresh].slice(0, 6)) { try { if (await draftReply(u, ws, id)) out.drafted++; } catch (e) { out.warnings.push(e.message); break; } }
        for (const k of all("SELECT * FROM ig_comments WHERE ws=? AND lead=1 AND replied_at IS NULL AND drafted_at IS NULL AND created_at >= ? ORDER BY id DESC LIMIT 4", ws, new Date(Date.now() - D7).toISOString())) {
          try { if (await draftComment(u, ws, k)) out.drafted++; } catch (e) { out.warnings.push(e.message); break; }
        }
      }
      return out;
    } finally { SYNCING.delete(ws); }
  }
  function refreshThread(ws, id, gotNew) {
    const last = one('SELECT text, from_me, created_at, attachments FROM ig_messages WHERE thread_id=? ORDER BY created_at DESC, id DESC LIMIT 1', id);
    const lastIn = one('SELECT MAX(created_at) at FROM ig_messages WHERE thread_id=? AND from_me=0', id)?.at || null;
    run(`UPDATE ig_threads SET last_at=?, last_text=?, last_from_me=?, last_in_at=?, unread=CASE WHEN ? THEN 1 ELSE unread END WHERE id=?`,
      last?.created_at || null, last ? clip(last.text || (last.attachments ? '[ek]' : ''), 300) : null, last?.from_me ?? null, lastIn, gotNew && !last?.from_me ? 1 : 0, id);
  }
  // Konuşan kişi müşteri adayı, havuzdaki influencer ya da marka mı? Aday cevap verdiyse durumu "cevap" olur.
  function linkPeople(ws) {
    for (const t of all('SELECT id, username, last_in_at FROM ig_threads WHERE ws=? AND username IS NOT NULL', ws)) {
      const p = one("SELECT id, status FROM prospects WHERE ws=? AND ig_handle=?", ws, t.username.toLowerCase());
      if (p) {
        run('UPDATE ig_threads SET prospect_id=? WHERE id=?', p.id, t.id);
        if (['hazir', 'gonderildi'].includes(p.status) && t.last_in_at) {
          run("UPDATE prospects SET status='cevap', replied_at=COALESCE(replied_at,?), updated_at=? WHERE id=?", t.last_in_at, now(), p.id);
          event(ws, p.id, 'cevap', 'Instagram’dan yazdı', null);
        }
      }
      const inf = one("SELECT influencer_id FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram' AND lower(a.handle)=?", ws, t.username.toLowerCase());
      if (inf) run('UPDATE ig_threads SET influencer_id=? WHERE id=?', inf.influencer_id, t.id);
    }
  }

  // Otomatik cevabın koşulları: kişi ilk kez ve otomatik cevap açıldıktan sonra yazdı, biz bu konuşmada hiç yazmadık, son mesaj ondan ve 24 saat içinde,
  // havuzda/aday listesinde/markalarda değil; mesaj influencer başvurusu (yapay zekâ varsa Ece sınıflar, yoksa kelime kuralı). Konuşma başına bir kez.
  const CLASS_SCHEMA = { type: 'object', additionalProperties: false, required: ['tur', 'emin', 'gerekce'], properties: {
    tur: { type: 'string', enum: ['influencer_basvurusu', 'marka_talebi', 'musteri', 'is_birligi', 'soru', 'spam', 'diger'] }, emin: { type: 'boolean' }, gerekce: { type: 'string' } } };
  function autoEligible(ws, t, st) {
    if (!t?.igsid || t.auto_replied_at || t.prospect_id || t.influencer_id) return false;
    if (one('SELECT 1 FROM ig_messages WHERE thread_id=? AND from_me=1 LIMIT 1', t.id)) return false;
    const first = one('SELECT MIN(created_at) at FROM ig_messages WHERE thread_id=? AND from_me=0', t.id)?.at;
    if (!first || !st.auto_reply_since || first < st.auto_reply_since) return false;
    if (!t.last_in_at || Date.now() - Date.parse(t.last_in_at) > H24) return false;
    if (t.username && one("SELECT 1 FROM brands WHERE ws=? AND lower(replace(name,' ',''))=?", ws, fold(t.username))) return false;
    return true;
  }
  async function autoReply(ws, threadId, st) {
    const t = one('SELECT * FROM ig_threads WHERE id=? AND ws=?', threadId, ws);
    if (!autoEligible(ws, t, st)) return false;
    const text = all('SELECT text FROM ig_messages WHERE thread_id=? AND from_me=0 ORDER BY created_at, id', t.id).map((m) => m.text || '').join('\n').slice(0, 3000);
    if (!text.trim()) return false;
    const u = ownerOf(ws);
    let isInf, how;
    if (aiProvider()) {
      const { data } = await AGENTX.aiTask(u, ws, 'ece', { title: `Mesaj türü: @${t.username || t.id}`, instruction: 'Gelen Instagram mesajı influencer başvurusu mu?', name: 'ig_class', schema: CLASS_SCHEMA, fast: true,
        instructions: 'Infy bir influencer ajansı (@infy.agency). Gelen Instagram mesajının türünü belirle. "influencer_basvurusu": yazan kişi içerik üreticisi/influencer ve ajansla ya da markalarla çalışmak, ajansa katılmak, iş almak istiyor. Bir marka/işletme influencer arıyorsa "marka_talebi". Emin değilsen emin=false.',
        input: `@${t.username || 'bilinmiyor'}${t.name ? ` (${t.name})` : ''}:\n${text}` });
      run('UPDATE ig_threads SET label=? WHERE id=?', data.tur, t.id);
      isInf = data.tur === 'influencer_basvurusu' && data.emin; how = 'ece';
    } else { isInf = INF_RE.test(text) && !BRAND_RE.test(text); how = 'kural'; }
    if (!isInf) return false;
    const msg = clip((st.auto_reply_text || AUTO_REPLY_DEFAULT).trim(), 1000);
    run('UPDATE ig_threads SET auto_replied_at=? WHERE id=?', now(), t.id); // gönderim hata verse bile ikinci kez denenmez
    await igSend(u, ws, t.id, msg, { auto: true });
    run("UPDATE ig_threads SET label='influencer_basvurusu', summary=COALESCE(summary, 'Influencer başvurusu — başvuru formu otomatik gönderildi') WHERE id=?", t.id);
    audit(u, ws, 'otomatik influencer cevabı', 'sosyal', t.id, { to: t.username, by: how });
    return true;
  }

  // ---------- Ece: Instagram cevap taslağı ----------
  const REPLY_SCHEMA = { type: 'object', additionalProperties: false, required: ['tur', 'ozet', 'cevap', 'insan_gerekli', 'gerekce'], properties: {
    tur: { type: 'string', enum: ['marka_talebi', 'influencer_basvurusu', 'musteri', 'is_birligi', 'soru', 'spam', 'diger'] }, ozet: { type: 'string' }, cevap: { type: 'string' }, insan_gerekli: { type: 'boolean' }, gerekce: { type: 'string' } } };
  const IG_RULES = `Infy’nin Instagram hesabına (@infy.agency) gelen mesaja cevap taslağı hazırlıyorsun. Cevabı Eşref onaylayıp gönderecek.
- "cevap": samimi, kısa (en çok 5 cümle, 900 karakter), Türkçe (kişi başka dilde yazdıysa o dilde). Emoji en fazla 1. Fiyat, bütçe ya da kesin tarih VERME; gerekiyorsa görüşme ya da e-posta (hello@infy.com.tr) öner. Marka ise ne istediğini netleştiren 1-2 soru sor. Influencer başvurusuysa teşekkür et, kategori/şehir/istatistik iste ve başvuru formunu (infy.com.tr) öner.
- "tur": mesajın türü; "ozet": tek cümle; "insan_gerekli": şikâyet, ödeme, hukuki konu, kriz ya da Eşref’in bilmesi gereken bir şeyse true; "gerekce": neden böyle cevapladığın (tek cümle).
- Spam/dolandırıcılık ise cevap boş olabilir.`;
  async function draftReply(u, ws, threadId) {
    const t = one('SELECT * FROM ig_threads WHERE id=? AND ws=?', threadId, ws); if (!t) throw new HttpErr(404, 'Konuşma bulunamadı');
    const msgs = all('SELECT from_me, text, attachments, created_at FROM ig_messages WHERE thread_id=? ORDER BY created_at DESC, id DESC LIMIT 15', t.id).reverse();
    if (!msgs.length || msgs.at(-1).from_me) return false; // son söz bizdeyse taslak gerekmez
    const who = [t.prospect_id ? `Müşteri adayı listesinde (durum: ${one('SELECT status FROM prospects WHERE id=?', t.prospect_id)?.status})` : '', t.influencer_id ? 'Influencer havuzunda kayıtlı' : '',
      one('SELECT 1 FROM brands WHERE ws=? AND lower(replace(name,\' \',\'\'))=?', ws, fold(t.username)) ? 'Markalarımızdan biri' : ''].filter(Boolean).join('; ');
    const input = `KİŞİ: @${t.username || 'bilinmiyor'}${t.name ? ` (${t.name})` : ''}${who ? ` — ${who}` : ''}\n\nKONUŞMA (eskiden yeniye):\n${msgs.map((m) => `${m.from_me ? 'Infy' : 'Kişi'} [${m.created_at.slice(0, 16).replace('T', ' ')}]: ${m.text || (m.attachments ? '[görsel/ek]' : '')}`).join('\n')}`;
    const { data, task_id } = await AGENTX.aiTask(u, ws, 'ece', { title: `Instagram cevabı: @${t.username || t.id}`, instruction: 'Gelen Instagram mesajına cevap taslağı', instructions: IG_RULES, input, name: 'ig_reply', schema: REPLY_SCHEMA, fast: true });
    run('UPDATE ig_threads SET label=?, summary=? WHERE id=?', data.tur, clip(data.ozet, 300), t.id);
    if (!data.cevap?.trim()) return false;
    const payload = { thread_id: t.id, username: t.username, cevap: clip(data.cevap, 1000), tur: data.tur, ozet: data.ozet, insan_gerekli: data.insan_gerekli, son_mesaj: clip(msgs.at(-1).text, 500) };
    const ex = one("SELECT id FROM agent_approvals WHERE ws=? AND kind='ig_cevap' AND status='bekliyor' AND json_extract(payload,'$.thread_id')=?", ws, t.id);
    if (ex) run('UPDATE agent_approvals SET payload=?, task_id=?, created_at=? WHERE id=?', JSON.stringify(payload), task_id, now(), ex.id);
    else AGENTX.addApproval(ws, task_id, 'ece', 'ig_cevap', `@${t.username || 'kişi'} için Instagram cevabı${data.insan_gerekli ? ' (dikkat)' : ''}`, payload);
    return true;
  }
  async function draftComment(u, ws, k) {
    const { data, task_id } = await AGENTX.aiTask(u, ws, 'ece', { title: `Yorum cevabı: @${k.username}`, instruction: 'Paylaşım yorumuna özel mesajla cevap taslağı', name: 'ig_reply', schema: REPLY_SCHEMA, fast: true,
      instructions: IG_RULES + '\nBu bir PAYLAŞIM YORUMU; cevabın kişiye Instagram’dan özel mesaj (DM) olarak gidecek. Yorumuna atıf yap.',
      input: `PAYLAŞIM: ${k.caption || ''}\nYORUM (@${k.username}, ${k.created_at.slice(0, 10)}): ${k.text}` });
    run('UPDATE ig_comments SET drafted_at=? WHERE id=?', now(), k.id);
    if (!data.cevap?.trim() || data.tur === 'spam') return false;
    AGENTX.addApproval(ws, task_id, 'ece', 'ig_yorum', `@${k.username} yorumuna özel cevap`, { comment_id: k.comment_id, row_id: k.id, username: k.username, yorum: clip(k.text, 500), permalink: k.permalink, cevap: clip(data.cevap, 1000), tur: data.tur, ozet: data.ozet });
    return true;
  }

  // ---------- Gönderme (yalnız Eşref'in tıklamasıyla) ----------
  async function igSend(u, ws, threadId, text, { auto = false } = {}) {
    const c = conn(ws); const t = one('SELECT * FROM ig_threads WHERE id=? AND ws=?', +threadId, ws); if (!t) throw new HttpErr(404, 'Konuşma bulunamadı');
    text = String(text || '').trim(); if (!text) throw new HttpErr(400, 'Mesaj boş'); if (text.length > 1000) throw new HttpErr(400, 'Instagram mesajı en çok 1000 karakter');
    if (!t.igsid) throw new HttpErr(400, 'Bu konuşmada kişi kimliği yok; Instagram’dan elle cevap ver.');
    if (!t.last_in_at) throw new HttpErr(409, 'Bu kişi sana hiç yazmamış: Instagram ilk mesajı panelden göndermeye izin vermiyor.');
    const age = Date.now() - Date.parse(t.last_in_at);
    if (age > D7) throw new HttpErr(409, 'Kişinin son mesajının üzerinden 7 günden fazla geçti; Instagram panelden cevaba izin vermiyor. Instagram uygulamasından yazabilirsin.');
    const body = { recipient: { id: t.igsid }, message: { text }, ...(age <= H24 ? { messaging_type: 'RESPONSE' } : { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' }) };
    let r; try { r = await G(ws, `/${encodeURIComponent(c.page_id)}/messages`, { method: 'POST', body }); } catch (e) { throw msgErr(ws, e); }
    run('INSERT OR IGNORE INTO ig_messages(ws,thread_id,mid,from_me,text,created_at,sent_by) VALUES(?,?,?,?,?,?,?)', ws, t.id, r.message_id || 'out-' + crypto.randomUUID(), 1, text, now(), u.id);
    run('UPDATE ig_threads SET unread=0 WHERE id=?', t.id); refreshThread(ws, t.id, false);
    run("UPDATE agent_approvals SET status='reddedildi', reason=?, decided_by=?, decided_at=? WHERE ws=? AND kind='ig_cevap' AND status='bekliyor' AND json_extract(payload,'$.thread_id')=?", auto ? 'Otomatik başvuru cevabı gönderildi' : 'Elle cevaplandı', u.id, now(), ws, t.id);
    if (!auto) audit(u, ws, 'instagram mesajı gönder', 'sosyal', t.id, { to: t.username, chars: text.length, tag: age > H24 ? 'HUMAN_AGENT' : null });
    return { ok: true, mid: r.message_id || null, tagged: age > H24 };
  }
  async function igCommentReply(u, ws, rowId, text) {
    const c = conn(ws); const k = one('SELECT * FROM ig_comments WHERE id=? AND ws=?', +rowId, ws); if (!k) throw new HttpErr(404, 'Yorum bulunamadı');
    text = String(text || '').trim(); if (!text) throw new HttpErr(400, 'Mesaj boş'); if (text.length > 1000) throw new HttpErr(400, 'Instagram mesajı en çok 1000 karakter');
    if (k.replied_at) throw new HttpErr(409, 'Bu yoruma zaten özel cevap gönderildi (Instagram yorum başına bir özel cevaba izin verir).');
    if (Date.now() - Date.parse(k.created_at) > D7) throw new HttpErr(409, 'Yorumun üzerinden 7 gün geçti; Instagram özel cevaba izin vermiyor.');
    try { await G(ws, `/${encodeURIComponent(c.page_id)}/messages`, { method: 'POST', body: { recipient: { comment_id: k.comment_id }, message: { text } } }); } catch (e) { throw msgErr(ws, e); }
    run('UPDATE ig_comments SET replied_at=?, reply_text=? WHERE id=?', now(), text, k.id);
    audit(u, ws, 'instagram yorumuna özel cevap', 'sosyal', k.id, { to: k.username, chars: text.length });
    return { ok: true };
  }
  AGENTX.registerApprovalKind('ig_cevap', { approve: async (u, ws, x, pl, body) => igSend(u, ws, pl.thread_id, body.text ?? pl.cevap) });
  AGENTX.registerApprovalKind('ig_yorum', { approve: async (u, ws, x, pl, body) => igCommentReply(u, ws, pl.row_id, body.text ?? pl.cevap) });

  // ---------- Gelen kutusu uçları ----------
  const winOf = (t) => { if (!t.last_in_at) return null; const left = Date.parse(t.last_in_at) + H24 - Date.now(); const left7 = Date.parse(t.last_in_at) + D7 - Date.now(); return { std_left_min: Math.max(0, Math.round(left / 6e4)), tag_left_h: Math.max(0, Math.round(left7 / 36e5)) }; };
  R('GET', '/api/social/inbox', ({ u, ws }) => {
    owner(u);
    const c = conn(ws); const st = settings(ws); const granted = (c?.granted || '').split(',');
    const threads = all('SELECT * FROM ig_threads WHERE ws=? ORDER BY last_at DESC LIMIT 60', ws).map((t) => ({ ...t, window: winOf(t),
      pending: one("SELECT id FROM agent_approvals WHERE ws=? AND kind='ig_cevap' AND status='bekliyor' AND json_extract(payload,'$.thread_id')=?", ws, t.id)?.id || null }));
    return { connected: !!(c?.page_token_enc && c?.ig_user_id), ig_username: c?.ig_username || null, missing: ['instagram_manage_messages', 'instagram_manage_comments'].filter((p) => !granted.includes(p)),
      settings: { auto_draft: !!st.auto_draft, last_sync_at: st.last_sync_at, last_error: st.last_error, auto_reply_inf: !!st.auto_reply_inf, auto_reply_text: st.auto_reply_text || AUTO_REPLY_DEFAULT, auto_reply_since: st.auto_reply_since, auto_replied: one('SELECT COUNT(*) n FROM ig_threads WHERE ws=? AND auto_replied_at IS NOT NULL', ws).n }, webhook: !!(process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim(), ai: !!aiProvider(),
      threads, comments: all('SELECT * FROM ig_comments WHERE ws=? ORDER BY lead DESC, created_at DESC LIMIT 40', ws).map((k) => ({ ...k, can_reply: !k.replied_at && Date.now() - Date.parse(k.created_at) <= D7,
        ...(() => { const a = one("SELECT id, payload FROM agent_approvals WHERE ws=? AND kind='ig_yorum' AND status='bekliyor' AND json_extract(payload,'$.row_id')=?", ws, k.id); return { pending: a?.id || null, pending_text: a ? J(a.payload, {}).cevap : null }; })() })),
      unread: one('SELECT COUNT(*) n FROM ig_threads WHERE ws=? AND unread=1', ws).n };
  });
  R('GET', '/api/social/inbox/:id', ({ u, ws, p }) => {
    owner(u);
    const t = one('SELECT * FROM ig_threads WHERE id=? AND ws=?', +p.id, ws); if (!t) throw new HttpErr(404, 'Konuşma bulunamadı');
    run('UPDATE ig_threads SET unread=0 WHERE id=?', t.id);
    return { thread: { ...t, window: winOf(t) }, messages: all('SELECT id, from_me, text, attachments, created_at, sent_by FROM ig_messages WHERE thread_id=? ORDER BY created_at, id', t.id).map((m) => ({ ...m, attachments: J(m.attachments, null) })),
      pending: (() => { const a = one("SELECT * FROM agent_approvals WHERE ws=? AND kind='ig_cevap' AND status='bekliyor' AND json_extract(payload,'$.thread_id')=?", ws, t.id); return a ? { ...a, payload: J(a.payload, {}) } : null; })(),
      prospect: t.prospect_id ? one('SELECT id, name, status FROM prospects WHERE id=?', t.prospect_id) : null };
  });
  const SYNC_RL = new Map(); const SYNC_GAP = +process.env.IG_SYNC_GAP_MS || 15_000;
  R('POST', '/api/social/inbox/sync', async ({ u, ws }) => {
    owner(u);
    const last = SYNC_RL.get(ws) || 0; if (Date.now() - last < SYNC_GAP) throw new HttpErr(429, 'Biraz önce eşitlendi; birkaç saniye sonra tekrar dene.');
    SYNC_RL.set(ws, Date.now());
    return igSync(ws);
  });
  R('POST', '/api/social/inbox/:id/send', async ({ u, ws, p, body }) => { owner(u); return igSend(u, ws, p.id, body.text); });
  R('POST', '/api/social/inbox/:id/draft', async ({ u, ws, p }) => { owner(u); const ok = await draftReply(u, ws, +p.id); if (!ok) throw new HttpErr(400, 'Son mesaj senden; cevap taslağına gerek yok.'); return { ok: true }; });
  R('POST', '/api/social/comments/:id/reply', async ({ u, ws, p, body }) => { owner(u); return igCommentReply(u, ws, p.id, body.text); });
  R('PUT', '/api/social/settings', ({ u, ws, body }) => {
    owner(u); const st = settings(ws);
    if (body.auto_draft != null) run('UPDATE social_settings SET auto_draft=? WHERE ws=?', body.auto_draft ? 1 : 0, ws);
    if (body.auto_reply_text != null) {
      const t = String(body.auto_reply_text).trim();
      if (t.length < 10) throw new HttpErr(400, 'Otomatik cevap metni çok kısa'); if (t.length > 1000) throw new HttpErr(400, 'Instagram mesajı en çok 1000 karakter');
      run('UPDATE social_settings SET auto_reply_text=? WHERE ws=?', t, ws);
    }
    if (body.auto_reply_inf != null) {
      const on = body.auto_reply_inf ? 1 : 0;
      // Açılış anı: yalnız bundan SONRA ilk kez yazan kişilere gider (eski konuşmalara gitmez)
      run('UPDATE social_settings SET auto_reply_inf=?, auto_reply_since=? WHERE ws=?', on, on ? (st.auto_reply_inf ? st.auto_reply_since : now()) : st.auto_reply_since, ws);
      if (on !== (st.auto_reply_inf ? 1 : 0)) audit(u, ws, on ? 'otomatik influencer cevabını aç' : 'otomatik influencer cevabını kapat', 'sosyal', null, {});
    }
    return { ok: true };
  });

  // Meta webhook: doğrulama (GET) ve bildirim (POST, X-Hub-Signature-256 ile imzalı) → ilgili çalışma alanını eşitle
  R('GET', '/api/integrations/meta/webhook', ({ query, res }) => {
    const tok = (process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
    if (!tok || query['hub.mode'] !== 'subscribe' || query['hub.verify_token'] !== tok) throw new HttpErr(403, 'Doğrulama başarısız');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(String(query['hub.challenge'] || '')); return null;
  }, { pub: true });
  const WH_T = new Map();
  R('POST', '/api/integrations/meta/webhook', ({ req, rawBody }) => {
    const secret = METACM.metaAppSecret?.(); const sig = String(req.headers['x-hub-signature-256'] || '');
    if (!secret || !sig.startsWith('sha256=')) throw new HttpErr(403, 'İmza yok');
    const exp = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) throw new HttpErr(403, 'İmza geçersiz');
    let b; try { b = JSON.parse(rawBody.toString('utf8')); } catch { throw new HttpErr(400, 'Bozuk gövde'); }
    for (const e of b.entry || []) {
      const ws = one('SELECT ws FROM meta_connections WHERE ig_user_id=? OR page_id=?', String(e.id), String(e.id))?.ws; if (!ws) continue;
      clearTimeout(WH_T.get(ws)); WH_T.set(ws, setTimeout(() => igSync(ws).catch(() => {}), 4000));
    }
    return { ok: true };
  }, { pub: true, rawBody: true });
  // Webhook kurulmasa da: izin varsa birkaç dakikada bir eşitle
  const POLL = Number(process.env.IG_POLL_MS ?? 180_000);
  if (POLL > 0) setInterval(() => {
    for (const c of all("SELECT ws, granted FROM meta_connections WHERE page_token_enc IS NOT NULL AND ig_user_id IS NOT NULL")) {
      if (!(c.granted || '').split(',').includes('instagram_manage_messages')) continue;
      igSync(c.ws).catch(() => {});
    }
  }, POLL).unref();

  // ---------- Müşteri bulma (Aras) ----------
  const event = (ws, pid, kind, detail, by) => run('INSERT INTO prospect_events(ws,prospect_id,kind,detail,by_user,at) VALUES(?,?,?,?,?,?)', ws, pid, kind, clip(detail, 500), by, now());
  const normHandle = (s) => { let h = String(s || '').trim(); const m = /instagram\.com\/([A-Za-z0-9._]+)/i.exec(h); if (m) h = m[1]; h = h.replace(/^@/, '').replace(/\/+$/, '').toLowerCase(); return HANDLE_RE.test(h) && !['p', 'reel', 'reels', 'explore', 'stories'].includes(h) ? h : null; };
  function excluded(ws) {
    const ex = new Set();
    for (const a of all("SELECT lower(a.handle) h FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram'", ws)) ex.add(a.h);
    const c = conn(ws); if (c?.ig_username) ex.add(c.ig_username.toLowerCase());
    return ex;
  }
  const brandFolds = (ws) => new Set(all('SELECT name FROM brands WHERE ws=?', ws).map((b) => fold(b.name)).filter((x) => x.length >= 3));
  function scoreOf(p) {
    let s = 30; const n = [];
    const text = `${p.name || ''} ${p.bio || ''} ${p.sector || ''}`;
    if (SECTOR_RE.test(text)) { s += 25; n.push('Infy’nin sektörü (yeme-içme/yakın alan)'); }
    if (p.followers != null) { if (p.followers >= 2000 && p.followers <= 300000) { s += 12; n.push('takipçi aralığı uygun'); } else if (p.followers < 500) { s -= 8; n.push('çok küçük hesap'); } }
    if (p.posts_30d != null) { if (p.posts_30d >= 4) { s += 10; n.push('aktif hesap'); } else if (p.posts_30d === 0) { s -= 10; n.push('30 gündür paylaşım yok'); } }
    if (p.collab_posts > 0) { s += Math.min(25, 10 + p.collab_posts * 5); n.push(`influencer iş birliği yapıyor (${p.collab_posts})`); }
    if (p.email || p.website) { s += 6; n.push('iletişim bilgisi var'); }
    return { score: Math.max(0, Math.min(100, s)), notes: n };
  }
  function saveScore(id) { const p = one('SELECT * FROM prospects WHERE id=?', id); const { score, notes } = scoreOf(p); run('UPDATE prospects SET score=?, score_notes=?, updated_at=? WHERE id=?', score, notes.join(' · '), now(), id); }
  function addProspect(ws, u, { handle, name, website, email, city, sector, source, note, collab = 0 }) {
    const h = handle ? normHandle(handle) : null;
    if (!h && !name) return null;
    if (h && excluded(ws).has(h)) return null;
    if (brandFolds(ws).has(fold(name || h)) || (h && brandFolds(ws).has(fold(h)))) return null;
    if (h && one('SELECT 1 FROM prospects WHERE ws=? AND ig_handle=?', ws, h)) { if (collab) run('UPDATE prospects SET collab_posts=MAX(COALESCE(collab_posts,0),?) WHERE ws=? AND ig_handle=?', collab, ws, h); return null; }
    if (!h && one('SELECT 1 FROM prospects WHERE ws=? AND ig_handle IS NULL AND lower(name)=lower(?)', ws, name)) return null;
    const id = run('INSERT INTO prospects(ws,name,ig_handle,website,email,city,sector,source,source_note,collab_posts,status,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ws, clip(name || h, 120), h, clip(website, 300) || null, EMAIL_RE.test(email || '') ? email.match(EMAIL_RE)[0] : null, clip(city, 60) || null, clip(sector, 80) || null, source, clip(note, 300) || null, collab || 0, 'yeni', u?.id || null, now(), now()).lastInsertRowid;
    saveScore(id); return id;
  }
  // Panel içinden aday: havuzdaki influencerların iş birliği yaptığı markalar + izlenen marka profilleri ve bahsettikleri
  function discoverFromPanel(ws, u, source) {
    const counts = new Map(); const add = (h, by) => { h = normHandle(h); if (!h) return; const e = counts.get(h) || { n: 0, by: new Set() }; e.n++; if (by) e.by.add(by); counts.set(h, e); };
    if (source === 'havuz') {
      for (const a of all("SELECT a.handle, a.meta_data FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=? AND a.platform='instagram' AND a.meta_data IS NOT NULL", ws)) {
        const md = J(a.meta_data, {});
        for (const p of md.partners || []) add(p, a.handle);
        for (const m of [...(md.media || []), ...(md.branded || []), ...(md.partnership_ads || [])]) {
          if (m.brand) add(m.brand, a.handle);
          if ((m.ad || isAdCaption(m.caption)) && m.caption) for (const x of String(m.caption).matchAll(/@([A-Za-z0-9._]{2,30})/g)) add(x[1], a.handle);
        }
      }
    } else {
      for (const w of all('SELECT handle, kind, name, meta_data FROM watch_profiles WHERE ws=?', ws)) {
        if (w.kind === 'marka') add(w.handle, null);
        const md = J(w.meta_data, {});
        for (const m of md.media || []) for (const x of String(m.caption || '').matchAll(/@([A-Za-z0-9._]{2,30})/g)) add(x[1], '@' + w.handle);
      }
    }
    let added = 0;
    for (const [h, e] of [...counts].sort((a, b) => b[1].n - a[1].n).slice(0, 60)) {
      const by = [...e.by].slice(0, 4).map((x) => (x.startsWith('@') ? x : '@' + x));
      const id = addProspect(ws, u, { handle: h, source, note: source === 'havuz' ? `${e.by.size || e.n} influencer ile iş birliği: ${by.join(', ')}` : by.length ? `${by.join(', ')} paylaşımında geçiyor` : 'İzlenen marka profili', collab: source === 'havuz' ? e.by.size || e.n : 0 });
      if (id) added++;
      if (added >= 40) break;
    }
    return added;
  }
  async function enrich(ws, id) {
    const p = one('SELECT * FROM prospects WHERE id=? AND ws=?', id, ws); if (!p?.ig_handle) return { skipped: true };
    try {
      const d = await METACM.metaBusinessDiscovery(ws, p.ig_handle, 'username,name,biography,website,followers_count,media_count,media.limit(25){timestamp,caption}');
      if (!d) throw new HttpErr(422, 'veri yok');
      const media = d.media?.data || []; const t30 = Date.now() - 30 * H24;
      const collab = media.filter((m) => isAdCaption(m.caption) || /(#?i[sş]\s?birli[gğ]i|\bx\s@|×\s@|@\S+\s+ile\b)/i.test(m.caption || '')).length;
      const email = EMAIL_RE.exec(d.biography || '')?.[0] || null;
      run(`UPDATE prospects SET name=CASE WHEN name=ig_handle OR name IS NULL THEN COALESCE(?,name) ELSE name END, bio=?, website=COALESCE(website,?), email=COALESCE(email,?), followers=?, posts_30d=?, collab_posts=MAX(COALESCE(collab_posts,0),?),
        data=?, enrich_error=NULL, enriched_at=?, updated_at=? WHERE id=?`, clip(d.name, 120) || null, clip(d.biography, 500), clip(d.website, 300) || null, email, d.followers_count ?? null,
        media.filter((m) => Date.parse(m.timestamp) >= t30).length, collab, JSON.stringify({ media_count: d.media_count, recent: media.slice(0, 6).map((m) => ({ date: m.timestamp, caption: clip(m.caption, 200) })) }), now(), now(), id);
      saveScore(id); return { ok: true };
    } catch (e) { run('UPDATE prospects SET enrich_error=?, enriched_at=? WHERE id=?', clip(e.message, 200), now(), id); return { error: e.message }; }
  }
  async function enrichMany(ws, ids) { const q = [...ids]; let n = 0; await Promise.all([0, 1].map(async () => { while (q.length) { const r = await enrich(ws, q.shift()); if (r.ok) n++; } })); return n; }
  const pOut = (p) => ({ ...p, data: J(p.data, null), events: all('SELECT kind, detail, at FROM prospect_events WHERE prospect_id=? ORDER BY id DESC LIMIT 6', p.id), follow_due: p.status === 'gonderildi' && p.sent_at && Date.now() - Date.parse(p.sent_at) > 5 * H24 });
  const sentToday = (ws) => one("SELECT COUNT(*) n FROM prospect_events WHERE ws=? AND kind='mail_gonderildi' AND at >= ?", ws, today() + 'T00:00:00').n;
  const MAIL_CAP = () => Number(process.env.PROSPECT_DAILY_MAIL || 30);

  R('GET', '/api/social/prospects', ({ u, ws, query }) => {
    owner(u);
    const st = PROSPECT_ST.includes(query.status) ? query.status : null;
    const rows = all(`SELECT * FROM prospects WHERE ws=? ${st ? 'AND status=?' : "AND status NOT IN ('istemiyor','markaya_eklendi','olumsuz')"} ORDER BY CASE status WHEN 'cevap' THEN 0 WHEN 'hazir' THEN 1 WHEN 'gonderildi' THEN 2 ELSE 3 END, score DESC, id DESC LIMIT 200`, ...(st ? [ws, st] : [ws])).map(pOut);
    const counts = Object.fromEntries(all('SELECT status, COUNT(*) n FROM prospects WHERE ws=? GROUP BY status', ws).map((r) => [r.status, r.n]));
    let gmail = null; try { gmail = MAIL?.gmailInfo(u) || null; } catch { gmail = null; }
    return { rows, counts, gmail, mail_today: sentToday(ws), mail_cap: MAIL_CAP(), ai: !!aiProvider(), web: aiProvider() === 'anthropic', meta: !!METACM.metaCreatorsReady?.(ws) };
  });
  R('POST', '/api/social/prospects/discover', async ({ u, ws, body }) => {
    owner(u);
    const source = body.source === 'izleme' ? 'izleme' : 'havuz';
    const before = one('SELECT MAX(id) m FROM prospects WHERE ws=?', ws).m || 0;
    const added = discoverFromPanel(ws, u, source);
    const ids = all('SELECT id FROM prospects WHERE ws=? AND id>? ORDER BY collab_posts DESC, id LIMIT 15', ws, before).map((r) => r.id);
    const enriched = METACM.metaCreatorsReady?.(ws) ? await enrichMany(ws, ids) : 0;
    audit(u, ws, 'müşteri adayı bul', 'sosyal', null, { source, added });
    return { added, enriched };
  });
  R('POST', '/api/social/prospects', async ({ u, ws, body }) => {
    owner(u);
    const lines = String(body.items || '').split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 50);
    if (!lines.length) throw new HttpErr(400, 'En az bir kullanıcı adı, Instagram bağlantısı ya da marka adı yaz');
    const ids = [];
    for (const l of lines) {
      const first = l.split(/[\s,;]+/)[0];
      const h = /^@|instagram\.com\//i.test(first) || (!/\s/.test(l) && !EMAIL_RE.test(l) && !/^https?:/i.test(l)) ? normHandle(first) : null; // kullanıcı adı yalnız @ad, Instagram bağlantısı ya da tek kelimeyse
      const web = /(https?:\/\/(?!(www\.)?instagram\.com)[^\s,;]+)/i.exec(l)?.[1] || null;
      const id = h ? addProspect(ws, u, { handle: h, website: web, email: EMAIL_RE.exec(l)?.[0], source: 'elle' }) : addProspect(ws, u, { name: clip(l.replace(/https?:\/\/\S+/g, '').replace(EMAIL_RE, '').trim(), 120), website: web, email: EMAIL_RE.exec(l)?.[0], source: 'elle' });
      if (id) ids.push(id);
    }
    const enriched = METACM.metaCreatorsReady?.(ws) ? await enrichMany(ws, ids.slice(0, 15)) : 0;
    return { added: ids.length, skipped: lines.length - ids.length, enriched };
  });
  // Web'de ara: Aras, Claude web aramasıyla aday marka bulur (yalnız Claude sağlayıcısında)
  const WEB_SCHEMA = { type: 'object', additionalProperties: false, required: ['adaylar'], properties: { adaylar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ad', 'instagram', 'web', 'eposta', 'sehir', 'sektor', 'neden', 'kaynak'],
    properties: { ad: { type: 'string' }, instagram: { type: 'string' }, web: { type: 'string' }, eposta: { type: 'string' }, sehir: { type: 'string' }, sektor: { type: 'string' }, neden: { type: 'string' }, kaynak: { type: 'string' } } } } } };
  R('POST', '/api/social/prospects/web', async ({ u, ws, body }) => {
    owner(u);
    const q = clip(String(body.query || '').trim(), 400); if (!q) throw new HttpErr(400, 'Ne arayalım? Örn. “İstanbul’da son 3 ayda açılan specialty kahve dükkânları”');
    const count = Math.max(3, Math.min(20, +body.count || 10));
    const tid = run('INSERT INTO agent_tasks(ws,agent,kind,title,instruction,status,created_by,created_at,started_at) VALUES(?,?,?,?,?,?,?,?,?)', ws, 'aras', 'otomatik', 'Web’de müşteri adayı: ' + clip(q, 120), q, 'calisiyor', u.id, now(), now()).lastInsertRowid;
    try {
      const known = all('SELECT name FROM brands WHERE ws=? ORDER BY id DESC LIMIT 150', ws).map((b) => b.name).join(', ');
      const r = await callClaudeWeb(`Sen Infy Ajans’ın Pazarlama Direktörü Aras’sın. Infy İstanbul’da kafe/restoran ağırlıklı influencer pazarlama ajansı. Web’de araştırarak influencer pazarlamasına ihtiyaç duyabilecek GERÇEK işletmeleri bul. Yalnız bulduğun kaynaklarda geçen işletmeleri yaz; uydurma. Her biri için ad, Instagram kullanıcı adı (biliyorsan), web sitesi, herkese açık iş e-postası (varsa), şehir, sektör, neden uygun olduğu ve kaynak bağlantısını ver. Kişisel bilgi (bireylerin kişisel telefon/e-postası) toplama; yalnız işletmenin kurumsal iletişim bilgisi.`,
        `ARAMA: ${q}\nEN ÇOK ${count} işletme.\nZaten müşterimiz olanlar (bunları atla): ${known}`, { maxUses: 5 });
      if (!r) throw new HttpErr(400, 'Web araması yalnız Claude bağlantısıyla çalışır (Ayarlar › Entegrasyonlar › Infy Asistan).');
      const s = await callAI('Aşağıdaki araştırma notlarındaki işletmeleri listeye çevir. Bilinmeyen alanı boş bırak; instagram yalnız kullanıcı adı (@ olmadan). Notta olmayan bilgi ekleme.', clip(r.data, 30000), 'prospects_web', WEB_SCHEMA, { fast: true });
      const tin = (r.usage?.input_tokens || 0) + (s.usage?.input_tokens || 0), tout = (r.usage?.output_tokens || 0) + (s.usage?.output_tokens || 0);
      const cost = (costOf(r.model, r.usage?.input_tokens, r.usage?.output_tokens) || 0) + (costOf(s.model, s.usage?.input_tokens, s.usage?.output_tokens) || 0);
      const ids = [];
      for (const a of (s.data.adaylar || []).slice(0, count)) {
        const id = addProspect(ws, u, { handle: a.instagram, name: a.ad, website: a.web, email: a.eposta, city: a.sehir, sector: a.sektor, source: 'web', note: clip(`${a.neden}${a.kaynak ? ' · ' + a.kaynak : ''}`, 300) });
        if (id) { ids.push(id); run('UPDATE prospects SET reason=? WHERE id=?', clip(a.neden, 400), id); }
      }
      run("UPDATE agent_tasks SET status='tamam', output=?, tokens_in=?, tokens_out=?, cost_usd=?, engine='claude', model=?, finished_at=? WHERE id=?", JSON.stringify({ ozet: `${ids.length} yeni aday eklendi`, yanit: clip(r.data, 6000) }), tin, tout, cost + 0.01 * 5, r.model, now(), tid);
      const enriched = METACM.metaCreatorsReady?.(ws) ? await enrichMany(ws, ids.slice(0, 12)) : 0;
      audit(u, ws, 'web’de müşteri adayı ara', 'sosyal', null, { query: q, added: ids.length });
      return { added: ids.length, found: (s.data.adaylar || []).length, enriched };
    } catch (e) { run("UPDATE agent_tasks SET status='hata', error=?, finished_at=? WHERE id=?", clip(e.message, 400), now(), tid); throw e; }
  });
  R('POST', '/api/social/prospects/:id/enrich', async ({ u, ws, p }) => { owner(u); const r = await enrich(ws, +p.id); if (r.error) throw new HttpErr(422, r.error); return r; });

  // Aras: kişiye özel ilk mesaj (DM + e-posta) ve takip mesajı
  const MSG_SCHEMA = { type: 'object', additionalProperties: false, required: ['dm', 'mail_konu', 'mail_metin', 'neden', 'fikir'], properties: { dm: { type: 'string' }, mail_konu: { type: 'string' }, mail_metin: { type: 'string' }, neden: { type: 'string' }, fikir: { type: 'string' } } };
  function infyRefs(ws) {
    return all(`SELECT b.name marka, (SELECT SUM(views) FROM report_posts p WHERE p.report_id=r.id) izlenme, (SELECT COUNT(*) FROM report_posts p WHERE p.report_id=r.id) video
      FROM reports r JOIN brands b ON b.id=r.brand_id WHERE r.ws=? AND r.status='gonderildi' ORDER BY izlenme DESC LIMIT 5`, ws).filter((x) => x.izlenme > 0);
  }
  async function writeMessage(u, ws, id, followUp = false) {
    const p = one('SELECT * FROM prospects WHERE id=? AND ws=?', +id, ws); if (!p) throw new HttpErr(404, 'Aday bulunamadı');
    if (p.status === 'istemiyor') throw new HttpErr(409, 'Bu aday iletişim istemiyor olarak işaretli.');
    const d = J(p.data, {});
    const instr = `${followUp ? 'Daha önce ilk mesajı gönderdiğin ve cevap vermeyen markaya kısa, nazik bir TAKİP mesajı yaz (baskı yok, yeni bir küçük fikir ya da soru ekle).' : 'Bu markaya kişiye özel İLK mesajı yaz.'}
- "dm": Instagram özel mesajı; en çok 450 karakter, 3-4 kısa cümle; markanın biyografisinden ya da son paylaşımından somut bir ayrıntıya değin; Infy’i bir cümlede tanıt; tek yumuşak çağrı (ör. "kısa bir görüşme ayarlayalım mı?"). Hashtag yok, emoji en fazla 1, "Merhaba" ile başla.
- "mail_konu": 60 karakteri geçmeyen, kişiye özel konu. "mail_metin": 120-180 kelime; selam, neden onlar, 1 proje fikri, varsa TEK referans (yalnız verilen listeden; rakamı aynen kullan), görüşme çağrısı, "İyi çalışmalar, Eşref / Infy". Fiyat yazma.
- "neden": bu marka neden uygun (tek cümle, Eşref için). "fikir": markaya özel kampanya fikri (tek cümle).
- Bilmediğin bir şeyi (ödül, şube sayısı, rakam) uydurma.`;
    const input = `MARKA: ${p.name} ${p.ig_handle ? '(@' + p.ig_handle + ')' : ''}\nSektör/şehir: ${p.sector || '-'} / ${p.city || '-'}\nBiyografi: ${p.bio || '-'}\nWeb: ${p.website || '-'}\nTakipçi: ${p.followers ?? '-'}; son 30 günde paylaşım: ${p.posts_30d ?? '-'}; iş birliği içeriği: ${p.collab_posts || 0}
Nereden bulundu: ${p.source_note || p.source}\nSon paylaşımları: ${(d.recent || []).map((m) => `[${String(m.date || '').slice(0, 10)}] ${m.caption}`).join(' | ') || '-'}
${followUp ? `İLK MESAJ (${p.sent_at?.slice(0, 10)}): ${p.channel === 'mail' ? p.mail_body : p.dm_text}` : ''}
INFY REFERANSLARI (yalnız bunlar): ${JSON.stringify(infyRefs(ws))}`;
    const { data } = await AGENTX.aiTask(u, ws, 'aras', { title: `${followUp ? 'Takip mesajı' : 'İlk mesaj'}: ${p.name}`, instruction: instr.split('\n')[0], instructions: instr, input, name: 'prospect_msg', schema: MSG_SCHEMA });
    let body = clip(data.mail_metin, 3000); if (!body.includes('listemizden çıkarırız')) body += '\n\n' + OPT_OUT;
    run(`UPDATE prospects SET dm_text=?, mail_subject=?, mail_body=?, reason=COALESCE(?,reason), idea=?, status=CASE WHEN status IN ('yeni') THEN 'hazir' ELSE status END, updated_at=? WHERE id=?`,
      clip(data.dm, 1000), clip(data.mail_konu, 150), body, clip(data.neden, 400) || null, clip(data.fikir, 400), now(), p.id);
    event(ws, p.id, followUp ? 'takip_hazir' : 'mesaj_hazir', clip(data.neden, 200), u.id);
    return pOut(one('SELECT * FROM prospects WHERE id=?', p.id));
  }
  R('POST', '/api/social/prospects/:id/message', async ({ u, ws, p, body }) => { owner(u); return writeMessage(u, ws, p.id, !!body.follow_up); });
  R('POST', '/api/social/prospects/messages', async ({ u, ws, body }) => {
    owner(u); const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter(Boolean).slice(0, 8);
    if (!ids.length) throw new HttpErr(400, 'Aday seç (en çok 8)');
    let ok = 0; const errors = [];
    for (const id of ids) { try { await writeMessage(u, ws, id); ok++; } catch (e) { errors.push(e.message); if ([402, 503].includes(e.code)) break; } }
    return { ok, errors };
  });
  R('PUT', '/api/social/prospects/:id', ({ u, ws, p, body }) => {
    owner(u); const x = one('SELECT * FROM prospects WHERE id=? AND ws=?', +p.id, ws); if (!x) throw new HttpErr(404, 'Aday bulunamadı');
    const f = {}; for (const k of ['name', 'website', 'city', 'sector', 'dm_text', 'mail_subject', 'mail_body', 'notes']) if (body[k] !== undefined) f[k] = clip(body[k], k.includes('body') || k === 'dm_text' || k === 'notes' ? 4000 : 300);
    if (body.email !== undefined) { if (body.email && !EMAIL_RE.test(body.email)) throw new HttpErr(400, 'Geçersiz e-posta'); f.email = body.email ? body.email.match(EMAIL_RE)[0] : null; }
    if (body.status !== undefined) { if (!PROSPECT_ST.includes(body.status)) throw new HttpErr(400, 'Geçersiz durum'); f.status = body.status; event(ws, x.id, 'durum', body.status, u.id); }
    const ks = Object.keys(f); if (ks.length) run(`UPDATE prospects SET ${ks.map((k) => k + '=?').join(', ')}, updated_at=? WHERE id=?`, ...ks.map((k) => f[k]), now(), x.id);
    saveScore(x.id); return pOut(one('SELECT * FROM prospects WHERE id=?', x.id));
  });
  R('DELETE', '/api/social/prospects/:id', ({ u, ws, p }) => { owner(u); run('DELETE FROM prospect_events WHERE prospect_id=? AND ws=?', +p.id, ws); run('DELETE FROM prospects WHERE id=? AND ws=?', +p.id, ws); return { ok: true }; });
  // Instagram'dan Eşref kendisi gönderdi → işaretle
  R('POST', '/api/social/prospects/:id/sent', ({ u, ws, p, body }) => {
    owner(u); const x = one('SELECT * FROM prospects WHERE id=? AND ws=?', +p.id, ws); if (!x) throw new HttpErr(404, 'Aday bulunamadı');
    run("UPDATE prospects SET status='gonderildi', channel=?, sent_at=?, updated_at=? WHERE id=?", body.channel === 'diger' ? 'diger' : 'instagram', now(), now(), x.id);
    event(ws, x.id, 'ig_gonderildi', body.follow_up ? 'Takip mesajı (Instagram)' : 'İlk mesaj (Instagram)', u.id);
    audit(u, ws, 'müşteri adayına mesaj (elle)', 'sosyal', x.id, { handle: x.ig_handle });
    return { ok: true };
  });
  // Gmail ile gönder: tek tek, Eşref'in tıklamasıyla; günlük sınır; "istemiyor" adaylara gitmez
  R('POST', '/api/social/prospects/:id/mail', async ({ u, ws, p, body }) => {
    owner(u); const x = one('SELECT * FROM prospects WHERE id=? AND ws=?', +p.id, ws); if (!x) throw new HttpErr(404, 'Aday bulunamadı');
    if (x.status === 'istemiyor') throw new HttpErr(409, 'Bu aday e-posta istemiyor.');
    const to = String(body.to || x.email || '').trim(); if (!EMAIL_RE.test(to) || to.match(EMAIL_RE)[0] !== to) throw new HttpErr(400, 'Geçerli bir alıcı e-postası gir');
    if (sentToday(ws) >= MAIL_CAP()) throw new HttpErr(429, `Bugün ${MAIL_CAP()} ilk iletişim e-postası gönderildi; spam sayılmamak için yarın devam et.`);
    const subject = clip(String(body.subject || x.mail_subject || '').replace(/[\r\n]+/g, ' ').trim(), 200); let text = clip(String(body.body || x.mail_body || '').trim(), 8000);
    if (!subject || !text) throw new HttpErr(400, 'Konu ve metin gerekli');
    if (!text.includes('listemizden çıkarırız')) text += '\n\n' + OPT_OUT;
    if (!MAIL) throw new HttpErr(503, 'Gmail modülü yüklenmedi');
    const gi = MAIL.gmailInfo(u); if (!gi?.connected) throw new HttpErr(400, 'Gmail bağlı değil (Ayarlar › Entegrasyonlar).'); if (gi.can_send === false) throw new HttpErr(400, 'Gmail bağlantında gönderme izni yok: Entegrasyonlar › “Gönderme izniyle yeniden bağla”.');
    const sig = await MAIL.signatureOf(u); const st = sig.source === 'gmail' ? MAIL.sigText(sig.html) : '';
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#23131d">${esc(text).replace(/\n/g, '<br>')}${sig.source === 'gmail' ? `<br><br><div class="gmail_signature">${sig.html}</div>` : sig.source === 'gorsel' ? `<br><br><img src="cid:${sig.img.cid}" alt="İmza" style="max-width:480px;height:auto">` : ''}</div>`;
    const mime = MAIL.buildMime({ from: gi.email, to: [to], cc: [], subject, text: st ? `${text}\n\n-- \n${st}` : text, html, attachments: [], inline: sig.source === 'gorsel' ? [sig.img] : [] });
    const gid = await MAIL.sendRaw(u, mime);
    run("UPDATE prospects SET status='gonderildi', channel='mail', email=?, mail_subject=?, mail_body=?, sent_at=?, updated_at=? WHERE id=?", to, subject, text, now(), now(), x.id);
    event(ws, x.id, 'mail_gonderildi', `${body.follow_up ? 'Takip' : 'İlk'} e-posta → ${to}`, u.id);
    audit(u, ws, 'müşteri adayına e-posta', 'sosyal', x.id, { to, gmail_id: gid });
    return { ok: true, id: gid };
  });
  // Cevap kontrolü: e-posta gönderilen adaylardan gelen ileti var mı (Gmail, yalnız okuma)
  R('POST', '/api/social/prospects/check-replies', async ({ u, ws }) => {
    owner(u); let found = 0, checked = 0;
    const rows = all("SELECT * FROM prospects WHERE ws=? AND status='gonderildi' AND channel='mail' AND email IS NOT NULL ORDER BY sent_at DESC LIMIT 40", ws);
    if (rows.length) {
      const { access } = await getGmailAccessToken(u.id);
      const base = process.env.GMAIL_API_BASE || 'https://gmail.googleapis.com/gmail/v1';
      for (const x of rows) {
        const after = Math.floor(Date.parse(x.sent_at) / 1000);
        const r = await fetch(`${base}/users/me/messages?maxResults=1&q=${encodeURIComponent(`from:${x.email} after:${after}`)}`, { headers: { Authorization: 'Bearer ' + access } }).then((r) => r.json()).catch(() => ({}));
        checked++;
        if (r.messages?.length) { found++; run("UPDATE prospects SET status='cevap', replied_at=?, updated_at=? WHERE id=?", now(), now(), x.id); event(ws, x.id, 'cevap', 'E-postayla cevap verdi', null); }
      }
    }
    try { if (conn(ws)?.page_token_enc) linkPeople(ws); } catch { /* yok */ }
    return { checked, found };
  });
  R('POST', '/api/social/prospects/:id/to-brand', ({ u, ws, p }) => {
    owner(u); need(u, 'brand.w'); const x = one('SELECT * FROM prospects WHERE id=? AND ws=?', +p.id, ws); if (!x) throw new HttpErr(404, 'Aday bulunamadı');
    if (x.brand_id) return { brand_id: x.brand_id };
    const contacts = x.email ? [{ name: '', email: x.email, phone: '', role: 'İlk iletişim' }] : [];
    const bid = run('INSERT INTO brands(ws,name,sector,owner_id,currency,next_step,contacts,notes,created_at) VALUES(?,?,?,?,?,?,?,?,?)', ws, x.name, x.sector || '', u.id, 'TRY', 'Teklif hazırla', JSON.stringify(contacts),
      [x.ig_handle ? 'Instagram: @' + x.ig_handle : '', x.website ? 'Web: ' + x.website : '', x.idea ? 'Fikir: ' + x.idea : ''].filter(Boolean).join('\n'), now()).lastInsertRowid;
    run("UPDATE prospects SET brand_id=?, status='markaya_eklendi', updated_at=? WHERE id=?", bid, now(), x.id); event(ws, x.id, 'durum', 'markaya_eklendi', u.id);
    audit(u, ws, 'adayı markaya ekle', 'marka', bid, { prospect: x.id }); return { brand_id: bid };
  });

  // ---------- LinkedIn planı (Mia) ----------
  const LI_SCHEMA = { type: 'object', additionalProperties: false, required: ['paylasimlar'], properties: { paylasimlar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['tarih', 'tur', 'baslik', 'metin', 'dayanak', 'not'],
    properties: { tarih: { type: 'string' }, tur: { type: 'string', enum: ['vaka', 'ipucu', 'sektor', 'ekip', 'duyuru', 'davet'] }, baslik: { type: 'string' }, metin: { type: 'string' }, dayanak: { type: 'string' }, not: { type: 'string' } } } } } };
  R('GET', '/api/social/linkedin', ({ u, ws }) => { owner(u); return { posts: all("SELECT * FROM li_posts WHERE ws=? AND status<>'iptal' ORDER BY COALESCE(planned_date,'9999'), id", ws), ai: !!aiProvider() }; });
  R('POST', '/api/social/linkedin/generate', async ({ u, ws, body }) => {
    owner(u);
    const count = Math.max(2, Math.min(12, +body.count || 6)); const start = /^\d{4}-\d{2}-\d{2}$/.test(body.start || '') ? body.start : addDays(1);
    const data = {
      raporlar: all(`SELECT b.name marka, b.sector sektor, r.period_start, r.period_end, (SELECT COUNT(*) FROM report_posts p WHERE p.report_id=r.id) video, (SELECT SUM(views) FROM report_posts p WHERE p.report_id=r.id) izlenme,
        (SELECT SUM(likes)+SUM(comments) FROM report_posts p WHERE p.report_id=r.id) etkilesim FROM reports r JOIN brands b ON b.id=r.brand_id WHERE r.ws=? AND r.status='gonderildi' ORDER BY r.id DESC LIMIT 12`, ws),
      kampanya_sayisi: one("SELECT COUNT(*) n FROM campaigns WHERE ws=?", ws).n, marka_sayisi: one('SELECT COUNT(*) n FROM brands WHERE ws=?', ws).n, influencer_sayisi: one('SELECT COUNT(*) n FROM influencers WHERE ws=?', ws).n,
      sektorler: all("SELECT sector, COUNT(*) n FROM brands WHERE ws=? AND sector<>'' GROUP BY sector ORDER BY n DESC LIMIT 8", ws),
      onceki_basliklar: all('SELECT title FROM li_posts WHERE ws=? ORDER BY id DESC LIMIT 30', ws).map((x) => x.title),
    };
    const { data: d } = await AGENTX.aiTask(u, ws, 'mia', { title: `LinkedIn planı (${count} paylaşım)`, instruction: 'LinkedIn paylaşım takvimi', name: 'linkedin_plan', schema: LI_SCHEMA,
      instructions: `Infy’nin LinkedIn şirket sayfası ve Eşref’in profili için ${count} paylaşımlık takvim hazırla (${start} tarihinden başlayarak haftada 2-3 paylaşım; "tarih" YYYY-MM-DD).
- Hedef kitle: kafe/restoran ve tüketici markalarının sahipleri, pazarlama yöneticileri. Amaç: güven ve müşteri adayı.
- Türleri karıştır: vaka (panel raporlarından, rakamlar AYNEN), ipucu (influencer pazarlaması dersleri), sektör (trend yorumu; genel bilgi olduğunu belirt), ekip/duyuru, davet (görüşme çağrısı).
- "metin": LinkedIn diliyle 120-220 kelime; ilk satır dikkat çekici; kısa paragraflar; sonda tek soru ya da çağrı; en çok 3 hashtag. Emoji ölçülü.
- Vaka paylaşımında müşteri markasının adını kullanıyorsan "not" alanına "Paylaşmadan önce markanın iznini al" yaz. "dayanak": hangi panel verisine dayandığı. Rakam uydurma; veri yoksa ipucu/sektör türü yaz.
- Önceki başlıkları tekrar etme.`, input: JSON.stringify(data) });
    let n = 0;
    for (const x of (d.paylasimlar || []).slice(0, count)) {
      run('INSERT INTO li_posts(ws,planned_date,kind,title,body,basis,note,status,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ws, /^\d{4}-\d{2}-\d{2}$/.test(x.tarih) ? x.tarih : null, x.tur, clip(x.baslik, 200), clip(x.metin, 3000), clip(x.dayanak, 300), clip(x.not, 300), 'taslak', u.id, now(), now()); n++;
    }
    return { added: n };
  });
  R('PUT', '/api/social/linkedin/:id', ({ u, ws, p, body }) => {
    owner(u); const x = one('SELECT * FROM li_posts WHERE id=? AND ws=?', +p.id, ws); if (!x) throw new HttpErr(404, 'Paylaşım bulunamadı');
    const f = {};
    if (body.title !== undefined) f.title = clip(body.title, 200); if (body.body !== undefined) f.body = clip(body.body, 3000);
    if (body.planned_date !== undefined) f.planned_date = /^\d{4}-\d{2}-\d{2}$/.test(body.planned_date || '') ? body.planned_date : null;
    if (body.url !== undefined) { if (body.url && !/^https:\/\/(www\.)?linkedin\.com\//i.test(body.url)) throw new HttpErr(400, 'LinkedIn bağlantısı https://www.linkedin.com/ ile başlamalı'); f.url = body.url || null; }
    if (body.status !== undefined) { if (!['taslak', 'onaylandi', 'paylasildi', 'iptal'].includes(body.status)) throw new HttpErr(400, 'Geçersiz durum'); f.status = body.status; if (body.status === 'paylasildi') f.shared_at = now(); }
    const ks = Object.keys(f); if (ks.length) run(`UPDATE li_posts SET ${ks.map((k) => k + '=?').join(', ')}, updated_at=? WHERE id=?`, ...ks.map((k) => f[k]), now(), x.id);
    return one('SELECT * FROM li_posts WHERE id=?', x.id);
  });
  R('DELETE', '/api/social/linkedin/:id', ({ u, ws, p }) => { owner(u); run('DELETE FROM li_posts WHERE id=? AND ws=?', +p.id, ws); return { ok: true }; });

  // Sanal Yönetim üst bilgisi için sayaçlar
  ctx.socialCounts = (ws) => ({ unread: one('SELECT COUNT(*) n FROM ig_threads WHERE ws=? AND unread=1', ws)?.n || 0, prospects_reply: one("SELECT COUNT(*) n FROM prospects WHERE ws=? AND status='cevap'", ws)?.n || 0 });
  R('GET', '/api/social/counts', ({ u, ws }) => { owner(u); return ctx.socialCounts(ws); });
  return { igSync };
}
