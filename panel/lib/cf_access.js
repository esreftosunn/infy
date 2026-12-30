// Infy Ajans Paneli — Cloudflare Access doğrulaması (sunucu tarafı ikinci kilit)
// Cloudflare Access panelin önünde girişi e-posta koduyla korur; ama sunucunun IP'sine doğrudan (Cloudflare'i atlayarak)
// gelen istek Access'ten geçmez. CF_ACCESS_TEAM_DOMAIN (ör. little-salad-c567.cloudflareaccess.com) ve CF_ACCESS_AUD
// (Access uygulamasının "Application Audience (AUD) Tag" değeri) tanımlıysa panel adresine gelen her istekte
// Cf-Access-Jwt-Assertion başlığı (RS256) Cloudflare'in yayınladığı anahtarlarla doğrulanır; yoksa 403.
// Cloudflare'de "Bypass" olan herkese açık yollar (CF_PUBLIC_RE) ve paylaşım alan adı (SHARE_URL) bu denetimin dışındadır —
// iki liste birbiriyle aynı tutulmalı (Cloudflare › Access › "Infy Panel - herkese açık yollar").
import crypto from 'node:crypto';

export const CF_PUBLIC_RE = /^\/(s\/|api\/s\/|portal\.html$|styles\.css$|infy-logo[\w-]*\.png$|favicon\.ico$|uploads\/|api\/client\/|api\/public\/|api\/integrations\/meta\/webhook$|api\/health$|\.well-known\/)/;

export function cfAccess({ team = process.env.CF_ACCESS_TEAM_DOMAIN, aud = process.env.CF_ACCESS_AUD, fetchImpl = fetch } = {}) {
  team = String(team || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const auds = String(aud || '').split(',').map((s) => s.trim()).filter(Boolean);
  const enabled = !!team; // CF_ACCESS_AUD isteğe bağlı: verilmezse yalnız bu takımın (Cloudflare hesabının) imzası, süresi ve yayıncısı denetlenir
  let keys = null, keysAt = 0, loading = null;
  async function loadKeys(force) {
    if (!force && keys && Date.now() - keysAt < 3600_000) return keys;
    if (loading) return loading;
    loading = (async () => {
      try {
        const r = await fetchImpl(process.env.CF_ACCESS_CERTS_URL || `https://${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(8000) });
        const j = await r.json();
        const m = new Map(); for (const k of j.keys || []) { try { m.set(k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })); } catch { /* bozuk anahtar atlanır */ } }
        if (m.size) { keys = m; keysAt = Date.now(); }
      } catch { /* ağ hatası: eldeki anahtarlarla devam */ }
      loading = null; return keys;
    })();
    return loading;
  }
  const b64 = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  async function verify(token) {
    const parts = String(token || '').split('.'); if (parts.length !== 3) return null;
    let h, p; try { h = JSON.parse(b64(parts[0]).toString()); p = JSON.parse(b64(parts[1]).toString()); } catch { return null; }
    if (h.alg !== 'RS256') return null;
    let ks = await loadKeys(false); let key = ks?.get(h.kid);
    if (!key) { ks = await loadKeys(true); key = ks?.get(h.kid); } // anahtar döndürüldüyse yeniden çek
    if (!key) return null;
    const ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, b64(parts[2]));
    if (!ok) return null;
    const now = Math.floor(Date.now() / 1000);
    if (!(p.exp > now - 30) || (p.nbf && p.nbf > now + 30)) return null;
    const pa = Array.isArray(p.aud) ? p.aud : [p.aud];
    if (auds.length && !pa.some((a) => auds.includes(a))) return null;
    if (p.iss !== `https://${team}`) return null;
    return { email: p.email || null, sub: p.sub || null };
  }
  // true → istek geçebilir; false → 403
  async function check(req, pathname) {
    if (!enabled) return true;
    if (CF_PUBLIC_RE.test(pathname)) return true;
    if (/^Bearer\s+infy_/i.test(String(req.headers.authorization || ''))) return true; // kişisel API anahtarı (Claude bağlantısı) kendi doğrulamasını yapar
    return !!(await verify(req.headers['cf-access-jwt-assertion']));
  }
  if (enabled) loadKeys(false);
  return { enabled, check, verify, team };
}
