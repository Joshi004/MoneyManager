#!/bin/zsh
# Install (or reinstall) the weekly backup job: every Sunday at 11:00, or at the next wake if
# the Mac was asleep. Run from your normal terminal, so the current Node.js is recorded.
# Usage: scripts/mac/install-backup.sh ["<backup folder>"]
#   default folder: iCloud Drive › MoneyManager Backups
set -euo pipefail

LABEL="com.moneymanager.backup"
REPO="${0:A:h:h:h}"
DIR="${1:-$HOME/Library/Mobile Documents/com~apple~CloudDocs/MoneyManager Backups}"
DIR="${DIR:A}" # absolute path
NODE="$(command -v node || true)"
if [[ -z "$NODE" ]]; then
  echo "Node.js isn't on your PATH. Run this from the terminal you use for \`pnpm dev\`." >&2
  exit 1
fi
NODE_BIN="${NODE:h}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_DIR="$HOME/Library/Logs/MoneyManager"
LOG="$LOG_DIR/backup.log"

# Paths go into XML: escape the characters XML reserves.
xml() { local s="$1"; s="${s//&/&amp;}"; s="${s//</&lt;}"; s="${s//>/&gt;}"; print -r -- "$s"; }

mkdir -p "$DIR" "$LOG_DIR" "${PLIST:h}"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>$(xml "$REPO/scripts/mac/backup.sh")</string>
    <string>$(xml "$DIR")</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$(xml "$NODE_BIN"):/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>WRANGLER_HIDE_BANNER</key><string>true</string>
    <key>WRANGLER_SEND_METRICS</key><string>false</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Weekday</key><integer>0</integer>
    <key>Hour</key><integer>11</integer>
    <key>Minute</key><integer>0</integer>
  </dict>
  <key>StandardOutPath</key><string>$(xml "$LOG")</string>
  <key>StandardErrorPath</key><string>$(xml "$LOG")</string>
</dict>
</plist>
PLIST
plutil -lint "$PLIST" >/dev/null

# Replace any earlier copy of the job, then load this one.
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "Installed the weekly backup (Sundays 11:00) → $DIR"
echo "Log: $LOG"
echo "Run it once now to test:  launchctl kickstart gui/$(id -u)/$LABEL && sleep 20 && tail -20 \"$LOG\""
