// Infy Ajans Paneli — güvenlik yardımcıları (bağımlılıksız)
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';

// ---------- SSRF koruması: dışarıdan görsel çekerken yalnızca herkese açık https adresleri ----------
function ipIsPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127) || a >= 224 || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const s = ip.toLowerCase();
  if (s === '::1' || s === '::' || s.startsWith('fe80') || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('ff')) return true;
  const m = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s); if (m) return ipIsPrivate(m[1]);
  return false;
}
export async function assertPublicHttps(raw) {
  let u; try { u = new URL(String(raw)); } catch { throw new Error('Geçersiz adres'); }
  if (u.protocol !== 'https:') throw new Error('Yalnızca https adresleri');
  if (u.username || u.password) throw new Error('Kullanıcı bilgisi içeren adres');
  if (u.port && u.port !== '443') throw new Error('Standart dışı port');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error('İç ağ adresi');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => ipIsPrivate(a.address))) throw new Error('İç ağ adresi');
  return u;
}
// Görsel indir: en fazla 3 yönlendirme (her biri yeniden denetlenir), boyut ve tür sınırı
export async function safeFetchImage(raw, { maxBytes = 25 * 1024 * 1024, timeoutMs = 15_000 } = {}) {
  let url = raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = await assertPublicHttps(url);
    const r = await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), u).href; continue; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const type = r.headers.get('content-type') || '';
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)/i.test(type)) throw new Error('Görsel değil');
    const len = +(r.headers.get('content-length') || 0); if (len > maxBytes) throw new Error('Görsel çok büyük');
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > maxBytes) throw new Error('Görsel çok büyük');
    return { buf, type: type.split(';')[0].toLowerCase() };
  }
  throw new Error('Çok fazla yönlendirme');
}

// Bir web sayfasının temsil görselini bul (og:image, twitter:image, apple-touch-icon, ikon). Yalnızca herkese açık https, yönlendirmeler denetlenir.
export async function findPageImage(raw, { timeoutMs = 12_000, maxBytes = 2 * 1024 * 1024, metaOnly = false } = {}) {
  let url = raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = await assertPublicHttps(url);
    const r = await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; InfyPanel/1.0; +https://panel.infy.com.tr)', Accept: 'text/html,application/xhtml+xml' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), u).href; continue; }
    if (!r.ok) throw new Error('Sayfa açılamadı (HTTP ' + r.status + ')');
    if (!/html/i.test(r.headers.get('content-type') || '')) throw new Error('Bağlantı bir görsel ya da web sayfası değil');
    const buf = Buffer.from(await r.arrayBuffer()).subarray(0, maxBytes);
    const html = buf.toString('utf8');
    const attr = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(2).find((x) => x != null);
    const cands = [];
    for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
      const key = (attr(m[0], 'property') || attr(m[0], 'name') || attr(m[0], 'itemprop') || '').toLowerCase();
      const c = attr(m[0], 'content');
      if (c && ['og:image', 'og:image:secure_url', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image'].includes(key)) cands.push({ u: c, w: key.startsWith('og') ? 3 : 2 });
    }
    if (!metaOnly) for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      const rel = (attr(m[0], 'rel') || '').toLowerCase(), href = attr(m[0], 'href'); if (!href) continue;
      if (/apple-touch-icon/.test(rel)) cands.push({ u: href, w: 1.5 });
      else if (/\bicon\b/.test(rel) && !/\.ico(\?|$)/i.test(href)) cands.push({ u: href, w: 1 + (+(/(\d+)x\d+/.exec(attr(m[0], 'sizes') || '')?.[1] || 0) / 1000) });
    }
    const dec = (x) => x.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/');
    const best = cands.sort((a, b) => b.w - a.w).map((c) => { try { return new URL(dec(c.u), u).href; } catch { return null; } }).find((x) => x && /^https:/i.test(x));
    if (!best) throw new Error('Sayfada paylaşım görseli ya da logo bulunamadı');
    return best;
  }
  throw new Error('Çok fazla yönlendirme');
}

// ---------- Yüklenen görsel doğrulama (uzantı + içerik imzası) ----------
export function sniffImage(buf, ext) {
  const b = buf.subarray(0, 16);
  const is = {
    '.png': b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
    '.jpg': b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
    '.jpeg': b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
    '.webp': b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
    '.svg': /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(buf.subarray(0, 2048).toString('utf8')),
  };
  if (!is[ext]) return false;
  if (ext === '.svg') {
    const t = buf.toString('utf8');
    if (/<script|javascript:|<foreignObject|\son[a-z]+\s*=|<iframe|<embed|<object|xlink:href\s*=\s*["'](?!#|data:image)/i.test(t)) return false;
  }
  return true;
}

// ---------- Bağlantı alanları: yalnızca http(s) ve panel içi /uploads ----------
export function cleanLink(v, field = 'Bağlantı') {
  if (v === undefined) return undefined;
  if (v === null) return null;
  const s = String(v).trim();
  if (!s) return '';
  if (/^\/uploads\/[\w.-]+$/.test(s)) return s;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s) && s.length <= 2000) return s;
  if (/^[\w-]+(\.[\w-]+)+(\/[^\s"'<>]*)?$/i.test(s) && s.length <= 2000) return 'https://' + s; // "instagram.com/p/…" gibi şemasız giriş
  const e = new Error(`${field} geçersiz: yalnızca http(s) bağlantıları kabul edilir`); e.code = 400; throw e;
}

// ---------- Basit hız sınırlayıcı (bellek içi, sabit pencere) ----------
export function rateLimiter({ windowMs, max, maxKeys = 50_000 }) {
  const m = new Map();
  return (key) => {
    const t = Date.now(); let e = m.get(key);
    if (!e || e.reset < t) { e = { n: 0, reset: t + windowMs }; if (m.size >= maxKeys) { for (const [k, v] of m) if (v.reset < t) m.delete(k); if (m.size >= maxKeys) m.clear(); } m.set(key, e); }
    e.n++;
    return { ok: e.n <= max, retryAfter: Math.ceil((e.reset - t) / 1000) };
  };
}

// ---------- Güvenlik başlıkları ----------
const PRINT_HASH = "'sha256-" + crypto.createHash('sha256').update('print()').digest('base64') + "'";
export const CSP_APP = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:", "img-src 'self' data: https:", "connect-src 'self'", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "frame-src 'self'",
].join('; ');
// Panelin ürettiği belgeler (teklif, rapor, sözleşme): betik yok (yalnızca "PDF olarak kaydet" düğmesi), ayrı köken
export const CSP_DOC = [
  "default-src 'none'", `script-src 'unsafe-hashes' ${PRINT_HASH}`, "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com data:", "img-src 'self' data: https:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'",
  'sandbox allow-scripts allow-modals allow-popups',
].join('; ');
// Markaya giden özel bağlantı sayfası (/s/<token>): betik yok, yalnızca ajansın ürettiği belge + "PDF indir" bağlantısı
export const CSP_SHARE = [
  "default-src 'none'", "style-src 'unsafe-inline' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com data:", "img-src 'self' data: https:",
  "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');
// Chromium PDF üretimi: dış/yerel kaynak yok (görseller önceden data: olarak gömülür)
export const CSP_PDF = "default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:";
export function baseHeaders(https) {
  return {
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
    ...(https ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}
