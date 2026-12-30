// Infy Ajans Paneli — Creator Marketplace mesajlaşma (Meta Creator Messaging API)
// Influencer profilinden, kullanıcının yazdığı ve "Gönder" ile tek tek onayladığı mesajı içerik üreticisinin
// Instagram "İş ortaklığı" (Partnership) klasörüne gönderir. Toplu / otomatik gönderim YOKTUR (spam engeli):
//  - her istek tek influencer, tek mesaj ve açık onay (confirm: true) ister,
//  - yanıt gelmeden aynı kişiye 30 günde en çok 2 mesaj (Meta kuralı; panel de uygular),
//  - çalışma alanı başına günde en çok CM_DAILY_CAP (varsayılan 30) farklı kişiye ilk mesaj (Meta sınırı 250).
// Gerekli izin: instagram_creator_marketplace_messaging (Meta uygulamasında Business Login yapılandırması + App Review).
// Alış fiyatı / iç not bu modülde hiçbir yere yazılmaz; mesaj metni kullanıcının yazdığıdır.

export const CM_MSG_SCOPE = 'instagram_creator_marketplace_messaging';
const DAILY_CAP = +process.env.CM_DAILY_CAP || 30;
const D30 = 30 * 864e5;
const ERRS = {
  2207092: 'Bu içerik üreticisi Creator Marketplace’e kayıtlı değil; Instagram’dan normal mesaj atabilirsiniz.',
  2207093: 'Takipçisi 250.000’in üzerinde olduğu için Creator Marketplace mesajı alamıyor.',
  2207094: 'Bugünkü Creator Marketplace mesaj sınırına ulaşıldı (24 saatte 250 kişi). Yarın tekrar deneyin.',
  2207095: 'Bu kişiye yanıt gelmeden 30 günde en çok 2 mesaj gönderilebilir; sınır doldu.',
  2207096: 'Bu kişi şu an çok sayıda markadan mesaj almış; Meta yeni mesaja izin vermiyor. Daha sonra deneyin.',
};

