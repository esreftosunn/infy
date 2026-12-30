# Infy Ajans Paneli — Bulut (Cloud) Kurulum Rehberi

Uygulama tek bir Docker konteyneriyle (Node 22 + yerleşik SQLite + PDF üretimi için Chromium) herhangi bir bulut sağlayıcısında (Render, Railway, Fly.io veya VPS) doğrudan çalışır.

## 1. Kalıcı veri (Önemli)
Veritabanı (`infy.db`), yüklenen logolar/fotoğraflar (`uploads/`) ve şifreleme anahtarı `DB_FILE` dizininde tutulur.
Bulutta **mutlaka kalıcı disk (Persistent Volume)** bağlayıp `/data` yoluna mount edin ve `DB_FILE=/data/infy.db` ayarlayın.

## 2. Gerekli ortam değişkenleri (Gizli / Secret olarak girin)
Canlı alan adınız örneğin `https://panel.infy.com.tr` ise:

| Değişken | Örnek değer | Açıklama |
|---|---|---|
| `PORT` | `3030` | Sunucu portu |
| `NODE_ENV` | `production` | Canlı mod: varsayılan `infy2026` şifresiyle giriş kapanır |
| `INITIAL_OWNER_PASSWORD` | en az 12 karakter | İlk açılışta sahip hesabının başlangıç şifresi (girişten sonra değiştirmesi istenir). Diğer kullanıcılara sahip, Güvenlik ekranından geçici şifre verir |
| `TRUST_PROXY` | `1` | Render/Fly gibi bir vekil sunucunun arkasında gerçek ziyaretçi IP’sini kullan (giriş deneme sınırı için) |
| `SHARE_LINK_DAYS` | `90` | *(isteğe bağlı)* Müşteri onay bağlantılarının geçerlilik süresi |
| `APP_URL` | `https://panel.infy.com.tr` | Canlı site adresi |
| `DB_FILE` | `/data/infy.db` | Kalıcı disk üzerindeki SQLite dosyası |
| `TOKEN_ENCRYPTION_KEY` | `openssl rand -hex 32` | OAuth token şifreleme anahtarı (AES-256-GCM) |
| `OPENAI_API_KEY` | `sk-proj-...` | OpenAI Responses API anahtarı |
| `OPENAI_MODEL` | `gpt-4.1-mini` | Infy Asistan modeli |
| `GOOGLE_CLIENT_ID` | `...apps.googleusercontent.com` | Gmail OAuth istemci kimliği |
| `GOOGLE_CLIENT_SECRET` | `GOCSPX-...` | Gmail OAuth gizli anahtarı |
| `GOOGLE_REDIRECT_URI` | `https://panel.infy.com.tr/api/integrations/gmail/callback` | Google Cloud’a da aynen ekleyin |
| `PARASUT_ENV` | `production` | Test için `staging`, canlı için `production` |
| `PARASUT_CLIENT_ID` | `...` | Paraşüt OAuth istemci kimliği |
| `PARASUT_CLIENT_SECRET` | `...` | Paraşüt OAuth gizli anahtarı |
| `PARASUT_REDIRECT_URI` | `https://panel.infy.com.tr/api/integrations/parasut/callback` | Paraşüt DevHub’a da aynen ekleyin |
| `PARASUT_COMPANY_ID` | *(isteğe bağlı)* | Birden fazla firma varsa hedef firma ID |
| `META_ACCESS_TOKEN` | `EAAG...` | Meta Business Manager sistem kullanıcısı belirteci (`ads_read`). İsteğe bağlı: tanımlı değilse Meta Ads harcama eşitleme Ayarlar › Meta bağlantısının kullanıcı anahtarını kullanır (Business Login yapılandırmasında `ads_read` olmalı) |
| `META_API_VERSION` | `v26.0` | *(isteğe bağlı)* Marketing API sürümü |
| `BACKUP_KEEP` | `14` | *(isteğe bağlı)* Saklanacak günlük yedek sayısı |

## 3. Hızlı yayınlama seçenekleri

