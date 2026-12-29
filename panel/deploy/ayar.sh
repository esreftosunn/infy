#!/usr/bin/env bash
# Gizli ayar ekler/değiştirir ve paneli yeniden başlatır. Değer ekrana yazılmaz.
# Kullanım: infy-ayar ANAHTAR            (değeri gizli olarak sorar)
#           infy-ayar --liste            (yalnızca anahtar adlarını gösterir)
set -euo pipefail
ENVF=/opt/infy-data/panel.env
if [ "${1:-}" = "--liste" ]; then grep -oE '^[A-Z0-9_]+' "$ENVF"; exit 0; fi
KEY="${1:?Kullanım: infy-ayar ANAHTAR}"
[[ "$KEY" =~ ^[A-Z0-9_]+$ ]] || { echo "Geçersiz anahtar adı"; exit 1; }
read -rsp "$KEY değeri (yazdıkların görünmez): " VAL; echo
[ -n "$VAL" ] || { echo "Boş değer, değişiklik yapılmadı"; exit 1; }
TMP=$(mktemp); grep -vE "^$KEY=" "$ENVF" > "$TMP" || true
printf '%s=%s\n' "$KEY" "$VAL" >> "$TMP"; install -m 600 "$TMP" "$ENVF"; rm -f "$TMP"
cd /opt/infy/panel/deploy
SHARE_DOMAIN=$(grep -E '^SHARE_URL=' /opt/infy-data/panel.env | sed -E 's#^SHARE_URL=https?://##; s#/.*##' || true); export SHARE_DOMAIN
DOMAIN=$(grep -E '^APP_URL=' "$ENVF" | sed -E 's#^APP_URL=https?://##; s#/.*##')
# SHARE_URL değişince Caddy de yeniden kurulur (yeni alan adının sertifikası alınır)
if [ "$KEY" = "SHARE_URL" ]; then PANEL_DOMAIN="${DOMAIN:-panel.infy.com.tr}" docker compose up -d >/dev/null; else PANEL_DOMAIN="${DOMAIN:-panel.infy.com.tr}" docker compose up -d panel >/dev/null; fi
echo "$KEY kaydedildi, panel yeniden başlatıldı."
