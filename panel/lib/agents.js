// Infy Ajans Paneli — Sanal Yönetim (yapay zekâ ajanlarından oluşan yönetim masası)
// Akış: Eşref yazar/söyler → CEO komutu analiz edip ilgili ajan(lar)a görev verir → ajanlar panel verisiyle çalışır →
// CEO çıktıları denetler (tutarsızlık, hata, ortak strateji, ajan puanı) → taslak/görev/fatura önerileri onay kutusuna düşer.
// Kurallar: ajanlar hiçbir şeyi kendisi göndermez, ödemez, silmez, Paraşüt'e yazmaz. Fatura yalnızca Eşref "Onayla" deyince kesilir.
// Veri, komutu veren kullanıcının rol yetkisiyle toplanır; müşteriye gidecek taslaklarda alış/marj/iç not yer almaz.
import { toFile } from 'openai';

const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const clip = (v, n) => String(v ?? '').slice(0, n);
const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- Ekip: oturma planı, sorumluluklar, veri kapsamı ----------
// seat: bas (masanın başı) | sag-N | sol-N | ayak-N (N: 1 = CEO'ya en yakın)
// model: main (Sonnet) | fast (Haiku); kapsam: ajanın göreceği panel verisi; maliyet: alış/maliyet görebilir (kullanıcının yetkisi de gerekir)
// Komutta geçen şehir (81 il; “Mersin'den”, “Mersinli”, “Mersin'de” gibi ekler) → şehir kitlesi verisi (Meta: etkileşen hesapların ilk 5 şehri)
const TR_ILLER = 'Adana Adıyaman Afyonkarahisar Ağrı Aksaray Amasya Ankara Antalya Ardahan Artvin Aydın Balıkesir Bartın Batman Bayburt Bilecik Bingöl Bitlis Bolu Burdur Bursa Çanakkale Çankırı Çorum Denizli Diyarbakır Düzce Edirne Elazığ Erzincan Erzurum Eskişehir Gaziantep Giresun Gümüşhane Hakkari Hatay Iğdır Isparta İstanbul İzmir Kahramanmaraş Karabük Karaman Kars Kastamonu Kayseri Kilis Kırıkkale Kırklareli Kırşehir Kocaeli Konya Kütahya Malatya Manisa Mardin Mersin Muğla Muş Nevşehir Niğde Ordu Osmaniye Rize Sakarya Samsun Şanlıurfa Siirt Sinop Sivas Şırnak Tekirdağ Tokat Trabzon Tunceli Uşak Van Yalova Yozgat Zonguldak'.split(' ');
const foldC = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
export function cityInText(text) {
  const words = foldC(text).split(/[^a-z0-9]+/).filter(Boolean);
  const SUF = /^(|da|de|ta|te|dan|den|tan|ten|li|lu|lular|liler|daki|deki|taki|teki|ya|ye|a|e|in|un|nin|nun|i|u|yi|yu)$/; // Mersin, Mersin'den/Mersinden, Mersinli…
  for (const il of TR_ILLER) { const k = foldC(il); if (words.some((w) => w.startsWith(k) && SUF.test(w.slice(k.length)))) return il; }
  return null;
}
export const AGENTS = [
  { key: 'ceo', ad: 'Atlas', unvan: 'CEO', dept: 'Yönetim', emoji: '👑', seat: 'bas', model: 'main', kapsam: ['ozet', 'ajanlar'],
    sorumluluk: ['Komutlarını analiz edip ilgili ajanlara yönlendirir', 'Ajanların yaptığı her işi denetler; tutarsızlık ve hataları bildirir', 'Departmanların çıktısından ortak strateji ve karar raporu çıkarır', 'Ajanlara puan verir, eksik kaldıkları yerde gelişim kuralı yazar'],
    devraldi: ['Operasyon Direktörü: iş önceliği, departman koordinasyonu, yönetimsel öneriler', 'Yönetici Asistanı: ajanlara görev dağıtma'] },
  // Sağ taraf: finans, hukuk, influencer ve operasyon
  { key: 'felix', ad: 'Felix', unvan: 'Finans Direktörü', dept: 'Finans', emoji: '💰', seat: 'sag-1', model: 'main', maliyet: true, perm: 'finance.r', kapsam: ['ozet', 'finans', 'odemeler', 'teklifler', 'kampanyalar'],
    sorumluluk: ['Ajansın mevcut finansal durumunu değerlendirir', 'Ön muhasebe: gelir-gider, tahsilat ve influencer ödemelerini takip eder', '“Şu firmaya fatura keselim” dediğinde tekliflerden seçenek getirir, tutarı tekliften kurar, açıklama ve tevkifatı (3/10 – 625 Ticari reklam) sorar, taslağı onaya sunar; onaylarsan Paraşüt’te keser', 'Vadesi yaklaşan/geçen faturaları, beklenen gelirleri ve nakit akışını raporlar', 'Proje ve marka bazlı kârlılık çıkarır', 'Ödeme hatırlatma maili taslağı hazırlar', 'Kayıtlı vergi/muhasebe tarihlerini hatırlatır'] },
  { key: 'oscar', ad: 'Oscar', unvan: 'Bütçe ve Fiyatlandırma', dept: 'Finans', emoji: '🧮', seat: 'sag-2', model: 'main', maliyet: true, kapsam: ['ozet', 'teklifler', 'influencerlar', 'kampanyalar'],
    sorumluluk: ['Influencer maliyetlerini ve stopajı hesaplar', 'Ajans hizmet bedeli ve minimum satış fiyatı önerir', 'Pazarlık payı ve alternatif bütçe senaryoları hazırlar', 'Müşteri bütçesine uygun influencer kombinasyonu kurar', 'Düşük kârlı tekliflerde uyarır'] },
  { key: 'themis', ad: 'Themis', unvan: 'Hukuk ve Uyum', dept: 'Hukuk', emoji: '⚖️', seat: 'sag-3', model: 'main', kapsam: ['ozet', 'sozlesmeler', 'haklar', 'kampanyalar'],
    sorumluluk: ['Ajans–marka ve ajans–influencer sözleşme taslağı hazırlar', 'İçerik ve Meta reklam kullanım süreleri ile münhasırlığı takip eder', 'Reklam bildirimini (#reklam / #işbirliği) kontrol eder', 'Sağlık gibi hassas sektörleri işaretler', 'Hukuki inceleme gereken durumları bildirir (son söz hukuk danışmanında)'] },
  { key: 'mira', ad: 'Mira', unvan: 'Influencer Keşif', dept: 'Influencer', emoji: '🔎', seat: 'sag-4', model: 'fast', kapsam: ['ozet', 'influencerlar', 'basvurular', 'izleme'],
    sorumluluk: ['Kategori, şehir ve bütçeye göre influencer listeleri çıkarır', 'Yükselişteki üreticileri ve UGC/barter adaylarını önerir', 'Influencer başvurularını değerlendirir', 'Havuzdaki eksik/eski verileri işaretler', 'Markaya uygun üreticileri önerir'] },
  { key: 'leo', ad: 'Leo', unvan: 'Influencer Analiz', dept: 'Influencer', emoji: '📊', seat: 'sag-5', model: 'main', kapsam: ['ozet', 'influencerlar', 'raporlar', 'kampanyalar'],
    sorumluluk: ['Ortalama/medyan izlenme ve etkileşimi yorumlar, viral sapmayı ayıklar', 'Reklamlı ve organik içerik performansını karşılaştırır', 'Şüpheli etkileşimi ve takipçi/izlenme dengesizliğini işaretler', 'Tahmini CPM/CPV/CPE ve bütçe-performans uyumunu hesaplar', 'Alternatif influencer önerir'] },
  { key: 'lina', ad: 'Lina', unvan: 'Influencer İlişkileri', dept: 'Influencer', emoji: '📱', seat: 'sag-6', model: 'fast', kapsam: ['ozet', 'influencerlar', 'odemeler', 'icerikler', 'cekimler'],
    sorumluluk: ['Influencerlardan bütçe ve müsaitlik talebi için mesaj taslağı hazırlar', 'Pazarlık önerisi çıkarır', 'İçerik teslim ve revize süreçlerini takip eder', 'Ödeme durumu hakkında bilgilendirme taslağı hazırlar'] },
  { key: 'maya', ad: 'Maya', unvan: 'Kampanya Yöneticisi', dept: 'Kampanya', emoji: '📋', seat: 'sag-7', model: 'fast', kapsam: ['ozet', 'kampanyalar', 'icerikler', 'cekimler', 'gorevler'],
    sorumluluk: ['Kampanya takvimi ve influencer bazlı görev planı kurar', 'Brief, çekim, onay, revize ve paylaşım tarihlerini takip eder', 'Teslim tarihi aşılacak işleri ve operasyonel riskleri önceden bildirir', 'Yayın bağlantıları ve istatistik teslimlerini toplar, kapanışı yönetir'],
    devraldi: ['Operasyon Direktörü: teslim tarihi ve operasyonel risk takibi'] },
  { key: 'kaan', ad: 'Kaan', unvan: 'Prodüksiyon ve Etkinlik', dept: 'Kampanya', emoji: '🎬', seat: 'sag-8', model: 'fast', kapsam: ['ozet', 'cekimler', 'kampanyalar'],
    sorumluluk: ['Çekim planı ve shot list hazırlar', 'Mekân, ekip ve ekipman ihtiyacını çıkarır', 'Etkinlik akışı, davetli listesi ve gün kontrol listesi hazırlar', 'Organizasyon bütçesi taslağı çıkarır'] },
  { key: 'neo', ad: 'Neo', unvan: 'Otomasyon ve Sistem', dept: 'Teknoloji', emoji: '🤖', seat: 'sag-9', model: 'fast', kapsam: ['ozet', 'sistem', 'ajanlar'],
    sorumluluk: ['Entegrasyonların (Paraşüt, Meta, Gmail, Canva) durumunu kontrol eder', 'Başarısız işleri ve eksik/hatalı kayıtları işaretler', 'Ajanların yapay zekâ kullanım maliyetini takip eder', 'Yeni otomasyon önerir'] },
  // Sol taraf: pazarlama, müşteri, kreatif ve veri
  { key: 'aras', ad: 'Aras', unvan: 'Pazarlama Direktörü', dept: 'Pazarlama ve Satış', emoji: '🎯', seat: 'sol-1', model: 'main', kapsam: ['ozet', 'markalar', 'teklifler', 'reddedilen', 'kampanyalar', 'izleme', 'basvurular', 'raporlar'],
    sorumluluk: ['Mevcut ve yeni markalara içerik ve kampanya stratejisi geliştirir', 'Reddedilen tekliflerin nedenini sorar ve alternatif teklif/strateji üretir', 'Satış hedefleri koyar ve hedefe giden stratejiyi kurar', 'Potansiyel markaları araştırır, satış fırsatlarını puanlar', 'Eski müşterilerle yeniden iş fırsatı ve ilk iletişim maili hazırlar'],
    devraldi: ['İş Geliştirme: yeni marka keşfi, fırsat puanlama, ilk iletişim', 'Marka İlişkileri: yenilenebilecek iş birlikleri ve yeni proje fırsatları', 'Trend Araştırma: haftalık potansiyel marka önerisi'] },
  { key: 'ece', ad: 'Ece', unvan: 'Marka İlişkileri', dept: 'Pazarlama ve Satış', emoji: '🤝', seat: 'sol-2', model: 'fast', kapsam: ['ozet', 'markalar', 'teklifler', 'kampanyalar', 'raporlar', 'mailler'],
    sorumluluk: ['Gelen briefleri analiz eder, marka beklentilerini kayda geçirir', 'Teklif dönüşlerini takip eder', 'Müşteri memnuniyetini izler', 'Marka iletişimlerine cevap taslağı hazırlar'] },
  { key: 'luna', ad: 'Luna', unvan: 'Kreatif Direktör', dept: 'Kreatif', emoji: '💡', seat: 'sol-3', model: 'main', kapsam: ['ozet', 'markalar', 'kampanyalar', 'izleme'],
    sorumluluk: ['Markaya özel kampanya ve içerik serisi fikirleri geliştirir', 'Reels/TikTok senaryosu ve ilk 3 saniye kancası yazar', 'Lansman, etkinlik ve özel gün kampanyası kurgular', 'Projelerin kreatif bütünlüğünü denetler'] },
  { key: 'defne', ad: 'Defne', unvan: 'Metin Yazarı', dept: 'Kreatif', emoji: '✍️', seat: 'sol-4', model: 'main', kapsam: ['ozet', 'markalar', 'kampanyalar'],
    sorumluluk: ['Kurumsal mail, teklif metni ve influencer brief’i yazar', 'Instagram açıklaması, Meta reklam metni ve basın bülteni hazırlar', 'WhatsApp iletişim taslakları; Türkçe ve İngilizce'] },
  { key: 'vera', ad: 'Vera', unvan: 'Görsel Yönetmen', dept: 'Kreatif', emoji: '🎨', seat: 'sol-5', model: 'fast', kapsam: ['ozet', 'markalar', 'kampanyalar', 'izleme'],
    sorumluluk: ['Post, Story ve Reels kapağı için görsel yön ve prompt hazırlar', 'Kampanya moodboard’u ve çekim konsepti tarif eder', 'Marka kimliğine uygunluğu kontrol eder (Infy: #E60386, #F6DEFF)'] },
  { key: 'nova', ad: 'Nova', unvan: 'Teklif ve Sunum', dept: 'Kreatif', emoji: '🖥️', seat: 'sol-6', model: 'fast', kapsam: ['ozet', 'teklifler', 'markalar', 'influencerlar'],
    sorumluluk: ['Teklif sunumu için influencer seçimi, sıralama ve sunum metnini hazırlar', 'Teklif tarihini, geçerlilik süresini ve sürüm geçmişini kontrol eder', 'Canva / PDF teklif sunumunun hangi tekliften üretileceğini önerir'] },
  { key: 'mia', ad: 'Mia', unvan: 'Infy Sosyal Medya', dept: 'Infy Pazarlama', emoji: '📣', seat: 'sol-7', model: 'main', kapsam: ['ozet', 'raporlar', 'kampanyalar', 'izleme'],
    sorumluluk: ['Infy Instagram ve LinkedIn içerik takvimi hazırlar', 'Tamamlanan projeleri (verisi doğrulanmış) başarı hikâyesine çevirir', 'Influencer başvuru ve UGC/barter duyurularını planlar', 'Ajansın kendi sosyal medya performansını takip eder'] },
  { key: 'rio', ad: 'Rio', unvan: 'Trend ve Pazar Araştırma', dept: 'Veri ve Strateji', emoji: '🌍', seat: 'sol-8', model: 'main', kapsam: ['ozet', 'izleme', 'markalar'],
    sorumluluk: ['Instagram/TikTok trendleri ve viral formatları özetler', 'Yaklaşan özel günleri ve sektörel fırsatları çıkarır', 'Rakip marka ve ajans çalışmalarını izleme listesinden yorumlar', 'Haftalık kampanya fikri önerir'] },
  { key: 'pixel', ad: 'Pixel', unvan: 'Performans ve Raporlama', dept: 'Veri ve Strateji', emoji: '📈', seat: 'sol-9', model: 'fast', kapsam: ['ozet', 'raporlar', 'kampanyalar', 'icerikler'],
    sorumluluk: ['Tamamlanan kampanyaların görüntülenme, etkileşim, kaydetme, paylaşım verilerini analiz eder', 'CPM, CPE, CPV ve influencer başarı sıralaması çıkarır', 'Gelecek kampanya için öneri yazar'] },
  // Masanın ayak tarafı
  { key: 'ada', ad: 'Ada', unvan: 'Yönetici Asistanı', dept: 'Yönetim', emoji: '🛎️', seat: 'ayak-1', model: 'fast', kapsam: ['ozet', 'gorevler', 'mailler', 'icerikler', 'cekimler', 'teklifler'],
    sorumluluk: ['Günlük iş programını ve sabah özetini hazırlar', 'Önemli ve cevaplanmamış mailleri hatırlatır', 'Geciken işleri takip eder', 'Toplantı öncesi bilgi notu hazırlar, toplantı notlarını görevlere çevirir', 'Gün sonu raporu çıkarır'] },
  { key: 'echo', ad: 'Echo', unvan: 'Kurumsal Hafıza', dept: 'Teknoloji', emoji: '🧠', seat: 'ayak-2', model: 'main', kapsam: ['ozet', 'markalar', 'influencerlar', 'kampanyalar', 'teklifler', 'raporlar', 'gorevler'],
    sorumluluk: ['Panelle ilgili her soruyu kayıtlara dayanarak cevaplar (eski “Infy’ye sor”)', 'Geçmiş teklif, bütçe ve kampanya sonuçlarını bulur', 'Mükerrer ya da eksik kayıtları tespit eder', 'Diğer ajanlara geçmiş bilgi sağlar'],
    devraldi: ['Infy’ye sor: panel verisine dayalı soru-cevap'] },
];
const AG = Object.fromEntries(AGENTS.map((a) => [a.key, a]));
const WORKERS = AGENTS.filter((a) => a.key !== 'ceo').map((a) => a.key);

