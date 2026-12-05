// Infy Ajans Paneli — Paylaşım takvimi
// Hangi influencer, hangi gün (ve saatte), hangi platformda, hangi içerik türünü paylaşacak.
// Seçilen influencerlara tek seferde gün atanabilir (toplu planlama). Kayıtlar İçerik takviminde
// çekimlerle ve kampanya içerikleriyle birlikte görünür; bir kampanya içeriğine bağlanan paylaşım
// o içeriğin yayın tarihini takvimde tekrar göstermez.
// Kural: paylaşım kayıtlarında fiyat/alış yoktur.

export const POST_STATUS = { planlandi: 'Planlandı', onaylandi: 'Onaylandı', paylasildi: 'Paylaşıldı', ertelendi: 'Ertelendi', iptal: 'İptal' };
export const POST_TYPES = { reels: 'Reels', story: 'Story', post: 'Gönderi', carousel: 'Kaydırmalı gönderi', collab: 'Collab paylaşım', tiktok: 'TikTok video', youtube: 'YouTube video', shorts: 'YouTube Shorts', diger: 'Diğer' };
export const POST_PLATFORMS = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', diger: 'Diğer' };
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const defaultPlatform = (type) => (type === 'tiktok' ? 'tiktok' : type === 'youtube' || type === 'shorts' ? 'youtube' : 'instagram');

