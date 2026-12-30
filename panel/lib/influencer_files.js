// Influencer belgeleri (istisna belgesi, vergi levhası vb.).
// Bu belgelerde TC kimlik no, IBAN gibi kişisel veriler bulunur: herkese açık /uploads'a KONMAZ.
// Dosyalar <DB dizini>/private_docs içinde rastgele adla saklanır, yalnızca oturum + yetki (finance.r ya da inf.cost) ile indirilir.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DOC_KINDS = { istisna_belgesi: 'İstisna belgesi', vergi_levhasi: 'Vergi levhası', diger: 'Diğer' };
const EXT = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic' };
export const MAX_DOC_BYTES = 12e6;

// İçerik imzası: uzantı ne derse desin dosyanın gerçekten PDF/JPG/PNG/WEBP/HEIC olduğunu doğrular (HTML/SVG/betik kabul edilmez).
export function sniffDoc(buf, ext) {
  if (!buf || buf.length < 12) return false;
  const h = buf.subarray(0, 12);
  // GİB'in e-imzalı belgeleri .pdf uzantılı PKCS#7 (CMS) zarfıdır: DER SEQUENCE (0x30) ile başlar, içinde PDF taşır.
  if (ext === '.pdf') return buf.subarray(0, 1024).toString('latin1').includes('%PDF-') || (h[0] === 0x30 && (h[1] === 0x80 || h[1] === 0x82 || h[1] === 0x83) && buf.subarray(0, 65536).toString('latin1').includes('%PDF-'));
  if (ext === '.jpg' || ext === '.jpeg') return h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
  if (ext === '.png') return h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === '.webp') return h.subarray(0, 4).toString('latin1') === 'RIFF' && h.subarray(8, 12).toString('latin1') === 'WEBP';
  if (ext === '.heic') return h.subarray(4, 8).toString('latin1') === 'ftyp';
  return false;
}