// ---------- Maliyet (tahmini, USD / milyon token) ----------
const PRICE = [[/opus-5|opus-4-[5-9]/, 4, 20], [/sonnet-5/, 2, 10], [/haiku-5/, 0.10, 0.50], [/opus/, 15, 75], [/sonnet/, 3, 15], [/haiku/, 1, 5], [/gpt-4\.1-mini/, 0.40, 1.60], [/gpt-4\.1-nano/, 0.10, 0.40], [/gpt-4\.1/, 2, 8], [/gpt-4o-mini/, 0.15, 0.60], [/gpt-4o/, 2.5, 10]];
export function costOf(model, tin, tout) {
  if (tin == null && tout == null) return null;
  const p = PRICE.find(([re]) => re.test(String(model || '')));
  if (!p) return null;
  return Math.round(((tin || 0) * p[1] + (tout || 0) * p[2]) / 1e6 * 1e6) / 1e6;
}

// Komut metninden fatura isteğini kural tabanlı yakalar (yapay zekâ yokken de çalışır)
export const isInvoiceAsk = (t) => /fatura/i.test(t) && /(kes|kesel|kesil|düzenle|duzenle|oluştur|olustur|aç|hazırla|hazirla|çıkar|cikar)/i.test(t);

// ---------- Şemalar ----------
const STR = { type: 'string' }; const ARR = (items) => ({ type: 'array', items });
const OBJ = (props) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
const ROUTE_SCHEMA = OBJ({ anlasilan: STR, yanit: STR, gorevler: ARR(OBJ({ ajan: { type: 'string', enum: WORKERS }, baslik: STR, talimat: STR })), fatura: OBJ({ istek: { type: 'boolean' }, marka: STR }) });
const OUT_SCHEMA = OBJ({
  ozet: STR, yanit: STR, bulgular: ARR(STR), oneriler: ARR(STR),
  taslaklar: ARR(OBJ({ tur: { type: 'string', enum: ['mail', 'mesaj', 'metin', 'brief', 'senaryo', 'sozlesme', 'diger'] }, baslik: STR, alici: STR, icerik: STR })),
  yapilacaklar: ARR(OBJ({ baslik: STR, son_tarih: STR })),
  sorular: ARR(OBJ({ soru: STR, teklif_id: { type: 'integer' } })),
  hedefler: ARR(OBJ({ baslik: STR, deger: STR })),
  baglantilar: ARR(OBJ({ tur: { type: 'string', enum: ['marka', 'influencer', 'kampanya', 'teklif', 'rapor'] }, id: { type: 'integer' }, ad: STR })),
  eksik_bilgi: ARR(STR),
  oz_degerlendirme: OBJ({ guclu: STR, eksik: STR }),
});
const AUDIT_SCHEMA = OBJ({ genel: STR, strateji: STR, tutarsizliklar: ARR(STR), hatalar: ARR(STR), sonraki_adimlar: ARR(STR),
  ajan_notlari: ARR(OBJ({ ajan: { type: 'string', enum: WORKERS }, puan: { type: 'integer' }, not: STR, gelisim: STR })) });

