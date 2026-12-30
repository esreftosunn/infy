// Infy Ajans Paneli — Belgeleri Canva'ya otomatik kaydetme
// Çekim planı sunumu, çekim bilgisi ve teklif sunum listesi indirildiğinde ya da markaya bağlantısı oluşturulduğunda,
// Canva bağlıysa belge arka planda Canva'ya düzenlenebilir tasarım olarak aktarılır (Design Import). İçerik değişmediyse
// yeni kopya açılmaz (content_hash); değiştiyse yeni tasarım oluşur, eskisi Canva'da kalır. CANVA_AUTOSAVE=0 kapatır.
// Canva'daki düzenlemeler panele geri gelmez; markaya giden bağlantı her zaman paneldeki güncel hali gösterir.
import crypto from 'node:crypto';

export function makeCanvaAuto({ CANVA, one, run, all, now, renderHtmlToPdf, logError }) {
  const busy = new Set();
  const hashOf = (html) => crypto.createHash('sha1').update(String(html)).digest('hex');
  const enabled = (ws) => process.env.CANVA_AUTOSAVE !== '0' && !!CANVA?.canvaConnected?.(ws);
  async function doImport(u, ws, { kind, refId, title, html, pdf, campaign_id }, hash, rowId) {
    try {
      const des = await CANVA.canvaImport(ws, pdf || await renderHtmlToPdf(html), title);
      run('UPDATE canva_designs SET status=?, design_id=?, title=?, edit_url=?, view_url=?, updated_at=? WHERE id=?', 'success', des.id || null, des.title || title, des.edit_url || null, des.view_url || null, now(), rowId);
      return { ...des, row: rowId };
    } catch (e) {
      run('UPDATE canva_designs SET status=?, error=?, updated_at=? WHERE id=?', 'failed', String(e.message || e).slice(0, 300), now(), rowId);
      throw e;
    } finally { busy.delete(`${ws}:${kind}:${refId}`); }
  }
  // wait=false: arka planda (yanıtı bekletmez); wait=true: "Canva'da aç" düğmesi gibi sonucu hemen gereken yerler
  return async function canvaAuto(u, ws, doc, { wait = false, force = false } = {}) {
    if (!enabled(ws)) { if (wait) throw Object.assign(new Error('Canva bağlı değil'), { code: 400 }); return { skipped: 'not_connected' }; }
    const hash = hashOf(doc.html); const key = `${ws}:${doc.kind}:${doc.refId}`;
    const last = one("SELECT * FROM canva_designs WHERE ws=? AND ref_kind=? AND ref_id=? AND status<>'failed' ORDER BY id DESC LIMIT 1", ws, doc.kind, doc.refId);
    if (!force && last && last.content_hash === hash && (last.status === 'success' || busy.has(key))) return { same: true, design: last };
    if (busy.has(key) && !wait) return { pending: true };
    busy.add(key);
    const rowId = Number(run(`INSERT INTO canva_designs(ws,campaign_id,status,title,part,parts,source,ref_kind,ref_id,content_hash,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ws, doc.campaign_id || null, 'in_progress', String(doc.title || 'Infy').slice(0, 255), 1, 1, 'oto:' + doc.kind, doc.kind, doc.refId, hash, u?.id || null, now(), now()).lastInsertRowid);
    const p = doImport(u, ws, doc, hash, rowId);
    if (wait) return p;
    p.catch((e) => (logError ? logError('canva otomatik kayıt', e, { path: `${doc.kind}#${doc.refId}` }) : console.error('[canva otomatik kayıt]', doc.kind, doc.refId, e.message)));
    return { started: true, row: rowId };
  };
}
// Belgenin Canva kopyaları (en yeni önce) ve paneldeki halin son kopyayla aynı olup olmadığı
export function canvaDocs({ all }, ws, kind, refId, html) {
  const rows = all("SELECT id, status, title, edit_url, view_url, error, content_hash, created_at FROM canva_designs WHERE ws=? AND ref_kind=? AND ref_id=? ORDER BY id DESC LIMIT 6", ws, kind, refId);
  const h = html ? crypto.createHash('sha1').update(String(html)).digest('hex') : null;
  return rows.map(({ content_hash, ...r }, i) => ({ ...r, current: !!h && content_hash === h }));
}
