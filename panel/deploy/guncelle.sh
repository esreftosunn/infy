#!/usr/bin/env bash
# GitHub'daki panel/ klasörü değiştiyse paneli yeniden derleyip başlatır. "--zorla" her durumda yeniden kurar.
set -euo pipefail
APP=/opt/infy
cd "$APP"
OLD=$(git rev-parse HEAD)
git fetch -q --depth 1 origin main
NEW=$(git rev-parse FETCH_HEAD)
if [ "$OLD" = "$NEW" ] && [ "${1:-}" != "--zorla" ]; then exit 0; fi
if [ "${1:-}" != "--zorla" ] && git diff --quiet "$OLD" "$NEW" -- panel/; then git reset -q --hard "$NEW"; exit 0; fi
git reset -q --hard "$NEW"
install -m 755 panel/deploy/guncelle.sh /usr/local/bin/infy-guncelle
install -m 755 panel/deploy/ayar.sh /usr/local/bin/infy-ayar
cd panel/deploy
SHARE_DOMAIN=$(grep -E '^SHARE_URL=' /opt/infy-data/panel.env | sed -E 's#^SHARE_URL=https?://##; s#/.*##' || true); export SHARE_DOMAIN
DOMAIN=$(grep -E '^APP_URL=' /opt/infy-data/panel.env | sed -E 's#^APP_URL=https?://##; s#/.*##')
PANEL_DOMAIN="${DOMAIN:-panel.infy.com.tr}" docker compose up -d --build
# Caddyfile değiştiyse (tek dosya bağlaması eski içeriği tutar) Caddy yeniden başlatılır
if ! git -C "$APP" diff --quiet "$OLD" "$NEW" -- panel/deploy/Caddyfile; then docker compose restart caddy >/dev/null; fi
docker image prune -f >/dev/null
echo "$(date -Is) güncellendi: ${NEW:0:7}"