export function registerAgents(ctx) {
  const { R, all, one, run, now, today, addDays, r2, need, can, audit, HttpErr, callAI, aiProvider, quoteTotals, FININS, quoteInvoicePlan, postParasutSalesInvoice, getOpenAIClient } = ctx;
  const AI_ERR = 'Sanal Yönetim için yapay zekâ anahtarı gerekli (Ayarlar › Entegrasyonlar › Infy Asistan). Fatura kesme akışı anahtarsız da çalışır.';
  const CAP = () => Number(process.env.AGENTS_MONTHLY_USD || 40);

  // Ek sütun: reddedilen teklifin nedeni (Pazarlama Direktörü sorar, cevap teklife yazılır)
  if (!all('PRAGMA table_info(quotes)').some((c) => c.name === 'lost_reason')) run('ALTER TABLE quotes ADD COLUMN lost_reason TEXT');
  // Sunucu yeniden başladıysa yarım kalan işler hata olarak işaretlenir (tekrar dene ile yeniden çalışır)
  run("UPDATE agent_tasks SET status='hata', error='Sunucu yeniden başladı; “Tekrar dene” ile çalıştır.', finished_at=? WHERE status IN ('sirada','calisiyor')", now());
  run("UPDATE agent_commands SET status='hata', error='Sunucu yeniden başladı', finished_at=? WHERE status IN ('analiz','calisiyor','denetim')", now());

  const owner = (u) => need(u, 'agents.use'); // yalnızca ajans sahibi (owner: '*')
  const monthUsd = (ws) => one("SELECT COALESCE(SUM(cost_usd),0) s FROM agent_tasks WHERE ws=? AND created_at >= ?", ws, today().slice(0, 7) + '-01')?.s || 0;
  const userOf = (id) => one('SELECT id, name, role FROM users WHERE id=?', id);

  // ---------- Panel verisi (kapsam bazında, kullanıcının yetkisiyle) ----------
  const safe = (fn) => { try { return fn(); } catch (e) { return { hata: 'okunamadı: ' + clip(e.message, 80) }; } };
  function collect(u, ws, agent) {
    const cost = !!agent.maliyet && can(u, 'inf.cost');
    const fin = can(u, 'finance.r');
    const t = today();
    const out = {};
    const has = (k) => agent.kapsam.includes(k);
    if (has('ozet')) out.ozet = safe(() => ({
      bugun: t,
      acik_gorev: one("SELECT COUNT(*) n FROM tasks WHERE ws=? AND archived_at IS NULL AND COALESCE(status,'yapilacak')<>'yapildi'", ws).n,
      geciken_icerik: one("SELECT COUNT(*) n FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id WHERE c.ws=? AND d.due_date < ? AND d.status IN ('taslak','ic_kontrol','marka_onayi','revize')", ws, t).n,
      cevap_bekleyen_teklif: one("SELECT COUNT(*) n FROM quotes WHERE ws=? AND status='gönderildi'", ws).n,
      aktif_kampanya: one("SELECT COUNT(*) n FROM campaigns WHERE ws=? AND COALESCE(status,'') NOT IN ('kapandı','iptal')", ws).n,
      marka: one('SELECT COUNT(*) n FROM brands WHERE ws=?', ws).n, influencer: one('SELECT COUNT(*) n FROM influencers WHERE ws=?', ws).n,
    }));
    if (has('markalar')) out.markalar = safe(() => all(`SELECT b.id, b.name, b.sector, b.next_step, b.follow_up,
      (SELECT MAX(created_at) FROM quotes q WHERE q.brand_id=b.id) son_teklif, (SELECT COUNT(*) FROM campaigns c WHERE c.brand_id=b.id) kampanya,
      (SELECT MAX(COALESCE(end_date,start_date)) FROM campaigns c WHERE c.brand_id=b.id) son_kampanya FROM brands b WHERE b.ws=? ORDER BY son_teklif DESC, b.name LIMIT 120`, ws));
    const quoteRow = (q) => {
      const t2 = safe(() => quoteTotals(q, all('SELECT qty, unit_price, unit_cost FROM quote_lines WHERE quote_id=?', q.id)));
      const r = { id: q.id, marka: q.brand, paket: q.package_name, surum: q.version, durum: q.status, olusturma: q.created_at?.slice(0, 10), gonderim: q.sent_at?.slice(0, 10) || null, onay: q.approved_at?.slice(0, 10) || null, red: q.rejected_at?.slice(0, 10) || null, kdv_haric: t2.net, para: q.currency, hizmet_bedeli_yuzde: q.service_fee_pct };
      if (q.lost_reason) r.red_nedeni = q.lost_reason;
      if (cost) { r.maliyet = t2.cost; r.brut_kar = t2.net != null && t2.cost != null ? r2(t2.net - t2.cost) : null; }
      return r;
    };
    if (has('teklifler')) out.teklifler = safe(() => all(`SELECT q.*, b.name brand FROM quotes q JOIN brands b ON b.id=q.brand_id WHERE q.ws=?
      AND q.version=(SELECT MAX(version) FROM quotes x WHERE x.opportunity_id IS q.opportunity_id AND x.package_name IS q.package_name AND x.brand_id=q.brand_id) ORDER BY q.id DESC LIMIT 70`, ws).map(quoteRow));
    if (has('reddedilen')) out.reddedilen_teklifler = safe(() => all("SELECT q.*, b.name brand FROM quotes q JOIN brands b ON b.id=q.brand_id WHERE q.ws=? AND q.status='reddedildi' ORDER BY COALESCE(q.rejected_at, q.created_at) DESC LIMIT 25", ws).map((q) => ({
      ...quoteRow(q), kalemler: all('SELECT l.item_type, l.qty, i.name influencer FROM quote_lines l LEFT JOIN influencers i ON i.id=l.influencer_id WHERE l.quote_id=? LIMIT 30', q.id) })));
    if (has('kampanyalar')) out.kampanyalar = safe(() => all("SELECT c.*, b.name brand FROM campaigns c JOIN brands b ON b.id=c.brand_id WHERE c.ws=? ORDER BY c.id DESC LIMIT 40", ws).map((c) => {
      const ds = all('SELECT d.status, d.due_date, d.publish_date FROM deliverables d WHERE d.campaign_id=?', c.id);
      const row = { id: c.id, ad: c.name, marka: c.brand, durum: c.status, baslangic: c.start_date, bitis: c.end_date, icerik: ds.length, yayinda: ds.filter((d) => d.status === 'yayinda').length,
        geciken: ds.filter((d) => d.due_date && d.due_date < t && d.status !== 'yayinda').length, brief: clip(c.brief, 300) };
      if (fin && agent.maliyet && ctx.campaignFinance) { const f = safe(() => ctx.campaignFinance(c)); if (!f.hata) row.finans = { onayli_gelir: f.approved, tahsil: f.collected, brut_kar: f.gross_profit, marj: f.gross_margin }; }
      return row;
    }));
    if (has('icerikler') || has('haklar')) out.icerikler = safe(() => all(`SELECT d.id, d.type, d.status, d.due_date, d.publish_date, d.usage_end, d.paid_ad_permission, c.name kampanya, b.name marka, i.name influencer
      FROM deliverables d JOIN campaigns c ON c.id=d.campaign_id JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=d.influencer_id
      WHERE c.ws=? AND (d.status <> 'yayinda' OR d.usage_end >= ? OR d.publish_date >= ?) ORDER BY COALESCE(d.due_date, d.publish_date) LIMIT 80`, ws, t, addDays(-14)));
    if (has('influencerlar')) out.influencerlar = safe(() => all('SELECT id, name, city, categories, availability FROM influencers WHERE ws=? ORDER BY name LIMIT 200', ws).map((i) => ({
      id: i.id, ad: i.name, sehir: i.city, kategori: i.categories, musaitlik: i.availability,
      hesaplar: all('SELECT platform, handle, followers, er, avg_views FROM accounts WHERE influencer_id=?', i.id),
      fiyatlar: all(`SELECT item_type, sell_price${cost ? ', buy_price' : ''}, currency FROM prices WHERE influencer_id=? AND id IN (SELECT MAX(id) FROM prices WHERE influencer_id=? GROUP BY item_type)`, i.id, i.id) })));
    if (has('raporlar')) out.raporlar = safe(() => all(`SELECT r.id, r.title, r.period_start, r.period_end, b.name marka, (SELECT COUNT(*) FROM report_posts p WHERE p.report_id=r.id) video,
      (SELECT SUM(views) FROM report_posts p WHERE p.report_id=r.id) izlenme, (SELECT SUM(likes) FROM report_posts p WHERE p.report_id=r.id) begeni,
      (SELECT SUM(saves) FROM report_posts p WHERE p.report_id=r.id) kaydetme, (SELECT SUM(shares) FROM report_posts p WHERE p.report_id=r.id) paylasim
      FROM reports r JOIN brands b ON b.id=r.brand_id WHERE r.ws=? ORDER BY r.id DESC LIMIT 30`, ws));
    if (has('gorevler')) out.gorevler = safe(() => all(`SELECT t.id, t.title, t.due_date, t.status, us.name sorumlu FROM tasks t LEFT JOIN users us ON us.id=t.assignee_id WHERE t.ws=? AND t.archived_at IS NULL AND COALESCE(t.status,'yapilacak')<>'yapildi' ORDER BY t.due_date IS NULL, t.due_date LIMIT 60`, ws));
    if (has('finans') && fin) out.finans = safe(() => (FININS?.financeAiInput ? JSON.parse(FININS.financeAiInput(u, ws)) : null));
    if (has('finans') && fin) out.acik_faturalar = safe(() => all('SELECT invoice_no, contact_name, issue_date, due_date, currency, net_total, gross_total, remaining FROM parasut_invoices WHERE ws=? AND cancelled=0 AND remaining > 0 ORDER BY due_date LIMIT 40', ws));
    if (has('odemeler') && can(u, 'inf.cost')) out.influencer_odemeleri = safe(() => all("SELECT p.amount, p.currency, p.due_date, p.status, p.doc_type, p.doc_received, i.name influencer, c.name kampanya FROM influencer_payables p JOIN influencers i ON i.id=p.influencer_id JOIN campaigns c ON c.id=p.campaign_id WHERE p.ws=? AND p.status='bekliyor' ORDER BY p.due_date LIMIT 50", ws));
    if (has('cekimler')) out.cekimler = safe(() => all(`SELECT s.date, s.start_time, s.status, s.title, s.location, i.name influencer, b.name marka FROM shoots s LEFT JOIN influencers i ON i.id=s.influencer_id LEFT JOIN brands b ON b.id=s.brand_id
      WHERE s.ws=? AND (s.date IS NULL OR s.date >= ?) ORDER BY s.date IS NULL, s.date LIMIT 40`, ws, addDays(-3)));
    if (has('sozlesmeler')) out.sozlesmeler = safe(() => all('SELECT c.id, c.title, c.template_name, c.created_at, b.name marka, i.name influencer FROM contracts c LEFT JOIN brands b ON b.id=c.brand_id LEFT JOIN influencers i ON i.id=c.influencer_id WHERE c.ws=? ORDER BY c.id DESC LIMIT 30', ws));
    if (has('basvurular')) out.basvurular = safe(() => all("SELECT kind, name, brand_name, category, followers, social, created_at, substr(message,1,200) mesaj FROM applications WHERE ws=? AND status='yeni' ORDER BY id DESC LIMIT 30", ws));
    if (has('izleme')) out.izlenen_profiller = safe(() => all('SELECT handle, kind, name, meta_at, meta_data FROM watch_profiles WHERE ws=? ORDER BY id DESC LIMIT 25', ws).map((w) => {
      const md = J(w.meta_data, {}); return { hesap: '@' + w.handle, tur: w.kind, ad: w.name, takipci: md.followers ?? null, paylasim: md.media_count ?? null, ort_begeni: md.avg_likes ?? null, ort_yorum: md.avg_comments ?? null, veri_tarihi: w.meta_at?.slice(0, 10) || null };
    }));
    if (has('mailler')) out.ayiklanan_mailler = safe(() => all('SELECT data, created_at FROM mail_triage WHERE ws=? AND user_id=? ORDER BY id DESC LIMIT 25', ws, u.id).map((m) => ({ ...J(m.data, {}), tarih: m.created_at?.slice(0, 10) })));
    if (has('sistem')) out.sistem = safe(() => ({
      paraşüt: one('SELECT last_sync_at, last_error FROM parasut_connections WHERE ws=?', ws) || 'bağlı değil',
      meta: safe(() => one('SELECT connected_at, last_error FROM meta_connections WHERE ws=?', ws) || 'bağlı değil'),
      gmail: safe(() => all('SELECT email, last_error FROM gmail_connections WHERE ws=? LIMIT 5', ws)),
      yapay_zeka: aiProvider() || 'tanımlı değil',
      son_islemler: all('SELECT action, entity, at FROM audit WHERE ws=? ORDER BY id DESC LIMIT 25', ws),
    }));
    if (has('ajanlar')) out.ajanlar = safe(() => ({
      bu_ay_maliyet_usd: r2(monthUsd(ws)), aylik_butce_usd: CAP(),
      ajan_ozetleri: all("SELECT agent, COUNT(*) is_sayisi, SUM(status='hata') hata, AVG(score) ort_puan, SUM(cost_usd) maliyet FROM agent_tasks WHERE ws=? AND created_at >= ? GROUP BY agent", ws, addDays(-30)),
      onay_bekleyen: one("SELECT COUNT(*) n FROM agent_approvals WHERE ws=? AND status='bekliyor'", ws).n,
    }));
    let txt = JSON.stringify(out);
    if (txt.length > 120_000 && out.influencerlar) { out.influencerlar = out.influencerlar.slice(0, 80); txt = JSON.stringify(out); }
    return txt.slice(0, 160_000);
  }

  // ---------- Yapay zekâ çağrısı + token/maliyet ----------
  async function ai(instructions, input, name, schema, fast) {
    const res = await callAI(instructions, input, name, schema, { fast });
    if (!res) throw new HttpErr(503, AI_ERR);
    const tin = res.usage?.input_tokens ?? null, tout = res.usage?.output_tokens ?? null;
    return { data: res.data, engine: res.engine, model: res.model, tin, tout, cost: costOf(res.model, tin, tout) };
  }
  const lessonsOf = (ws, key) => all('SELECT text FROM agent_lessons WHERE ws=? AND agent=? ORDER BY id DESC LIMIT 8', ws, key).map((l) => l.text);
  const BASE = (a, ws) => `Sen Infy Ajans’ın Sanal Yönetim masasında ${a.ad}’sın (${a.unvan}). Infy, İstanbul’da kafe ve restoran ağırlıklı çalışan bir influencer ve sosyal medya ajansıdır (Fameboosters Pazarlama Reklam ve Danışmanlık A.Ş.). Görevleri ajans sahibi Eşref verir; masanın başındaki CEO sana yönlendirir ve çıktını denetler.
Sorumlulukların: ${a.sorumluluk.join('; ')}.
Kurallar:
- YALNIZCA verilen panel verisine ve genel uzmanlık bilgine dayan. Panelde olmayan rakam, kişi, marka, tarih uydurma; eksikse "eksik_bilgi"ye yaz.
- İnternete erişimin yok. Güncel trend, yeni açılan mekân gibi panel dışı bilgide genel bilgini kullandığını açıkça belirt ve doğrulanması gerektiğini yaz.
- Hiçbir şeyi kendin gönderemez, ödeyemez, silemez, Paraşüt’e yazamazsın. Yalnızca taslak (taslaklar), Yapılacaklar’a eklenecek görev önerisi (yapilacaklar; son_tarih YYYY-MM-DD ya da boş), Eşref’e soru (sorular; teklifle ilgiliyse teklif_id, değilse 0) ve öneri hazırlarsın. Bunlar Eşref’in onayına gider; onu meşgul etme: yalnızca gerçekten gerekenleri öner (çoğu işte 0-2 görev, 0-2 soru; en fazla 3 taslak, 3 görev, 2 soru). Masadaki başka bir ajanın zaten önerdiğini tekrar önerme.
- Müşteriye veya influencera gidecek her taslakta alış fiyatı, maliyet, marj ve iç notlar ASLA yer almaz.
- "yanit": işin kendisi; kısa paragraflar ve satır başında "- " ile maddeler. "ozet": tek cümle. "baglantilar": adı geçen panel kayıtları (tür, id, ad). "hedefler": varsa sayısal hedefler (yoksa boş).
- "oz_degerlendirme": bu işte iyi yaptığın ve eksik kaldığın şeyi dürüstçe birer cümleyle yaz.
- Türkçe yaz; samimi ama net ol.${lessonsOf(ws, a.key).length ? '\nGeçmiş denetimlerden öğrendiğin kurallar (uygula):\n- ' + lessonsOf(ws, a.key).join('\n- ') : ''}`;

  // ---------- Kayıt yardımcıları ----------
  const newTask = (ws, cmdId, agent, { kind = 'is', title, instruction, status = 'sirada', parent = null, by }) =>
    run('INSERT INTO agent_tasks(ws,command_id,agent,kind,title,instruction,status,parent_id,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)', ws, cmdId, agent, kind, clip(title, 200), clip(instruction, 4000), status, parent, by, now()).lastInsertRowid;
  const saveUsage = (id, r) => run('UPDATE agent_tasks SET tokens_in=?, tokens_out=?, cost_usd=?, engine=?, model=? WHERE id=?', r.tin, r.tout, r.cost, r.engine, r.model, id);
  const approval = (ws, taskId, agent, kind, title, payload) =>
    run('INSERT INTO agent_approvals(ws,task_id,agent,kind,title,payload,created_at) VALUES(?,?,?,?,?,?,?)', ws, taskId, agent, kind, clip(title, 200), JSON.stringify(payload), now()).lastInsertRowid;

  // Ajan görevi çalıştır
  async function runTask(u, ws, taskId, cmdText) {
    const t = one('SELECT * FROM agent_tasks WHERE id=?', taskId); const a = AG[t.agent];
    run("UPDATE agent_tasks SET status='calisiyor', started_at=?, error=NULL WHERE id=?", now(), taskId);
    try {
      const prev = t.parent_id ? one('SELECT title, output FROM agent_tasks WHERE id=?', t.parent_id) : null;
      // Aynı komutta senden önce çalışan ajanların çıktısı (masadaki ortak çalışma)
      const mates = t.command_id ? all("SELECT agent, title, output FROM agent_tasks WHERE command_id=? AND id<? AND kind='is' AND status IN ('tamam','onay_bekliyor') AND agent<>'ceo'", t.command_id, t.id) : [];
      const matesTxt = mates.map((m) => { const o = J(m.output, {}); return `- ${AG[m.agent]?.ad} (${AG[m.agent]?.unvan}) – ${m.title}: ${clip(o.ozet, 300)}\n${clip(o.yanit, 2500)}`; }).join('\n');
      // Şehir geçiyorsa (ör. “Mersin'den influencer bul”): havuzda o şehirdeki kitle payı yüksek üreticiler; Influencer Keşif (Mira) ayrıca Meta pazar yerinde arar
      let cityTxt = '';
      const city = a.kapsam.includes('influencerlar') ? cityInText(`${cmdText} ${t.instruction}`) : null;
      if (city && ctx.METACM?.cityAudiencePool) {
        const pl = safe(() => ctx.METACM.cityAudiencePool(ws, city, 'TR', 25));
        let mk = null; if (a.key === 'mira' && ctx.METACM.cityAudienceMarket) { try { mk = await ctx.METACM.cityAudienceMarket(ws, city, { limit: 12 }); } catch (e) { mk = { hata: e.message }; } }
        cityTxt = `\n\nŞEHİR KİTLESİ: ${city} (Meta verisi: üreticinin bu ayki ETKİLEŞEN hesaplarının en çok 5 şehri; “sehir_payi” = o şehrin yüzdesi; ilk 5'te değilse null. Takipçilerin tamamının şehri değildir, bunu belirt.)\nHAVUZ: ${JSON.stringify(pl).slice(0, 9000)}${mk ? `\nMETA PAZAR YERİ (havuzda olmayanlar dahil, şehir payına göre): ${JSON.stringify(mk).slice(0, 9000)}` : ''}`;
      }
      const input = `KOMUT (Eşref): ${cmdText}${cityTxt}\n\nCEO TALİMATI: ${t.instruction}${prev ? `\n\nÖNCEKİ İŞİN (${prev.title}): ${clip(J(prev.output, {}).yanit, 3000)}` : ''}${matesTxt ? `\n\nMASADAKİ DİĞER AJANLARIN BU KOMUTTAKİ ÇIKTILARI (bunlarla çelişme; tekrar etme, üstüne koy):\n${matesTxt}` : ''}\n\nPANEL VERİSİ (${today()}):\n${collect(u, ws, a)}`;
      const r = await ai(BASE(a, ws), input, 'agent_output', OUT_SCHEMA, a.model === 'fast');
      saveUsage(taskId, r);
      const o = r.data;
      let pend = 0;
      for (const d of (o.taslaklar || []).slice(0, 3)) { approval(ws, taskId, a.key, 'taslak', d.baslik || 'Taslak', d); pend++; }
      for (const g of (o.yapilacaklar || []).slice(0, 3)) { approval(ws, taskId, a.key, 'gorev', g.baslik, g); pend++; }
      for (const q of (o.sorular || []).slice(0, 2)) { approval(ws, taskId, a.key, 'soru', q.soru, q); pend++; }
      run('UPDATE agent_tasks SET status=?, output=?, finished_at=? WHERE id=?', pend ? 'onay_bekliyor' : 'tamam', JSON.stringify(o), now(), taskId);
    } catch (e) {
      run("UPDATE agent_tasks SET status='hata', error=?, finished_at=? WHERE id=?", clip(e.message || 'hata', 400), now(), taskId);
    }
  }

  // CEO denetimi
  async function ceoAudit(u, ws, cmdId) {
    const c = one('SELECT * FROM agent_commands WHERE id=?', cmdId);
    const tasks = all("SELECT * FROM agent_tasks WHERE command_id=? AND agent<>'ceo' AND kind='is' AND status IN ('tamam','onay_bekliyor')", cmdId);
    if (!tasks.length) return null;
    const tid = newTask(ws, cmdId, 'ceo', { kind: 'denetim', title: 'Denetim: ' + clip(c.text, 120), instruction: 'Ajan çıktılarını denetle', status: 'calisiyor', by: u.id });
    run('UPDATE agent_tasks SET started_at=? WHERE id=?', now(), tid);
    try {
      const outs = tasks.map((t) => { const o = J(t.output, {}); return { ajan: t.agent, unvan: AG[t.agent]?.unvan, talimat: t.instruction, ozet: o.ozet, yanit: clip(o.yanit, 4000), bulgular: o.bulgular, oneriler: o.oneriler, taslaklar: (o.taslaklar || []).map((d) => ({ ...d, icerik: clip(d.icerik, 1500) })), yapilacaklar: o.yapilacaklar, hedefler: o.hedefler, eksik_bilgi: o.eksik_bilgi }; });
      const r = await ai(`Sen Infy Ajans’ın Sanal Yönetim masasının başındaki CEO’sun (Atlas). Ajanların bu komut için yaptığı işi incelikle denetle:
- Komutla uyumlu mu, eksik iş var mı?
- Panel verisiyle tutarlı mı (sayılar, adlar, tarihler)? Ajanlar birbiriyle çelişiyor mu? Uydurma riski var mı?
- Müşteriye/influencera gidecek taslakta alış fiyatı, maliyet, marj veya iç not sızıyor mu? (Varsa "hatalar"a mutlaka yaz.)
"tutarsizliklar" ve "hatalar" somut olsun (hangi ajan, ne yanlış); yoksa boş bırak. "strateji": çıktılardan Eşref için ortak strateji/karar özeti (kısa paragraf ya da "- " maddeler). "genel": tek cümlelik değerlendirme. "sonraki_adimlar": en fazla 4 somut adım.
Her ajana 0-100 puan ve kısa not ver; puan 85’in altındaysa "gelisim" alanına o ajanın bir dahaki sefere uygulayacağı TEK, somut kuralı yaz (genel laf değil); 85 ve üstüyse "gelisim" boş. Türkçe yaz.`,
        `KOMUT: ${c.text}\n\nCEO PLANI: ${c.plan || '{}'}\n\nAJAN ÇIKTILARI:\n${JSON.stringify(outs).slice(0, 60_000)}\n\nPANEL ÖZETİ:\n${collect(u, ws, { kapsam: ['ozet', 'teklifler', 'kampanyalar'], maliyet: false })}`,
        'ceo_audit', AUDIT_SCHEMA, false);
      saveUsage(tid, r);
      const d = r.data;
      for (const n of d.ajan_notlari || []) {
        const t = tasks.find((x) => x.agent === n.ajan); if (!t) continue;
        const score = Math.max(0, Math.min(100, Math.round(n.puan)));
        run('UPDATE agent_tasks SET score=?, ceo_note=? WHERE id=?', score, clip(n.not, 500), t.id);
        if (n.gelisim && score < 85) run('INSERT INTO agent_lessons(ws,agent,text,source,task_id,created_at) VALUES(?,?,?,?,?,?)', ws, n.ajan, clip(n.gelisim, 300), 'ceo', t.id, now());
      }
      run("UPDATE agent_tasks SET status='tamam', output=?, finished_at=? WHERE id=?", JSON.stringify(d), now(), tid);
      return d;
    } catch (e) { run("UPDATE agent_tasks SET status='hata', error=?, finished_at=? WHERE id=?", clip(e.message, 400), now(), tid); return null; }
  }

  // Fatura sihirbazını başlat (Finans Direktörü): marka adından seçenek çıkarılır, Eşref teklifi seçer
  function startInvoice(u, ws, cmdId, markaText) {
    return newTask(ws, cmdId, 'felix', { kind: 'fatura', title: 'Fatura: ' + (markaText || 'marka seçilecek'), instruction: JSON.stringify({ marka: clip(markaText, 120) }), status: 'bilgi_bekliyor', by: u.id });
  }
  function brandMatches(ws, text) {
    const t = fold(text); if (!t) return [];
    const bs = all('SELECT id, name, legal_name FROM brands WHERE ws=?', ws);
    return bs.map((b) => { const n = fold(b.name), l = fold(b.legal_name); const hit = (n.length >= 2 && (t.includes(n) || n.includes(t))) || (l.length >= 3 && (l.includes(t) || t.includes(l))); return hit ? { ...b, score: n === t ? 3 : t.includes(n) ? 2 : 1 } : null; })
      .filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8);
  }

  // Komutu baştan sona çalıştır (arka planda)
  async function runCommand(cmdId) {
    const c = one('SELECT * FROM agent_commands WHERE id=?', cmdId); const u = userOf(c.created_by); const ws = c.ws;
    try {
      let plan;
      if (c.target) { // ajan profilinden doğrudan görev
        plan = { anlasilan: c.text, yanit: `${AG[c.target].ad} çalışıyor.`, gorevler: [{ ajan: c.target, baslik: clip(c.text, 80), talimat: c.text }], fatura: { istek: false, marka: '' } };
      } else if (!aiProvider()) {
        if (!isInvoiceAsk(c.text)) throw new HttpErr(503, AI_ERR);
        plan = { anlasilan: 'Fatura kesme isteği', yanit: 'Felix faturayı hazırlıyor; hangi teklife göre keseceğimizi seç.', gorevler: [], fatura: { istek: true, marka: c.text } };
      } else {
        const tid = newTask(ws, cmdId, 'ceo', { kind: 'yonlendirme', title: 'Yönlendirme: ' + clip(c.text, 120), instruction: c.text, status: 'calisiyor', by: u.id });
        run('UPDATE agent_tasks SET started_at=? WHERE id=?', now(), tid);
        const guide = AGENTS.filter((a) => a.key !== 'ceo').map((a) => ({ ajan: a.key, ad: a.ad, unvan: a.unvan, sorumluluk: a.sorumluluk }));
        let r;
        try {
          r = await ai(`Sen Infy Ajans’ın Sanal Yönetim masasının başındaki CEO’sun (Atlas). Eşref’in komutunu analiz et ve işi ilgili ajanlara dağıt.
- "anlasilan": komuttan ne anladığını tek cümleyle yaz.
- "gorevler": işi yapacak ajanlar (genelde 1-3, en fazla 5; gereksiz ajan ekleme). Her görev için kısa başlık ve ajanın tam olarak ne yapacağını anlatan net talimat yaz; marka, kişi, tarih ve tutarları komuttaki gibi aynen aktar.
- Panelle ilgili basit bir soru ise yalnızca Echo’ya (echo) ver.
- Fatura kesme/düzenleme isteği ise fatura.istek=true yap ve fatura.marka’ya marka/firma adını yaz; fatura için ayrıca görev açma (Felix sihirbazla ilerler). Değilse istek=false, marka boş.
- "yanit": Eşref’e tek cümlelik dönüş (ör. "Aras ve Luna’ya verdim, Felix de nakit etkisine bakacak.").
Ajanlar: ${JSON.stringify(guide)}`, `KOMUT: ${c.text}\n\nMARKALAR: ${all('SELECT name FROM brands WHERE ws=? ORDER BY name LIMIT 200', ws).map((b) => b.name).join(', ')}`, 'ceo_route', ROUTE_SCHEMA, false);
        } catch (e) { run("UPDATE agent_tasks SET status='hata', error=?, finished_at=? WHERE id=?", clip(e.message, 400), now(), tid); throw e; }
        saveUsage(tid, r);
        run("UPDATE agent_tasks SET status='tamam', output=?, finished_at=? WHERE id=?", JSON.stringify(r.data), now(), tid);
        plan = r.data;
        if (!plan.fatura?.istek && isInvoiceAsk(c.text) && !plan.gorevler.length) plan.fatura = { istek: true, marka: c.text };
      }
      plan.gorevler = (plan.gorevler || []).filter((g) => AG[g.ajan] && g.ajan !== 'ceo').slice(0, 5);
      run("UPDATE agent_commands SET plan=?, status='calisiyor' WHERE id=?", JSON.stringify(plan), cmdId);
      if (plan.fatura?.istek) startInvoice(u, ws, cmdId, plan.fatura.marka);
      const ids = plan.gorevler.map((g) => newTask(ws, cmdId, g.ajan, { title: g.baslik, instruction: g.talimat, by: u.id }));
      for (const id of ids) await runTask(u, ws, id, c.text); // sırayla: her ajan öncekilerin çıktısını görür
      if (ids.length) { run("UPDATE agent_commands SET status='denetim' WHERE id=?", cmdId); const d = await ceoAudit(u, ws, cmdId); if (d) run('UPDATE agent_commands SET review=? WHERE id=?', JSON.stringify(d), cmdId); }
      const failed = ids.length && ids.every((id) => one('SELECT status FROM agent_tasks WHERE id=?', id).status === 'hata');
      run('UPDATE agent_commands SET status=?, finished_at=? WHERE id=?', failed ? 'hata' : 'tamam', now(), cmdId);
    } catch (e) {
      run("UPDATE agent_commands SET status='hata', error=?, finished_at=? WHERE id=?", clip(e.message || 'hata', 400), now(), cmdId);
    }
  }
  const RUN = new Map(); // ws → çalışan komut sayısı (kötüye kullanıma karşı)
  function launch(ws, cmdId) {
    RUN.set(ws, (RUN.get(ws) || 0) + 1);
    runCommand(cmdId).finally(() => RUN.set(ws, Math.max(0, (RUN.get(ws) || 1) - 1)));
  }
  function guardStart(ws, needsAI) {
    if ((RUN.get(ws) || 0) >= 4) throw new HttpErr(429, 'Masada aynı anda en fazla 4 komut çalışır; birinin bitmesini bekle.');
    if (needsAI && monthUsd(ws) >= CAP()) throw new HttpErr(402, `Bu ayın ajan bütçesi (${CAP()} $) doldu. Sınırı sunucuda AGENTS_MONTHLY_USD ile artırabilirsin.`);
  }

  // ---------- Durum ----------
  function agentStatus(ws) {
    const st = {};
    for (const a of AGENTS) st[a.key] = 'musait';
    for (const r of all("SELECT agent, status FROM agent_tasks WHERE ws=? AND (status IN ('sirada','calisiyor','bilgi_bekliyor','onay_bekliyor') OR (status='hata' AND finished_at >= ?)) ORDER BY id", ws, new Date(Date.now() - 864e5).toISOString())) {
      const rank = { musait: 0, sorun: 1, onay: 2, bilgi: 3, calisiyor: 4 };
      const s = r.status === 'calisiyor' || r.status === 'sirada' ? 'calisiyor' : r.status === 'bilgi_bekliyor' ? 'bilgi' : r.status === 'onay_bekliyor' ? 'onay' : 'sorun';
      if (rank[s] > rank[st[r.agent]]) st[r.agent] = s;
    }
    for (const r of all("SELECT DISTINCT agent FROM agent_approvals WHERE ws=? AND status='bekliyor'", ws)) if (st[r.agent] === 'musait' || st[r.agent] === 'sorun') st[r.agent] = 'onay';
    return st;
  }
  const taskBrief = (t) => { const o = J(t.output, {}); return { id: t.id, agent: t.agent, kind: t.kind, title: t.title, status: t.status, error: t.error, ozet: t.kind === 'denetim' ? o.genel : o.ozet || o.anlasilan || null, score: t.score, cost_usd: t.cost_usd, tokens: (t.tokens_in || 0) + (t.tokens_out || 0), created_at: t.created_at, finished_at: t.finished_at }; };
  const apprOut = (x) => ({ ...x, payload: J(x.payload, {}), result: J(x.result, null) });
  const PUBLIC_AGENT = (a) => ({ key: a.key, ad: a.ad, unvan: a.unvan, dept: a.dept, emoji: a.emoji, seat: a.seat, model: a.model, sorumluluk: a.sorumluluk, devraldi: a.devraldi || [], kapsam: a.kapsam, maliyet: !!a.maliyet });

  R('GET', '/api/agents', ({ u, ws }) => {
    owner(u);
    const st = agentStatus(ws);
    const cmds = all('SELECT * FROM agent_commands WHERE ws=? ORDER BY id DESC LIMIT 12', ws).map((c) => ({ id: c.id, text: c.text, source: c.source, target: c.target, status: c.status, error: c.error, created_at: c.created_at, finished_at: c.finished_at,
      plan: J(c.plan, null), review: J(c.review, null), tasks: all('SELECT * FROM agent_tasks WHERE command_id=? ORDER BY id', c.id).map(taskBrief) }));
    const ai = aiProvider();
    return { agents: AGENTS.map((a) => ({ ...PUBLIC_AGENT(a), status: st[a.key] })), commands: cmds,
      approvals: all("SELECT * FROM agent_approvals WHERE ws=? AND status='bekliyor' ORDER BY id DESC LIMIT 60", ws).map(apprOut),
      waiting: all("SELECT * FROM agent_tasks WHERE ws=? AND status='bilgi_bekliyor' ORDER BY id DESC LIMIT 10", ws).map((t) => ({ ...taskBrief(t), instruction: J(t.instruction, {}) })),
      recent_decisions: all("SELECT * FROM agent_approvals WHERE ws=? AND status<>'bekliyor' ORDER BY decided_at DESC LIMIT 10", ws).map(apprOut),
      budget: { month_usd: r2(monthUsd(ws)), cap_usd: CAP() }, ai: { configured: !!ai, provider: ai }, stt_server: !!(process.env.OPENAI_API_KEY || '').trim() };
  });

  R('POST', '/api/agents/commands', ({ u, ws, body }) => {
    owner(u);
    const text = clip(String(body.text || '').trim(), 3000); if (!text) throw new HttpErr(400, 'Komutu yaz ya da söyle');
    const target = body.agent ? String(body.agent) : null;
    if (target && (!AG[target] || target === 'ceo')) throw new HttpErr(400, 'Geçersiz ajan');
    const needsAI = !(isInvoiceAsk(text) && !target) || !!aiProvider();
    if (target && !aiProvider()) throw new HttpErr(503, AI_ERR);
    if (!aiProvider() && !isInvoiceAsk(text)) throw new HttpErr(503, AI_ERR);
    guardStart(ws, needsAI);
    const id = run('INSERT INTO agent_commands(ws,text,source,target,status,created_by,created_at) VALUES(?,?,?,?,?,?,?)', ws, text, body.source === 'ses' ? 'ses' : 'yazi', target, 'analiz', u.id, now()).lastInsertRowid;
    audit(u, ws, 'sanal yönetim komutu', 'ajan', id, { chars: text.length, target, source: body.source === 'ses' ? 'ses' : 'yazi' });
    launch(ws, id);
    return { id };
  });

  R('GET', '/api/agents/commands/:id', ({ u, ws, p }) => {
    owner(u);
    const c = one('SELECT * FROM agent_commands WHERE id=? AND ws=?', +p.id, ws); if (!c) throw new HttpErr(404, 'Komut bulunamadı');
    return { ...c, plan: J(c.plan, null), review: J(c.review, null), tasks: all('SELECT * FROM agent_tasks WHERE command_id=? ORDER BY id', c.id).map((t) => ({ ...taskBrief(t), instruction: t.kind === 'fatura' ? J(t.instruction, {}) : t.instruction, output: J(t.output, null), ceo_note: t.ceo_note })),
      approvals: all('SELECT a.* FROM agent_approvals a JOIN agent_tasks t ON t.id=a.task_id WHERE t.command_id=? ORDER BY a.id', c.id).map(apprOut) };
  });

  R('POST', '/api/agents/tasks/:id/retry', ({ u, ws, p }) => {
    owner(u);
    const t = one('SELECT * FROM agent_tasks WHERE id=? AND ws=?', +p.id, ws); if (!t) throw new HttpErr(404, 'İş bulunamadı');
    if (t.status !== 'hata' || t.kind !== 'is') throw new HttpErr(400, 'Yalnızca hata veren işler tekrar çalıştırılır');
    guardStart(ws, true); if (!aiProvider()) throw new HttpErr(503, AI_ERR);
    const c = one('SELECT * FROM agent_commands WHERE id=?', t.command_id);
    run("UPDATE agent_commands SET status='calisiyor', error=NULL WHERE id=?", c.id);
    RUN.set(ws, (RUN.get(ws) || 0) + 1);
    (async () => { try { await runTask(u, ws, t.id, c.text); const d = await ceoAudit(u, ws, c.id); if (d) run('UPDATE agent_commands SET review=? WHERE id=?', JSON.stringify(d), c.id); } finally { run("UPDATE agent_commands SET status='tamam', finished_at=? WHERE id=?", now(), c.id); RUN.set(ws, Math.max(0, (RUN.get(ws) || 1) - 1)); } })();
    return { ok: true };
  });

  // ---------- Ajan profili ----------
  R('GET', '/api/agents/:key', ({ u, ws, p }) => {
    owner(u);
    const a = AG[p.key]; if (!a) throw new HttpErr(404, 'Ajan bulunamadı');
    const tasks = all('SELECT * FROM agent_tasks WHERE ws=? AND agent=? ORDER BY id DESC LIMIT 60', ws, a.key);
    const m0 = today().slice(0, 7) + '-01';
    const tot = one('SELECT COUNT(*) n, COALESCE(SUM(tokens_in),0) tin, COALESCE(SUM(tokens_out),0) tout, COALESCE(SUM(cost_usd),0) cost, AVG(score) score, SUM(status=\'hata\') errs FROM agent_tasks WHERE ws=? AND agent=?', ws, a.key);
    const month = one('SELECT COUNT(*) n, COALESCE(SUM(tokens_in),0)+COALESCE(SUM(tokens_out),0) tok, COALESCE(SUM(cost_usd),0) cost FROM agent_tasks WHERE ws=? AND agent=? AND created_at >= ?', ws, a.key, m0);
    const ap = one("SELECT SUM(status='onaylandi') ok, SUM(status='reddedildi') red, SUM(status='bekliyor') bek FROM agent_approvals WHERE ws=? AND agent=?", ws, a.key);
    const scores = all('SELECT score FROM agent_tasks WHERE ws=? AND agent=? AND score IS NOT NULL ORDER BY id DESC LIMIT 20', ws, a.key).map((r) => r.score);
    const avgS = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
    const recent = avgS(scores.slice(0, 5)), before = avgS(scores.slice(5, 20));
    const outs = tasks.filter((t) => (t.kind === 'is' || t.kind === 'otomatik') && t.output).slice(0, 12).map((t) => ({ t, o: J(t.output, {}) }));
    const guclu = [...outs.filter((x) => x.o.oz_degerlendirme?.guclu).map((x) => ({ text: x.o.oz_degerlendirme.guclu, kaynak: 'öz değerlendirme', task: x.t.id, at: x.t.created_at })),
      ...tasks.filter((t) => t.score >= 85 && t.ceo_note).slice(0, 6).map((t) => ({ text: t.ceo_note, kaynak: `CEO · ${t.score}/100`, task: t.id, at: t.created_at }))].slice(0, 10);
    const eksik = [...tasks.filter((t) => t.score != null && t.score < 85 && t.ceo_note).slice(0, 6).map((t) => ({ text: t.ceo_note, kaynak: `CEO · ${t.score}/100`, task: t.id, at: t.created_at })),
      ...outs.filter((x) => x.o.oz_degerlendirme?.eksik).map((x) => ({ text: x.o.oz_degerlendirme.eksik, kaynak: 'öz değerlendirme', task: x.t.id, at: x.t.created_at })),
      ...all("SELECT reason, decided_at, task_id FROM agent_approvals WHERE ws=? AND agent=? AND status='reddedildi' AND reason IS NOT NULL AND reason<>'' ORDER BY id DESC LIMIT 5", ws, a.key).map((r) => ({ text: r.reason, kaynak: 'senin reddin', task: r.task_id, at: r.decided_at }))].slice(0, 12);
    const isCeo = a.key === 'ceo';
    return {
      agent: { ...PUBLIC_AGENT(a), status: agentStatus(ws)[a.key] },
      stats: { tasks: tot.n, errors: tot.errs || 0, tokens_in: tot.tin, tokens_out: tot.tout, cost_usd: r2(tot.cost * 1e4) / 1e4, avg_score: tot.score != null ? Math.round(tot.score) : null, score_recent: recent, score_before: before,
        month_tasks: month.n, month_tokens: month.tok, month_cost_usd: r2(month.cost * 1e4) / 1e4, approved: ap.ok || 0, rejected: ap.red || 0, pending: ap.bek || 0 },
      current: tasks.filter((t) => ['sirada', 'calisiyor', 'bilgi_bekliyor', 'onay_bekliyor'].includes(t.status)).map(taskBrief),
      history: tasks.filter((t) => !['sirada', 'calisiyor', 'bilgi_bekliyor'].includes(t.status)).slice(0, 40).map((t) => ({ ...taskBrief(t), ceo_note: t.ceo_note, command_id: t.command_id })),
      approvals: all("SELECT * FROM agent_approvals WHERE ws=? AND agent=? AND status='bekliyor' ORDER BY id DESC", ws, a.key).map(apprOut),
      guclu, eksik, lessons: all('SELECT id, text, source, created_at FROM agent_lessons WHERE ws=? AND agent=? ORDER BY id DESC LIMIT 20', ws, a.key),
      audits: isCeo ? all("SELECT t.id, t.output, t.created_at, c.text FROM agent_tasks t LEFT JOIN agent_commands c ON c.id=t.command_id WHERE t.ws=? AND t.agent='ceo' AND t.kind='denetim' AND t.status='tamam' ORDER BY t.id DESC LIMIT 10", ws).map((x) => ({ id: x.id, at: x.created_at, komut: x.text, ...J(x.output, {}) })) : undefined,
      budget: { month_usd: r2(monthUsd(ws)), cap_usd: CAP() }, ai: !!aiProvider(),
    };
  });
  R('GET', '/api/agents/tasks/:id', ({ u, ws, p }) => {
    owner(u);
    const t = one('SELECT * FROM agent_tasks WHERE id=? AND ws=?', +p.id, ws); if (!t) throw new HttpErr(404, 'İş bulunamadı');
    return { ...taskBrief(t), instruction: t.kind === 'fatura' ? J(t.instruction, {}) : t.instruction, output: J(t.output, null), ceo_note: t.ceo_note, command: one('SELECT id, text FROM agent_commands WHERE id=?', t.command_id),
      approvals: all('SELECT * FROM agent_approvals WHERE task_id=? ORDER BY id', t.id).map(apprOut) };
  });
  // Eşref ajana kural öğretebilir ya da öğrenilmiş bir kuralı silebilir
  R('POST', '/api/agents/:key/lessons', ({ u, ws, p, body }) => {
    owner(u); if (!AG[p.key]) throw new HttpErr(404, 'Ajan bulunamadı');
    const text = clip(String(body.text || '').trim(), 300); if (!text) throw new HttpErr(400, 'Kuralı yaz');
    return { id: run('INSERT INTO agent_lessons(ws,agent,text,source,created_by,created_at) VALUES(?,?,?,?,?,?)', ws, p.key, text, 'kullanici', u.id, now()).lastInsertRowid };
  });
  R('DELETE', '/api/agents/lessons/:id', ({ u, ws, p }) => { owner(u); run('DELETE FROM agent_lessons WHERE id=? AND ws=?', +p.id, ws); return { ok: true }; });

  // ---------- Başka modüllerin onay türleri (Gelen kutusu: ig_cevap / ig_yorum) ve kayıtlı yapay zekâ işi ----------
  const KINDS = {};
  const registerApprovalKind = (kind, { approve, reject }) => { KINDS[kind] = { approve, reject }; };
  // Ajan adına tek seferlik yapay zekâ işi: profilde iş, token ve maliyet olarak görünür
  async function aiTask(u, ws, agentKey, { title, instruction = '', instructions, input, name, schema, fast }) {
    if (!aiProvider()) throw new HttpErr(503, AI_ERR);
    if (monthUsd(ws) >= CAP()) throw new HttpErr(402, `Bu ayın ajan bütçesi (${CAP()} $) doldu.`);
    const a = AG[agentKey];
    const id = newTask(ws, null, agentKey, { kind: 'otomatik', title, instruction, status: 'calisiyor', by: u?.id || null });
    run('UPDATE agent_tasks SET started_at=? WHERE id=?', now(), id);
    try {
      const r = await ai(`${BASE(a, ws)}\n\n${instructions}`, input, name, schema, fast ?? a.model === 'fast');
      saveUsage(id, r);
      run("UPDATE agent_tasks SET status='tamam', output=?, finished_at=? WHERE id=?", JSON.stringify(r.data), now(), id);
      return { data: r.data, task_id: id };
    } catch (e) { run("UPDATE agent_tasks SET status='hata', error=?, finished_at=? WHERE id=?", clip(e.message, 400), now(), id); throw e; }
  }
  const addApproval = (ws, taskId, agent, kind, title, payload) => approval(ws, taskId, agent, kind, title, payload);

  // ---------- Onay kutusu ----------
  const apprGet = (ws, id) => { const x = one('SELECT * FROM agent_approvals WHERE id=? AND ws=?', +id, ws); if (!x) throw new HttpErr(404, 'Onay kaydı bulunamadı'); if (x.status !== 'bekliyor') throw new HttpErr(409, 'Bu kayıt zaten karara bağlandı'); return x; };
  const settleTask = (taskId) => {
    if (!taskId) return;
    const t = one('SELECT status FROM agent_tasks WHERE id=?', taskId);
    const left = one("SELECT COUNT(*) n FROM agent_approvals WHERE task_id=? AND status='bekliyor'", taskId).n;
    if (t?.status === 'onay_bekliyor' && !left) run("UPDATE agent_tasks SET status='tamam' WHERE id=?", taskId);
  };
  R('POST', '/api/agents/approvals/:id/approve', async ({ u, ws, p, body }) => {
    owner(u);
    const x = apprGet(ws, p.id); const pl = J(x.payload, {});
    let result = null;
    if (x.kind === 'gorev') {
      need(u, 'task.w');
      const due = /^\d{4}-\d{2}-\d{2}$/.test(body.due_date || pl.son_tarih || '') ? (body.due_date || pl.son_tarih) : null;
      const title = clip(String(body.title || pl.baslik || x.title).trim(), 200);
      const tid = run("INSERT INTO tasks(ws,title,assignee_id,due_date,status,done,source_key,created_at) VALUES(?,?,?,?, 'yapilacak',0,?,?)", ws, `${title} (${AG[x.agent]?.ad || 'Ajan'})`, u.id, due, 'agent:' + x.id, now()).lastInsertRowid;
      result = { task_id: tid };
    } else if (x.kind === 'taslak') {
      result = { note: 'Taslak onaylandı; göndermek sende (kopyala ve kendi hesabından gönder).' };
    } else if (x.kind === 'fatura') {
      need(u, 'finance.w');
      const q = one('SELECT * FROM quotes WHERE id=? AND ws=?', pl.quote_id, ws); if (!q) throw new HttpErr(404, 'Teklif bulunamadı');
      const plan = quoteInvoicePlan(q, { vat_rate: pl.plan.vat_rate, withholding: pl.plan.withholding_rate });
      if (Math.abs(plan.net - pl.plan.net) > 0.01) throw new HttpErr(409, 'Teklif taslaktan sonra değişmiş; faturayı Felix’le yeniden hazırla.');
      const contact = one('SELECT * FROM parasut_contacts WHERE ws=? AND external_id=?', ws, String(pl.contact_external_id || ''));
      if (!contact) throw new HttpErr(400, 'Paraşüt carisi bulunamadı; taslağı yeniden hazırla.');
      const prev = one('SELECT external_id, created_at FROM parasut_invoice_drafts WHERE ws=? AND quote_id=? ORDER BY id DESC LIMIT 1', ws, q.id);
      if (prev && !body.force) throw new HttpErr(409, `Bu teklif için ${new Date(prev.created_at).toLocaleDateString('tr-TR')} tarihinde Paraşüt’te fatura açılmış. Yine de yeni fatura kesilsin mi?`, { duplicate: true });
      const camp = one('SELECT id, brand_id FROM campaigns WHERE quote_id=?', q.id);
      result = await postParasutSalesInvoice(u, ws, { plan, contact, description: pl.description, issue_date: pl.issue_date, due_date: pl.due_date, campaign_id: camp?.id || null, brand_id: q.brand_id });
    } else if (x.kind === 'soru') {
      throw new HttpErr(400, 'Soruyu cevaplayarak kapat');
    } else if (KINDS[x.kind]) {
      result = await KINDS[x.kind].approve(u, ws, x, pl, body);
    }
    run("UPDATE agent_approvals SET status='onaylandi', result=?, decided_by=?, decided_at=? WHERE id=?", JSON.stringify(result), u.id, now(), x.id);
    if (x.kind === 'fatura') run("UPDATE agent_tasks SET status='tamam', output=?, finished_at=? WHERE id=?", JSON.stringify({ ozet: `Paraşüt’te fatura kesildi: ${result.invoice_no || result.external_id}`, fatura: result }), now(), x.task_id);
    else settleTask(x.task_id);
    audit(u, ws, 'ajan önerisini onayla', 'ajan', x.id, { agent: x.agent, kind: x.kind });
    return { ok: true, result };
  });
  R('POST', '/api/agents/approvals/:id/reject', ({ u, ws, p, body }) => {
    owner(u);
    const x = apprGet(ws, p.id); const reason = clip(String(body.reason || '').trim(), 300);
    run("UPDATE agent_approvals SET status='reddedildi', reason=?, decided_by=?, decided_at=? WHERE id=?", reason || null, u.id, now(), x.id);
    if (reason) run('INSERT INTO agent_lessons(ws,agent,text,source,task_id,created_by,created_at) VALUES(?,?,?,?,?,?,?)', ws, x.agent, clip(`${x.title}: ${reason}`, 300), 'kullanici', x.task_id, u.id, now());
    if (x.kind === 'fatura') run("UPDATE agent_tasks SET status='reddedildi', finished_at=? WHERE id=?", now(), x.task_id); else settleTask(x.task_id);
    if (KINDS[x.kind]?.reject) KINDS[x.kind].reject(u, ws, x, J(x.payload, {}));
    audit(u, ws, 'ajan önerisini reddet', 'ajan', x.id, { agent: x.agent, kind: x.kind });
    return { ok: true };
  });
  // Ajanın sorusunu cevapla: teklifle ilgiliyse red nedeni teklife yazılır; ajan cevapla devam eder (yapay zekâ varsa)
  R('POST', '/api/agents/approvals/:id/answer', ({ u, ws, p, body }) => {
    owner(u);
    const x = apprGet(ws, p.id); if (x.kind !== 'soru') throw new HttpErr(400, 'Bu kayıt bir soru değil');
    const ans = clip(String(body.answer || '').trim(), 1500); if (!ans) throw new HttpErr(400, 'Cevabı yaz');
    const pl = J(x.payload, {});
    if (pl.teklif_id) { const q = one('SELECT id, status FROM quotes WHERE id=? AND ws=?', pl.teklif_id, ws); if (q?.status === 'reddedildi') run('UPDATE quotes SET lost_reason=? WHERE id=?', ans, q.id); }
    run("UPDATE agent_approvals SET status='onaylandi', result=?, decided_by=?, decided_at=? WHERE id=?", JSON.stringify({ cevap: ans }), u.id, now(), x.id);
    settleTask(x.task_id);
    let follow = null;
    if (aiProvider() && body.continue !== false) {
      guardStart(ws, true);
      const t = one('SELECT * FROM agent_tasks WHERE id=?', x.task_id); const c = t ? one('SELECT * FROM agent_commands WHERE id=?', t.command_id) : null;
      if (t && c) {
        follow = newTask(ws, c.id, x.agent, { title: 'Devam: ' + clip(x.title, 120), instruction: `Eşref sorunu cevapladı.\nSoru: ${x.title}\nCevap: ${ans}\nBu cevaba göre işine devam et (gerekirse alternatif üret).`, parent: t.id, by: u.id });
        RUN.set(ws, (RUN.get(ws) || 0) + 1);
        run("UPDATE agent_commands SET status='calisiyor' WHERE id=?", c.id);
        (async () => { try { await runTask(u, ws, follow, c.text); } finally { run("UPDATE agent_commands SET status='tamam', finished_at=? WHERE id=?", now(), c.id); RUN.set(ws, Math.max(0, (RUN.get(ws) || 1) - 1)); } })();
      }
    }
    audit(u, ws, 'ajan sorusunu cevapla', 'ajan', x.id, { agent: x.agent, teklif: pl.teklif_id || null });
    return { ok: true, follow_task: follow };
  });

  // ---------- Finans Direktörü: fatura sihirbazı ----------
  const invTask = (ws, id) => { const t = one("SELECT * FROM agent_tasks WHERE id=? AND ws=? AND kind='fatura'", +id, ws); if (!t) throw new HttpErr(404, 'Fatura işi bulunamadı'); return t; };
  R('POST', '/api/agents/invoice/start', ({ u, ws, body }) => {
    owner(u); need(u, 'finance.w');
    const text = clip(String(body.marka || '').trim(), 120);
    const cmd = run('INSERT INTO agent_commands(ws,text,source,target,status,plan,created_by,created_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?)', ws, `Fatura kes${text ? ': ' + text : ''}`, 'yazi', 'felix', 'tamam', JSON.stringify({ anlasilan: 'Fatura kesme isteği', yanit: 'Felix faturayı hazırlıyor.', gorevler: [], fatura: { istek: true, marka: text } }), u.id, now(), now()).lastInsertRowid;
    return { task_id: startInvoice(u, ws, cmd, text), command_id: cmd };
  });
  R('GET', '/api/agents/invoice/:task/options', ({ u, ws, p, query }) => {
    owner(u); need(u, 'finance.w');
    const t = invTask(ws, p.task); const ins = J(t.instruction, {});
    const brands = brandMatches(ws, query.q ?? ins.marka);
    const brandId = +query.brand_id || (brands.length === 1 || (brands[0] && brands[0].score > (brands[1]?.score || 0)) ? brands[0]?.id : null);
    const quotes = brandId ? all(`SELECT q.*, b.name brand FROM quotes q JOIN brands b ON b.id=q.brand_id WHERE q.ws=? AND q.brand_id=? ORDER BY CASE q.status WHEN 'onaylandı' THEN 0 WHEN 'gönderildi' THEN 1 ELSE 2 END, q.id DESC LIMIT 20`, ws, brandId).map((q) => {
      let net = null, err = null; try { net = quoteInvoicePlan(q).net; } catch (e) { err = e.message; }
      const latest = one('SELECT MAX(version) v FROM quotes WHERE brand_id=? AND opportunity_id IS ? AND package_name IS ?', q.brand_id, q.opportunity_id, q.package_name)?.v === q.version;
      const inv = one('SELECT COUNT(*) n, MAX(created_at) at FROM parasut_invoice_drafts WHERE ws=? AND quote_id=?', ws, q.id);
      return { id: q.id, paket: q.package_name, surum: q.version, durum: q.status, para: q.currency, net, hata: err, son_surum: latest, tarih: (q.approved_at || q.sent_at || q.created_at || '').slice(0, 10), faturali: inv.n, fatura_tarihi: inv.at };
    }) : [];
    return { marka_arama: ins.marka || '', brands, brand_id: brandId, brand: brandId ? one('SELECT id, name, legal_name, tax_number FROM brands WHERE id=?', brandId) : null, quotes,
      all_brands: brands.length ? [] : all('SELECT b.id, b.name FROM brands b WHERE b.ws=? AND EXISTS(SELECT 1 FROM quotes q WHERE q.brand_id=b.id) ORDER BY b.name LIMIT 300', ws) };
  });
  R('GET', '/api/agents/invoice/:task/preview', ({ u, ws, p, query }) => {
    owner(u); need(u, 'finance.w'); invTask(ws, p.task);
    const q = one('SELECT * FROM quotes WHERE id=? AND ws=?', +query.quote_id, ws); if (!q) throw new HttpErr(404, 'Teklif bulunamadı');
    const wh = query.withholding === '30' || query.withholding === 'true' ? 30 : 0;
    const vat = query.vat_rate != null && query.vat_rate !== '' ? Number(query.vat_rate) : undefined;
    const plan = quoteInvoicePlan(q, { vat_rate: vat, withholding: wh });
    const brand = one('SELECT name FROM brands WHERE id=?', q.brand_id);
    const contacts = all('SELECT external_id, name, tax_number, brand_id FROM parasut_contacts WHERE ws=? ORDER BY name', ws);
    const bn = fold(brand?.name);
    const suggested = contacts.find((c) => c.brand_id === q.brand_id) || (bn.length >= 3 ? contacts.find((c) => { const cn = fold(c.name); return cn.includes(bn) || (cn.length >= 5 && bn.includes(cn)); }) : null) || null;
    const prev = all('SELECT external_id, net_total, created_at FROM parasut_invoice_drafts WHERE ws=? AND quote_id=? ORDER BY id DESC', ws, q.id);
    const camp = one('SELECT id, name FROM campaigns WHERE quote_id=?', q.id);
    return { plan, brand: brand?.name, campaign: camp, description: clip(`${camp?.name || brand?.name || ''}${q.package_name ? ' – ' + q.package_name : ''} influencer pazarlama hizmeti`, 250),
      parasut: { connected: !!one('SELECT 1 FROM parasut_connections WHERE ws=?', ws), contacts: contacts.map(({ external_id, name, tax_number }) => ({ external_id, name, tax_number })), suggested_contact: suggested?.external_id || null }, previous: prev };
  });
  R('POST', '/api/agents/invoice/:task/draft', ({ u, ws, p, body }) => {
    owner(u); need(u, 'finance.w');
    const t = invTask(ws, p.task);
    if (!['bilgi_bekliyor', 'reddedildi'].includes(t.status)) throw new HttpErr(409, 'Bu fatura zaten onaya sunuldu ya da kesildi');
    const q = one('SELECT * FROM quotes WHERE id=? AND ws=?', +body.quote_id, ws); if (!q) throw new HttpErr(400, 'Teklif seç');
    const description = clip(String(body.description || '').trim(), 250); if (!description) throw new HttpErr(400, 'Fatura açıklamasını yaz');
    if (body.withholding !== true && body.withholding !== false) throw new HttpErr(400, 'Tevkifat var mı, yok mu seç');
    const plan = quoteInvoicePlan(q, { vat_rate: body.vat_rate != null && body.vat_rate !== '' ? Number(body.vat_rate) : undefined, withholding: body.withholding ? 30 : 0 });
    if (!plan.parasut_currency) throw new HttpErr(400, `Paraşüt bu para birimini desteklemiyor: ${plan.currency}`);
    const contact = one('SELECT external_id, name FROM parasut_contacts WHERE ws=? AND external_id=?', ws, String(body.contact_external_id || ''));
    if (!contact) throw new HttpErr(400, 'Paraşüt carisini seç (listede yoksa Finans’ta “Paraşüt’ten eşitle” de)');
    const iso = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
    const issue_date = iso(body.issue_date) || today(); const due_date = iso(body.due_date);
    if (due_date && due_date < issue_date) throw new HttpErr(400, 'Vade tarihi fatura tarihinden önce olamaz');
    const brand = one('SELECT name FROM brands WHERE id=?', q.brand_id)?.name;
    run("UPDATE agent_approvals SET status='reddedildi', reason=COALESCE(reason,'Yeni taslakla değiştirildi'), decided_at=? WHERE task_id=? AND kind='fatura' AND status='bekliyor'", now(), t.id);
    const id = approval(ws, t.id, 'felix', 'fatura', `${brand} – ${q.package_name || 'Teklif'} v${q.version} faturası`, { quote_id: q.id, brand, package: q.package_name, version: q.version, description, issue_date, due_date, contact_external_id: contact.external_id, contact_name: contact.name, plan });
    run("UPDATE agent_tasks SET status='onay_bekliyor', title=?, output=? WHERE id=?", `Fatura: ${brand} – ${q.package_name || 'Teklif'} v${q.version}`, JSON.stringify({ ozet: `Taslak hazır: KDV hariç ${plan.net} ${plan.currency}${plan.withholding_rate ? `, 3/10 tevkifat (625) ile tahsil edilecek ${plan.payable}` : ''}. Onayını bekliyor.` }), t.id);
    audit(u, ws, 'fatura taslağı onaya sun', 'ajan', id, { quote_id: q.id, net: plan.net, tevkifat: plan.withholding_rate });
    return { approval_id: id, plan };
  });
  R('POST', '/api/agents/invoice/:task/cancel', ({ u, ws, p }) => {
    owner(u); const t = invTask(ws, p.task);
    if (t.status === 'tamam') throw new HttpErr(409, 'Fatura kesildi; iptal Paraşüt’ten yapılır');
    run("UPDATE agent_approvals SET status='reddedildi', reason='İptal edildi', decided_by=?, decided_at=? WHERE task_id=? AND status='bekliyor'", u.id, now(), t.id);
    run("UPDATE agent_tasks SET status='reddedildi', finished_at=? WHERE id=?", now(), t.id);
    return { ok: true };
  });

  // ---------- Sesli komut: tarayıcı tanıyamazsa sunucuda yazıya çevirme (OpenAI anahtarı varsa) ----------
  R('POST', '/api/agents/transcribe', async ({ u, body }) => {
    owner(u);
    const client = getOpenAIClient?.(); if (!client) throw new HttpErr(503, 'Sunucuda ses tanıma için OPENAI_API_KEY tanımlı değil; tarayıcının mikrofonla yazdırma özelliğini (Chrome/Safari) kullan.');
    const m = /^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,(.+)$/i.exec(String(body.audio || ''));
    if (!m) throw new HttpErr(400, 'Ses kaydı alınamadı');
    const buf = Buffer.from(m[2], 'base64'); if (buf.length > 12e6) throw new HttpErr(413, 'Kayıt çok uzun (en fazla ~10 dakika)');
    const ext = /mp4|m4a|aac/.test(m[1]) ? 'm4a' : /ogg/.test(m[1]) ? 'ogg' : /wav/.test(m[1]) ? 'wav' : 'webm';
    try {
      const r = await client.audio.transcriptions.create({ file: await toFile(buf, 'komut.' + ext, { type: m[1] }), model: process.env.OPENAI_STT_MODEL || 'gpt-4o-mini-transcribe', language: 'tr' });
      return { text: String(r.text || '').trim() };
    } catch (e) { throw new HttpErr(502, 'Ses yazıya çevrilemedi: ' + clip(e.message, 160)); }
  });

  return { AGENTS, runCommand, aiTask, addApproval, registerApprovalKind };
}
