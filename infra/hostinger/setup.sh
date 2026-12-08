#!/usr/bin/env bash
# Vividha Command Centre: one-time server setup for a Hostinger KVM 2 VPS (Phase 0).
# Run as root on the server:   bash setup.sh n8n.yourdomain.com git@github.com:amitchcal/vividha-n8n-backup.git
#
# What it does:
#   1. Hardens the server: updates, firewall (22/80/443 only), automatic security updates, fail2ban.
#   2. n8n with HTTPS:
#        - If the server was created from Hostinger's "Ubuntu 24.04 with n8n" template, it keeps that n8n
#          and only checks it is running.
#        - Otherwise it installs Docker and starts n8n + Caddy (automatic HTTPS) from docker-compose.yml.
#   3. Nightly backup at 02:30 IST: exports every workflow to a private GitHub repo (credentials are never exported).
# Before you run it: point an A record for the domain to this server's IP and wait until it resolves.
set -euo pipefail

DOMAIN="${1:-}"; BACKUP_REPO="${2:-}"
APP_DIR=/opt/vividha-n8n
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo -i)."; exit 1; }
[[ -n "$DOMAIN" ]] || { echo "Usage: bash setup.sh <n8n domain> [backup git repo ssh url]"; exit 1; }

say() { printf '\n\033[1;33m== %s\033[0m\n' "$*"; }

say "1/5 Updates and security basics"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq && apt-get upgrade -y -qq
apt-get install -y -qq ufw fail2ban unattended-upgrades git curl dnsutils
dpkg-reconfigure -f noninteractive unattended-upgrades
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
timedatectl set-timezone Asia/Kolkata

say "2/5 DNS check"
SERVER_IP=$(curl -fsS https://api.ipify.org || true)
DNS_IP=$(dig +short "$DOMAIN" | tail -1)
echo "Server IP: ${SERVER_IP:-unknown}   $DOMAIN resolves to: ${DNS_IP:-nothing}"
if [[ -n "$SERVER_IP" && "$SERVER_IP" != "$DNS_IP" ]]; then
  echo "WARNING: DNS does not point here yet. HTTPS will fail until it does. Continue anyway? (y/N)"; read -r a; [[ "$a" == y ]] || exit 1
fi

say "3/5 n8n"
if docker ps --format '{{.Image}}' 2>/dev/null | grep -q n8n && [[ ! -f "$APP_DIR/.env" ]]; then
  echo "Hostinger n8n template detected: keeping the existing n8n."
  echo "In hPanel > VPS > your server, make sure its domain is set to $DOMAIN, and set GENERIC_TIMEZONE=Asia/Kolkata."
  N8N_CONTAINER=$(docker ps --format '{{.Names}} {{.Image}}' | awk '/n8n/{print $1; exit}')
else
  if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh; fi
  mkdir -p "$APP_DIR/backup"
  SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
  cp "$SCRIPT_DIR/docker-compose.yml" "$SCRIPT_DIR/Caddyfile" "$APP_DIR/"
  if [[ ! -f "$APP_DIR/.env" ]]; then
    KEY=$(openssl rand -hex 32)
    printf 'N8N_DOMAIN=%s\nN8N_ENCRYPTION_KEY=%s\n' "$DOMAIN" "$KEY" > "$APP_DIR/.env"
    chmod 600 "$APP_DIR/.env"
    echo ">>> Copy N8N_ENCRYPTION_KEY from $APP_DIR/.env into your password manager now. <<<"
  fi
  chown -R 1000:1000 "$APP_DIR/backup"
  (cd "$APP_DIR" && docker compose pull -q && docker compose up -d)
  N8N_CONTAINER=$(cd "$APP_DIR" && docker compose ps -q n8n)
fi

say "4/5 Waiting for https://$DOMAIN/healthz"
for i in $(seq 1 30); do
  if curl -fsS "https://$DOMAIN/healthz" >/dev/null 2>&1; then echo "n8n is up over HTTPS."; break; fi
  sleep 5; [[ $i -eq 30 ]] && echo "Not reachable yet. Check DNS, then: docker compose -f $APP_DIR/docker-compose.yml logs caddy"
done

say "5/5 Nightly workflow backup to GitHub"
if [[ -n "$BACKUP_REPO" ]]; then
  mkdir -p /root/.ssh && chmod 700 /root/.ssh
  [[ -f /root/.ssh/n8n_backup ]] || ssh-keygen -t ed25519 -N "" -f /root/.ssh/n8n_backup -C "n8n-backup@$DOMAIN" >/dev/null
  ssh-keyscan github.com >> /root/.ssh/known_hosts 2>/dev/null
  cat > /etc/vividha-backup.env <<EOF
N8N_CONTAINER=$N8N_CONTAINER
BACKUP_REPO=$BACKUP_REPO
EOF
  install -m 755 "$(cd "$(dirname "$0")" && pwd)/backup-n8n.sh" /usr/local/bin/backup-n8n.sh
  echo "30 2 * * * root /usr/local/bin/backup-n8n.sh >> /var/log/n8n-backup.log 2>&1" > /etc/cron.d/n8n-backup
  echo
  echo "Add this public key to GitHub > $BACKUP_REPO > Settings > Deploy keys (tick 'Allow write access'):"
  cat /root/.ssh/n8n_backup.pub
else
  echo "Skipped (no backup repo given). Re-run with the repo URL as the second argument to enable it."
fi

say "Done"
cat <<EOF
Next steps:
  1. Open https://$DOMAIN and create the owner account (use a password manager).
  2. Settings > Usage and plan > register the free Community edition (unlocks folders).
  3. Create folders: 00_Core, 10_AccelPro, 20_Affiqube, 30_Consulting.
  4. Import n8n/workflows/00_Core/wf_core_health.json, add the Header Auth credential "Core · Command Centre secret", activate it.
  5. In Vercel set N8N_BASE_URL=https://$DOMAIN and N8N_SHARED_SECRET, then open /health.
  6. hPanel > VPS > Snapshots & backups: turn on automatic weekly backups.
EOF
