# Infy Ajans Paneli

Türkçe ajans paneli: Marka → fırsat → kısa liste → teklif (sürümlü) → onay → kampanya → içerik/görev → finans + Gmail, Paraşüt, Meta Ads ve Claude/OpenAI (Infy Asistan) entegrasyonları.

Kampanya sonrası: kullanım hakkı takibi (bitişe 15 gün kala uzatma görevi), influencer ödemeleri, kampanya sonuç raporu (CPM, etkileşim başı maliyet, müşteri PDF/portal), influencer karnesi ve bütçeye göre öneri, tüm kampanyalar için içerik takvimi, brief/sözleşme üretimi. Güvenlik: zorunlu ilk şifre değişimi, iki adımlı doğrulama (TOTP), hatalı giriş kilidi, günlük otomatik yedek, filtrelenebilir işlem geçmişi.

## Kurulum
```bash
cd infy-panel
npm install        # resmi openai SDK'yı kurar (Node ≥ 22.5)
cp .env.example .env
npm start          # http://localhost:3030
npm test           # kabul senaryosu (geçici veritabanında)
```
İlk giriş: `sahip@infy.local`, `pm@infy.local`, `ir@infy.local`, `finans@infy.local` — geçici şifre `infy2026`. Her kullanıcı ilk girişte şifresini değiştirmek zorundadır; değiştirmeden panel açılmaz.
Veri `data/infy.db` dosyasında kalıcıdır.

## Infy Asistan: Claude kurulumu (önerilen)
platform.claude.com › API Keys ile bir anahtar oluşturup `.env.local` dosyasına `ANTHROPIC_API_KEY=...` ekleyin ve paneli yeniden başlatın. Claude Max planının aylık API kredisi claude.ai › Ayarlar › Faturalandırma › API kredileri › “Kuruluşu bağla” ile Console kuruluşuna bağlanır. Varsayılan modeller: `claude-sonnet-5-5` (brief, teklif, kontrol) ve `claude-haiku-5-5` (ekran görüntüsü okuma). Claude anahtarı varsa OpenAI kullanılmaz; `AI_PROVIDER=openai` ile tersine çevrilebilir.

## Canva bağlantısı
1. Canva hesabında iki adımlı doğrulamayı açın; canva.com/developers › Your integrations › Create an integration › **Public**.
2. Yetkileri seçin: `profile:read`, `brandtemplate:meta:read`, `brandtemplate:content:read`, `design:meta:read`, `design:content:read`, `design:content:write`, `asset:read`, `asset:write`.
3. Yönlendirme adresi: `http://127.0.0.1:3030/api/integrations/canva/callback` (Canva `localhost` kabul etmez).
4. Client ID ve Secret’ı `.env.local` içine `CANVA_CLIENT_ID=` ve `CANVA_CLIENT_SECRET=` olarak ekleyip paneli yeniden başlatın.
5. Panelde Ayarlar › Entegrasyonlar › **Canva’ya bağlan** → **Marka şablonu seç** → alanları eşleyin. Şablonda `logo` adlı bir görsel alanı varsa markanın logosu oraya yerleşir (logo Markalar ekranından yüklenir). Teklifler › **Yeni teklif oluştur** (marka + içerik üreticileri seç, bütçeyi düzenle, “Kaydedince Canva şablonundan sunum oluştur”), teklif detay sayfası, Kampanya › Canva dosyaları ve Kısa liste ekranında **Canva’da sunum oluştur** kullanılabilir.

## Claude ile çalışma
- **Panel içinde (API anahtarıyla, kullandıkça ücretli):** Bugün ekranında sabah notu, **Infy’ye sor** sohbeti, kampanyada **İçerik fikirleri**, marka sayfasında **Haftalık özet taslağı** (pazartesi kendiliğinden), Mail ekranında **Claude ile ayıkla**. `ANTHROPIC_API_KEY` gerekir.
- **Claude masaüstü uygulamasından (Max aboneliğiyle):** Ayarlar › **Claude bağlantısı** › Anahtar oluştur → çıkan metni Claude › Ayarlar › Geliştirici › Yapılandırmayı düzenle (`claude_desktop_config.json`) dosyasına ekle, Claude’u yeniden başlat. Panel açıkken Claude sohbetinde panel verisi sorulabilir (yalnızca okuma + görev ekleme).

## Raporlar ve Instagram verisi
Raporlar › **Yeni rapor oluştur**: marka seç, üreticilerin Instagram video bağlantılarını yapıştır (ilk satırdan sonra **+ Video linki ekle**). İzlenme, beğeni ve yorum otomatik çekilir; kaydetme ve gönderme Instagram'da herkese açık olmadığı için üreticinin istatistik ekran görüntüsünden (**Görselden oku**) ya da elle girilir.
Otomatik çekme için `.env.local`: `META_ACCESS_TOKEN` (Infy'nin Instagram işletme hesabına bağlı sayfa üzerinden `instagram_basic` izni) ve `META_IG_USER_ID` (Infy Instagram işletme hesabı kimliği). Yalnızca işletme/içerik üreticisi hesaplarının videoları okunabilir.

## OpenAI (yedek) kurulumu
Resmi `openai` Node SDK ve **Responses API** kullanılır; tüm çağrılar yalnızca sunucu tarafından yapılır.
- **Yerelde:** Proje kökündeki `.env` dosyasına ekleyin:
  ```env
  OPENAI_API_KEY=sk-...
  OPENAI_MODEL=gpt-4.1-mini
  ```
  Ardından sunucuyu durdurup `npm start` ile yeniden başlatın.
- **Canlı sitede:** Barındırma sağlayıcınızın (Vercel, Render, Railway, Fly.io veya VPS ortam değişkenleri) **Environment Variables / Secrets** bölümüne `OPENAI_API_KEY` ve isteğe bağlı `OPENAI_MODEL` değişkenlerini ekleyin ve uygulamayı yeniden başlatın/dağıtın.
- `.env` dosyası `.gitignore` ile hariç tutulmuştur; gizli anahtarlar tarayıcıya gönderilmez.

## Diğer ortam değişkenleri (yalnızca sunucuda)
- `PORT`, `APP_URL`, `DB_FILE`, `TOKEN_ENCRYPTION_KEY`
- Gmail: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- Paraşüt: `PARASUT_ENV` (`staging`/`production`), `PARASUT_CLIENT_ID`, `PARASUT_CLIENT_SECRET`, `PARASUT_REDIRECT_URI`, `PARASUT_COMPANY_ID`
- Meta Ads: `META_ACCESS_TOKEN` (sistem kullanıcısı, `ads_read`), `META_API_VERSION` (varsayılan `v26.0`)
- Yedek: `BACKUP_KEEP` (varsayılan 14), `BACKUP_DISABLED=1` ile kapatılır
