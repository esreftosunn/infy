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
DOMAIN=$(grep -E '^APP_URL=' "$ENVF" | sed -E 's#^APP_URL=https?://##; s#/.*##')
PANEL_DOMAIN="${DOMAIN:-panel.infy.com.tr}" docker compose up -d panel >/dev/null
echo "$KEY kaydedildi, panel yeniden başlatıldı."