### 0) Hostinger VPS (kullanılan yöntem: panel.infy.com.tr)
- Sunucu: Hostinger KVM 1 (Ubuntu 24.04, Frankfurt). Kod: `esreftosunn/infy` reposunun `panel/` klasörü; site yayını (`deploy.yml`) bu klasörü FTP'den hariç tutar.
- Kurulum (root, bir kez): `curl -fsSL https://raw.githubusercontent.com/esreftosunn/infy/main/panel/deploy/kurulum.sh | bash`
  Docker, güvenlik duvarı (22/80/443), otomatik güvenlik güncellemeleri, Caddy (otomatik HTTPS) ve panel kurulur. Gizli ayarlar `/opt/infy-data/panel.env` (600), veriler `/opt/infy-data` altındadır.
- DNS (Cloudflare): `panel` A kaydı → sunucu IP'si, **DNS only** (gri bulut). Sertifikayı Caddy alır.
- Gizli anahtar ekleme: `infy-ayar ANTHROPIC_API_KEY` (değer gizli sorulur, panel yeniden başlar); `infy-ayar --liste` yalnızca adları gösterir.
- Claude API anahtarı terminalsiz de girilebilir: panelde Ayarlar › Entegrasyonlar › Infy Asistan (yapay zekâ) kartı (yalnızca ajans sahibi; anahtar veritabanında şifreli saklanır). Sunucudaki `ANTHROPIC_API_KEY` tanımlıysa o önceliklidir.
- Paraşüt: DevHub'da kayıtlı dönüş adresi `https://infy.com.tr/api/integrations/parasut/callback` (sonradan değiştirilemiyor). Sunucuda `PARASUT_REDIRECT_URI` bu adrese ayarlı; Cloudflare'de "Parasut donusu panele" yönlendirme kuralı bu yolu 302 + sorgu dizesiyle `https://panel.infy.com.tr/api/integrations/parasut/callback` adresine aktarır.
- **Markaya giden bağlantılar için ayrı alan adı (önerilen):** teklif/plan/rapor bağlantıları panel adresi yerine örn. `https://teklif.infy.com.tr/s/…` ile verilir ve o alan adında yalnızca paylaşım sayfaları, PDF'leri ve görseller açılır (panel, giriş ve `/api` 404). Kurulum: (1) Cloudflare DNS'te `teklif` A kaydı → panelle aynı sunucu IP'si, **DNS only** (gri bulut); (2) sunucuda `infy-ayar SHARE_URL` → `https://teklif.infy.com.tr` (Caddy yeniden kurulur ve sertifikayı alır). Önceden gönderilmiş `panel.infy.com.tr/s/…` bağlantıları çalışmaya devam eder. Kök adres (`/`) `SHARE_HOME_URL`'e (varsayılan `https://infy.com.tr`) yönlenir.
- Güncelleme: GitHub'da `panel/` değişince cron 5 dakika içinde yeniden derler (`/var/log/infy-guncelle.log`); elle `infy-guncelle --zorla`.

### A) Render (En kolay — `render.yaml` hazır)
1. `infy-panel` klasörünü özel bir GitHub reposuna yükleyin (`.env` ve `.env.local` `.gitignore` ile hariçtir).
2. Render → **New → Blueprint** seçip repoyu bağlayın (`render.yaml` otomatik algılanır, 1 GB `/data` diski açılır).
3. Render → **Environment** sekmesinden yukarıdaki gizli anahtarları girin.

### B) Fly.io (`fly.toml` hazır)
```bash
fly launch --no-deploy
fly volumes create infy_data --region fra --size 3
fly secrets set APP_URL=https://infy-ajans-paneli.fly.dev TOKEN_ENCRYPTION_KEY=$(openssl rand -hex 32) OPENAI_API_KEY=...
fly deploy
```

### C) Kendi sunucun (Docker / VPS)
```bash
docker build -t infy-panel .
docker run -d --name infy-panel --restart unless-stopped \
  -p 3030:3030 -v infy_data:/data --env-file .env.prod infy-panel
```

