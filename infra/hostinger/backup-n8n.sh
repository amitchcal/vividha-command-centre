#!/usr/bin/env bash
# Nightly: export every n8n workflow (one JSON file each) and push to a private GitHub repo.
# Credentials are never exported here; they live only in n8n (encrypted) and in Hostinger snapshots.
set -euo pipefail
source /etc/vividha-backup.env
WORK=/var/backups/n8n-git
STAMP=$(date +%F)

if [[ ! -d $WORK/.git ]]; then
  GIT_SSH_COMMAND="ssh -i /root/.ssh/n8n_backup" git clone -q "$BACKUP_REPO" "$WORK" || { mkdir -p "$WORK"; git -C "$WORK" init -q -b main; git -C "$WORK" remote add origin "$BACKUP_REPO"; }
fi

docker exec -u node "$N8N_CONTAINER" sh -c 'rm -rf /tmp/wf && mkdir -p /tmp/wf && n8n export:workflow --all --separate --pretty --output=/tmp/wf/' >/dev/null
rm -rf "$WORK/workflows" && mkdir -p "$WORK/workflows"
docker cp "$N8N_CONTAINER":/tmp/wf/. "$WORK/workflows/"

cd "$WORK"
git add -A
if git diff --cached --quiet; then echo "$STAMP no changes"; exit 0; fi
git -c user.name="n8n-backup" -c user.email="backup@localhost" commit -qm "n8n workflows $STAMP"
GIT_SSH_COMMAND="ssh -i /root/.ssh/n8n_backup" git push -q origin HEAD:main
echo "$STAMP pushed $(ls workflows | wc -l) workflows"
