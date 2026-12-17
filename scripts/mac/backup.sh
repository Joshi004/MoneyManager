#!/bin/zsh
# Weekly MoneyManager backup, run by launchd (installed by install-backup.sh; PLAN 2.15).
# Exports the production database into the given folder and keeps the newest 12 backups.
# Usage: scripts/mac/backup.sh "<backup folder>"
set -euo pipefail

DIR="${1:?Usage: backup.sh <backup folder>}"
REPO="${0:A:h:h:h}" # this file is <repo>/scripts/mac/backup.sh

echo "=== $(date '+%Y-%m-%d %H:%M:%S') MoneyManager backup → $DIR"

# Optional: a Cloudflare API token stored in the Keychain (see README, "Weekly backup").
# Without it, wrangler uses the `wrangler login` session, which can expire.
if TOKEN="$(security find-generic-password -s money-manager-cloudflare -w 2>/dev/null)"; then
  export CLOUDFLARE_API_TOKEN="$TOKEN"
fi

cd "$REPO"
pnpm db:backup --dir "$DIR" --keep 12
echo "=== done"