export function registerPosts(ctx) {
  const { R, all, one, run, now, can, owned, audit, HttpErr } = ctx;
  const needW = (u) => { if (!(can(u, 'campaign.w') || can(u, 'deliv.w'))) throw new HttpErr(403, 'Bu işlem için yetkiniz yok'); };

  const SELECT = `SELECT p.*, i.name influencer, b.name brand, c.name campaign, us.name assignee, d.type deliverable_type,
      (SELECT a.handle FROM accounts a WHERE a.influencer_id=p.influencer_id ORDER BY (a.platform=COALESCE(p.platform,'instagram')) DESC, a.followers DESC LIMIT 1) handle,
      (SELECT a.platform FROM accounts a WHERE a.influencer_id=p.influencer_id ORDER BY (a.platform=COALESCE(p.platform,'instagram')) DESC, a.followers DESC LIMIT 1) handle_platform
    FROM posts p LEFT JOIN influencers i ON i.id=p.influencer_id LEFT JOIN brands b ON b.id=p.brand_id LEFT JOIN campaigns c ON c.id=p.campaign_id
      LEFT JOIN users us ON us.id=p.assignee_id LEFT JOIN deliverables d ON d.id=p.deliverable_id`;
  function query(ws, q = {}) {
    const where = ['p.ws=?']; const args = [ws];
    if (isDate(q.from)) { where.push('p.date>=?'); args.push(q.from); }
    if (isDate(q.to)) { where.push('p.date<=?'); args.push(q.to); }
    for (const [k, col] of [['brand_id', 'p.brand_id'], ['campaign_id', 'p.campaign_id'], ['influencer_id', 'p.influencer_id'], ['assignee_id', 'p.assignee_id']]) if (q[k]) { where.push(col + '=?'); args.push(+q[k]); }
    if (q.status && POST_STATUS[q.status]) { where.push('p.status=?'); args.push(q.status); }
    if (q.platform && POST_PLATFORMS[q.platform]) { where.push('p.platform=?'); args.push(q.platform); }
    if (q.active) where.push("p.status NOT IN ('iptal')");
    return all(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY p.date, COALESCE(p.time,'99:99'), p.id LIMIT 3000`, ...args)
      .map((r) => ({ ...r, type_tr: POST_TYPES[r.content_type] || r.content_type || '', platform_tr: POST_PLATFORMS[r.platform] || r.platform || '', status_tr: POST_STATUS[r.status] || r.status }));
  }
  ctx.listPosts = (ws, q) => query(ws, q);
  // Çekim takviminden gelen paylaşımlar: önce hepsi doğrulanır (validate), sonra yazılır (insert)
  ctx.validatePost = (ws, b) => clean(ws, b);
  ctx.insertPost = (u, ws, d) => insert(u, ws, d);

  function deliverableOf(id, ws) {
    const d = one('SELECT d.id, d.campaign_id, d.influencer_id, d.type, c.brand_id FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE d.id=? AND c.ws=?', +id, ws);
    if (!d) throw new HttpErr(400, 'Bağlanacak kampanya içeriği bulunamadı');
    return d;
  }
  function clean(ws, b, cur = {}) {
    const v = (k) => (b[k] !== undefined ? b[k] : cur[k]);
    const date = v('date'); if (!isDate(date)) throw new HttpErr(400, 'Paylaşım tarihi gerekli');
    const time = v('time') || null; if (time && !isTime(time)) throw new HttpErr(400, 'Saat SS:DD biçiminde olmalı');
    const ref = (k, table) => { const id = v(k) ? +v(k) : null; if (id) owned(table, id, ws); return id; };
    let deliverable_id = v('deliverable_id') ? +v('deliverable_id') : null;
    const dl = deliverable_id ? deliverableOf(deliverable_id, ws) : null;
    let influencer_id = ref('influencer_id', 'influencers') || dl?.influencer_id || null;
    let campaign_id = ref('campaign_id', 'campaigns') || dl?.campaign_id || null;
    if (dl && campaign_id && campaign_id !== dl.campaign_id) throw new HttpErr(400, 'Seçilen içerik bu kampanyaya ait değil');
    if (dl && influencer_id && dl.influencer_id && influencer_id !== dl.influencer_id) throw new HttpErr(400, 'Seçilen içerik bu influencer’a ait değil');
    let brand_id = ref('brand_id', 'brands');
    if (!brand_id && campaign_id) brand_id = one('SELECT brand_id FROM campaigns WHERE id=?', campaign_id)?.brand_id || null;
    if (campaign_id && brand_id) { const cb = one('SELECT brand_id FROM campaigns WHERE id=?', campaign_id)?.brand_id; if (cb && cb !== brand_id) throw new HttpErr(400, 'Kampanya seçilen markaya ait değil'); }
    const assignee_id = v('assignee_id') ? +v('assignee_id') : null;
    if (assignee_id && !one('SELECT id FROM users WHERE id=?', assignee_id)) throw new HttpErr(400, 'Sorumlu kişi bulunamadı');
    const t = (k, n) => String(v(k) ?? '').trim().slice(0, n);
    let content_type = v('content_type') || (dl && POST_TYPES[dl.type] ? dl.type : null) || 'reels';
    if (!POST_TYPES[content_type]) throw new HttpErr(400, 'Geçersiz içerik türü');
    const platform = POST_PLATFORMS[v('platform')] ? v('platform') : defaultPlatform(content_type);
    const status = POST_STATUS[v('status')] ? v('status') : 'planlandi';
    if (!influencer_id && !t('title', 160)) throw new HttpErr(400, 'Influencer seçin ya da paylaşıma bir başlık yazın');
    const link = t('link', 500); if (link && !/^https:\/\//i.test(link)) throw new HttpErr(400, 'Paylaşım bağlantısı https:// ile başlamalı');
    const shoot_id = v('shoot_id') ? +v('shoot_id') : null; if (shoot_id) owned('shoots', shoot_id, ws);
    return { date, time, influencer_id, brand_id, campaign_id, deliverable_id, platform, content_type, status, assignee_id, title: t('title', 160), link, notes: t('notes', 2000), shoot_id };
  }
  const COLS = ['date', 'time', 'influencer_id', 'brand_id', 'campaign_id', 'deliverable_id', 'platform', 'content_type', 'status', 'assignee_id', 'title', 'link', 'notes', 'shoot_id'];
  const insert = (u, ws, d) => run(`INSERT INTO posts(ws,${COLS.join(',')},created_by,created_at,updated_at) VALUES(?,${COLS.map(() => '?').join(',')},?,?,?)`, ws, ...COLS.map((k) => d[k]), u.id, now(), now()).lastInsertRowid;

  R('GET', '/api/posts', ({ ws, query: q }) => ({ rows: query(ws, q), statuses: POST_STATUS, types: POST_TYPES, platforms: POST_PLATFORMS }));
  R('POST', '/api/posts', ({ u, ws, body }) => {
    needW(u); const d = clean(ws, body); const id = insert(u, ws, d);
    audit(u, ws, 'oluştur', 'paylaşım', id, { date: d.date, influencer_id: d.influencer_id, campaign_id: d.campaign_id });
    return { id };
  });
  // Toplu planlama: seçilen influencerlara (ya da kampanya içeriklerine) gün/saat atanır; ortak marka/kampanya/tür/platform/sorumlu
  R('POST', '/api/posts/bulk', ({ u, ws, body }) => {
    needW(u);
    const items = Array.isArray(body?.items) ? body.items : [];
    if (!items.length) throw new HttpErr(400, 'En az bir influencer seçip gün atayın');
    if (items.length > 300) throw new HttpErr(400, 'Tek seferde en fazla 300 paylaşım planlanabilir');
    const common = ['brand_id', 'campaign_id', 'content_type', 'platform', 'assignee_id', 'status', 'notes'];
    const rows = items.map((it, i) => {
      const b = { ...Object.fromEntries(common.map((k) => [k, body[k]])), ...it };
      try { return clean(ws, b); } catch (e) { throw new HttpErr(e.status || 400, `${i + 1}. satır: ${e.message}`); }
    });
    const ids = rows.map((d) => insert(u, ws, d));
    audit(u, ws, 'toplu planla', 'paylaşım', null, { count: ids.length, campaign_id: body.campaign_id || null, brand_id: body.brand_id || null });
    return { ok: true, created: ids.length, ids };
  });
  R('PUT', '/api/posts/:id', ({ u, ws, p, body }) => {
    needW(u); const cur = owned('posts', p.id, ws); const d = clean(ws, body, cur);
    run(`UPDATE posts SET ${COLS.map((k) => k + '=?').join(',')}, updated_at=? WHERE id=?`, ...COLS.map((k) => d[k]), now(), cur.id);
    if (d.date !== cur.date || d.status !== cur.status) audit(u, ws, 'güncelle', 'paylaşım', cur.id, { date: d.date !== cur.date ? { from: cur.date, to: d.date } : undefined, status: d.status !== cur.status ? { from: cur.status, to: d.status } : undefined });
    return { ok: true };
  });
  R('DELETE', '/api/posts/:id', ({ u, ws, p }) => {
    needW(u); const cur = owned('posts', p.id, ws);
    run('DELETE FROM posts WHERE id=?', cur.id); audit(u, ws, 'sil', 'paylaşım', cur.id, { date: cur.date });
    return { ok: true };
  });
  // Toplu planlamada kampanyanın içerikleri (influencer + tür) seçilebilsin
  R('GET', '/api/campaigns/:id/post-candidates', ({ ws, p }) => {
    const c = owned('campaigns', p.id, ws);
    const rows = all(`SELECT d.id deliverable_id, d.influencer_id, d.type, d.status, d.publish_date, i.name influencer,
        (SELECT a.handle FROM accounts a WHERE a.influencer_id=d.influencer_id ORDER BY (a.platform='instagram') DESC, a.followers DESC LIMIT 1) handle,
        (SELECT p.date FROM posts p WHERE p.deliverable_id=d.id AND p.status!='iptal' ORDER BY p.date LIMIT 1) planned
      FROM deliverables d LEFT JOIN influencers i ON i.id=d.influencer_id WHERE d.campaign_id=? ORDER BY i.name, d.id`, c.id);
    return { campaign: { id: c.id, name: c.name, brand_id: c.brand_id }, rows: rows.map((r) => ({ ...r, type_tr: POST_TYPES[r.type] || r.type, content_type: POST_TYPES[r.type] ? r.type : 'diger' })) };
  });
}