## 4. Bilgisayardaki verileri canlıya taşıma
1. Bilgisayardaki panelde sahip hesabıyla **Güvenlik → Taşıma → Paketi indir** (`infy-tasima-GG.infy`: tüm kayıtlar + yüklenen görseller).
2. Canlı panelde `INITIAL_OWNER_PASSWORD` ile gir, şifreni değiştir, **Güvenlik → Taşıma paketini yükle**: dosyayı seç, şifreni yaz.
3. Canlıdaki tüm kayıtlar paketteki verilerle değişir (önce otomatik yedek alınır). Herkesin oturumu kapanır; bilgisayardaki e-posta ve şifrenle yeniden gir.
4. Taşınmayanlar: Gmail/Paraşüt/Canva bağlantıları, Claude API anahtarları, iki adımlı doğrulama (başka şifreleme anahtarına bağlı). Canlıda yeniden bağla.
5. Paket dosyası müşteri ve finans verisi içerir: aktarımdan sonra bilgisayarından ve indirilenlerden sil.

## 5. Ekip kullanıcıları
Sahip, **Güvenlik → Kullanıcılar** ekranından gerçek e-postayla kullanıcı ekler (geçici şifre bir kez gösterilir, ilk girişte değiştirilir), rolünü değiştirir ya da erişimini kapatır. Rol, e-posta değişince veya erişim kapanınca o kişinin oturumları ve Claude anahtarları iptal olur. En az bir etkin sahip kalmak zorundadır. Demo hesapları (`pm@infy.local` vb.) canlıda kullanılmıyorsa erişimini kapat.

## 6. Canlıya almadan önce güvenlik listesi
- Canlı modda (`NODE_ENV=production` ya da `APP_URL` https) varsayılan `infy2026` şifresiyle giriş kapalıdır; ilk girişi `INITIAL_OWNER_PASSWORD` ile yapın.
- Panel kendi sayfası dışından gelen yazma isteklerini reddeder (CSRF), dış görselleri yalnızca herkese açık https adreslerinden çeker (SSRF), yüklenen görsellerin içeriğini doğrular, oturum anahtarlarını veritabanında özet olarak tutar.
- Varsayılan `infy2026` şifresi ilk girişte zorunlu olarak değiştirilir; ajans sahibi hesabında Güvenlik ekranından iki adımlı doğrulamayı açın.
- `APP_URL` `https://` ile başlıyorsa oturum çerezi `Secure` olarak gönderilir.
- Günlük yedekler `/data/backups` altında, veritabanıyla aynı diskte tutulur. Disk arızasına karşı Güvenlik ekranından yedekleri düzenli olarak indirip başka bir yerde saklayın.
- Sohbette paylaşılan OpenAI, Gmail ve Paraşüt gizli anahtarlarını kendi panellerinden yenileyip yalnızca canlı sunucunun **Environment / Secrets** ekranına girin.
- İleride PostgreSQL / Supabase’e geçmek isterseniz rol tabanlı RLS şeması `db/supabase_schema.sql` dosyasında hazırdır.

## Cloudflare Access (panelin önünde giriş)
- Cloudflare › Zero Trust › Access › Uygulamalar: “Infy Panel” (panel.infy.com.tr, e-posta kodu) ve “Infy Panel - herkese açık yollar” (Bypass). DNS'te `panel` kaydı **Proxied** olmalı, SSL/TLS modu **Full**; “Always Use HTTPS” kapalı kalabilir (Caddy yönlendirir, sertifika yenileme `/.well-known` Bypass'ta).
- Sunucuda ikinci kilit: `infy-ayar CF_ACCESS_TEAM_DOMAIN` (ör. `little-salad-c567.cloudflareaccess.com`) ve isteğe bağlı `infy-ayar CF_ACCESS_AUD` (Access uygulamasının AUD etiketi; verilirse aud da denetlenir). Bunlar tanımlıyken sunucunun IP'sine doğrudan gelen panel istekleri 403 alır.
- Teklif linkleri ayrı alan adındadır (`SHARE_URL=https://teklif.infy.com.tr`, DNS only) ve Access dışındadır.