// ---- Dosya adından influencer bulma ----
export const normKey = (s) => String(s || '').toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c]))
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
// "Ali Emir Kaymaz - Emirstours İstisna Belgesi.jpeg" → ['aliemirkaymaz', 'emirstours'];  "Esra Bozkurt (esraco) istisna belgesi.pdf" → ['esrabozkurt', 'esraco']
export function nameSegments(file) {
  let b = String(file || '').replace(/\.[a-z0-9]{2,5}$/i, '');
  const par = [...b.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
  b = b.replace(/\([^)]*\)/g, ' - ');
  b = b.replace(/[İIi]̇?stisna\.?(\s*b\s*elgesi|\s*belge|\s*yaz[ıi]s[ıi])?/giu, ' ').replace(/\b(vergi\s*levhas[ıi]|belgesi?)\b/giu, ' ');
  return [...b.split(/\s+-\s+|\s-|-\s|_-_/), ...par].map((x) => normKey(x)).filter((x) => x.length >= 3);
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
// infs: [{ id, name, handles: [] }] → { influencer_id, score, how, candidates:[{id,score,how}] }
// 100 kullanıcı adı birebir · 90 ad birebir · 75 kullanıcı adı içeriyor · 70 ad içeriyor · 60 kullanıcı adı yazımı çok yakın (onay ister)
export function matchDocName(file, infs) {
  const S = nameSegments(file); const res = [];
  for (const i of infs) {
    const n = normKey(i.name); const hs = (i.handles || []).map(normKey).filter(Boolean);
    let sc = 0, how = '';
    const up = (v, h) => { if (v > sc) { sc = v; how = h; } };
    for (const s of S) {
      for (const h of hs) {
        if (h === s) up(100, 'kullanıcı adı');
        else if (s.length >= 6 && h.length >= 6 && (h.includes(s) || s.includes(h))) up(75, 'kullanıcı adı benzer');
        else if (s.length >= 7 && lev(h, s) <= 2) up(60, 'kullanıcı adı yazımı yakın');
      }
      for (const e of (i.emails || []).map(normKey).filter((x) => x.length >= 6)) {
        if (e === s) up(85, 'e-posta adresi'); else if (s.length >= 7 && lev(e, s) <= 2) up(60, 'e-posta adresine yakın');
      }
      if (n === s) up(90, 'ad soyad');
      else if (s.length >= 6 && n.length >= 6 && (n.includes(s) || s.includes(n))) up(70, 'ad benzer');
    }
    if (sc) res.push({ id: i.id, score: sc, how });
  }
  res.sort((a, b) => b.score - a.score);
  const top = res[0];
  const tie = top && res[1] && res[1].score === top.score;
  return { influencer_id: top && !tie ? top.id : null, score: top?.score || 0, how: top ? (tie ? 'birden fazla aday' : top.how) : 'eşleşme yok', candidates: res.slice(0, 5) };
}

export function registerInfluencerFiles(ctx) {
  const { R, all, one, run, now, can, need, owned, audit, HttpErr, DOCS_DIR } = ctx;
  fs.mkdirSync(DOCS_DIR, { recursive: true });
  const docAccess = (u) => can(u, 'finance.r') || can(u, 'inf.cost');
  const needDoc = (u) => { if (!docAccess(u)) throw new HttpErr(403, 'Belgeleri görmek için finans ya da alış yetkisi gerekir'); };
  const fileRow = (id, ws) => { const r = one('SELECT * FROM influencer_files WHERE id=? AND ws=?', id, ws); if (!r) throw new HttpErr(404, 'Belge bulunamadı'); return r; };
  const pub = (r) => ({ id: r.id, influencer_id: r.influencer_id, kind: r.kind, kind_tr: DOC_KINDS[r.kind] || r.kind, name: r.name, mime: r.mime, size: r.size, note: r.note, created_at: r.created_at });

  R('GET', '/api/influencers/:id/files', ({ u, ws, p }) => { needDoc(u); owned('influencers', p.id, ws); return all('SELECT * FROM influencer_files WHERE influencer_id=? AND ws=? ORDER BY created_at DESC', +p.id, ws).map(pub); });

  R('POST', '/api/influencers/:id/files', ({ u, ws, p, body }) => {
    need(u, 'inf.w'); needDoc(u); const inf = owned('influencers', p.id, ws);
    const name = String(body.filename || '').replace(/[\u0000-\u001f\\/]/g, ' ').trim().slice(0, 200);
    const ext = path.extname(name).toLowerCase();
    if (!EXT[ext]) throw new HttpErr(400, 'Yalnızca PDF, JPG, PNG, WEBP veya HEIC yüklenebilir');
    const buf = Buffer.from(String(body.data || '').replace(/^data:[^,]*,/, ''), 'base64');
    if (!buf.length || buf.length > MAX_DOC_BYTES) throw new HttpErr(400, 'Belge boş veya 12 MB üzerinde');
    if (!sniffDoc(buf, ext)) throw new HttpErr(400, 'Dosya içeriği uzantısıyla uyuşmuyor');
    const kind = DOC_KINDS[body.kind] ? body.kind : 'diger';
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    const dup = one('SELECT id FROM influencer_files WHERE influencer_id=? AND sha256=?', inf.id, sha);
    let id = dup?.id;
    if (!dup) {
      const stored = `${crypto.randomBytes(16).toString('hex')}${ext}`;
      fs.writeFileSync(path.join(DOCS_DIR, stored), buf, { mode: 0o600 });
      id = run('INSERT INTO influencer_files(ws,influencer_id,kind,name,stored_name,mime,size,sha256,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        ws, inf.id, kind, name, stored, EXT[ext], buf.length, sha, String(body.note || '').slice(0, 300), u.id, now()).lastInsertRowid;
      audit(u, ws, 'belge yükle', 'influencer', inf.id, { file: id, kind, name });
    }
    // İstisna belgesi gelen ve ödeme yöntemi boş olan influencer "istisna" olur; başka yöntem seçiliyse değiştirilmez, uyarı döner.
    let method_set = false, method_conflict = null;
    if (kind === 'istisna_belgesi' && body.set_method !== false) {
      if (!inf.payment_method) { run("UPDATE influencers SET payment_method='istisna' WHERE id=?", inf.id); method_set = true; audit(u, ws, 'güncelle', 'influencer', inf.id, { fields: ['payment_method'], from: null, to: 'istisna', reason: 'istisna belgesi' }); }
      else if (inf.payment_method !== 'istisna') method_conflict = inf.payment_method;
    }
    return { id, duplicate: !!dup, method_set, method_conflict };
  }, { maxBody: 18e6 });

  R('GET', '/api/influencer-files/:id', ({ u, ws, p, query }) => {
    needDoc(u); const r = fileRow(p.id, ws);
    const f = path.join(DOCS_DIR, path.basename(r.stored_name));
    if (!f.startsWith(DOCS_DIR + path.sep) || !fs.existsSync(f)) throw new HttpErr(404, 'Belge dosyası bulunamadı');
    let buf = fs.readFileSync(f);
    // Görüntüleme: e-imzalı (PKCS#7) PDF zarfının içindeki PDF çıkarılır ki tarayıcı açabilsin; indirme ise orijinal dosyayı verir.
    if (query?.view && r.mime === 'application/pdf' && buf[0] === 0x30) {
      const s0 = buf.indexOf('%PDF-'); const e0 = buf.lastIndexOf('%%EOF');
      if (s0 >= 0 && e0 > s0) { let e = e0 + 5; while (e < buf.length && (buf[e] === 0x0d || buf[e] === 0x0a)) e++; buf = buf.subarray(s0, e); }
    }
    audit(u, ws, query?.view ? 'belge görüntüle' : 'belge indir', 'influencer', r.influencer_id, { file: r.id });
    return { __file: buf, filename: r.name, type: r.mime };
  });

  R('PUT', '/api/influencer-files/:id', ({ u, ws, p, body }) => {
    need(u, 'inf.w'); needDoc(u); const r = fileRow(p.id, ws);
    run('UPDATE influencer_files SET kind=?, note=? WHERE id=?', DOC_KINDS[body.kind] ? body.kind : r.kind, body.note !== undefined ? String(body.note || '').slice(0, 300) : r.note, r.id);
    return { ok: true };
  });

  R('DELETE', '/api/influencer-files/:id', ({ u, ws, p }) => {
    need(u, 'inf.w'); needDoc(u); const r = fileRow(p.id, ws);
    run('DELETE FROM influencer_files WHERE id=?', r.id);
    if (!one('SELECT 1 x FROM influencer_files WHERE stored_name=?', r.stored_name)) fs.rmSync(path.join(DOCS_DIR, path.basename(r.stored_name)), { force: true });
    audit(u, ws, 'belge sil', 'influencer', r.influencer_id, { file: r.id, name: r.name });
    return { ok: true };
  });

  // Toplu yükleme ekranı: dosya adlarından influencer önerisi (dosyalar henüz gönderilmez)
  R('POST', '/api/influencer-files/match', ({ u, ws, body }) => {
    need(u, 'inf.w'); needDoc(u);
    const names = (Array.isArray(body.names) ? body.names : []).slice(0, 300).map((x) => String(x || '').slice(0, 200));
    const infs = all('SELECT id, name, payment_method, contact_email FROM influencers WHERE ws=?', ws);
    const acc = {}; for (const a of all('SELECT a.influencer_id, a.handle FROM accounts a JOIN influencers i ON i.id=a.influencer_id WHERE i.ws=?', ws)) (acc[a.influencer_id] ??= []).push(a.handle);
    const list = infs.map((i) => ({ id: i.id, name: i.name, payment_method: i.payment_method, handles: acc[i.id] || [], emails: String(i.contact_email || '').split(/[,;\s]+/).map((e) => e.split('@')[0]).filter(Boolean) }));
    const byId = Object.fromEntries(list.map((i) => [i.id, i]));
    const have = {}; for (const f of all('SELECT influencer_id, name, kind FROM influencer_files WHERE ws=?', ws)) (have[f.influencer_id] ??= []).push(f.name);
    const info = (id) => byId[id] ? { id, name: byId[id].name, handles: byId[id].handles, payment_method: byId[id].payment_method, files: have[id] || [] } : null;
    return { matches: names.map((n) => { const m = matchDocName(n, list); return { file: n, ...m, influencer: info(m.influencer_id), candidates: m.candidates.map((c) => ({ ...c, ...info(c.id) })) }; }) };
  });

  // Liste için tek sorgu: çalışma alanındaki tüm influencer belgeleri influencer'a göre gruplanır
  const filesForMany = (u, ws) => { if (!docAccess(u)) return null; const m = new Map(); for (const f of all('SELECT f.* FROM influencer_files f JOIN influencers i ON i.id=f.influencer_id WHERE i.ws=? ORDER BY f.created_at DESC', ws)) { if (!m.has(f.influencer_id)) m.set(f.influencer_id, []); m.get(f.influencer_id).push(pub(f)); } return m; };
  return { docAccess, filesForMany, filesFor: (u, id) => docAccess(u) ? all('SELECT * FROM influencer_files WHERE influencer_id=? ORDER BY created_at DESC', id).map(pub) : undefined };
}
