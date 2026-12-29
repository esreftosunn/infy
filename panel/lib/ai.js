// Infy Asistan — Claude (Anthropic Messages API) bağlantısı.
// Paket gerektirmez: Node'un yerleşik fetch'i ile https://api.anthropic.com/v1/messages çağrılır.
// Yapılandırılmış çıktı: output_config.format = { type: 'json_schema', schema } (beta değil, başlık gerekmez).

export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5';
export const DEFAULT_CLAUDE_FAST_MODEL = 'claude-haiku-5-5';
const ANTHROPIC_VERSION = '2023-06-01';

// Claude JSON çıktılarında desteklenmeyen sınır anahtarları kaldırılır; her nesneye additionalProperties:false eklenir.
const UNSUPPORTED = ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength', 'multipleOf'];
export function sanitizeSchema(schema) {
  if (Array.isArray(schema)) return schema.map(sanitizeSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (UNSUPPORTED.includes(k)) continue;
    out[k] = typeof v === 'object' ? sanitizeSchema(v) : v;
  }
  const isObj = out.type === 'object' || (Array.isArray(out.type) && out.type.includes('object'));
  if (isObj && out.properties && out.additionalProperties === undefined) out.additionalProperties = false;
  return out;
}

// OpenAI Responses biçimindeki girdiyi (metin veya [{role, content:[input_text|input_image]}]) Claude mesajlarına çevirir.
export function toClaudeMessages(input) {
  if (typeof input === 'string') return [{ role: 'user', content: input }];
  if (!Array.isArray(input)) return [{ role: 'user', content: JSON.stringify(input) }];
  return input.map((m) => {
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    if (typeof m.content === 'string') return { role, content: m.content };
    const content = (m.content || []).map((part) => {
      if (part.type === 'input_text' || part.type === 'text') return { type: 'text', text: String(part.text || '') };
      if (part.type === 'input_image' || part.type === 'image') {
        const url = String(part.image_url || part.url || '');
        const dm = /^data:(image\/(?:png|jpe?g|gif|webp));base64,(.+)$/i.exec(url);
        if (dm) return { type: 'image', source: { type: 'base64', media_type: dm[1].toLowerCase().replace('jpg', 'jpeg'), data: dm[2] } };
        if (/^https:\/\//i.test(url)) return { type: 'image', source: { type: 'url', url } };
        throw Object.assign(new Error('Desteklenmeyen görsel biçimi'), { status: 400, local: true });
      }
      return { type: 'text', text: typeof part === 'string' ? part : JSON.stringify(part) };
    });
    return { role, content };
  });
}

// API hatalarını kullanıcıya gösterilecek Türkçe mesaja çevirir: { code, message }
export function mapClaudeError(status, body, model) {
  const type = body?.error?.type || '';
  const msg = String(body?.error?.message || '');
  if (status === 401 || type === 'authentication_error') return { code: 502, message: 'Claude API anahtarı geçersiz ya da iptal edilmiş. Ayarlar › Entegrasyonlar › Infy Asistan (yapay zekâ) kartından anahtarı yeniden girin.' };
  if (status === 403 || type === 'permission_error') return { code: 502, message: 'Claude API anahtarının bu modele veya işleme izni yok.' };
  if (/credit balance|billing|purchase credits/i.test(msg) || status === 402) return { code: 402, message: 'Claude API kredisi yetersiz. Claude Console › Billing ekranından kredi ekleyin veya Max planının aylık API kredisinin Console kuruluşuna bağlı olduğunu kontrol edin.' };
  if (status === 404 || type === 'not_found_error') return { code: 400, message: `Claude modeli (${model}) bulunamadı. ANTHROPIC_MODEL ayarını kontrol edin.` };
  if (status === 413 || type === 'request_too_large') return { code: 413, message: 'Gönderilen içerik Claude için çok büyük. Metni veya görseli küçültüp tekrar deneyin.' };
  if (status === 429 || type === 'rate_limit_error') return { code: 429, message: 'Claude istek hız sınırına ulaşıldı. Kısa bir süre bekleyip tekrar deneyin.' };
  if (status === 529 || type === 'overloaded_error') return { code: 503, message: 'Claude şu an yoğun. Birkaç saniye sonra tekrar deneyin.' };
  if (status === 400 && /too complex/i.test(msg)) return { code: 500, message: 'Yanıt şeması Claude için fazla karmaşık (geliştirici hatası).' };
  if (status >= 500) return { code: 502, message: 'Claude sunucusunda geçici bir hata oluştu. Tekrar deneyin.' };
  return { code: 502, message: 'Claude isteği başarısız oldu: ' + (msg || `HTTP ${status}`) };
}

/**
 * Claude'u çağırır. schema verilirse JSON döner, verilmezse düz metin.
 * @returns {Promise<{ model: string, data: any, usage?: object }>}
 */
export async function callClaude({ apiKey, model = DEFAULT_CLAUDE_MODEL, baseUrl = 'https://api.anthropic.com', instructions, input, schema, maxTokens, timeoutMs = 90_000, fetchImpl = fetch, tools }) {
  const body = {
    model,
    max_tokens: maxTokens || (schema ? 8192 : 2048),
    messages: toClaudeMessages(input),
  };
  if (instructions) body.system = instructions;
  if (schema) body.output_config = { format: { type: 'json_schema', schema: sanitizeSchema(schema) } };
  if (tools) body.tools = tools; // sunucu araçları (ör. web_search); pause_turn gelirse tur devam ettirilir
  let r, d, usage = { input_tokens: 0, output_tokens: 0 };
  for (let hop = 0; hop < 4; hop++) {
  try {
    r = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw Object.assign(new Error(timeout ? 'Claude yanıtı zaman aşımına uğradı. Tekrar deneyin.' : 'Claude API’ye bağlanılamadı. Sunucunun internet bağlantısını kontrol edin.'), { code: timeout ? 504 : 503 });
  }
  d = await r.json().catch(() => ({}));
  if (!r.ok) { const m = mapClaudeError(r.status, d, model); throw Object.assign(new Error(m.message), { code: m.code }); }
  usage = { input_tokens: usage.input_tokens + (d.usage?.input_tokens || 0), output_tokens: usage.output_tokens + (d.usage?.output_tokens || 0) };
  if (d.stop_reason !== 'pause_turn' || !tools) break;
  body.messages = [...body.messages, { role: 'assistant', content: d.content }];
  }
  if (d.stop_reason === 'refusal') throw Object.assign(new Error('Claude bu isteği yanıtlamadı. Metni kontrol edip tekrar deneyin.'), { code: 422 });
  if (d.stop_reason === 'max_tokens') throw Object.assign(new Error('Claude yanıtı uzunluk sınırında kesildi. Daha kısa bir metinle tekrar deneyin.'), { code: 502 });
  const text = (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (!text) throw Object.assign(new Error('Claude boş yanıt döndürdü. Tekrar deneyin.'), { code: 502 });
  if (!schema) return { model: d.model || model, data: text, usage };
  try { return { model: d.model || model, data: JSON.parse(text), usage }; }
  catch { throw Object.assign(new Error('Claude yanıtı beklenen biçimde değil. Tekrar deneyin.'), { code: 502 }); }
}