export function registerCmMessages(ctx) {
  const { R, all, one, run, now, need, owned, audit, HttpErr, METACM } = ctx;
  run(`CREATE TABLE IF NOT EXISTS cm_messages(id INTEGER PRIMARY KEY, ws INTEGER NOT NULL, influencer_id INTEGER NOT NULL, handle TEXT, messaging_id TEXT, text TEXT, message_id TEXT,
    status TEXT DEFAULT 'gonderildi', error TEXT, sent_by INTEGER, created_at TEXT)`);
  run('CREATE INDEX IF NOT EXISTS cm_messages_inf ON cm_messages(ws, influencer_id, created_at)');

  const conn = (ws) => METACM?.metaConn?.(ws);
  const granted = (ws) => String(conn(ws)?.granted || '').split(',').includes(CM_MSG_SCOPE);
  const handleOf = (iid) => one("SELECT handle FROM accounts WHERE influencer_id=? AND platform='instagram' AND COALESCE(handle,'')<>'' ORDER BY id LIMIT 1", iid)?.handle?.replace(/^@/, '') || null;
  const status = (ws) => {
    const c = conn(ws); const ready = !!(c?.page_token_enc && c?.ig_user_id);
    return { connected: ready, granted: ready && granted(ws), daily_cap: DAILY_CAP,
      today: one("SELECT COUNT(DISTINCT influencer_id) n FROM cm_messages WHERE ws=? AND status='gonderildi' AND created_at>?", ws, new Date(Date.now() - 864e5).toISOString())?.n || 0,
      hint: !ready ? 'Önce Ayarlar › Entegrasyonlar’da Meta (Instagram) bağlantısını kurun.' : !granted(ws) ? 'Meta bağlantısında instagram_creator_marketplace_messaging izni yok. Meta uygulamasında (Infy Panel) bu izni Business Login yapılandırmasına ekleyip App Review’dan onay alın, sonra Meta bağlantısını yeniden bağlayın.' : null };
  };
  const metaErr = (e) => {
    if (e instanceof HttpErr) return e;
    const m = e.meta || {}; const sub = m.error_subcode;
    if (ERRS[sub]) return new HttpErr(409, ERRS[sub]);
    if (m.code === 10 || m.code === 200 && !sub) return new HttpErr(403, 'Meta bu işleme izin vermedi: bağlantıda Creator Marketplace mesaj izni yok ya da onaylanmadı.');
    if (m.code === 190) return new HttpErr(401, 'Meta bağlantısının süresi dolmuş; Ayarlar › Meta’yı yeniden bağlayın.');
    return new HttpErr(502, 'Meta hatası: ' + (e.message || 'bilinmeyen'));
  };
  async function lookup(ws, handle) {
    const c = conn(ws);
    let d; try { d = await METACM.metaGraph(ws, `/${encodeURIComponent(c.ig_user_id)}/creator_marketplace_creators`, { params: { username: handle, fields: 'messaging_id' } }); } catch (e) { throw metaErr(e); }
    return d?.data?.[0]?.messaging_id || null;
  }
  const history = (ws, iid) => all('SELECT c.id, c.handle, c.text, c.status, c.error, c.message_id, c.created_at, us.name sent_by_name FROM cm_messages c LEFT JOIN users us ON us.id=c.sent_by WHERE c.ws=? AND c.influencer_id=? ORDER BY c.id DESC LIMIT 20', ws, iid);
  const sent30 = (ws, iid) => one("SELECT COUNT(*) n FROM cm_messages WHERE ws=? AND influencer_id=? AND status='gonderildi' AND created_at>?", ws, iid, new Date(Date.now() - D30).toISOString())?.n || 0;

  R('GET', '/api/influencers/:id/cm-message', ({ u, ws, p }) => {
    need(u, 'inf.w'); const inf = owned('influencers', p.id, ws);
    return { ...status(ws), handle: handleOf(inf.id), sent_30d: sent30(ws, inf.id), per_creator_max: 2, history: history(ws, inf.id) };
  });
  // Uygunluk kontrolü (mesaj göndermez): kişi Creator Marketplace mesajı alabiliyor mu?
  R('POST', '/api/influencers/:id/cm-message/check', async ({ u, ws, p }) => {
    need(u, 'inf.w'); const inf = owned('influencers', p.id, ws); const st = status(ws);
    if (!st.connected || !st.granted) throw new HttpErr(409, st.hint);
    const h = handleOf(inf.id); if (!h) throw new HttpErr(400, 'Bu influencerın Instagram kullanıcı adı yok.');
    const mid = await lookup(ws, h);
    return { eligible: !!mid, handle: h, reason: mid ? null : 'Bu kişi Creator Marketplace mesajı alamıyor (kayıtlı değil, 250.000+ takipçi ya da iş ortaklığı mesajlarını kapatmış). Instagram’dan normal mesaj atabilirsiniz.' };
  });
  // Tek mesaj gönder — yalnızca açık onayla (confirm: true); toplu uç nokta yok
  R('POST', '/api/influencers/:id/cm-message', async ({ u, ws, p, body }) => {
    need(u, 'inf.w'); const inf = owned('influencers', p.id, ws); const st = status(ws);
    if (body?.confirm !== true) throw new HttpErr(400, 'Mesaj gönderimi onaylanmadı');
    if (!st.connected || !st.granted) throw new HttpErr(409, st.hint);
    const text = String(body?.text || '').trim(); if (text.length < 10) throw new HttpErr(400, 'Mesaj çok kısa'); if (text.length > 1000) throw new HttpErr(400, 'Mesaj en çok 1000 karakter olabilir');
    const h = handleOf(inf.id); if (!h) throw new HttpErr(400, 'Bu influencerın Instagram kullanıcı adı yok.');
    if (sent30(ws, inf.id) >= 2) throw new HttpErr(409, ERRS[2207095]);
    const already = one("SELECT id FROM cm_messages WHERE ws=? AND influencer_id=? AND status='gonderildi' AND created_at>?", ws, inf.id, new Date(Date.now() - 864e5).toISOString());
    if (!already && st.today >= DAILY_CAP) throw new HttpErr(429, `Bugün ${DAILY_CAP} kişiye ilk mesaj gönderildi (panel sınırı). Yarın devam edin.`);
    if (one("SELECT id FROM cm_messages WHERE ws=? AND influencer_id=? AND text=? AND status='gonderildi' AND created_at>?", ws, inf.id, text, new Date(Date.now() - 10 * 60_000).toISOString())) throw new HttpErr(409, 'Aynı mesaj bu kişiye az önce gönderildi.');
    const mid = await lookup(ws, h);
    if (!mid) throw new HttpErr(409, 'Bu kişi Creator Marketplace mesajı alamıyor (kayıtlı değil, 250.000+ takipçi ya da iş ortaklığı mesajlarını kapatmış).');
    const c = conn(ws); let r;
    try { r = await METACM.metaGraph(ws, `/${encodeURIComponent(c.page_id)}/messages`, { method: 'POST', body: { recipient: { id: mid }, message: { text }, folder: 'partnership' } }); }
    catch (e) { const he = metaErr(e); run("INSERT INTO cm_messages(ws,influencer_id,handle,messaging_id,text,status,error,sent_by,created_at) VALUES(?,?,?,?,?,'hata',?,?,?)", ws, inf.id, h, mid, text, he.message, u.id, now()); throw he; }
    run("INSERT INTO cm_messages(ws,influencer_id,handle,messaging_id,text,message_id,status,sent_by,created_at) VALUES(?,?,?,?,?,?,'gonderildi',?,?)", ws, inf.id, h, mid, text, r?.message_id || null, u.id, now());
    audit(u, ws, 'creator marketplace mesajı gönder', 'influencer', inf.id, { to: h, chars: text.length });
    return { ok: true, message_id: r?.message_id || null, history: history(ws, inf.id) };
  });
  // İş ortaklığı klasöründeki konuşma (yanıtlar): bu influencerla olan thread'in mesajları
  R('GET', '/api/influencers/:id/cm-thread', async ({ u, ws, p }) => {
    need(u, 'inf.w'); const inf = owned('influencers', p.id, ws); const st = status(ws);
    if (!st.connected || !st.granted) return { messages: [], hint: st.hint };
    const h = handleOf(inf.id); if (!h) return { messages: [] };
    const c = conn(ws); let list;
    try { list = await METACM.metaGraph(ws, `/${encodeURIComponent(c.page_id)}/conversations`, { params: { platform: 'instagram', folder: 'partnership', fields: 'id,updated_time,participants' } }); } catch (e) { throw metaErr(e); }
    const th = (list?.data || []).find((t) => (t.participants?.data || []).some((x) => String(x.username || '').toLowerCase() === h.toLowerCase()));
    if (!th) return { messages: [] };
    let m; try { m = await METACM.metaGraph(ws, `/${encodeURIComponent(th.id)}/messages`, { params: { fields: 'id,created_time,from,to,message' } }); } catch (e) { throw metaErr(e); }
    return { thread_id: th.id, messages: (m?.data || []).map((x) => ({ id: x.id, at: x.created_time, from_me: String(x.from?.username || '').toLowerCase() !== h.toLowerCase(), text: x.message || '' })).reverse() };
  });
  ctx.cmStatus = status;
  return { status };
}
