#!/usr/bin/env bash
# Pull the latest code from GitHub, rebuild and restart. Usage on the VM: sudo bash /opt/commodity/deploy/gce/update.sh
set -euo pipefail
APP_DIR="/opt/commodity"
APP_USER="commodity"
if [[ $EUID -ne 0 ]]; then echo "Run with sudo." >&2; exit 1; fi
sudo -u "$APP_USER" bash -c "cd '$APP_DIR' && git pull --ff-only && npm ci --no-audit --no-fund && NODE_OPTIONS=--max-old-space-size=1536 npm run build"
systemctl restart commodity.service
systemctl --no-pager --lines=5 status commodity.service
