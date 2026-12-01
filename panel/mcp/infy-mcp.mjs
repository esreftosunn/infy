#!/usr/bin/env node
// Infy Ajans Paneli — Claude masaüstü bağlantısı (MCP, stdio)
// Claude uygulaması bu dosyayı başlatır; araçlar panelin /api uçlarını kişisel API anahtarıyla çağırır.
// Rol yetkileri panelde uygulanır (alış fiyatı yalnızca yetkili rollere döner). Ek bağımlılık yoktur.
//   INFY_URL   panel adresi (varsayılan http://localhost:3030)
//   INFY_TOKEN Ayarlar › Güvenlik › Claude bağlantısı ekranında oluşturulan anahtar (infy_…)
import readline from 'node:readline';

const BASE = (process.env.INFY_URL || 'http://localhost:3030').replace(/\/$/, '');
const TOKEN = process.env.INFY_TOKEN || '';
const MAX_TEXT = 60_000;
const log = (...a) => process.stderr.write('[infy-mcp] ' + a.join(' ') + '\n');

async function api(path, { method = 'GET', body } = {}) {
  if (!TOKEN) throw new Error('INFY_TOKEN tanımlı değil. Panelde Güvenlik › Claude bağlantısı ekranından anahtar oluşturup Claude ayarına ekle.');
  let r;
  try {
    r = await fetch(BASE + '/api' + path, { method, headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new Error(`Panele ulaşılamadı (${BASE}). Panel açık mı? Masaüstündeki "Paneli Başlat.command" ile başlat.`);
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Panel hatası (HTTP ${r.status})`);
  return d;
}
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])); const s = p.toString(); return s ? '?' + s : ''; };
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const id = { type: 'integer', minimum: 1 };

// ---- Araçlar ----
const TOOLS = [
  { name: 'bugun_ozeti', description: 'Bugünün iş özeti: geciken içerikler, bitmek üzere olan kullanım hakları, takip tarihi gelen markalar, bugünkü görevler, bekleyen influencer ödemeleri, cevap bekleyen teklifler, eksik verili raporlar.', inputSchema: { type: 'object', properties: {} },
    run: () => api('/briefing') },
  { name: 'markalari_listele', description: 'Markaları listeler (sektör, tahmini bütçe, sonraki adım, takip tarihi).', inputSchema: { type: 'object', properties: { arama: { type: 'string', description: 'Marka adı ya da sektörde geçen kelime' } } },
    run: (a) => api('/brands' + qs({ q: a.arama })) },
  { name: 'marka_detayi', description: 'Bir markanın iletişim kişileri, görüşme geçmişi, fırsatları, teklifleri, kampanyaları.', inputSchema: { type: 'object', properties: { marka_id: id }, required: ['marka_id'] },
    run: (a) => api('/brands/' + a.marka_id) },
  { name: 'influencer_ara', description: 'Influencer havuzunda arama. Hesaplar (takipçi, ER, ortalama izlenme) ve satış fiyatları döner; alış fiyatı yalnızca yetkili rollerde.', inputSchema: { type: 'object', properties: { arama: { type: 'string' }, sehir: { type: 'string' }, kategori: { type: 'string' }, platform: { type: 'string', enum: ['instagram', 'tiktok', 'youtube'] }, min_takipci: { type: 'integer' }, max_takipci: { type: 'integer' }, limit: { type: 'integer', default: 30 } } },
    run: async (a) => { const rows = await api('/influencers' + qs({ q: a.arama, city: a.sehir, category: a.kategori, platform: a.platform, min: a.min_takipci, max: a.max_takipci }));
      return { toplam: rows.length, sonuclar: rows.slice(0, a.limit || 30).map((i) => ({ ...pick(i, ['id', 'name', 'city', 'categories', 'availability', 'manager']), hesaplar: i.accounts.map((x) => pick(x, ['platform', 'handle', 'followers', 'er', 'avg_views'])), fiyatlar: i.prices.map((p) => pick(p, ['item_type', 'sell_price', 'buy_price', 'currency'])) })) }; } },
  { name: 'influencer_detayi', description: 'Bir influencer’ın profili, hesapları, fiyatları ve karnesi (zamanında teslim, revizyon, ortalama ER, puan).', inputSchema: { type: 'object', properties: { influencer_id: id }, required: ['influencer_id'] },
    run: async (a) => ({ profil: await api('/influencers/' + a.influencer_id), karne: await api(`/influencers/${a.influencer_id}/scorecard`) }) },
  { name: 'influencer_oner', description: 'Bütçeye ve kriterlere göre en verimli influencer’ları önerir (1.000 TL başına beklenen etkileşim).', inputSchema: { type: 'object', properties: { butce: { type: 'number' }, adet: { type: 'integer', default: 5 }, sehir: { type: 'string' }, kategori: { type: 'string' }, icerik_turu: { type: 'string', enum: ['reels', 'story', 'tiktok', 'youtube'], default: 'reels' } } },
    run: (a) => api('/recommend' + qs({ budget: a.butce, n: a.adet, city: a.sehir, category: a.kategori, item_type: a.icerik_turu })) },
  { name: 'teklifleri_listele', description: 'Teklifleri ve PDF sunum tekliflerini listeler (marka, paket, sürüm, durum, KDV hariç tutar).', inputSchema: { type: 'object', properties: { marka_id: { type: 'integer' } } },
    run: async (a) => { const [q, p] = await Promise.all([api('/quotes'), api('/proposals')]);
      return { teklifler: q.filter((x) => !a.marka_id || x.brand_id === a.marka_id).map((x) => pick(x, ['id', 'brand', 'package_name', 'version', 'status', 'net', 'total', 'currency', 'influencers', 'created_at', 'approved_at'])),
        pdf_sunumlar: p.filter((x) => !a.marka_id || x.brand_id === a.marka_id).map((x) => pick(x, ['id', 'brand_name', 'title', 'version', 'net_total', 'currency', 'unique_influencers', 'quote_id', 'created_at'])) }; } },
  { name: 'teklif_detayi', description: 'Bir teklifin satırları, toplamları ve sürüm geçmişi.', inputSchema: { type: 'object', properties: { teklif_id: id }, required: ['teklif_id'] },
    run: (a) => api('/quotes/' + a.teklif_id) },
  { name: 'kampanyalari_listele', description: 'Kampanyaları listeler (marka, durum, tarihler, sorumlu).', inputSchema: { type: 'object', properties: {} },
    run: async () => (await api('/campaigns')).map((c) => pick(c, ['id', 'name', 'brand', 'status', 'start_date', 'end_date', 'owner', 'currency'])) },
  { name: 'kampanya_detayi', description: 'Bir kampanyanın içerikleri (aşama, yayın tarihi, performans) ve sonuç raporu (izlenme, etkileşim, CPM).', inputSchema: { type: 'object', properties: { kampanya_id: id }, required: ['kampanya_id'] },
    run: async (a) => { const c = await api('/campaigns/' + a.kampanya_id); const r = await api(`/campaigns/${a.kampanya_id}/report`);
      return { kampanya: pick(c, ['id', 'name', 'brand', 'status', 'start_date', 'end_date', 'brief', 'finance']), icerikler: (c.deliverables || []).map((d) => pick(d, ['id', 'influencer', 'type', 'status', 'due_date', 'publish_date', 'link', 'metrics', 'usage_end'])), sonuc_raporu: pick(r, ['totals', 'deliverables', 'meta_ads']) }; } },
  { name: 'raporlari_listele', description: 'Instagram sonuç raporlarını listeler.', inputSchema: { type: 'object', properties: { marka_id: { type: 'integer' } } },
    run: (a) => api('/reports' + qs({ brand_id: a.marka_id })) },
  { name: 'rapor_detayi', description: 'Bir raporun videoları, kişi bazında sıralamaları (izlenme, beğeni, yorum, kaydetme, gönderme), toplu sonuçları ve geçmiş iş birliklerine göre karşılaştırması.', inputSchema: { type: 'object', properties: { rapor_id: id }, required: ['rapor_id'] },
    run: async (a) => { const v = await api('/reports/' + a.rapor_id); return pick(v, ['id', 'title', 'brand', 'campaign', 'period_start', 'period_end', 'totals', 'people', 'rankings', 'comparison', 'brand_comparison', 'gaps', 'ai']); } },
  { name: 'gecmis_performans', description: 'Raporlar ve kampanya içeriklerinden üreticilerin ve markaların geçmiş performans özeti (ortalama izlenme, etkileşim, eğilim).', inputSchema: { type: 'object', properties: { marka_id: { type: 'integer' } } },
    run: (a) => api('/insights' + qs({ brand_id: a.marka_id })) },
  { name: 'gorevleri_listele', description: 'Görevler (yapılacak / yapılıyor / yapıldı). ekip=true ise tüm ekibin görevleri (yetki varsa).', inputSchema: { type: 'object', properties: { ekip: { type: 'boolean' } } },
    run: async (a) => { const t = await api('/tasks' + qs({ scope: a.ekip ? 'team' : '' })); const f = (x) => pick(x, ['id', 'title', 'due_date', 'status', 'campaign', 'assignee']); return { yapilacak: t.todo.map(f), yapiliyor: t.in_progress.map(f), yapildi: t.done.map(f) }; } },
  { name: 'gorev_ekle', description: 'Panele yeni görev ekler (Yapılacaklar). Kullanıcı açıkça istediğinde kullan.', inputSchema: { type: 'object', properties: { baslik: { type: 'string' }, son_tarih: { type: 'string', description: 'YYYY-AA-GG' }, kampanya_id: { type: 'integer' } }, required: ['baslik'] },
    run: (a) => api('/tasks', { method: 'POST', body: { title: a.baslik, due_date: a.son_tarih, campaign_id: a.kampanya_id } }) },
  { name: 'influencer_odemeleri', description: 'Influencer ödemeleri: bekleyen, vadesi gelen, ödenen.', inputSchema: { type: 'object', properties: {} },
    run: () => api('/payables') },
  { name: 'icerik_takvimi', description: 'Bir ayın içerik takvimi (teslim ve yayın tarihleri, gecikenler).', inputSchema: { type: 'object', properties: { ay: { type: 'string', description: 'YYYY-AA (boşsa bu ay)' } } },
    run: (a) => api('/calendar' + qs({ month: a.ay })) },
];

// ---- JSON-RPC (MCP stdio) ----
const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
const INSTRUCTIONS = 'Infy Ajans Paneli (İstanbul; kafe/restoran ağırlıklı influencer ve sosyal medya ajansı) verilerine erişim. Türkçe cevap ver. Sayıları araçlardan gelen veriye dayandır, uydurma. Alış fiyatı ve marj iç bilgidir; müşteriye gidecek metinlere ekleme. Boş alan veri yok demektir, sıfır değildir.';

async function handle(msg) {
  const { id: mid, method, params = {} } = msg;
  if (method === 'initialize') return reply(mid, { protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'infy-panel', version: '1.0.0' }, instructions: INSTRUCTIONS });
  if (method === 'ping') return reply(mid, {});
  if (method === 'tools/list') return reply(mid, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method === 'tools/call') {
    const t = TOOLS.find((x) => x.name === params.name);
    if (!t) return fail(mid, -32602, 'Bilinmeyen araç: ' + params.name);
    try {
      const out = await t.run(params.arguments || {});
      let text = JSON.stringify(out, null, 1);
      if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + '\n… (çıktı kısaltıldı; daha dar bir filtreyle tekrar sor)';
      return reply(mid, { content: [{ type: 'text', text }] });
    } catch (e) {
      return reply(mid, { content: [{ type: 'text', text: 'Hata: ' + e.message }], isError: true });
    }
  }
  if (mid !== undefined && mid !== null) return fail(mid, -32601, 'Desteklenmeyen yöntem: ' + method);
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Geçersiz JSON' } }); }
  Promise.resolve(handle(msg)).catch((e) => { log(e.stack || e); if (msg.id != null) fail(msg.id, -32603, 'İç hata'); });
});
rl.on('close', () => process.exit(0));
log('hazır →', BASE);
