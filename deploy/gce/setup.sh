#!/usr/bin/env bash
# One-time setup for a Google Cloud e2-micro VM (Debian 12).
# Installs Node 22, Caddy (automatic HTTPS), clones the app, builds it and runs it as a systemd service.
# Usage (on the VM):  curl -fsSL https://raw.githubusercontent.com/ducmanh2802/COMMODITY_TRADING_AIPRO/main/deploy/gce/setup.sh | sudo bash
set -euo pipefail

REPO_URL="https://github.com/ducmanh2802/COMMODITY_TRADING_AIPRO.git"
APP_DIR="/opt/commodity"
APP_USER="commodity"

if [[ $EUID -ne 0 ]]; then echo "Run with sudo." >&2; exit 1; fi

echo "==> 1/7 Swap 2 GB (e2-micro has only 1 GB RAM; the build needs more)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> 2/7 Packages: git, curl, Node.js 22"
apt-get update -y
apt-get install -y git curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https
if ! command -v node >/dev/null || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "==> 3/7 Caddy (reverse proxy + free Let's Encrypt certificate)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> 4/7 App user and code"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
if [[ ! -d "$APP_DIR/.git" ]]; then
  git clone --depth 1 "$REPO_URL" "$APP_DIR"
fi
mkdir -p "$APP_DIR/data"
if [[ ! -f "$APP_DIR/.env" ]]; then
  cat > "$APP_DIR/.env" <<'EOF'
# Copy your API keys here (same names as your local .env). Never commit this file.
EOF
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 600 "$APP_DIR/.env"

echo "==> 5/7 Install dependencies and build (takes ~5-10 minutes on e2-micro)"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR' && npm ci --no-audit --no-fund && NODE_OPTIONS=--max-old-space-size=1536 npm run build"

echo "==> 6/7 systemd service"
cat > /etc/systemd/system/commodity.service <<EOF
[Unit]
Description=Commodity Trading AI Pro
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$APP_DIR/.env
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=HOST=127.0.0.1
Environment=TRUST_PROXY=1
Environment=NODE_OPTIONS=--max-old-space-size=512
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now commodity.service

echo "==> 7/7 HTTPS via Caddy on <ip>.sslip.io"
IP=$(curl -fsS -H 'Metadata-Flavor: Google' \
  'http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip' || true)
if [[ -z "$IP" ]]; then IP=$(curl -fsS https://api.ipify.org); fi
DOMAIN="${IP//./-}.sslip.io"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
  encode gzip zstd
  reverse_proxy 127.0.0.1:3000
}
EOF
systemctl reload caddy || systemctl restart caddy

echo
echo "Done. App URL: https://$DOMAIN"
echo "Next: put your API keys in $APP_DIR/.env, then: sudo systemctl restart commodity"
