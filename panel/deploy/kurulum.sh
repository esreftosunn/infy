#!/usr/bin/env bash
# Infy Ajans Paneli — tek seferlik VPS kurulumu.
# Kullanım (root olarak):  curl -fsSL https://raw.githubusercontent.com/esreftosunn/infy/main/panel/deploy/kurulum.sh | bash
set -euo pipefail
DOMAIN="${PANEL_DOMAIN:-panel.infy.com.tr}"
REPO="https://github.com/esreftosunn/infy.git"
APP=/opt/infy
DATA=/opt/infy-data

echo "==> Sistem güncelleniyor"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl ufw unattended-upgrades openssl >/dev/null
dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null || true   # güvenlik güncellemeleri kendiliğinden

if ! command -v docker >/dev/null 2>&1; then
  echo "==> Docker kuruluyor"
  curl -fsSL https://get.docker.com | sh >/dev/null
fi
systemctl enable --now docker >/dev/null

echo "==> Güvenlik duvarı: yalnızca SSH, HTTP, HTTPS"
ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null

echo "==> Kod indiriliyor"
if [ -d "$APP/.git" ]; then git -C "$APP" pull -q; else git clone -q --depth 1 "$REPO" "$APP"; fi

mkdir -p "$DATA"; chmod 700 "$DATA"
if [ ! -f "$DATA/panel.env" ]; then
  echo "==> Gizli ayar dosyası oluşturuluyor ($DATA/panel.env)"
  OWNER_PW="Infy-$(openssl rand -hex 6)-$(openssl rand -hex 3)"
  umask 077
  cat > "$DATA/panel.env" <<ENV
APP_URL=https://$DOMAIN
TOKEN_ENCRYPTION_KEY=$(openssl rand -hex 32)
INITIAL_OWNER_PASSWORD=$OWNER_PW
SHARE_LINK_DAYS=90
PARASUT_ENV=production
ENV
  echo
  echo "  İlk giriş: sahip@infy.local  /  $OWNER_PW"
  echo "  (Taşıma paketini yükleyince bu hesap yerini bilgisayarındaki hesaplara bırakır.)"
  echo
fi

echo "==> Otomatik güncelleme (GitHub'daki panel/ değişince 5 dakika içinde yeniden kurulur)"
install -m 755 "$APP/panel/deploy/guncelle.sh" /usr/local/bin/infy-guncelle
install -m 755 "$APP/panel/deploy/ayar.sh" /usr/local/bin/infy-ayar
echo "*/5 * * * * root /usr/local/bin/infy-guncelle >> /var/log/infy-guncelle.log 2>&1" > /etc/cron.d/infy-guncelle

echo "==> Panel başlatılıyor (ilk derleme birkaç dakika sürer)"
cd "$APP/panel/deploy"
PANEL_DOMAIN="$DOMAIN" docker compose up -d --build
echo
echo "Kurulum bitti. DNS kaydı ($DOMAIN → $(curl -fsS4 https://api.ipify.org 2>/dev/null || echo 'sunucu IP')) yayıldığında https://$DOMAIN açılır."
